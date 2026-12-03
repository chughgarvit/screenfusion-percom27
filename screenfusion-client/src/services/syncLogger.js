// Buffers per-device sync records and sends them to the server every 5 s.
// The server writes them to logs/sync_<session>.csv for the offline Delta(t) analysis.
import { send } from './socket';

let rows = [];
let timer = null;

export function logSync(row) {
  rows.push(row);
  if (rows.length > 2000) rows.shift();
  if (!timer) timer = setInterval(flushSyncLog, 5000);
}

export function flushSyncLog() {
  if (!rows.length) return;
  send('sync_log', { rows });
  rows = [];
}
