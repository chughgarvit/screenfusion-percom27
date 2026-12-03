// Fires `fn` at a precise local time.
// JS timers are coarse: on Android, React Native drives setTimeout from frame callbacks
// (~16 ms steps), and Node on Windows has a ~15.6 ms timer tick. A scheduled start that is
// only as good as the timer would add up to 16 ms of random skew per device. So we sleep with
// setTimeout until `guardMs` before the target, then poll with setImmediate (non-blocking)
// until the target time. Returns a cancel function.
export function runAt(targetMs, fn, { now = () => Date.now(), guardMs = 25 } = {}) {
  let cancelled = false;
  let t = null;
  const spin = () => {
    if (cancelled) return;
    if (now() >= targetMs) { fn(); return; }
    (typeof setImmediate === 'function' ? setImmediate : (f) => setTimeout(f, 0))(spin);
  };
  const coarse = targetMs - now() - guardMs;
  if (coarse > 0) t = setTimeout(spin, coarse); else spin();
  return () => { cancelled = true; clearTimeout(t); };
}
