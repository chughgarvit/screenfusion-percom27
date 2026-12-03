// Collects per-device synchronisation logs (sent by the phones in batches) into one CSV per
// server session. Analyse with tools/sync_offset.py: interpolate every device's position to
// common server times and compute the inter-tile offset Delta(t) = max_i,j |p_i - p_j|.
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const session = new Date().toISOString().replace(/[:.]/g, '-');
let file = null;
const COLS = ['device', 'mode', 'server_time_ms', 'position_ms', 'rate', 'rtt_ms', 'offset_ms', 'drift_ms', 'action', 'buffer_ahead_s', 'event'];

function ensure() {
  if (file) return file;
  fs.mkdirSync(config.logDir, { recursive: true });
  file = path.resolve(config.logDir, `sync_${session}.csv`);
  fs.writeFileSync(file, COLS.join(',') + '\n');
  return file;
}

export function appendSyncLog(deviceId, mode, rows) {
  if (!Array.isArray(rows) || !rows.length) return 0;
  const lines = rows.slice(0, 5000).map((r) => [
    deviceId, mode, r.t, r.pos, r.rate, r.rtt, r.off, r.drift, r.action ?? '', r.ahead ?? '', r.event ?? '',
  ].map((v) => (v === undefined || v === null ? '' : String(v).replace(/,/g, ';'))).join(','));
  fs.appendFileSync(ensure(), lines.join('\n') + '\n');
  return lines.length;
}

/** Server-side events (play/pause/seek with their scheduled times). */
export function logServerEvent(event, payload) {
  appendSyncLog('server', '', [{ t: Date.now(), pos: payload.position != null ? Math.round(payload.position * 1000) : '', event: `${event}@${payload.at ?? ''}` }]);
}

export const syncLogFile = () => file;
