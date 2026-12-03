// Dumps the matched-filter envelope of one simulated recording (for the paper figure).
import fs from 'node:fs';
import { simulateRecordings } from './acousticRoomSim.js';
import { makeChirp, matchedEnvelope, detectSlots } from '../server/src/acoustic/analyze.js';
const n = 4, rounds = 3, j = 1;
const sim = simulateRecordings({ n, widthsM: [0.075, 0.072, 0.16, 0.075], gapsM: [0.01, 0.02, 0.005], latMs: [120, 45, 160, 80], rounds, snrDb: 10, jitterMs: 10, seed: 5 });
const tpl = makeChirp({ fs: sim.fs });
const env = matchedEnvelope(sim.recordings[j], tpl);
const det = detectSlots(sim.recordings[j], sim.fs, tpl, { self: j, n, rounds, slotMs: 600 });
const step = 48; // 1 ms
const out = ['t_s,env'];
for (let i = 0; i < env.length; i += step) { let m = 0; for (let k = i; k < i + step && k < env.length; k++) m = Math.max(m, env[k]); out.push(`${(i / sim.fs).toFixed(4)},${m.toFixed(5)}`); }
fs.writeFileSync('results/fig_envelope.csv', out.join('\n'));
fs.writeFileSync('results/fig_envelope_det.csv', 'slot,t_s\n' + det.map((d, s) => `${s},${d.t.toFixed(5)}`).join('\n'));
console.log('ok', det.length);
