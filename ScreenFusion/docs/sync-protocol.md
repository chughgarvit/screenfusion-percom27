# Sync protocol
Idea from MobileVideoTiles: never trigger play "now"; agree on a future instant on a shared clock.

1. Clock sync. Each phone sends `ping {id, tc}`; server replies `pong {id, tc, ts}`.
   rtt = now - tc; offset = ts - (tc + rtt/2). The sample with the lowest RTT in a sliding window wins (low RTT = small error). RTT <= 20 ms is shown as "good".
2. Scheduled play. Master presses play -> server sends `play {at, position}` where `at` = server time + 1500 ms. Each phone converts `at` to local time (at - offset), pre-seeks to `position`, and starts via setTimeout.
3. Drift correction. Every 2 s server sends `sync {serverTime, position}`. Phone computes expected position and drift:
   |drift| < 30 ms: nothing; 30-150 ms: playback rate 0.97/1.03; > 150 ms: seek.
4. Late or slow phones need no special handling: each phone syncs its own clock with the server independently.
