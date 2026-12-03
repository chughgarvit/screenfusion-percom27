# ScreenFusion

Turn 2–4 phones placed side by side into **one big, synchronized video screen**.

Each phone shows only its own slice of the video. One phone is the **master** and controls play, pause and seek. A small server on a laptop keeps every phone on the same clock, so they start together and stay together.

ScreenFusion runs on **Android and iOS** using Expo / React Native.

---

## Features

- **Big virtual screen** from several phones, with the gap between phones counted as part of the picture so the video is not distorted.
- **Synchronized start**: the server schedules "play at time T" on its own clock, and each phone converts that to local time.
- **Continuous drift correction**: the server sends the expected position regularly. A phone slightly off speeds up or slows down a little, and a phone far off jumps to the right spot.
- **Quick start with HLS**: videos play in small segments, so playback begins before the whole file is loaded.
- **Shared buffering**: if one phone runs low on buffer, all phones pause and resume together.
- **Single master**: only the master has the controls (round play/pause button, ±10 s).
- **Audio modes**: sound from the master only, or from every phone (`AUDIO_MODE`).
- **Optional AI layout suggestion**: if phone positions are not set manually, the server can ask an LLM for a left-to-right order (falls back to simple rules).

## Project structure

```
ScreenFusion/
├── screenfusion-client/      Expo app (runs on the phones)
│   ├── App.js
│   └── src/
│       ├── screens/          Join, Lobby, Layout, VideoSource, Player
│       ├── components/       TileVideo, SyncStatusBadge, DeviceCard
│       ├── services/         socket, clockSync, playScheduler, bufferManager, sensors
│       ├── audio/            audioSync (drift correction, muting)
│       ├── state/            small global store
│       └── utils/constants.js  settings (slots, drift limits, audio mode)
└── ScreenFusion/
    └── server/               Node.js server (runs on the laptop)
        └── src/
            ├── ws/           WebSocket hub and message handlers
            ├── sync/         clock sync, play scheduler, drift corrector
            ├── layout/       tile layout, bezel compensation, optional LLM
            └── media/        upload + ffmpeg HLS segmenter
```

## Requirements

- **Node.js** 20 or newer
- **Expo Go** on every phone (the version must match the project's Expo SDK)
- All phones and the laptop on the **same Wi-Fi**
- **ffmpeg** on the laptop, only if you want to upload videos from a phone

## Quick start

Use two terminals and keep both open.

**1. Start the server**

```bash
cd ScreenFusion/server
npm install
npm run dev
```

Wait for `ScreenFusion server on :3000`.

**2. Start the app**

```bash
cd screenfusion-client
npm install
npx expo start
```

Scan the QR code with Expo Go on each phone.

**3. Use it**

1. On each phone tap **Connect**. The server address is filled in automatically; if it says "Cannot reach server", type `http://YOUR_PC_IP:3000` (find the IP with `ipconfig`).
2. The **first phone to connect is the master**.
3. Tap **Continue**. On the layout screen, each phone taps its position from left to right (`s1`, `s2`, `s3`, `s4`).
4. On the master, tap **Build layout**, then **Next: choose video**.
5. Paste a direct `.mp4` or `.m3u8` link and tap **Play link**.
6. When the round button turns into ▶, tap it. Tap the screen to show or hide controls.

## Configuration

| Setting | File | Meaning |
|---|---|---|
| `MAX_DEVICES` | `ScreenFusion/server/.env` | Maximum phones in the room |
| `PORT` | `ScreenFusion/server/.env` | Server port (default 3000) |
| `LLM_API_KEY` | `ScreenFusion/server/.env` | Optional, enables AI layout suggestions |
| `playLeadMs` | `ScreenFusion/server/src/config.js` | How far in the future "play" is scheduled |
| `driftCheckMs` | `ScreenFusion/server/src/config.js` | How often sync messages are sent |
| `SLOT_ORDER` | `ScreenFusion/server/src/layout/ruleLayout.js` | Slot names on the server |
| `SLOTS` | `screenfusion-client/src/utils/constants.js` | Slot buttons in the app (must match the server) |
| `DRIFT_NUDGE_MS`, `DRIFT_SEEK_MS` | `screenfusion-client/src/utils/constants.js` | When a phone speeds up / jumps |
| `AUDIO_MODE` | `screenfusion-client/src/utils/constants.js` | `'master'` or `'all'` |

Restart the server after changing `.env` or any server file. `npm run dev` does not reload `.env`.

Copy `ScreenFusion/server/.env.example` to `.env` to start. **Never commit `.env`.**

## How the synchronization works

1. Each phone pings the server every second and measures the round-trip time (RTT) and its clock offset. It keeps the offset from the lowest-RTT sample of the last 20, because a short RTT means a trustworthy measurement.
2. When the master presses play, the server picks a start time slightly in the future and broadcasts `play { at, position }`.
3. Each phone converts `at` to its own clock and starts exactly then.
4. Every couple of seconds the server broadcasts the expected position. A phone more than `DRIFT_NUDGE_MS` off changes playback speed by about 3 %; more than `DRIFT_SEEK_MS` off, it seeks.

## Troubleshooting

- **"Cannot reach server"**: check the IP with `ipconfig`, the same Wi-Fi, and that Windows Firewall allows Node.
- **`EADDRINUSE` on port 3000**: an old server is still running. Find it with `netstat -ano | findstr :3000` and stop it with `taskkill /PID <number> /F`.
- **Play button stays grey**: every phone must be on the player screen and have buffered the video. Use a direct video link.
- **Third phone cannot join**: raise `MAX_DEVICES`, then fully restart the server.
- **Slot buttons still say left/middle/right**: change `SLOTS` in the app and `SLOT_ORDER` on the server, then restart both with `npx expo start -c`.
- **Bluetooth on, Wi-Fi slow**: Wi-Fi and Bluetooth share one antenna on many phones, so turn Bluetooth off while using the app.
- **Picking a video from the phone**: needs ffmpeg on the laptop and does not work inside Expo Go. Use a link instead.

## Known limitations

- Needs a laptop server and a shared Wi-Fi.
- Plays direct `.mp4` / `.m3u8` links only. No YouTube/Vimeo browsing and no pinch-zoom yet.
- Phones are placed in one row; a grid layout is not supported yet.
- Sync accuracy and start-up time have not been formally measured.
- The optional AI layout uses weak signals (tilt, battery); manual slots are more reliable.
