// Per-device start-up latency compensation (pure; unit-tested in node).
//
// A scheduled start only removes clock and network differences. Each device still needs
// its own time from player.play() to the first rendered frame/sample (tens to ~150 ms,
// different per model). If device i is known to start L_i ms late relative to the fastest
// device, it calls play() L_i ms earlier.
//
// Two sources of L_i:
//   acoustic : the server's calibration (relative latency of every device, measured by sound)
//   self     : the device times play() -> first advance of currentTime on every start.
// The acoustic value is relative to the other devices and is preferred. The self-measured
// value is an absolute estimate, used only when no acoustic value exists; it is converted to
// a relative value by subtracting a nominal floor.

export function createLatencyEstimator({ alpha = 0.3, floorMs = 40, maxMs = 400 } = {}) {
  let acoustic = null;
  let self = null; // EWMA of self-measured start-up latency
  return {
    setAcoustic(ms) { acoustic = Number.isFinite(ms) ? Math.max(0, Math.min(maxMs, ms)) : null; },
    addSelfSample(ms) {
      if (!Number.isFinite(ms) || ms < 0 || ms > maxMs) return;
      self = self == null ? ms : (1 - alpha) * self + alpha * ms;
    },
    /** How many ms earlier than the scheduled instant this device should call play(). */
    compensationMs() {
      if (acoustic != null) return acoustic;
      if (self != null) return Math.max(0, self - floorMs);
      return 0;
    },
    snapshot: () => ({ acoustic, self }),
  };
}

/**
 * Start-up latency from two samples taken after play():
 * at local time tNow the player reports position posNow (s); play() was called at tPlay
 * for start position pos0. Playback really began at tNow - (posNow - pos0) * 1000.
 */
export function startupLatencyMs(tPlay, pos0, tNow, posNow) {
  return tNow - (posNow - pos0) * 1000 - tPlay;
}
