import { serverNow } from '../services/clockSync';
import { getState } from '../state/store';
import { decideDrift } from '../sync/driftPolicy';
import { logSync } from '../services/syncLogger';

let player = null; // expo-video VideoPlayer
let rate = 1;

export const attachPlayer = (p) => { player = p; rate = 1; };
export const getPlayer = () => player;
export const getPositionSec = () => {
  try { return player?.currentTime ?? 0; } catch { return 0; }
};

/** In 'master' mode only the master plays sound (avoids echo between phones). */
export const shouldMute = (isMaster, mode = 'master') => mode === 'master' && !isMaster;

function setRate(r) {
  if (Math.abs(r - rate) < 1e-4) return;
  rate = r;
  try { player.playbackRate = r; } catch {}
}

/** Called for every `sync` message: compare real position with expected and correct it. */
export function handleSync({ serverTime, position }) {
  try {
    if (!player || !player.playing) return;
    const now = serverNow();
    const expected = position + (now - serverTime) / 1000;
    const pos = player.currentTime;
    const driftMs = (pos - expected) * 1000; // > 0 means this phone is ahead
    const { mode, clock } = getState();
    const d = decideDrift(driftMs, mode.drift);
    if (d.action === 'seek') {
      player.currentTime = expected;
      setRate(1);
    } else if (d.action === 'rate') {
      setRate(d.rate);
    }
    logSync({ t: Math.round(now), pos: Math.round(pos * 1000), rate: +rate.toFixed(4), rtt: clock.rtt, off: Math.round(clock.offset), drift: Math.round(driftMs * 10) / 10, action: d.action });
  } catch {}
}
