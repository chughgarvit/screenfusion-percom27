import test from 'node:test';
import assert from 'node:assert/strict';
import { bufferedAhead, createBufferTracker } from '../../client/src/services/bufferManager.js';

const st = (pos, playable, playing = false) => ({
  isLoaded: true, positionMillis: pos, playableDurationMillis: playable, durationMillis: 60000, isPlaying: playing,
});

test('bufferedAhead is playable minus position, in seconds', () => {
  assert.equal(bufferedAhead(st(1000, 5000)), 4);
  assert.equal(bufferedAhead({ isLoaded: false }), 0);
});

test('tracker becomes ready, goes low while playing, recovers with hysteresis', () => {
  const t = createBufferTracker();
  assert.equal(t.update(st(0, 4000)).ready, true);
  assert.equal(t.update(st(10000, 10500, true)).low, true);
  assert.equal(t.update(st(10000, 12000)).low, true);   // 2 s ahead: still below readySec
  assert.equal(t.update(st(10000, 14000)).low, false);  // 4 s ahead: recovered
});
