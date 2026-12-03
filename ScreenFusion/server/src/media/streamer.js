// Serves transcoded HLS/MP4 media and the acoustic calibration clip.
// NOTE: this folder was missing from the repository because the root .gitignore
// pattern `media/` also matched server/src/media/. The .gitignore is now anchored.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { config } from '../config.js';
import { log } from '../utils/logger.js';
import { makeChirp } from '../acoustic/analyze.js';
import { encodeWav, hasFfmpeg, runFfmpeg } from '../acoustic/audioio.js';

export const CLIP_CHIRP_AT_MS = 100; // chirp position inside the clip (identical on every device)

/**
 * Builds the calibration clip once: 100 ms silence, 40 ms chirp, 360 ms silence.
 * With ffmpeg it is wrapped in an MP4 with a black video track, so that the clip goes
 * through the same audio+video pipeline as the real content (video decoder start-up
 * is part of the measured latency). Without ffmpeg a WAV is served.
 */
export async function buildCalibrationClip() {
  const dir = path.resolve(config.mediaDir, 'calib');
  fs.mkdirSync(dir, { recursive: true });
  const fs_ = config.acoustic.fs;
  const chirp = makeChirp({ fs: fs_ });
  const pcm = new Float32Array(Math.round(0.5 * fs_));
  pcm.set(chirp.map((v) => v * 0.9), Math.round((CLIP_CHIRP_AT_MS / 1000) * fs_));
  const wav = path.join(dir, 'calib.wav');
  fs.writeFileSync(wav, encodeWav(pcm, fs_));
  const mp4 = path.join(dir, 'calib.mp4');
  if (await hasFfmpeg()) {
    try {
      await runFfmpeg(['-f', 'lavfi', '-i', 'color=black:s=320x240:r=30:d=0.5', '-i', wav,
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', mp4]);
      return mp4;
    } catch (e) {
      log.warn('could not build calib.mp4, serving WAV:', e.message);
    }
  }
  return wav;
}

export function mountMedia(app) {
  app.use('/media', express.static(path.resolve(config.mediaDir), {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    },
  }));
  let clip = null;
  const ready = buildCalibrationClip().then((f) => { clip = f; log.info('calibration clip:', path.basename(f)); });
  app.get('/calib/clip', async (_req, res) => {
    await ready;
    res.type(clip.endsWith('.mp4') ? 'video/mp4' : 'audio/wav').sendFile(clip);
  });
}
