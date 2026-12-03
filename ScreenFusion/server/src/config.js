import 'dotenv/config';

const port = Number(process.env.PORT || 3000);

export const config = {
  port,
  maxDevices: Number(process.env.MAX_DEVICES || 3),
  publicUrl: process.env.PUBLIC_URL || `http://localhost:${port}`,
  playLeadMs: 1500,     // how far in the future "play" is scheduled
  driftCheckMs: 2000,   // how often sync messages are broadcast
  bezelDp: 8,           // assumed gap between screens, in dp
  mediaDir: process.env.MEDIA_DIR || 'media',
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  logDir: process.env.LOG_DIR || 'logs',
  // Default synchronisation mode; can be changed live (master UI or GET /api/mode) for experiments.
  //   drift: 'proportional' | 'threshold' (original 30/150 ms rule) | 'off'
  //   schedule: false = naive "play on receipt";  latencyComp: apply per-device start-up compensation
  mode: {
    drift: process.env.DRIFT_MODE || 'proportional',
    schedule: process.env.SCHEDULE !== 'false',
    latencyComp: process.env.LATENCY_COMP !== 'false',
  },
  acoustic: {
    fs: 48000,
    leadMs: 2500,         // time for every device to prepare recorder + clip
    slotMs: 600,          // spacing between chirps
    rounds: 3,            // each device chirps this many times; results are averaged
    tailMs: 600,
    uploadTimeoutMs: 20000,
  },
  llm: {
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || 'claude-sonnet-4-6',
    timeoutMs: 4000,
  },
};
