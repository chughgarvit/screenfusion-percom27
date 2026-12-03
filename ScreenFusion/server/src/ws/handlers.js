import { hub } from './hub.js';
import { MSG, send } from './messages.js';
import { handlePing } from '../sync/clockSync.js';
import { assignTiles } from '../layout/tileAssigner.js';
import { SLOT_ORDER } from '../layout/ruleLayout.js';
import * as scheduler from '../sync/playScheduler.js';
import { appendSyncLog } from '../sync/syncLog.js';
import { startCalibration, flipLast } from '../acoustic/session.js';

/** Validates and applies a mode change, then tells every device. */
export function setMode(patch = {}) {
  const m = hub.mode;
  if (['proportional', 'threshold', 'off'].includes(patch.drift)) m.drift = patch.drift;
  if (typeof patch.schedule === 'boolean') m.schedule = patch.schedule;
  if (typeof patch.latencyComp === 'boolean') m.latencyComp = patch.latencyComp;
  hub.broadcast(MSG.MODE, { mode: m });
  return m;
}

function onBufferChange() {
  const st = hub.state;
  if (st.playing && hub.anyLow()) {
    scheduler.pause(hub);
    st.waiting = true;
    hub.broadcast(MSG.BUFFERING);
    return;
  }
  if (hub.allReady()) {
    if (st.waiting) {
      st.waiting = false;
      scheduler.play(hub);
    } else if (!st.playing) {
      hub.broadcast(MSG.ALL_READY);
    }
  }
}

export async function handleMessage(device, msg) {
  const master = hub.isMaster(device.id);
  const st = hub.state;

  switch (msg.type) {
    case MSG.PING:
      send(device.ws, MSG.PONG, handlePing(msg));
      break;

    case MSG.SENSORS:
      device.sensors = msg.data || {};
      break;

    case MSG.SET_SLOT:
      if (!SLOT_ORDER.includes(msg.slot)) break;
      for (const d of hub.devices.values()) if (d !== device && d.slot === msg.slot) d.slot = null;
      device.slot = msg.slot;
      hub.broadcastDevices();
      break;

    case MSG.LAYOUT_REQUEST: {
      if (!master) break;
      st.layout = await assignTiles(hub.list());
      hub.broadcast(MSG.LAYOUT, { layout: st.layout });
      break;
    }

    case MSG.LOAD_VIDEO:
      if (!master || !msg.url) break;
      st.source = { url: msg.url };
      st.playing = false;
      st.waiting = false;
      st.startPos = 0;
      for (const d of hub.devices.values()) d.buffer = { ready: false, low: false };
      hub.broadcast(MSG.LOAD, { source: st.source });
      break;

    case MSG.BUFFER:
      device.buffer = { ready: !!msg.ready, low: !!msg.low };
      onBufferChange();
      break;

    case MSG.PLAY:
      if (master) scheduler.play(hub);
      break;

    case MSG.PAUSE:
      if (master) scheduler.pause(hub);
      break;

    case MSG.SEEK:
      if (master && Number.isFinite(msg.position)) scheduler.seek(hub, msg.position);
      break;

    case MSG.SET_MODE:
      if (master) setMode(msg.mode);
      break;

    case MSG.SYNC_LOG:
      appendSyncLog(device.id, modeName(hub.mode), msg.rows);
      break;

    case MSG.ACOUSTIC_FLIP:
      if (master) flipLast(hub);
      break;

    case MSG.ACOUSTIC_REQUEST:
      if (master) {
        try { startCalibration(hub, { flip: !!msg.flip }); } catch (e) { send(device.ws, MSG.ACOUSTIC_STATUS, { stage: 'failed', error: e.message }); }
      }
      break;
  }
}

/** Short label of the current mode, written into every sync-log row. */
export const modeName = (m) => (!m.schedule ? 'naive' : m.drift === 'off' ? 'scheduled' : `${m.drift}${m.latencyComp ? '+comp' : ''}`);
