// Orchestrates one acoustic calibration run ("Arrange by sound").
//  1. Server picks a future server time and tells every device when to start recording
//     and at which server times to play the calibration clip (device k in slot r*n+k).
//  2. Devices play the clip through the SAME player + scheduler used for video, record
//     with the microphone, and upload the recording.
//  3. Server finds the chirps, solves distances, order and start-up latencies, then
//     sends the layout and a per-device latency compensation.
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { log } from '../utils/logger.js';
import { MSG, send } from '../ws/messages.js';
import { bezelComp } from '../layout/bezelComp.js';
import { analyzeRecordings, orderFromCoords } from './analyze.js';
import { decodeAudioFile } from './audioio.js';

const runs = new Map();
let last = null; // last successful result, for the flip button

export function startCalibration(hub, { flip = false } = {}) {
  const devices = [...hub.devices.values()];
  const n = devices.length;
  if (n < 2) throw new Error('need at least 2 devices');
  const { leadMs, slotMs, rounds, tailMs } = config.acoustic;
  const runId = Date.now().toString(36);
  const recordAt = Date.now() + leadMs;
  const firstPlay = recordAt + 600;
  const recordMs = 600 + rounds * n * slotMs + tailMs;
  devices.forEach((d, k) => {
    const plays = Array.from({ length: rounds }, (_, r) => firstPlay + (r * n + k) * slotMs);
    send(d.ws, MSG.ACOUSTIC_START, { runId, recordAt, recordMs, plays, clipUrl: `${config.publicUrl}/calib/clip` });
  });
  const run = { runId, ids: devices.map((d) => d.id), anchorId: hub.master()?.id, flip, files: new Map(), done: false };
  run.timer = setTimeout(() => finish(hub, run, 'timeout'), leadMs + recordMs + config.acoustic.uploadTimeoutMs);
  runs.set(runId, run);
  hub.broadcast(MSG.ACOUSTIC_STATUS, { runId, stage: 'recording', n });
  log.info(`acoustic run ${runId}: ${n} devices, ${rounds} rounds`);
  return runId;
}

export function receiveRecording(hub, runId, deviceId, file) {
  const run = runs.get(runId);
  if (!run || run.done || !run.ids.includes(deviceId)) return false;
  run.files.set(deviceId, file);
  hub.broadcast(MSG.ACOUSTIC_STATUS, { runId, stage: 'uploaded', got: run.files.size, n: run.ids.length });
  if (run.files.size === run.ids.length) finish(hub, run, 'complete');
  return true;
}

/** Reverses the last acoustic order (distances cannot tell left from right). */
export function flipLast(hub) {
  if (!last) return null;
  return applyResult(hub, last.run, last.res, [...last.order].reverse());
}

async function finish(hub, run, why) {
  if (run.done) return;
  run.done = true;
  clearTimeout(run.timer);
  try {
    if (run.files.size < run.ids.length) throw new Error(`only ${run.files.size}/${run.ids.length} recordings arrived (${why})`);
    const fs_ = config.acoustic.fs;
    const recs = [];
    for (const id of run.ids) recs.push(await decodeAudioFile(run.files.get(id), fs_));
    // approximate physical widths from the reported screen width (1 dp ~ 1/160 inch)
    const widthsM = run.ids.map((id) => (hub.devices.get(id)?.screen?.width ?? 360) * 0.000159);
    const res = analyzeRecordings(recs, fs_, { n: run.ids.length, rounds: config.acoustic.rounds, slotMs: config.acoustic.slotMs, widthsM });
    const order = orderFromCoords(run.ids, res.coords, run.anchorId, run.flip);
    applyResult(hub, run, res, order);
  } catch (e) {
    log.warn('acoustic run failed:', e.message);
    hub.broadcast(MSG.ACOUSTIC_STATUS, { runId: run.runId, stage: 'failed', error: e.message });
  }
}

/** Exported for tests: turns an analysis result into slots, a layout and latency compensation. */
export function applyResult(hub, run, res, order) {
  last = { run, res, order };
  order.forEach((id, i) => { const d = hub.devices.get(id); if (d) d.slot = String(i + 1); });
  const ordered = order.map((id) => hub.devices.get(id)).filter(Boolean);
  hub.state.layout = { ...bezelComp(ordered, config.bezelDp), source: 'acoustic' };
  const latency = Object.fromEntries(run.ids.map((id, k) => [id, res.latencyMs[k]]));
  hub.state.latencyComp = latency;
  for (const d of hub.devices.values()) {
    if (latency[d.id] !== undefined) send(d.ws, MSG.LATENCY_COMP, { ms: latency[d.id], source: 'acoustic' });
  }
  const summary = {
    runId: run.runId, order, ids: run.ids,
    distancesCm: res.distances.map((r) => r.map((x) => Math.round(x * 1000) / 10)),
    latencyMs: res.latencyMs.map((x) => Math.round(x * 10) / 10),
    latSpreadMs: res.latSpreadMs?.map((x) => Math.round(x * 10) / 10),
    minSnrDb: res.minSnrDb, roundsUsed: res.roundsUsed,
  };
  hub.broadcast(MSG.ACOUSTIC_STATUS, { stage: 'done', ...summary });
  hub.broadcast(MSG.LAYOUT, { layout: hub.state.layout });
  hub.broadcastDevices();
  try {
    fs.mkdirSync(config.logDir, { recursive: true });
    fs.writeFileSync(path.join(config.logDir, `acoustic_${run.runId}.json`), JSON.stringify(summary, null, 2));
  } catch {}
  log.info('acoustic result:', JSON.stringify(summary));
  return summary;
}
