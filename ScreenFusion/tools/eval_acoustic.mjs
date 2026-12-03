// Monte Carlo evaluation of the acoustic calibration on simulated rooms (SIMULATION).
// For each trial: random device widths (phones 7-8 cm, tablets 16 cm), random gaps
// (2-30 mm), random speaker/mic positions, start-up latencies 40-160 ms with 10 ms jitter
// per play, reverberation, clicks, clipping, recorder clock skew; 3 rounds of chirps.
// usage: node tools/eval_acoustic.mjs [trials=150]
import fs from 'node:fs';
import { simulateRecordings, mulberry32 } from './acousticRoomSim.js';
import { analyzeRecordings, orderFromCoords } from '../server/src/acoustic/analyze.js';

const TRIALS = +(process.argv[2] || 150);
const NS = (process.argv[3] || '2,3,4').split(',').map(Number);
const SNRS = (process.argv[4] || '0,10,20').split(',').map(Number);
const OUTF = process.argv[5] || 'results/acoustic_eval.csv';
const rows = [];
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };

for (const n of NS) for (const snrDb of SNRS) {
  let correct = 0, fail = 0; const latErr = [], distErr = [];
  for (let t = 0; t < TRIALS; t++) {
    const seed = 100000 * n + 1000 * (snrDb + 10) + t;
    const r = mulberry32(seed);
    const widthsM = Array.from({ length: n }, () => (r() < 0.2 ? 0.16 : 0.07 + 0.01 * r()));
    const gapsM = Array.from({ length: n - 1 }, () => 0.002 + 0.028 * r());
    const latMs = Array.from({ length: n }, () => 40 + 120 * r());
    const sim = simulateRecordings({ n, widthsM, gapsM, latMs, rounds: 3, snrDb, jitterMs: 10, seed });
    let res;
    // the server only knows SCREEN widths (dp): use 90 % of the body width
    try { res = analyzeRecordings(sim.recordings, sim.fs, { n, rounds: 3, slotMs: 600, widthsM: widthsM.map((w) => 0.9 * w) }); } catch { fail++; continue; }
    const ids = Array.from({ length: n }, (_, i) => 'd' + i);
    if (JSON.stringify(orderFromCoords(ids, res.coords, 'd0')) === JSON.stringify(ids)) correct++;
    const rel = latMs.map((l) => l - Math.min(...latMs));
    // compare relative latencies up to a common shift (only differences matter for sync)
    const shift = res.latencyMs.reduce((s, l, k) => s + l - rel[k], 0) / n;
    res.latencyMs.forEach((l, k) => latErr.push(Math.abs(l - shift - rel[k])));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) distErr.push(Math.abs(res.distances[i][j] - Math.abs(sim.truth.cx[i] - sim.truth.cx[j])) * 100);
  }
  const row = { n, snrDb, trials: TRIALS, orderAccPct: (100 * correct) / TRIALS, failed: fail,
    latErrMedianMs: pct(latErr, 0.5), latErrP95Ms: pct(latErr, 0.95), centreDistErrMedianCm: pct(distErr, 0.5), centreDistErrP95Cm: pct(distErr, 0.95) };
  rows.push(row);
  console.log(JSON.stringify(row));
}
fs.mkdirSync('results', { recursive: true });
fs.writeFileSync(OUTF, Object.keys(rows[0]).join(',') + '\n' + rows.map((r) => Object.values(r).map((v) => (typeof v === 'number' ? +v.toFixed(2) : v)).join(',')).join('\n') + '\n');
