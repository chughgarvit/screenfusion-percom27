import express from 'express';
import cors from 'cors';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { log } from './utils/logger.js';
import { hub } from './ws/hub.js';
import { MSG, parse, send } from './ws/messages.js';
import { handleMessage, setMode } from './ws/handlers.js';
import { mountMedia } from './media/streamer.js';
import { uploadRouter } from './media/upload.js';
import { startDriftCorrector } from './sync/driftCorrector.js';

const app = express();
app.use(cors());
app.get('/health', (_req, res) => res.json({ ok: true, devices: hub.devices.size, mode: hub.mode }));
// Experiment switch, e.g. /api/mode?drift=threshold&schedule=true&latencyComp=false
app.get('/api/mode', (req, res) => {
  const b = (v) => (v === 'true' ? true : v === 'false' ? false : undefined);
  res.json(setMode({ drift: req.query.drift, schedule: b(req.query.schedule), latencyComp: b(req.query.latencyComp) }));
});
mountMedia(app);
app.use(uploadRouter);

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  let device = null;

  ws.on('message', async (raw) => {
    const msg = parse(raw);
    if (!msg) return;

    if (!device) {
      if (msg.type !== MSG.JOIN || !msg.deviceId) return;
      device = hub.add(ws, msg);
      if (!device) {
        send(ws, MSG.REJECTED, { reason: 'FULL', maxDevices: config.maxDevices });
        ws.close();
        return;
      }
      send(ws, MSG.WELCOME, { deviceId: device.id, maxDevices: config.maxDevices, mode: hub.mode });
      const comp = hub.state.latencyComp?.[device.id];
      if (comp !== undefined) send(ws, MSG.LATENCY_COMP, { ms: comp, source: 'acoustic' });
      hub.broadcastDevices();
      log.info('joined:', device.name, `(${hub.devices.size}/${config.maxDevices})`);
      return;
    }

    try {
      await handleMessage(device, msg);
    } catch (e) {
      log.error(e);
      send(ws, MSG.ERROR, { message: e.message });
    }
  });

  ws.on('close', () => {
    if (device && hub.devices.get(device.id)?.ws === ws) {
      hub.remove(device.id);
      log.info('left:', device.name);
    }
  });
});

startDriftCorrector(hub);
server.listen(config.port, '0.0.0.0', () => log.info(`ScreenFusion server on :${config.port}`));
