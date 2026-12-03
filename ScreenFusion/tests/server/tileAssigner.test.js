import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidOrder, assignTiles } from '../../server/src/layout/tileAssigner.js';
import { orderBySlot } from '../../server/src/layout/ruleLayout.js';
import { bezelComp } from '../../server/src/layout/bezelComp.js';

const dev = (id, slot) => ({ id, name: id, slot, screen: { width: 100, height: 200 }, sensors: {} });

test('isValidOrder rejects duplicates and unknown ids', () => {
  const ds = [dev('a'), dev('b')];
  assert.equal(isValidOrder(['b', 'a'], ds), true);
  assert.equal(isValidOrder(['a', 'a'], ds), false);
  assert.equal(isValidOrder(['a', 'x'], ds), false);
  assert.equal(isValidOrder(null, ds), false);
});

test('orderBySlot follows left, middle, right', () => {
  const order = orderBySlot([dev('c', 'right'), dev('a', 'left'), dev('b', 'middle')]).map((d) => d.id);
  assert.deepEqual(order, ['a', 'b', 'c']);
});

test('bezelComp counts the bezel gap in the virtual width', () => {
  const l = bezelComp([dev('a'), dev('b')], 8);
  assert.deepEqual(l.tiles.map((t) => t.offsetX), [0, 108]);
  assert.equal(l.virtualWidth, 208);
});

test('manual slots skip the LLM and use rules', async () => {
  const l = await assignTiles([dev('a', 'left'), dev('b', 'right')]);
  assert.equal(l.source, 'rules');
});
