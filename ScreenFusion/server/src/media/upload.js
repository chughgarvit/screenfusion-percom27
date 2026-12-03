// POST /upload (field "video"): transcodes to 720p HLS with ffmpeg and returns its URL.
// POST /acoustic/:runId/:deviceId (field "audio"): a calibration recording.
// (Rebuilt: the original file was excluded from the repository by .gitignore.)
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { log } from '../utils/logger.js';
import { runFfmpeg } from '../acoustic/audioio.js';
import { hub } from '../ws/hub.js';
import { receiveRecording } from '../acoustic/session.js';

fs.mkdirSync(config.uploadDir, { recursive: true });
const upload = multer({ dest: config.uploadDir, limits: { fileSize: 2 * 1024 * 1024 * 1024 } });

export const uploadRouter = express.Router();

uploadRouter.post('/upload', upload.single('video'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no file' });
  const id = Date.now().toString(36);
  const outDir = path.resolve(config.mediaDir, id);
  fs.mkdirSync(outDir, { recursive: true });
  try {
    await runFfmpeg(['-i', req.file.path, '-vf', 'scale=-2:720', '-c:v', 'libx264', '-preset', 'veryfast',
      '-g', '60', '-c:a', 'aac', '-f', 'hls', '-hls_time', '2', '-hls_playlist_type', 'vod', path.join(outDir, 'index.m3u8')]);
    res.json({ url: `${config.publicUrl}/media/${id}/index.m3u8` });
  } catch (e) {
    log.warn('HLS transcode failed, serving the original file:', e.message);
    // never trust the client's file name: only known video extensions are served back
    const allowed = new Set(['.mp4', '.m4v', '.mov', '.webm', '.mkv']);
    let ext = path.extname(req.file.originalname || '').toLowerCase();
    if (!allowed.has(ext)) ext = '.mp4';
    fs.copyFileSync(req.file.path, path.join(outDir, 'video' + ext));
    res.json({ url: `${config.publicUrl}/media/${id}/video${ext}` });
  }
});

uploadRouter.post('/acoustic/:runId/:deviceId', upload.single('audio'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'no file' });
  const ok = receiveRecording(hub, req.params.runId, req.params.deviceId, req.file.path);
  res.status(ok ? 200 : 409).json({ ok });
});
