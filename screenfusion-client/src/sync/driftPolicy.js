// Pure drift-control policy (no React Native imports; unit-tested in node).
//
// 'threshold'    : the original rule. |d| < 30 ms nothing, 30-150 ms rate 0.97/1.03, > 150 ms seek.
//                  Every device may rest anywhere inside +-30 ms of the server, so two devices
//                  can stay up to ~60 ms apart indefinitely.
// 'proportional' : |d| > 150 ms seek; |d| > 5 ms set rate = 1 - d / T (T = sync period),
//                  clamped to +-3 %, which removes the error by the next sync message.
// 'off'          : no correction (experiments only).

export const DRIFT_DEFAULTS = Object.freeze({
  nudgeMs: 30,        // threshold mode dead band
  propDeadbandMs: 5,  // proportional mode dead band (just above ~4 ms position-read noise)
  seekMs: 150,
  maxRateDev: 0.03,
  periodMs: 2000,     // server sync period
});

/**
 * @param {number} driftMs  local position minus expected position (> 0: this device is ahead)
 * @param {'threshold'|'proportional'|'off'} mode
 * @returns {{action: 'none'|'rate'|'seek', rate: number}}
 */
export function decideDrift(driftMs, mode = 'proportional', p = DRIFT_DEFAULTS) {
  const abs = Math.abs(driftMs);
  if (mode === 'off' || !Number.isFinite(driftMs)) return { action: 'none', rate: 1 };
  if (abs > p.seekMs) return { action: 'seek', rate: 1 };
  if (mode === 'threshold') {
    if (abs > p.nudgeMs) return { action: 'rate', rate: driftMs > 0 ? 1 - p.maxRateDev : 1 + p.maxRateDev };
    return { action: 'rate', rate: 1 };
  }
  if (abs > p.propDeadbandMs) {
    const r = 1 - driftMs / p.periodMs;
    return { action: 'rate', rate: Math.min(1 + p.maxRateDev, Math.max(1 - p.maxRateDev, r)) };
  }
  return { action: 'rate', rate: 1 };
}
