// End-to-end emulation: the REAL ScreenFusion server process + N headless clients over real
// WebSockets/HTTP on this PC. Clients use the app's own drift and latency modules; only the
// phone hardware is emulated (clock offset/skew, Wi-Fi delay, media clock skew, player start-up
// latency, seek/rate latency, microphone recordings from the room simulator).
// Ground-truth playback positions are known, so the inter-tile offset is measured exactly.
// This is an EMULATION, not a phone measurement.
//
// usage: node tools/headless_e2e.mjs [--n 4] [--seconds 60] [--seed 1] [--port 3990]
//          [--modes threshold,proportional,proportional+comp] [--out results/e2e]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from '../server/node_modules/ws/wrapper.mjs';
import { decideDrift } from '../../screenfusion-client/src/sync/driftPolicy.js';
import { createLatencyEstimator } from '../../screenfusion-client/src/sync/latencyComp.js';
import { runAt } from '../../screenfusion-client/src/sync/preciseTimer.js';
import { renderRecordings, rowGeometry, mulberry32 } from './acousticRoomSim.js';
import { encodeWav } from '../server/src/acoustic/audioio.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const N_DEV = +arg('n', 4), SECONDS = +arg('seconds', 60), SEED = +arg('seed', 1), PORT = +arg('port', 3990);
const MODES = arg('modes', 'naive,scheduled,threshold,proportional,proportional+comp').split(',');
const OUT = path.resolve(arg('out', path.join(HERE, '..', 'results', 'e2e')));
fs.mkdirSync(OUT, { recursive: true });

const rnd = mulberry32(SEED * 9973 + N_DEV);
const U = (a, b) => a + (b - a) * rnd();
const Nrm = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = () => performance.timeOrigin + performance.now(); // "true" time (ms)

// ---------- emulated hardware parameters (assumptions, same as the simulator) ----------
const P = { netMedianMs: 3, netSigma: 0.5, spikeProb: 0.05, spikeMs: [20, 120], startLatMs: [40, 160], startJitMs: 10,
  seekLatMs: [60, 220], rateLatMs: [0, 60], readNoiseMs: 4, mediaSkewPpm: 150, clockSkewPpm: 50, clockOffMs: 5000 };
const oneWay = () => P.netMedianMs * Math.exp(P.netSigma * Nrm()) + (rnd() < P.spikeProb ? U(...P.spikeMs) : 0);

// ---------- server ----------
const env = { ...process.env, PORT: String(PORT), MAX_DEVICES: String(N_DEV), PUBLIC_URL: `http://127.0.0.1:${PORT}`,
  LOG_DIR: path.join(OUT, 'logs'), MEDIA_DIR: path.join(OUT, 'media'), UPLOAD_DIR: path.join(OUT, 'uploads') };
const server = spawn(process.execPath, ['src/index.js'], { cwd: path.join(HERE, '..', 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
const serverLog = fs.createWriteStream(path.join(OUT, `server_n${N_DEV}_s${SEED}.log`));
server.stdout.pipe(serverLog); server.stderr.pipe(serverLog);
const BASE = `http://127.0.0.1:${PORT}`;

// ---------- one emulated phone ----------
class Device {
  constructor(i) {
    this.i = i; this.id = `dev${i}`;
    this.off = U(-P.clockOffMs, P.clockOffMs); this.skew = U(-P.clockSkewPpm, P.clockSkewPpm) * 1e-6; this.t0 = T();
    this.mediaSkew = U(-P.mediaSkewPpm, P.mediaSkewPpm) * 1e-6;
    this.startLat = U(...P.startLatMs); this.seekLat = U(...P.seekLatMs); this.rateLat = U(...P.rateLatMs);
    this.widthM = [0.072, 0.075, 0.078, 0.16][Math.floor(rnd() * 4)];
    this.samples = []; this.est = 0; this.rtt = null; this.handlers = {};
    this.lat = createLatencyEstimator();
    // player state (true time)
    this.pl = { playing: false, aT: 0, aPos: 0, rate: 1 };
    this.inQ = 0; this.outQ = 0; this.timer = null; this.syncRows = [];
    this.mode = { drift: 'proportional', schedule: true, latencyComp: true };
  }
  local(t = T()) { return t + this.off + this.skew * (t - this.t0); }
  trueOfLocal(lt) { return (lt - this.off + this.skew * this.t0) / (1 + this.skew); }
  serverNow() { return this.local() + this.est; }
  toLocal(st) { return st - this.est; }
  // ground-truth position (s)
  pos(t = T()) { const p = this.pl; return !p.playing || t < p.aT ? p.aPos : p.aPos + ((t - p.aT) / 1000) * p.rate * (1 + this.mediaSkew); }
  reanchor(t, patch) {            // apply a rate change at true time t without moving the playhead
    const p = this.pl;
    if (p.playing && t >= p.aT) this.pl = { ...p, aT: t, aPos: this.pos(t), ...patch };
    else this.pl = { ...p, ...patch };
  }
  startLatency() { return Math.max(5, this.startLat + P.startJitMs * Nrm()); }
  startPlayer(fromPos) {           // play() called now; frames start after this device's start-up latency
    const t = T(); const lat = this.startLatency();
    this.pl = { playing: true, aT: t + lat, aPos: fromPos, rate: 1 };
    this.lat.addSelfSample(lat + 2 * Nrm()); // the app's play() -> first-advance probe (10 ms polling)
    return t + lat;
  }
  connect() {
    return new Promise((res) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
      this.ws.on('open', () => { this.send('join', { deviceId: this.id, name: this.id, screen: { width: Math.round(this.widthM / 0.000159), height: 780 } }); });
      this.ws.on('message', (raw) => {      // TCP keeps order: delivery times are monotone
        const m = JSON.parse(raw.toString()); const at = Math.max(this.inQ, T() + oneWay()); this.inQ = at;
        setTimeout(() => { this.onMsg(m); if (m.type === 'welcome') res(); }, at - T());
      });
    });
  }
  send(type, payload = {}) {
    const at = Math.max(this.outQ, T() + oneWay()); this.outQ = at;
    setTimeout(() => this.ws.readyState === 1 && this.ws.send(JSON.stringify({ type, ...payload })), at - T());
  }
  on(type, fn) { (this.handlers[type] ??= []).push(fn); }
  onMsg(m) {
    switch (m.type) {
      case 'welcome': if (m.mode) this.mode = m.mode; this.startClock(); break;
      case 'mode': this.mode = m.mode; break;
      case 'pong': {
        const rtt = this.local() - m.tc; const off = m.ts - (m.tc + rtt / 2);
        this.samples.push({ rtt, off }); if (this.samples.length > 20) this.samples.shift();
        const b = this.samples.reduce((a, x) => (x.rtt < a.rtt ? x : a)); this.est = b.off; this.rtt = b.rtt; break;
      }
      case 'load': this.send('buffer', { ready: true, low: false }); break;
      case 'latency_comp': this.lat.setAcoustic(m.ms); break;
      case 'play': this.onPlay(m); break;
      case 'pause': { this.timer?.(); const d = Math.max(0, this.toLocal(m.at) - this.local());
        this.timer = runAt(T() + d, () => { this.pl = { playing: false, aT: T(), aPos: m.position, rate: 1 }; }, { now: T }); break; }
      case 'sync': this.onSync(m); break;
      case 'acoustic_start': this.onAcoustic(m); break;
    }
    (this.handlers[m.type] || []).forEach((f) => f(m));
  }
  startClock() {
    let sent = 0;
    const tick = () => { this.send('ping', { id: sent, tc: this.local() }); sent++; this.pingTimer = setTimeout(tick, sent < 10 ? 100 : 1000); };
    tick();
  }
  comp() { return this.mode.latencyComp ? this.lat.compensationMs() : 0; }
  onPlay({ at, position, naive }) {
    this.timer?.();
    if (naive) { this.startPlayer(position); return; }
    const fire = this.toLocal(at) - this.comp(); const delay = fire - this.local();
    if (delay <= 0) { this.startPlayer(position - delay / 1000); return; }
    this.pl = { playing: false, aT: T(), aPos: position, rate: 1 };
    this.timer = runAt(T() + delay / (1 + this.skew), () => this.startPlayer(position), { now: T });
  }
  onSync({ serverTime, position }) {
    const t = T(); const p = this.pl;
    if (!p.playing || t < p.aT) return;
    const expected = position + (this.serverNow() - serverTime) / 1000;
    const read = this.pos(t) + (P.readNoiseMs * Nrm()) / 1000;
    const drift = (read - expected) * 1000;
    const d = decideDrift(drift, this.mode.drift);
    if (d.action === 'seek') { this.pl = { playing: true, aT: t + this.seekLat * U(0.7, 1.3), aPos: expected, rate: 1 }; }
    else if (d.action === 'rate' && Math.abs(d.rate - p.rate) > 1e-4) {
      setTimeout(() => this.reanchor(T(), { rate: d.rate }), this.rateLat);
    }
    this.syncRows.push({ t: Math.round(this.serverNow()), pos: Math.round(read * 1000), rate: d.rate, rtt: this.rtt, off: Math.round(this.est), drift: Math.round(drift * 10) / 10, action: d.action });
    if (this.syncRows.length >= 3) { this.send('sync_log', { rows: this.syncRows }); this.syncRows = []; }
  }
  onAcoustic(m) {     // plays the clip at the scheduled server times (no compensation) and "records"
    const recStartTrue = this.trueOfLocal(this.toLocal(m.recordAt)) + U(0, 30); // recorder start delay
    const emissions = [];
    for (const ps of m.plays) {
      const delay = this.toLocal(ps) - this.local();
      // play() on the calibration clip: the chirp leaves the speaker start-up latency + 100 ms later
      runAt(T() + Math.max(0, delay / (1 + this.skew)), () => emissions.push(T() + this.startLatency() + 100), { now: T });
    }
    setTimeout(() => this.handlers.recorded?.forEach((f) => f({ runId: m.runId, recStartTrue, emissions, recordMs: m.recordMs })),
      Math.max(0, this.toLocal(m.recordAt + m.recordMs) - this.local()) + 50);
  }
}

// ---------- scenario ----------
async function waitHealth() { for (let i = 0; i < 100; i++) { try { const r = await fetch(BASE + '/health'); if (r.ok) return; } catch {} await sleep(100); } throw new Error('server did not start'); }

async function acousticRun(devs, physOrder, gapsM) {
  const geomRnd = mulberry32(SEED * 31 + 7);
  const geomRow = rowGeometry(physOrder.map((d) => d.widthM), gapsM, geomRnd);
  // map back to device index
  const spk = [], mic = [];
  physOrder.forEach((d, k) => { spk[d.i] = geomRow.spk[k]; mic[d.i] = geomRow.mic[k]; });
  const got = [];
  const done = new Promise((res) => devs.forEach((d) => d.on('recorded', (r) => { got[d.i] = r; if (got.filter(Boolean).length === devs.length) res(); })));
  const result = new Promise((res) => devs[0].on('acoustic_status', (m) => (m.stage === 'done' || m.stage === 'failed') && res(m)));
  devs[0].send('acoustic_request');
  await done;
  const t0 = Math.min(...got.map((g) => g.recStartTrue));
  const recDurS = Math.max(...got.map((g) => g.recordMs)) / 1000 + 0.2;
  const recs = renderRecordings({ geom: { spk, mic }, emissions: got.map((g) => g.emissions.map((e) => (e - t0) / 1000)),
    recStart: got.map((g) => (g.recStartTrue - t0) / 1000), recDurS, snrDb: 15, seed: SEED });
  await Promise.all(devs.map(async (d) => {
    const form = new FormData();
    form.append('audio', new Blob([encodeWav(recs[d.i], 48000)], { type: 'audio/wav' }), 'rec.wav');
    await fetch(`${BASE}/acoustic/${got[d.i].runId}/${d.id}`, { method: 'POST', body: form });
  }));
  return result;
}

async function measure(devs, ms) {
  const rows = [];
  const tEnd = T() + ms;
  while (T() < tEnd) {
    const t = T();
    const allPlaying = devs.every((d) => d.pl.playing && t >= d.pl.aT);
    const ps = devs.map((d) => d.pos(t) * 1000);
    rows.push({ t, allPlaying, delta: Math.max(...ps) - Math.min(...ps), ps });
    await sleep(50);
  }
  return rows;
}

const pct = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };

async function main() {
  await waitHealth();
  const devs = Array.from({ length: N_DEV }, (_, i) => new Device(i));
  for (const d of devs) await d.connect();           // dev0 joins first -> master
  await sleep(2500);                                  // clock sync burst + a few pings
  // physical row: master at the left end, the others shuffled
  const rest = devs.slice(1).sort(() => rnd() - 0.5);
  const physOrder = [devs[0], ...rest];
  const gapsM = physOrder.slice(1).map(() => U(0.002, 0.03));
  const ac = await acousticRun(devs, physOrder, gapsM);
  const trueOrder = physOrder.map((d) => d.id);
  const acoustic = { ok: ac.stage === 'done', orderCorrect: JSON.stringify(ac.order) === JSON.stringify(trueOrder), order: ac.order, trueOrder,
    estLatencyMs: ac.latencyMs, trueRelLatencyMs: devs.map((d) => d.startLat - Math.min(...devs.map((x) => x.startLat))), minSnrDb: ac.minSnrDb, error: ac.error };
  console.log('acoustic:', JSON.stringify(acoustic));

  devs[0].send('load_video', { url: 'http://127.0.0.1/none.mp4' });
  await sleep(500);
  const results = [];
  for (const m of MODES) {
    const q = m === 'naive' ? 'schedule=false&drift=off&latencyComp=false'
      : m === 'scheduled' ? 'schedule=true&drift=off&latencyComp=false'
      : `schedule=true&drift=${m.split('+')[0]}&latencyComp=${m.includes('+comp')}`;
    await fetch(`${BASE}/api/mode?${q}`);
    await sleep(300);
    devs[0].send('play');
    const rows = await measure(devs, SECONDS * 1000 + 2500);
    devs[0].send('pause');
    await sleep(1200);
    const first = rows.find((r) => r.allPlaying);
    const startWin = rows.filter((r) => r.allPlaying && r.t < first.t + 1500).map((r) => r.delta);
    const steady = rows.filter((r) => r.allPlaying && r.t >= first.t + 10000).map((r) => r.delta);
    const res = { mode: m, n: N_DEV, seed: SEED, startSkewMs: pct(startWin, 0.5), steadyMedianMs: pct(steady, 0.5), steadyP95Ms: pct(steady, 0.95),
      pctUnder20: steady.filter((x) => x < 20).length / steady.length * 100 };
    results.push(res);
    console.log(JSON.stringify(res));
    fs.writeFileSync(path.join(OUT, `trace_${m}_n${N_DEV}_s${SEED}.csv`), 't_ms,all_playing,delta_ms\n' + rows.map((r) => `${Math.round(r.t - rows[0].t)},${+r.allPlaying},${r.delta.toFixed(2)}`).join('\n'));
  }
  fs.writeFileSync(path.join(OUT, `summary_n${N_DEV}_s${SEED}.json`), JSON.stringify({ acoustic, results }, null, 2));
  devs.forEach((d) => { clearTimeout(d.pingTimer); d.ws.close(); });
  server.kill();
  setTimeout(() => process.exit(0), 300);
}
main().catch((e) => { console.error(e); server.kill(); process.exit(1); });
