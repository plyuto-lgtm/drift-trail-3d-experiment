#!/bin/bash
# ROUND 3 mountains (~5 min, 2 cores): new relief, masks and shadows around the finished road. Never writes route.js, strip.webp, roadmap.webp. build.sh is the old full rebuild (moves the road!).
set -e; cd "$(dirname "$0")"; W=/tmp/geo; mkdir -p $W/w; python3 prep3.py
for p in cap reshape v3; do gcc -w -O3 -march=native -ffast-math -fopenmp $p.c -o $W/$p -lm; done
$W/cap; $W/reshape $W; python3 bake3.py --put
# offline look: cd $W; MASK=1 ./v3 conf.f32 out.ppm 720 450 .375 <s> <yaw> ...
