#!/bin/bash
# OLD (rounds 1-2). Moves the road; for the mountains use build3.sh.
# Rebuilds assets/geo from scratch (~5 min, work files in /tmp/geo).
set -e; cd "$(dirname "$0")"; W=/tmp/geo; mkdir -p $W; rm -f $W/nat0.f32 $W/shnat.f32
for p in gen plan; do gcc -w -O3 -march=native -ffast-math -fopenmp $p.c -o $W/$p -lm; done
$W/gen $W                                   # height field: uplift, stream power, strata, droplets, talus
$W/plan $W 0.052 5 1 800,3000 6992,-5024 6560,-5016 6960,-5220 6592,-5180 6952,-5392 6612,-5352 6912,-5628   # route lattice search; waypoints = hairpin staircase (stair.py)
python3 smooth.py                            # curvature-limited centre line + vertical profile
python3 sunclear.py; python3 bake1.py        # clear local shading; route.js
python3 bake2.py                             # conformed height, shadowH, masks, strip
