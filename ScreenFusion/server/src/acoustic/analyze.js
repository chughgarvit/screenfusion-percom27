// Acoustic calibration analysis (pure functions, no I/O).
//
// Every device records while the devices play the same chirp one after another
// (device k in slot k). From the recordings we get, without any shared clock:
//   1. pairwise distances (BeepBeep-style two-way ranging: only differences of
//      arrival times inside ONE recording are used, so recording start time,
//      encoder delay and clock offsets cancel);
//   2. the relative emission time of every device's chirp. The chirp is played
//      through the same media player and scheduler as the video, so
//      (emission time - scheduled time) is that device's media start-up latency.
//      Its differences between devices are what desynchronises a scheduled start;
//   3. the left-to-right order of the devices (1-D embedding of the distances).

export const SPEED_OF_SOUND = 343; // m/s at ~20 C

/** Linear up-chirp with a Hann window. */
export function makeChirp({ fs = 48000, f0 = 2000, f1 = 8000, durMs = 40 } = {}) {
  const n = Math.round((fs * durMs) / 1000);
  const T = n / fs;
  const k = (f1 - f0) / T;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    out[i] = w * Math.sin(2 * Math.PI * (f0 * t + 0.5 * k * t * t));
  }
  return out;
}

/** In-place iterative radix-2 FFT. re/im are Float64Array of length 2^m. */
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** Envelope of the matched-filter output (|analytic signal| of the cross-correlation). */
export function matchedEnvelope(signal, template) {
  let n = 1;
  while (n < signal.length + template.length) n <<= 1;
  const sr = new Float64Array(n), si = new Float64Array(n);
  const tr = new Float64Array(n), ti = new Float64Array(n);
  sr.set(signal); tr.set(template);
  fft(sr, si); fft(tr, ti);
  // X * conj(T), then keep positive frequencies only (x2) -> analytic correlation
  for (let k = 0; k < n; k++) {
    const r = sr[k] * tr[k] + si[k] * ti[k];
    const i = si[k] * tr[k] - sr[k] * ti[k];
    const g = k === 0 || k === n / 2 ? 1 : k < n / 2 ? 2 : 0;
    sr[k] = r * g; si[k] = i * g;
  }
  fft(sr, si, true);
  const env = new Float32Array(signal.length);
  for (let i = 0; i < signal.length; i++) env[i] = Math.hypot(sr[i], si[i]);
  return env;
}

/**
 * Finds `count` chirp arrivals in a recording, returned in time order (seconds).
 * Each arrival is the FIRST strong path (onset), not the loudest reflection:
 * the earliest sample within 3 ms before the peak that reaches 50 % of the peak.
 */
export function detectArrivals(signal, fs, template, count, { minSepMs = 250 } = {}) {
  const env = matchedEnvelope(signal, template);
  const sep = Math.round((fs * minSepMs) / 1000);
  const taken = new Uint8Array(env.length);
  const peaks = [];
  for (let c = 0; c < count; c++) {
    let best = -1, bi = -1;
    for (let i = 0; i < env.length; i++) if (!taken[i] && env[i] > best) { best = env[i]; bi = i; }
    if (bi < 0 || best <= 0) break;
    for (let i = Math.max(0, bi - sep); i < Math.min(env.length, bi + sep); i++) taken[i] = 1;
    let onset = bi;
    const back = Math.round(0.003 * fs);
    for (let i = Math.max(1, bi - back); i <= bi; i++) if (env[i] >= 0.5 * best) { onset = i; break; }
    // sub-sample: linear interpolation of the 50 % crossing between onset-1 and onset
    const lo = env[onset - 1] ?? 0, hi = env[onset];
    const frac = hi > lo ? Math.min(1, Math.max(0, (0.5 * best - lo) / (hi - lo))) : 1;
    peaks.push({ t: (onset - 1 + frac) / fs, strength: best });
  }
  // noise floor = median envelope; report SNR of each arrival
  const sorted = Float32Array.from(env).sort();
  const floor = sorted[Math.floor(sorted.length / 2)] || 1e-12;
  return peaks.sort((a, b) => a.t - b.t).map((p) => ({ ...p, snrDb: 20 * Math.log10(p.strength / floor) }));
}

/**
 * arrivals[j][k] = time (s) in device j's recording at which device k's chirp arrived.
 * slotMs = spacing of scheduled chirps (device k scheduled at k*slotMs).
 * selfDist = speaker-to-microphone distance inside one device (m).
 */
export function solveCalibration(arrivals, { slotMs, selfDist = 0.03, c = SPEED_OF_SOUND } = {}) {
  const n = arrivals.length;
  const D = Array.from({ length: n }, () => new Float64Array(n));
  // pairwise distances
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const di = arrivals[i][j] - arrivals[i][i]; // in i's recording: j's chirp minus own chirp
    const dj = arrivals[j][j] - arrivals[j][i]; // in j's recording: own chirp minus i's chirp
    const d = (c / 2) * (di - dj) + selfDist;
    D[i][j] = D[j][i] = Math.max(0, d);
  }
  // relative emission times e_k - e_0, averaged over all recordings that heard both
  const emit = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    let sum = 0, cnt = 0;
    for (let j = 0; j < n; j++) {
      const dk = j === k ? selfDist : D[j][k];
      const d0 = j === 0 ? selfDist : D[j][0];
      // arrival = emission + distance/c (+ constant per recording, which cancels)
      sum += (arrivals[j][k] - dk / c) - (arrivals[j][0] - d0 / c);
      cnt++;
    }
    emit[k] = sum / cnt;
  }
  // start-up latency relative to device 0: emission offset minus scheduled offset
  const lat = Array.from(emit, (e, k) => (e - (k * slotMs) / 1000) * 1000);
  const minLat = Math.min(...lat);
  const latencyMs = lat.map((l) => l - minLat);
  const coords = embed1D(D);
  return { distances: D.map((r) => Array.from(r)), latencyMs, coords };
}

/**
 * Full pipeline for R rounds: device k plays in slot r*n + k (r = 0..R-1).
 * Each round is solved separately; distances and latencies are averaged over rounds,
 * which averages out the start-up jitter of individual plays.
 */
/** Onset (s) of the strongest arrival inside [i0, i1) of an envelope. */
function onsetInWindow(env, fs, i0, i1) {
  let best = -1, bi = -1;
  for (let i = Math.max(0, i0); i < Math.min(env.length, i1); i++) if (env[i] > best) { best = env[i]; bi = i; }
  if (bi < 0) return null;
  let onset = bi;
  for (let i = Math.max(1, bi - Math.round(0.003 * fs)); i <= bi; i++) if (env[i] >= 0.5 * best) { onset = i; break; }
  const lo = env[onset - 1] ?? 0, hi = env[onset];
  const frac = hi > lo ? Math.min(1, Math.max(0, (0.5 * best - lo) / (hi - lo))) : 1;
  return { t: (onset - 1 + frac) / fs, strength: best };
}

/**
 * Slot-aware detection for device `self` (slots s = r*n + k). The device's own chirp is by far
 * the loudest (centimetres away), so the global maximum is one of its own slots. That anchors
 * the expected time of every other slot; each slot is then searched only inside its own
 * window (+-40 % of the slot spacing), so a missed chirp, a reflection or a click cannot shift
 * the assignment of the other slots.
 */
export function detectSlots(signal, fs, template, { self, n, rounds, slotMs }) {
  const env = matchedEnvelope(signal, template);
  let g = 0;
  for (let i = 1; i < env.length; i++) if (env[i] > env[g]) g = i;
  const slot = (slotMs / 1000) * fs, half = Math.round(0.4 * slot);
  const total = n * rounds;
  let best = null;
  for (let r = 0; r < rounds; r++) {                     // which of my own slots is the global max?
    const own = r * n + self;
    const found = [];
    let score = 0, inside = true;
    for (let s = 0; s < total; s++) {
      const c = Math.round(g + (s - own) * slot);
      if (c - half < 0 || c + half > env.length) { inside = false; break; }
      const a = onsetInWindow(env, fs, c - half, c + half);
      found.push(a); score += a ? Math.log(a.strength + 1e-12) : -50;
    }
    if (inside && (!best || score > best.score)) best = { score, found };
  }
  if (!best) throw new Error('recording does not cover all chirp slots');
  const sorted = Float32Array.from(env).sort();
  const floor = sorted[Math.floor(sorted.length / 2)] || 1e-12;
  return best.found.map((a) => ({ ...a, snrDb: 20 * Math.log10(a.strength / floor) }));
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]); };

export function analyzeRecordings(recordings, fs, { n, rounds = 1, slotMs = 600, template, selfDist, widthsM = null } = {}) {
  const tpl = template ?? makeChirp({ fs });
  const det = recordings.map((r, j) => detectSlots(r, fs, tpl, { self: j, n, rounds, slotMs }));
  const per = [];
  for (let r = 0; r < rounds; r++) {
    const arr = det.map((d) => d.slice(r * n, r * n + n).map((a) => a.t));
    per.push(solveCalibration(arr, { slotMs, selfDist }));
  }
  // median over rounds: robust to one bad round
  const latencyMs = per[0].latencyMs.map((_, k) => median(per.map((p) => p.latencyMs[k])));
  const distances = per[0].distances.map((row, i) => row.map((_, j) => median(per.map((p) => p.distances[i][j]))));
  const latSpread = latencyMs.map((_, k) => Math.sqrt(per.reduce((s, p) => s + (p.latencyMs[k] - latencyMs[k]) ** 2, 0) / per.length));
  const minSnrDb = Math.min(...det.flat().map((a) => a.snrDb));
  return { distances, latencyMs, latSpreadMs: latSpread, coords: embedRow(distances, widthsM), roundsUsed: per.length, minSnrDb };
}

function permutations(a) {
  if (a.length <= 1) return [a];
  return a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
}

/** Least-squares 1-D positions for a GIVEN order: x[o_b] - x[o_a] = D[o_a][o_b] for a < b. */
function fitOrder(D, order) {
  const n = order.length;
  // unknowns: positions of order[1..n-1] (order[0] fixed at 0); normal equations
  const m = n - 1;
  const A = Array.from({ length: m }, () => new Float64Array(m));
  const b = new Float64Array(m);
  for (let a = 0; a < n; a++) for (let c = a + 1; c < n; c++) {
    const d = D[order[a]][order[c]];
    // residual r = x_c - x_a - d
    const ia = a - 1, ic = c - 1;
    if (ic >= 0) { A[ic][ic] += 1; b[ic] += d; if (ia >= 0) { A[ic][ia] -= 1; } }
    if (ia >= 0) { A[ia][ia] += 1; b[ia] -= d; if (ic >= 0) A[ia][ic] -= 1; }
  }
  // Gaussian elimination
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < m; i++) {
    let p = i; for (let r = i + 1; r < m; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < m; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= m; c++) M[r][c] -= f * M[i][c]; }
  }
  const x = new Float64Array(n);
  order.forEach((dev, k) => { x[dev] = k === 0 ? 0 : M[k - 1][m] / M[k - 1][k - 1]; });
  let res = 0;
  for (let a = 0; a < n; a++) for (let c = a + 1; c < n; c++) res += (x[order[c]] - x[order[a]] - D[order[a]][order[c]]) ** 2;
  return { x, res };
}

/**
 * Row ordering by exhaustive search (n <= 7): every order is fitted by least squares and
 * scored by its residual plus a penalty when neighbouring centres would be closer than half
 * the sum of their widths (devices cannot overlap). Returns 1-D coordinates of the best order.
 */
export function embedRow(D, widthsM = null) {
  const n = D.length;
  if (n > 7) return embed1D(D);
  let best = null;
  for (const order of permutations([...Array(n).keys()])) {
    if (order[0] > order[n - 1]) continue; // mirror images give the same fit
    const { x, res } = fitOrder(D, order);
    let pen = 0;
    for (let k = 0; k + 1 < n; k++) {
      const gap = x[order[k + 1]] - x[order[k]];
      const minGap = widthsM ? 0.5 * (widthsM[order[k]] + widthsM[order[k + 1]]) * 0.8 : 0;
      if (gap < minGap) pen += (minGap - gap) ** 2;
    }
    const score = res + 4 * pen;
    if (!best || score < best.score) best = { score, x };
  }
  return Array.from(best.x);
}

/** Classical MDS to one dimension (power iteration on the double-centred matrix). */
export function embed1D(D) {
  const n = D.length;
  if (n === 1) return [0];
  if (n === 2) return [0, D[0][1]];
  const D2 = D.map((r) => r.map((x) => x * x));
  const rowMean = D2.map((r) => r.reduce((a, b) => a + b, 0) / n);
  const all = rowMean.reduce((a, b) => a + b, 0) / n;
  const B = D2.map((r, i) => r.map((x, j) => -0.5 * (x - rowMean[i] - rowMean[j] + all)));
  let v = Array.from({ length: n }, (_, i) => i - (n - 1) / 2 || 0.1);
  let lambda = 0;
  for (let it = 0; it < 200; it++) {
    const w = B.map((r) => r.reduce((a, x, j) => a + x * v[j], 0));
    const norm = Math.hypot(...w) || 1;
    lambda = norm;
    v = w.map((x) => x / norm);
  }
  return v.map((x) => x * Math.sqrt(lambda));
}

/**
 * Left-to-right order from 1-D coordinates. Distances cannot tell left from right,
 * so the orientation is fixed by an anchor device that the user places at the LEFT end
 * (the master). `flip` reverses it (one tap in the UI if the anchor rule was not followed).
 */
export function orderFromCoords(ids, coords, anchorId, flip = false) {
  const idx = ids.map((_, i) => i).sort((a, b) => coords[a] - coords[b]);
  let order = idx.map((i) => ids[i]);
  const a = order.indexOf(anchorId);
  if (a > (order.length - 1) / 2) order.reverse();
  if (flip) order.reverse();
  return order;
}
