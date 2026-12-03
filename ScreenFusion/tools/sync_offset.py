"""Inter-tile offset from REAL phone logs (server/logs/sync_<session>.csv).

Every device logs (server-time estimate, playback position) at each sync tick. Between ticks
playback advances at ~1x, so we interpolate the residual r_i(t) = position_i - t of every
device to common server times and compute
    Delta(t) = max_i r_i(t) - min_i r_i(t)      (= max_ij |p_i(t) - p_j(t)|)
per experiment mode (the mode label is written into every row by the server).

usage: python tools/sync_offset.py server/logs/sync_<session>.csv [--skip 10]
"""
import argparse
import csv
from collections import defaultdict

import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("csv")
ap.add_argument("--skip", type=float, default=10.0, help="seconds to skip after each play (start transient)")
a = ap.parse_args()

rows = defaultdict(lambda: defaultdict(list))  # mode -> device -> [(t, pos)]
plays = []
with open(a.csv, newline="") as f:
    for r in csv.DictReader(f):
        if r["device"] == "server":
            if r["event"].startswith("play@"):
                plays.append(float(r["event"].split("@")[1]))
            continue
        if not r["position_ms"] or not r["server_time_ms"] or r["event"]:
            continue
        rows[r["mode"]][r["device"]].append((float(r["server_time_ms"]), float(r["position_ms"])))

print(f"{'mode':22s} {'devices':>7s} {'samples':>7s} {'median ms':>10s} {'P95 ms':>8s} {'<20 ms %':>9s}")
for mode, devs in rows.items():
    if len(devs) < 2:
        continue
    series = {d: np.array(sorted(v)) for d, v in devs.items()}
    t0 = max(s[0, 0] for s in series.values())
    t1 = min(s[-1, 0] for s in series.values())
    grid = np.arange(t0, t1, 100.0)
    # drop the first --skip seconds after every play command
    keep = np.ones_like(grid, dtype=bool)
    for p in plays:
        keep &= ~((grid >= p) & (grid < p + a.skip * 1000))
    grid = grid[keep]
    if len(grid) == 0:
        continue
    # only use grid points that lie within 2.5 s of a sample of EVERY device
    # (devices log only while playing; never interpolate across a pause)
    for s in series.values():
        idx = np.clip(np.searchsorted(s[:, 0], grid), 1, len(s) - 1)
        near = np.minimum(np.abs(grid - s[idx - 1, 0]), np.abs(grid - s[idx, 0]))
        grid = grid[near <= 2500]
    if len(grid) == 0:
        continue
    resid = []
    for s in series.values():
        r = s[:, 1] - s[:, 0]
        resid.append(np.interp(grid, s[:, 0], r))
    resid = np.array(resid)
    delta = resid.max(0) - resid.min(0)
    print(f"{mode:22s} {len(series):7d} {len(grid):7d} {np.median(delta):10.1f} {np.percentile(delta, 95):8.1f} {100 * np.mean(delta < 20):9.1f}")
