# Sundown Slide

A first-person driving game that runs in the browser: a rear-wheel-drive coupé drifting on a wet mountain road at sunset. One lap of 13.7 km, written in raw WebGPU with no engine, no libraries and no build step.

**Play:** [plyuto.design/lab/sundown-slide](https://plyuto.design/lab/sundown-slide)

**Runs on:** the [plyuto-design](https://github.com/plyuto-lgtm/plyuto-design) website, as a finished build in `public/lab/sundown-slide/`. `tools/site.sh` puts it there.

![A snowy summit in the evening sun](docs/screenshots/summit.jpg)

| | |
|---|---|
| ![Rain on the pass](docs/screenshots/rain.jpg) | ![Fog in the spruce forest](docs/screenshots/forest.jpg) |
| ![Larches in low sun](docs/screenshots/larches.jpg) | ![Down to the lake](docs/screenshots/lake.jpg) |

![The map of the lap](docs/screenshots/map.jpg)

## What's in it

- One 13.7 km lap through changing landscapes: spruce, larch and birch forest, moor, highland, snow and a lake, each with its own light and weather.
- Rain, wet snow and fog. Drops run over the windows and the wipers clear them.
- A modelled cabin with working dials, a navigation screen and live mirrors.
- Drift physics with crashes. Handling runs from full help to none.
- Engine, tyre, wind and rain sound made in real time.
- Score for drifts and time, records, a map of the lap.

## Run it

Needs Node or Python for a local server, and a recent Chrome or Edge on a computer with a keyboard.

```bash
npm start        # python3 -m http.server 8080
```

Open http://localhost:8080. Opening `index.html` as a file doesn't work, because the modules and textures need a server.

| Key | |
|---|---|
| Arrows | Drive |
| Space | Handbrake |
| C | View |
| M | Map |
| Esc | Pause |

## Technologies

| Part | Made with |
|---|---|
| Graphics | WebGPU, WGSL, HDR rendering |
| Light and air | Shadow cascades, light probes, volumetric fog and clouds, sun shafts |
| Image | Temporal anti-aliasing, dynamic resolution, motion blur, depth of field, lens distortion, film grain |
| Physics | Own car model in JavaScript: tyres, suspension, turbo engine, gearbox, water on the road |
| Sound | Web Audio, AudioWorklet synthesis, a small set of CC0 recordings |
| Interface | HTML, CSS, Canvas 2D, SVG |
| Code | Plain JavaScript ES modules, Web Workers |
| Assets | Python, C and Blender (`bpy`) scripts in `tools/` |
| Records | Cloudflare Workers, Durable Objects with SQLite |

## Folders

- `src/`: the game. `gate.js` decides who can play, `boot.js` starts it, `main.js` is the frame loop, `gpu.js` the WebGPU core. Shared shaders are in `src/wgsl/`.
- `assets/`: textures, landscape, cabin, plants and sound. Sources and licences are in [`assets/CREDITS.md`](assets/CREDITS.md).
- `tools/`: scripts that made the assets, test renders, and `site.sh`. Some expect a Linux machine and working files in `/tmp`.
- `tests/`: physics, sound, pacing and interface checks.
- `server/laps.js`: the records of all players. The website runs it in its worker; without it every browser keeps its own.
- `docs/architecture.md`: units, axes and module interfaces.

## Where to tune

| What | Where |
|---|---|
| Driving feel | `TUNE` in `src/physics.js` |
| Sound mix | `MIX` in `src/audio-worklet.js` |
| Contrast, grain, vignette, black point | `LOOKS` in `src/look.js` |
| Lens | `LENSES` in `src/look.js` |
| Head position | `VIEWS` in `src/camera.js` |

## Test and release

```bash
npm test                            # about 3 minutes
tools/site.sh ../plyuto-design      # copies the committed game into the website
```

`site.sh` needs the npm package `@fontsource-variable/inter`, unpacked in `/tmp/inter/package` or at the path in `INTER`. After changing anything in `assets/`, run `python3 tools/sizes.py`: the loading screen counts those bytes.
