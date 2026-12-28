#!/usr/bin/env python3
"""Makes src/country.js (time zone -> country) and assets/flags.webp (one picture with all flags).
python3 tools/countries.py <folder of flag-icons 4x3 svg files>. Zones: IANA tzdata of this machine. Flags: flag-icons, MIT."""
import sys, subprocess, os, io
from PIL import Image
Z = '/usr/share/zoneinfo/'; of = {}; NO = ['RU', 'BY', 'IR']
for l in open(Z + 'zone.tab'):
    if l[0] != '#': c, _, z = l.rstrip('\n').split('\t')[:3]; of[z] = c
links = [l.split()[1:3] for l in open(Z + 'tzdata.zi') if l.startswith('L ')]
for _ in range(3):
    for a, b in links:
        if a in of and b not in of: of[b] = of[a]
        if b in of and a not in of: of[a] = of[b]
of = {z: c for z, c in of.items() if '/' in z and not z.startswith('Etc/')}; codes = sorted(set(of.values()))
flags = [c for c in codes if c not in NO]; W, H, N = 48, 36, 16; sheet = Image.new('RGB', (W * N, H * -(-len(flags) // N)), '#222')
for i, c in enumerate(flags):
    p = f'{sys.argv[1]}/{c.lower()}.svg'; png = subprocess.run(['rsvg-convert', '-w', str(W * 4), '-h', str(H * 4), p], capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(png)).convert('RGBA'); bg = Image.new('RGBA', im.size, '#fff'); bg.alpha_composite(im); sheet.paste(bg.convert('RGB').resize((W, H), Image.LANCZOS), (i % N * W, i // N * H))
sheet.save('assets/flags.webp', quality=88, method=6)
by = {}
for z, c in sorted(of.items()): a, b = z.split('/', 1); by.setdefault(c, {}).setdefault(a, []).append(b)
t = ';'.join(c + ' ' + ' '.join(a + '/' + ','.join(b) for a, b in by[c].items()) for c in codes)
open('src/country.js', 'w').write(f"""// Which country the player is in, read from the time zone of his computer, the only sign of it a page can see here: nothing is asked and nothing is sent.
// Made by tools/countries.py: IANA time zones, flags from flag-icons (MIT). The order of the codes is the order of the flags in assets/flags.webp.
const ZONES = '{t}';
export const BLOCKED = {NO!r}; // the game does not open there
const of = {{}}, codes = []; for (const l of ZONES.split(';')) {{ const [c, ...z] = l.split(' '); if (!BLOCKED.includes(c)) codes.push(c); for (const a of z) {{ const [p, n] = [a.slice(0, a.indexOf('/')), a.slice(a.indexOf('/') + 1)]; for (const x of n.split(',')) of[p + '/' + x] = c; }} }}
export const countryOf = zone => of[zone] || '';
/* Two letters, or nothing where the time zone does not tell (UTC, say). */
export function country() {{ try {{ return countryOf(globalThis.LL_OPTS?.zone || Intl.DateTimeFormat().resolvedOptions().timeZone); }} catch {{ return ''; }} }}
export const blocked = (c = country()) => BLOCKED.includes(c);
let names; export function nameOf(c) {{ try {{ return (names ||= new Intl.DisplayNames(['en'], {{ type: 'region' }})).of(c) || c; }} catch {{ return c; }} }}
/* A flag, w px wide (4:3). Always an element, so that the columns of a table stay in line where the country is not known. */
export function flag(c, w = 20) {{ const e = document.createElement('i'), i = codes.indexOf(c), h = w * .75; e.className = 'flag'; e.style.cssText = `display:inline-block;width:${{w}}px;height:${{h}}px`;
  if (i >= 0) {{ e.style.background = `url(${{new URL('../assets/flags.webp', import.meta.url)}}) ${{-(i % {N}) * w}}px ${{-(i / {N} | 0) * h}}px/${{{N} * w}}px auto`; e.title = nameOf(c); e.setAttribute('role', 'img'); e.setAttribute('aria-label', nameOf(c)); }} return e; }}
""")
print(len(of), 'zones', len(codes), 'countries', os.path.getsize('assets/flags.webp'), os.path.getsize('src/country.js'))
