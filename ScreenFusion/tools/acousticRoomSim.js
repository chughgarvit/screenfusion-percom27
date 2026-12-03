// Synthetic recordings for testing the acoustic calibration (SIMULATION, not phone data).
// Phones lie in a row on a table. Each phone has a speaker and a microphone at its
// bottom edge at slightly different horizontal positions. Device k plays the chirp
// at its scheduled slot plus its own media start-up latency; every device records.
// Modelled: direct path (1/r), early reflections, additive noise, impulsive clicks,
// microphone clipping, recording start offset and sample-clock skew.

import { makeChirp, SPEED_OF_SOUND } from '../server/src/acoustic/analyze.js';

export function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * @param {object} o
 *  n           number of devices
 *  widthsM     physical widths of the devices (m)
 *  gapsM       gaps between neighbouring devices (m), length n-1
 *  latMs       true media start-up latency of each device (ms)
 *  slotMs      spacing of scheduled chirps
 *  snrDb       chirp-to-noise ratio for the farthest device pair
 *  seed
 */
export function simulateRecordings(o) {
  const { n, widthsM, gapsM, latMs, slotMs = 600, snrDb = 20, seed = 1, fs = 48000, reflections = 6, jitterMs = 3, clicks = 2 } = o;
  const rnd = mulberry32(seed);
  const U = (a, b) => a + (b - a) * rnd();
  const N = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const chirp = makeChirp({ fs });

  // device centres along x
  const cx = []; let x = 0;
  for (let i = 0; i < n; i++) { x += widthsM[i] / 2; cx.push(x); x += widthsM[i] / 2 + (gapsM[i] ?? 0); }
  const spk = cx.map((c, i) => c + U(-0.25, 0.25) * widthsM[i]);
  const mic = cx.map((c, i) => c + U(-0.25, 0.25) * widthsM[i]);
  const dist = (a, b) => Math.max(0.01, Math.abs(a - b));

  const lead = 0.4; // s of recording before the first slot
  const emit = latMs.map((l, k) => lead + (k * slotMs + l + jitterMs * N()) / 1000);
  const durS = lead + (n * slotMs + 400) / 1000;

  const recs = [];
  for (let j = 0; j < n; j++) {
    const skew = U(-50, 50) * 1e-6;          // recorder sample clock error
    const recStart = U(0, 0.05);              // recording starts a bit late
    const len = Math.round(durS * fs);
    const y = new Float32Array(len);
    const add = (tSec, gain) => {
      const pos = (tSec - recStart) * fs * (1 + skew);
      const i0 = Math.floor(pos), frac = pos - i0;
      for (let s = 0; s < chirp.length; s++) {
        const v = chirp[s] * gain;
        const a = i0 + s; if (a >= 0 && a < len) y[a] += v * (1 - frac);
        if (a + 1 >= 0 && a + 1 < len) y[a + 1] += v * frac;
      }
    };
    let farGain = Infinity;
    for (let k = 0; k < n; k++) {
      const d = dist(spk[k], mic[j]);
      const g = 0.05 / d;                     // 1/r, normalised at 5 cm
      farGain = Math.min(farGain, g);
      add(emit[k] + d / SPEED_OF_SOUND, g);
      for (let r = 0; r < reflections; r++) {
        add(emit[k] + d / SPEED_OF_SOUND + U(0.0015, 0.015), g * U(0.15, 0.6));
      }
    }
    // noise relative to the weakest direct path (chirp RMS ~ 0.35)
    const sigma = (0.35 * farGain) / 10 ** (snrDb / 20);
    for (let i = 0; i < len; i++) y[i] += sigma * N();
    for (let c = 0; c < clicks; c++) { const i = Math.floor(U(0, len - 50)); for (let s = 0; s < 40; s++) y[i + s] += farGain * 3 * Math.exp(-s / 6) * N(); }
    for (let i = 0; i < len; i++) y[i] = Math.max(-1, Math.min(1, y[i]));   // clipping
    recs.push(y);
  }
  return { fs, recordings: recs, truth: { cx, spk, mic, emit, latMs } };
}
