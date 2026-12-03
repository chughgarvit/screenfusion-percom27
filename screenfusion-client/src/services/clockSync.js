import { send, on } from './socket';
import { getState, setState } from '../state/store';
import { RTT_GOOD_MS, PING_INTERVAL_MS, CLOCK_WINDOW } from '../utils/constants';

let samples = [];
let timer = null;
let off = null;
let counter = 0;

/** Server time = local time + offset. The lowest-RTT sample in the window is the most trustworthy. */
function onPong(m) {
  const rtt = Date.now() - m.tc;
  const offset = m.ts - (m.tc + rtt / 2);
  samples.push({ rtt, offset });
  if (samples.length > CLOCK_WINDOW) samples.shift();
  const best = samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
  setState({ clock: { offset: best.offset, rtt: best.rtt, good: best.rtt <= RTT_GOOD_MS } });
}

export function startClockSync() {
  stopClockSync();
  samples = [];
  off = on('pong', onPong);
  let sent = 0;
  const tick = () => {
    send('ping', { id: ++counter, tc: Date.now() });
    sent += 1;
    timer = setTimeout(tick, sent < 10 ? 100 : PING_INTERVAL_MS); // quick burst first
  };
  tick();
}

export function stopClockSync() {
  clearTimeout(timer);
  off?.();
}

export const serverNow = () => Date.now() + getState().clock.offset;
export const toLocalTime = (serverTime) => serverTime - getState().clock.offset;
