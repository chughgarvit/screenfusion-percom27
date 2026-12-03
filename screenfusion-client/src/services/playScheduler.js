import { on } from './socket';
import { toLocalTime } from './clockSync';
import { getPlayer, handleSync } from '../audio/audioSync';
import { getState, setState } from '../state/store';
import { createLatencyEstimator, startupLatencyMs } from '../sync/latencyComp';
import { logSync } from './syncLogger';

let timer = null;
let probe = null;
export const latency = createLatencyEstimator();

/** Compensation actually applied (0 when switched off for an experiment). */
const compMs = () => (getState().mode.latencyComp ? latency.compensationMs() : 0);

/**
 * After play(), sample currentTime every 10 ms until it has advanced by >= 50 ms,
 * then record this device's start-up latency (self-measurement, used when no acoustic
 * calibration exists, and logged for the evaluation).
 */
function measureStartup(p, tPlay, pos0) {
  clearInterval(probe);
  const t0 = Date.now();
  probe = setInterval(() => {
    try {
      const pos = p.currentTime;
      if (pos - pos0 >= 0.05) {
        clearInterval(probe);
        const ms = startupLatencyMs(tPlay, pos0, Date.now(), pos);
        latency.addSelfSample(ms);
        logSync({ t: Date.now(), pos: Math.round(pos * 1000), event: `startup_ms=${Math.round(ms)}` });
        setState({ latency: latency.snapshot() });
      } else if (Date.now() - t0 > 3000) clearInterval(probe);
    } catch { clearInterval(probe); }
  }, 10);
}

function startNow(p, position) {
  const tPlay = Date.now();
  p.play();
  measureStartup(p, tPlay, position);
}

function schedulePlay({ at, position, naive }) {
  clearTimeout(timer);
  const p = getPlayer();
  if (!p) return;
  try {
    if (naive) { // experiment baseline: start on receipt
      p.currentTime = position;
      startNow(p, position);
      return;
    }
    // call play() early by this device's start-up latency so that the first frame lands on `at`
    const fireAt = toLocalTime(at) - compMs();
    const delay = fireAt - Date.now();
    if (delay <= 0) {
      // Message arrived late: jump ahead by the lateness and start now
      const pos = position - delay / 1000;
      p.currentTime = pos;
      startNow(p, pos);
      return;
    }
    p.pause();
    p.currentTime = position; // pre-seek while waiting
    timer = setTimeout(() => { try { startNow(p, position); } catch {} }, delay);
  } catch {}
}

function schedulePause({ at, position }) {
  clearTimeout(timer);
  const p = getPlayer();
  if (!p) return;
  const delay = Math.max(0, toLocalTime(at) - Date.now());
  timer = setTimeout(() => {
    try { p.pause(); p.currentTime = position; } catch {}
  }, delay);
}

function seek({ position }) {
  try { const p = getPlayer(); if (p) p.currentTime = position; } catch {}
}

export function registerPlaybackHandlers() {
  const offs = [
    on('play', schedulePlay), on('pause', schedulePause), on('seek', seek), on('sync', handleSync),
    on('latency_comp', (m) => { latency.setAcoustic(m.ms); setState({ latency: latency.snapshot() }); }),
  ];
  return () => offs.forEach((f) => f());
}
