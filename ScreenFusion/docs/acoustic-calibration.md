# Acoustic calibration, latency compensation and proportional drift control

This document describes three additions made in December 2026 for the PerCom 2027 demo paper.

## 1. "Arrange by sound" (`server/src/acoustic/`, `screenfusion-client/src/acoustic/`)

1. **Start.** The master taps **Arrange by sound**. The master phone must be at the LEFT end of the row; distances alone cannot tell left from right. The **Flip left/right** button fixes a mistake.
2. **Schedule.** The server sends `acoustic_start` to each device:
   - `recordAt` and `recordMs`;
   - `plays`, the server times at which this device plays the calibration clip. Device k uses slot `r*n + k`, for rounds `r = 0..2`, with 600 ms spacing.
3. **Play and record.** Each device:
   - records the microphone (on Android with `audioSource: 'unprocessed'`, i.e. no automatic gain control);
   - plays the clip (`/calib/clip`: 100 ms of silence, a 40 ms 2–8 kHz chirp, then silence) through **expo-video**, the same player as the video;
   - uploads the recording to `POST /acoustic/:runId/:deviceId`.
4. **Analysis** (`analyze.js`):
   - **Detection.** A matched filter is applied, then slot-aware detection. A device's own chirp is the loudest, which anchors where every other slot's chirp should be.
   - **Distances.** Two-way (BeepBeep) ranging: `d_ij = c/2 * [(a_i(j) - a_i(i)) - (a_j(j) - a_j(i))] + delta`. It needs no shared clock, because only differences inside one recording are used.
   - **Start-up latency.** Emission time minus scheduled time, relative to the fastest device.
   - **Order.** The best least-squares 1-D fit over all permutations (n ≤ 7), with a no-overlap prior from the screen widths.
   - **Rounds.** The three rounds are combined with the median.
5. **Result.** The server sets the slots, builds the layout and sends `latency_comp {ms}` to each device. Each run is saved to `server/logs/acoustic_<runId>.json`.

**Requirements:**
- ffmpeg on the laptop, to decode Android `.m4a` recordings (iOS records WAV).
- `expo-audio` (added to `package.json` and `app.json` with a microphone permission text).

## 2. Latency-compensated start (`screenfusion-client/src/services/playScheduler.js`, `src/sync/latencyComp.js`)

- **Early start.** A device calls `play()` early by its compensation, so that the first frame appears at the scheduled instant.
- **Precise timer.** Scheduling uses `runAt()` (`src/sync/preciseTimer.js`): a coarse `setTimeout`, then a `setImmediate` poll. React Native timers on Android fire on frame callbacks, roughly in 16 ms steps.
- **Self-measurement.** Every start also measures this device's own `play()`-to-first-advance time. The compensation uses this value only when no acoustic calibration exists.

## 3. Drift control (`screenfusion-client/src/sync/driftPolicy.js`)

| Mode | Rule |
|---|---|
| `threshold` | The original rule: no action below 30 ms; rate 0.97 or 1.03 from 30 to 150 ms; seek above 150 ms. Devices can rest up to 60 ms apart. |
| `proportional` (default) | Above 5 ms, `rate = clamp(1 - d/2000, 0.97, 1.03)`; seek above 150 ms. |
| `off` | No correction (experiments only). |

## Experiment switch and logs

- **Mode switch:** `GET /api/mode?drift=threshold|proportional|off&schedule=true|false&latencyComp=true|false`. Every device follows it immediately.
- **Logs:** every phone logs each sync tick, which the server writes to `server/logs/sync_<session>.csv`.
- **Analysis:** `python tools/sync_offset.py server/logs/sync_<session>.csv` reports the inter-tile offset Δ per mode (median, P95, and % of time under 20 ms).
  - Positions are logged only every 2 s, so P95 values around seeks are pessimistic.
  - For ground truth, film a frame counter at 240 fps.

## Simulation and emulation (PC only; hardware parameters are assumed)

| Command | What it does |
|---|---|
| `node tools/eval_acoustic.mjs 150` | Room simulation of the calibration. Writes `results/acoustic_eval.csv`. |
| `sh tools/run_e2e_sweep.sh` | Runs the unmodified server process with headless clients over real WebSockets and HTTP. The clients use the app's own drift, latency and timer modules, and simulated phone clocks, network and players. Writes `results/e2e/`. |
| `screenfusion_sim/` | The 1 ms protocol simulator (sibling folder): `sim.mjs` and `sweep.py`. |

**None of these replaces measurements on phones.**
