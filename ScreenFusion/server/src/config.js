import 'dotenv/config';

const port = Number(process.env.PORT || 3000);

export const config = {
  port,
  maxDevices: Number(process.env.MAX_DEVICES || 3),
  publicUrl: process.env.PUBLIC_URL || `http://localhost:${port}`,
  playLeadMs: 1500,     // how far in the future "play" is scheduled
  driftCheckMs: 2000,   // how often sync messages are broadcast
  bezelDp: 8,           // assumed gap between screens, in dp
  llm: {
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || 'claude-sonnet-4-6',
    timeoutMs: 4000,
  },
};
