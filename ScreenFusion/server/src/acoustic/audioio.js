import fs from 'node:fs';
import { spawn } from 'node:child_process';

/** 16-bit PCM mono WAV from Float32 samples in [-1, 1]. */
export function encodeWav(samples, fs) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(fs, 24); buf.writeUInt32LE(fs * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return buf;
}

/** Parses PCM16 / float32 WAV (first channel). Returns { fs, samples } or null if not a WAV. */
export function decodeWav(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  let p = 12, fmt = null;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4), size = buf.readUInt32LE(p + 4), body = p + 8;
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(body), ch: buf.readUInt16LE(body + 2), fs: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    if (id === 'data' && fmt) {
      const bps = fmt.bits / 8, frames = Math.floor(Math.min(size, buf.length - body) / (bps * fmt.ch));
      const out = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const o = body + i * bps * fmt.ch;
        out[i] = fmt.format === 3 && fmt.bits === 32 ? buf.readFloatLE(o) : fmt.bits === 16 ? buf.readInt16LE(o) / 32768 : fmt.bits === 32 ? buf.readInt32LE(o) / 2147483648 : 0;
      }
      return { fs: fmt.fs, samples: out };
    }
    p = body + size + (size & 1);
  }
  return null;
}

/** Decodes any audio file to mono Float32 at `fs` (WAV natively, everything else via ffmpeg). */
export async function decodeAudioFile(file, rate = 48000) {
  const raw = fs.readFileSync(file);
  const wav = decodeWav(raw);
  if (wav && wav.fs === rate) return wav.samples;
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-']);
    const chunks = [];
    p.stdout.on('data', (c) => chunks.push(c));
    p.on('error', (e) => reject(new Error('ffmpeg not available to decode ' + file + ': ' + e.message)));
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error('ffmpeg failed on ' + file));
      const b = Buffer.concat(chunks);
      resolve(new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4)).slice());
    });
  });
}

export function hasFfmpeg() {
  return new Promise((resolve) => {
    const p = spawn('ffmpeg', ['-version']);
    p.on('error', () => resolve(false));
    p.on('close', (c) => resolve(c === 0));
  });
}

export function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-y', '-v', 'error', ...args]);
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(err || 'ffmpeg exit ' + c))));
  });
}
