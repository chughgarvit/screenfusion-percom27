# Architecture
- Master/client roles: first phone to join is master (controls source, layout, play/pause/seek). If it leaves, the next phone is master.
- Device cap: MAX_DEVICES (default 3, fits 4:3 and 16:9 side by side). Extra phones get `rejected`.
- Layout: slots left/middle/right. If every phone has a slot, rules are used; otherwise the LLM suggests an order and falls back to rules. Bezel gaps count as part of the virtual screen so the picture is not distorted.
- Video: master uploads a file -> server transcodes to 720p HLS (ffmpeg) -> every phone streams the same .m3u8 and plays only its own crop. Direct mp4/m3u8 links also work.
- Buffering: each phone reports `buffer {ready, low}`. If any phone runs low during playback, the server pauses everyone and resumes when all are ready.
- Audio: only the master plays sound by default (avoids echo); every phone is still drift-corrected so it can be switched to all-phones audio.

Message types live in server/src/ws/messages.js (mirrored as plain strings on the client).
