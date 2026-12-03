import test from 'node:test';
import assert from 'node:assert/strict';
import { decideDrift } from '../../../screenfusion-client/src/sync/driftPolicy.js';
import { createLatencyEstimator, startupLatencyMs } from '../../../screenfusion-client/src/sync/latencyComp.js';

test('threshold mode reproduces the original 30/150 ms rule', () => {
  assert.deepEqual(decideDrift(20, 'threshold'), { action: 'rate', rate: 1 });
  assert.deepEqual(decideDrift(40, 'threshold'), { action: 'rate', rate: 0.97 });
  assert.deepEqual(decideDrift(-40, 'threshold'), { action: 'rate', rate: 1.03 });
  assert.equal(decideDrift(200, 'threshold').action, 'seek');
});

test('proportional mode removes the error over one sync period', () => {
  assert.equal(decideDrift(5, 'proportional').rate, 1);
  assert.ok(Math.abs(decideDrift(20, 'proportional').rate - 0.99) < 1e-9);  // 20 ms over 2 s
  assert.equal(decideDrift(100, 'proportional').rate, 0.97);                // clamped
  assert.equal(decideDrift(-160, 'proportional').action, 'seek');
});

test('off mode never corrects', () => {
  assert.deepEqual(decideDrift(500, 'off'), { action: 'none', rate: 1 });
});

test('latency estimator prefers the acoustic value', () => {
  const e = createLatencyEstimator();
  assert.equal(e.compensationMs(), 0);
  e.addSelfSample(140); assert.equal(e.compensationMs(), 100);   // 140 - 40 ms floor
  e.setAcoustic(35); assert.equal(e.compensationMs(), 35);
  e.addSelfSample(-5); e.addSelfSample(5000);                    // outliers ignored
  assert.equal(e.snapshot().self, 140);
});

test('start-up latency from a position sample', () => {
  // play() at t=1000 ms from 10 s; at t=1300 ms the player is at 10.2 s -> started at 1100 ms
  assert.equal(Math.round(startupLatencyMs(1000, 10, 1300, 10.2)), 100);
});
