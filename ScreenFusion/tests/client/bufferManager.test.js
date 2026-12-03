import test from 'node:test';
import assert from 'node:assert/strict';
import { bufferedAhead, createBufferTracker } from '../../../screenfusion-client/src/services/bufferManager.js';

// Snapshot shape used by the current app (expo-video): seconds, buffered = -1 when unknown.
// (Updated from the old expo-av status shape, which no longer matches bufferManager.js.)
const st = (pos, buffered, playing = false) => ({ loaded: true, position: pos, buffered, duration: 60, playing });

test('bufferedAhead is buffered minus position, in seconds', () => {
  assert.equal(bufferedAhead(st(1, 5)), 4);
  assert.equal(bufferedAhead({ loaded: false }), 0);
});

test('tracker becomes ready, goes low while playing, recovers with hysteresis', () => {
  const t = createBufferTracker();
  assert.equal(t.update(st(0, 4)).ready, true);
  assert.equal(t.update(st(10, 10.5, true)).low, true);
  assert.equal(t.update(st(10, 12, true)).low, true);   // 2 s ahead: still below readySec
  assert.equal(t.update(st(10, 14, true)).low, false);  // 4 s ahead: recovered
});
