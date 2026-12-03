// Synthetic recordings for testing the acoustic calibration (SIMULATION, not phone data).
// Phones lie in a row on a table. Each phone has a speaker and a microphone at its
// bottom edge at slightly different horizontal positions. Every device records; each
// chirp emission is rendered into every recording with its propagation delay.
// Modelled: direct path (1/r), early reflections, additive noise, impulsive clicks,
// microphone clipping, recording start offset and sample-clock skew.

import { makeChirp, SPEED_OF_SOUND } from '../server/src/acoustic/analyze.js';

export function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Random geometry of a row of devices: centres, speaker and microphone x-positions (m). */
export function rowGeometry(widthsM, gapsM, rnd) {
  const U = (a, b) => a + (b - a) * rnd();
  const cx = []; let x = 0;
  for (let i = 0; i < widthsM.length; i++) { x += widthsM[i] / 2; cx.push(x); x += widthsM[i] / 2 + (gapsM[i] ?? 0); }
  return {
    cx,
    spk: cx.map((c, i) => c + U(-0.25, 0.25) * widthsM[i]),
    mic: cx.map((c, i) => c + U(-0.25, 0.25) * widthsM[i]),
  };
}

/**
 * Low-level renderer.
 *  geom      { spk, mic } x-positions (m)
 *  emissions emissions[k] = list of absolute times (s) at which device k's chirp left its speaker
 *  recStart  recStart[j] = absolute time (s) at which device j's recording starts
 *  recDurS   recording length (s)
 */
export function renderRecordings({ geom, emissions, recStart, recDurS, fs = 48000, snrDb = 20, reflections = 6, clicks = 2, seed = 1 }) {
  const rnd = mulberry32(seed);
  const U = (a, b) => a + (b - a) * rnd();
  const N = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const chirp = makeChirp({ fs });
  const n = geom.spk.length;
  const dist = (a, b) => Math.max(0.01, Math.abs(a - b));
  const recs = [];
  for (let j = 0; j < n; j++) {
    const skew = U(-50, 50) * 1e-6;
    const len = Math.round(recDurS * fs);
    const y = new Float32Array(len);
    const add = (tSec, gain) => {
      const pos = (tSec - recStart[j]) * fs * (1 + skew);
      const i0 = Math.floor(pos), frac = pos - i0;
      for (let s = 0; s < chirp.length; s++) {
        const v = chirp[s] * gain, a = i0 + s;
        if (a >= 0 && a < len) y[a] += v * (1 - frac);
        if (a + 1 >= 0 && a + 1 < len) y[a + 1] += v * frac;
      }
    };
    let farGain = Infinity;
    for (let k = 0; k < n; k++) {
      const d = dist(geom.spk[k], geom.mic[j]);
      const g = 0.05 / d;
      farGain = Math.min(farGain, g);
      for (const e of emissions[k]) {
        add(e + d / SPEED_OF_SOUND, g);
        for (let r = 0; r < reflections; r++) add(e + d / SPEED_OF_SOUND + U(0.0015, 0.015), g * U(0.15, 0.6));
      }
    }
    const sigma = (0.35 * farGain) / 10 ** (snrDb / 20);
    for (let i = 0; i < len; i++) y[i] += sigma * N();
    for (let c = 0; c < clicks; c++) { const i = Math.floor(U(0, len - 50)); for (let s = 0; s < 40; s++) y[i + s] += farGain * 3 * Math.exp(-s / 6) * N(); }
    for (let i = 0; i < len; i++) y[i] = Math.max(-1, Math.min(1, y[i]));
    recs.push(y);
  }
  return recs;
}

/**
 * Convenience wrapper: device k chirps in slot r*n+k plus its start-up latency (+ jitter).
 * @param o n, widthsM, gapsM, latMs, slotMs, rounds, snrDb, jitterMs, seed, ...
 */
export function simulateRecordings(o) {
  const { n, widthsM, gapsM, latMs, slotMs = 600, rounds = 1, snrDb = 20, seed = 1, fs = 48000, reflections = 6, jitterMs = 3, clicks = 2 } = o;
  const rnd = mulberry32(seed * 7 + 3);
  const N = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const geom = rowGeometry(widthsM, gapsM, rnd);
  const lead = 0.4;
  const emissions = Array.from({ length: n }, (_, k) =>
    Array.from({ length: rounds }, (_, r) => lead + ((r * n + k) * slotMs + latMs[k] + jitterMs * N()) / 1000));
  const recStart = Array.from({ length: n }, () => rnd() * 0.05);
  const recDurS = lead + (rounds * n * slotMs + 400) / 1000;
  const recordings = renderRecordings({ geom, emissions, recStart, recDurS, fs, snrDb, reflections, clicks, seed });
  return { fs, recordings, truth: { ...geom, emissions, latMs } };
}
