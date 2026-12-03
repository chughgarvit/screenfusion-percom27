import { config } from '../config.js';

/** Asks the LLM for a left-to-right order of device ids. Returns null when no key is set. */
export async function askOrder(devices) {
  if (!config.llm.apiKey) return null;

  const info = devices.map((d) => ({
    id: d.id, name: d.name, slot: d.slot, screenWidth: d.screen.width,
    tiltDeg: d.sensors?.tiltDeg ?? null, rssi: d.sensors?.rssi ?? null, battery: d.sensors?.battery ?? null,
  }));
  const prompt =
    'Phones are placed side by side to form one large video screen. Order them left to right. ' +
    'Respect any "slot" already set. Phones with similar tilt lie on the same surface. ' +
    'Reply with ONLY a JSON array of device ids.\n' + JSON.stringify(info);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config.llm.timeoutMs);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': config.llm.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: config.llm.model,
        max_tokens: 200,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
    const data = await res.json();
    const text = data.content?.[0]?.text ?? '';
    const match = text.match(/\[[\s\S]*\]/);
    return match ? JSON.parse(match[0]) : null;
  } finally {
    clearTimeout(timer);
  }
}
