#!/bin/sh
# Runs the headless end-to-end emulation for 2, 3 and 4 devices (3 seeds each) in parallel.
cd "$(dirname "$0")/.."
for n in 2 3 4; do
  ( for s in 1 2 3; do node tools/headless_e2e.mjs --n $n --seed $s --seconds 45 --port $((3990 + n)) --out results/e2e 2>/dev/null; done ) > results/e2e_n$n.log &
done
wait
echo SWEEP_DONE
