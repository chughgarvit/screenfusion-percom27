// Change this to your PC's LAN IP
export const DEFAULT_SERVER_URL = 'http://192.168.1.10:3000';

export const RTT_GOOD_MS = 20;       // RTT at or below this = reliable clock sample
export const PING_INTERVAL_MS = 1000;
export const CLOCK_WINDOW = 20;      // samples kept; lowest-RTT one is used
export const DRIFT_NUDGE_MS = 30;    // above: change playback rate slightly
export const DRIFT_SEEK_MS = 150;    // above: seek
export const AUDIO_MODE = 'master';  // 'master' = only master plays sound, 'all' = every phone

export const SLOTS = ['left', 'middle', 'right'];
