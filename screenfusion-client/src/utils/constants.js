// Change this to your PC's LAN IP
export const DEFAULT_SERVER_URL = 'http://172.31.100.99:3000';

export const RTT_GOOD_MS = 20;       // RTT at or below this = reliable clock sample
export const PING_INTERVAL_MS = 1000;
export const CLOCK_WINDOW = 20;      // samples kept; lowest-RTT one is used
// Drift-control thresholds live in src/sync/driftPolicy.js; the mode is chosen by the server.
export const AUDIO_MODE = 'all';  // 'master' = only master plays sound, 'all' = every phone

export const SLOTS = ['1', '2', '3', '4'];
