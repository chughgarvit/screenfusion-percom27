import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePing } from '../../server/src/sync/clockSync.js';

test('pong echoes the client time and adds the server time', () => {
  assert.deepEqual(handlePing({ id: 1, tc: 100 }, 5000), { id: 1, tc: 100, ts: 5000 });
});
