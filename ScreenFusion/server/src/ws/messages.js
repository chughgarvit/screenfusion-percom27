export const MSG = Object.freeze({
  JOIN: 'join', WELCOME: 'welcome', REJECTED: 'rejected', DEVICES: 'devices',
  PING: 'ping', PONG: 'pong', SENSORS: 'sensors', SET_SLOT: 'set_slot',
  LAYOUT_REQUEST: 'layout_request', LAYOUT: 'layout',
  LOAD_VIDEO: 'load_video', LOAD: 'load',
  BUFFER: 'buffer', ALL_READY: 'all_ready', BUFFERING: 'buffering',
  PLAY: 'play', PAUSE: 'pause', SEEK: 'seek', SYNC: 'sync', ERROR: 'error',
  MODE: 'mode', SET_MODE: 'set_mode', SYNC_LOG: 'sync_log', LATENCY_COMP: 'latency_comp',
  ACOUSTIC_REQUEST: 'acoustic_request', ACOUSTIC_START: 'acoustic_start', ACOUSTIC_STATUS: 'acoustic_status', ACOUSTIC_FLIP: 'acoustic_flip',
});

export function parse(raw) {
  try {
    const m = JSON.parse(raw.toString());
    return m && typeof m.type === 'string' ? m : null;
  } catch {
    return null;
  }
}

export function send(ws, type, payload = {}) {
  if (ws.readyState === 1) ws.send(JSON.stringify({ type, ...payload }));
}
