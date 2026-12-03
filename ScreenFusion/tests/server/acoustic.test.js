import test from 'node:test';
import assert from 'node:assert/strict';
import { makeChirp, detectArrivals, solveCalibration, analyzeRecordings, orderFromCoords, embed1D } from '../../server/src/acoustic/analyze.js';
import { encodeWav, decodeWav } from '../../server/src/acoustic/audioio.js';
import { simulateRecordings } from '../../tools/acousticRoomSim.js';

const base = { widthsM: [0.075, 0.072, 0.16, 0.075], gapsM: [0.01, 0.02, 0.005], latMs: [120, 45, 160, 80] };

test('estimator is exact without jitter and noise (4 devices)', () => {
  const sim = simulateRecordings({ n: 4, ...base, snrDb: 60, jitterMs: 0, reflections: 0, clicks: 0, seed: 1 });
  const tpl = makeChirp({ fs: sim.fs });
  const arr = sim.recordings.map((r) => detectArrivals(r, sim.fs, tpl, 4).map((a) => a.t));
  const res = solveCalibration(arr, { slotMs: 600 });
  const rel = base.latMs.map((l) => l - Math.min(...base.latMs));
  res.latencyMs.forEach((l, k) => assert.ok(Math.abs(l - rel[k]) < 0.3, `latency ${k}: ${l} vs ${rel[k]}`));
});

test('order is recovered with reverberation, noise and clicks (anchor = device 0 at left)', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const sim = simulateRecordings({ n: 4, ...base, rounds: 1, snrDb: 10, seed });
    const res = analyzeRecordings(sim.recordings, sim.fs, { n: 4, rounds: 1, slotMs: 600 });
    assert.deepEqual(orderFromCoords(['a', 'b', 'c', 'd'], res.coords, 'a'), ['a', 'b', 'c', 'd'], `seed ${seed}`);
  }
});

test('flip and anchor rules', () => {
  assert.deepEqual(orderFromCoords(['a', 'b', 'c'], [3, 2, 1], 'a'), ['a', 'b', 'c']);
  assert.deepEqual(orderFromCoords(['a', 'b', 'c'], [3, 2, 1], 'a', true), ['c', 'b', 'a']);
});

test('1-D embedding preserves collinear spacing', () => {
  const x = [0, 0.08, 0.25, 0.33];
  const D = x.map((a) => x.map((b) => Math.abs(a - b)));
  const c = embed1D(D);
  const s = Math.sign(c[3] - c[0]);
  x.forEach((xi, i) => assert.ok(Math.abs(s * (c[i] - c[0]) - xi) < 1e-6));
});

test('WAV round trip', () => {
  const a = makeChirp({ fs: 48000 });
  const b = decodeWav(encodeWav(a, 48000));
  assert.equal(b.fs, 48000);
  assert.ok(Math.max(...a.map((v, i) => Math.abs(v - b.samples[i]))) < 1e-4);
});
