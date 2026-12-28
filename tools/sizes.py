#!/usr/bin/env python3
"""Makes src/sizes.js: every file of assets/ that is loaded before the drive, with its size in bytes, under the part of the loading list that uses it.
Run it after every change in assets/ (tests/run/gate.mjs checks it). The code in src/ is not counted: about 1 MB, a third of that on the wire, and it changes all the time."""
import os, sys, fnmatch
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT)
# part: files. Two modules that read the same file (heights, masks, gravel, rock) get it from the cache; it stands where it is needed first
PARTS = {
 'road': ['geo/route.js', 'tex/asphalt_*', 'tex/edge_*', 'tex/gravel_*', 'tex/blue64.js'],                       # road.js, roadsurface.js
 'mountains': ['geo/*.webp', 'geo/*.jpg'],                          # terrain.js, props.js
 'forest': ['geo/kinds.webp', 'veg/*', 'tex/bark_*'],                                               # trees.js
 'cabin': ['cabin/*', 'tex/leather_*', 'tex/suede_*'],                                              # cockpit.js
 'sound': ['audio/*'] }                                                                             # audio.js
LATER = ['cover.jpg', 'favicon.png', 'CREDITS.md', 'flags.webp', 'poster*.webp', 'tex/needles_*', 'tex/sunset_ref.webp']        # not loaded at the start, or not at all
files = sorted(os.path.relpath(os.path.join(d, f), 'assets') for d, _, F in os.walk('assets') for f in F); hit = lambda f, L: any(fnmatch.fnmatchcase(f, p) for p in L)
of = {}
for f in files:
    if hit(f, LATER): continue
    p = [k for k in PARTS if f in PARTS[k]] or [k for k in PARTS if hit(f, PARTS[k])] # a full name comes before a pattern
    if len(p) != 1: sys.exit(f'{f}: belongs to {p or "no part"}; say so in tools/sizes.py')
    of.setdefault(p[0], []).append(f)
out = '// Made by tools/sizes.py: what is loaded before the drive, in bytes, by part. Run it again when anything in assets/ changes.\nexport const FILES = {\n' + ',\n'.join('  ' + k + ': { ' + ', '.join(f"'{f}': {os.path.getsize('assets/' + f)}" for f in of[k]) + ' }' for k in PARTS) + ' };\n'
open('src/sizes.js', 'w').write(out)
for k in PARTS: print(f'{k:10} {len(of[k]):3} files {sum(os.path.getsize("assets/" + f) for f in of[k]) / 1e6:6.2f} MB')
print(f'{"all":10} {sum(map(len, of.values())):3} files {sum(os.path.getsize("assets/" + f) for L in of.values() for f in L) / 1e6:6.2f} MB')
