import { config } from '../config.js';
import { MSG } from '../ws/messages.js';
import { currentPosition } from './playScheduler.js';

/** Periodically tells every phone where playback should be, so they can correct drift. */
export function startDriftCorrector(hub) {
  const id = setInterval(() => {
    const st = hub.state;
    if (st.playing && Date.now() >= st.startAt) {
      hub.broadcast(MSG.SYNC, { serverTime: Date.now(), position: currentPosition(st) });
    }
  }, config.driftCheckMs);
  return () => clearInterval(id);
}
