import { on } from './socket';
import { toLocalTime } from './clockSync';
import { getPlayer, handleSync } from '../audio/audioSync';

let timer = null;

function schedulePlay({ at, position }) {
  clearTimeout(timer);
  const p = getPlayer();
  if (!p) return;
  try {
    const delay = toLocalTime(at) - Date.now();
    if (delay <= 0) {
      // Message arrived late: jump ahead by the lateness and start now
      p.currentTime = position - delay / 1000;
      p.play();
      return;
    }
    p.pause();
    p.currentTime = position; // pre-seek while waiting
    timer = setTimeout(() => { try { p.play(); } catch {} }, Math.max(0, toLocalTime(at) - Date.now()));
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
  const offs = [on('play', schedulePlay), on('pause', schedulePause), on('seek', seek), on('sync', handleSync)];
  return () => offs.forEach((f) => f());
}
