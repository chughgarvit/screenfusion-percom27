// Pure logic (no React Native imports) so it can be unit tested with node.
// Snapshot: { loaded, position, buffered, duration, playing }  (all times in seconds)

/** Seconds of video buffered ahead of the playhead. */
export function bufferedAhead(s) {
  if (!s?.loaded) return 0;
  const buffered = s.buffered < 0 ? s.duration : s.buffered; // -1 = unknown, treat as fully buffered
  return Math.max(0, buffered - s.position);
}

/**
 * ready = enough buffered to start (or the whole file is buffered).
 * low   = playing and about to run dry; clears only after buffering recovers (hysteresis).
 */
export function createBufferTracker({ readySec = 3, lowSec = 0.8 } = {}) {
  let ready = false;
  let low = false;
  return {
    update(s) {
      const prevReady = ready;
      const prevLow = low;
      const ahead = bufferedAhead(s);
      const full = !!s?.loaded && s.duration > 0 && (s.buffered < 0 || s.buffered >= s.duration - 0.05);

      if (!s?.loaded) {
        ready = false;
        low = false;
      } else {
        if (ahead >= readySec || full) ready = true;
        if (ready && !full) {
          if (ahead < lowSec && s.playing) low = true;
          else if (ahead >= readySec) low = false;
        } else {
          low = false;
        }
      }
      return { ready, low, ahead, changed: ready !== prevReady || low !== prevLow };
    },
  };
}
