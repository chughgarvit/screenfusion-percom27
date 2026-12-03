import { serverNow } from '../services/clockSync';
import { DRIFT_NUDGE_MS, DRIFT_SEEK_MS } from '../utils/constants';

let player = null; // expo-video VideoPlayer
let rate = 1;

export const attachPlayer = (p) => { player = p; rate = 1; };
export const getPlayer = () => player;
export const getPositionSec = () => {
  try { return player?.currentTime ?? 0; } catch { return 0; }
};

/** In 'master' mode only the master plays sound (avoids echo between phones). */
export const shouldMute = (isMaster, mode = 'master') => mode === 'master' && !isMaster;

/** Called for every `sync` message: compare real position with expected and correct it. */
export function handleSync({ serverTime, position }) {
  try {
    if (!player || !player.playing) return;
    const expected = position + (serverNow() - serverTime) / 1000;
    const driftMs = (player.currentTime - expected) * 1000; // > 0 means this phone is ahead
    const abs = Math.abs(driftMs);
    if (abs > DRIFT_SEEK_MS) {
      player.currentTime = expected;
      if (rate !== 1) { rate = 1; player.playbackRate = 1; }
    } else if (abs > DRIFT_NUDGE_MS) {
      rate = driftMs > 0 ? 0.97 : 1.03;
      player.playbackRate = rate;
    } else if (rate !== 1) {
      rate = 1;
      player.playbackRate = 1;
    }
  } catch {}
}
