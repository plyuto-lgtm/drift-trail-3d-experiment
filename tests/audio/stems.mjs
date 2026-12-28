// Loudness of every source alone, before compressor and limiter: node tests/audio/stems.mjs [scene,scene]
import fs from 'node:fs'; import { spawnSync } from 'node:child_process'; import { MIX } from '../../src/audio-worklet.js'; import { render, scenes, wav } from './render.mjs';
const G = { engine: ['engine', 'exhaust', 'intake', 'mounts', 'orders', 'flow', 'mech', 'rasp', 'flap', 'burble', 'pops', 'crack', 'starter'], turbo: ['engine', 'turbo', 'whistle', 'bov'], road: ['road'], roadRec: ['roadRec'], hiss: ['hiss', 'wetHiss'], scrub: ['scrub', 'growl'], squeal: ['squeal', 'howl'], water: ['spray', 'splash'], loose: ['gravel', 'paint'], wind: ['wind'], rain: ['rain', 'ticks'], wiper: ['wiper'], hits: ['body', 'abs', 'scrape', 'crash', 'shift'] };
const keep = { ...MIX }, src = [...new Set(Object.values(G).flat())], list = (process.argv[2] || 'idle,pull,overrun,cruise,cruise120,hand,puddle,scrape,crash,gravel').split(','), d = '/tmp/ll-stems'; fs.mkdirSync(d, { recursive: true });
Object.assign(MIX, { comp: 0, ceiling: 50, duckEngine: 0 }); const names = [];
for (const s of list) for (const g in G) { for (const k of src) MIX[k] = 0; for (const k of G[g]) MIX[k] = keep[k]; const { L, R } = render(scenes[s][0], scenes[s][1]); for (let i = 0; i < L.length; i++) { L[i] *= 0.1; R[i] *= 0.1; } wav(`${d}/${s}.${g}.wav`, L, R); names.push(`${s}.${g}`); }
const py = `import soundfile as sf,pyloudnorm as p,sys,warnings;warnings.filterwarnings('ignore');import numpy as np
m=p.Meter(48000);G=${JSON.stringify(Object.keys(G))};print('LUFS       '+' '.join(f'{g:>7}' for g in G))
for s in ${JSON.stringify(list)}:
  r=[]
  for g in G:
    x,_=sf.read(f'${d}/{s}.{g}.wav',dtype='float64');v=max([m.integrated_loudness(x[i:i+48000*2]) for i in range(0,len(x)-96000,24000)]);r.append(v+20)
  print(f'{s:10} '+' '.join('      -' if v<-60 else f'{v:7.1f}' for v in r))`;
console.log(spawnSync('python3', ['-c', py]).stdout + '');
