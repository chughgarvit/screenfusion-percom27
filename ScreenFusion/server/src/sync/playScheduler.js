import { config } from '../config.js';
import { MSG } from '../ws/messages.js';
import { logServerEvent } from './syncLog.js';

export function currentPosition(state, now = Date.now()) {
  return state.playing ? state.startPos + Math.max(0, now - state.startAt) / 1000 : state.startPos;
}

/** Schedule play at a future server time so every phone starts on the same instant. */
export function play(hub, position) {
  const st = hub.state;
  const pos = position ?? st.startPos;
  // naive mode (experiments only): no scheduling, every phone starts when the message arrives
  const naive = hub.mode && !hub.mode.schedule;
  const at = Date.now() + (naive ? 0 : config.playLeadMs);
  st.playing = true;
  st.startAt = at;
  st.startPos = pos;
  hub.broadcast(MSG.PLAY, { at, position: pos, naive });
  logServerEvent('play', { at, position: pos });
}

export function pause(hub) {
  const st = hub.state;
  const at = Date.now() + 300;
  const pos = currentPosition(st, at);
  st.playing = false;
  st.startPos = pos;
  hub.broadcast(MSG.PAUSE, { at, position: pos });
  logServerEvent('pause', { at, position: pos });
}

export function seek(hub, position) {
  const st = hub.state;
  if (st.playing) return play(hub, position);
  st.startPos = position;
  hub.broadcast(MSG.SEEK, { position });
}
