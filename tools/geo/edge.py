#!/usr/bin/env python3
"""edge.py RAWDIR OUTDIR: the photographs of the road's edge (made with Gemini, two of each kind, 2 m across and 3.6 m along) -> assets/tex/edge_c.webp (colour, root of the
linear value) and edge_m.webp (height, bare asphalt, how matt), five strips of 512 x 2048 side by side in the order of STRIPS in src/edge.js. Each strip runs on without a seam."""
import sys, os, numpy as np, cv2
RAW, OUT = sys.argv[1:3]; W, H, OV = 512, 2048, 84
# where the asphalt ends at the first and at the last row of each picture, and whether the second one lies upside down
K = {'broken': [(285, 315), (285, 318), 1], 'gravel': [(280, 288), (287, 300), 0], 'grown': [(258, 268), (264, 258), 0], 'needles': [(275, 300), (300, 340), 0], 'earth': [(285, 285), (300, 320), 0]}
LINE = {'broken1': [(0, 285), (100, 255), (180, 275), (300, 262), (420, 262), (500, 258), (600, 288), (700, 300), (800, 305), (1013, 315)], 'broken2': [(0, 285), (100, 252), (170, 260), (240, 262), (290, 205), (345, 202), (380, 270), (450, 255), (550, 270), (600, 290), (700, 300), (800, 308), (1013, 318)],
  'gravel1': [(0, 280), (120, 270), (250, 272), (400, 268), (550, 270), (690, 270), (780, 272), (870, 285), (1013, 288)], 'gravel2': [(0, 287), (180, 285), (260, 275), (320, 260), (400, 285), (480, 293), (600, 288), (680, 262), (760, 268), (810, 292), (1013, 300)],
  'grown1': [(0, 290), (1013, 300)], 'grown2': [(0, 245), (200, 245), (300, 240), (400, 200), (600, 205), (700, 200), (1013, 230)], 'needles1': [(0, 275), (200, 275), (420, 272), (600, 298), (720, 295), (820, 290), (1013, 300)],
  'needles2': [(0, 300), (80, 285), (250, 325), (430, 325), (600, 305), (760, 345), (880, 335), (1013, 340)], 'earth1': [(0, 285), (150, 270), (250, 262), (400, 275), (550, 280), (700, 262), (800, 296), (1013, 285)], 'earth2': [(0, 300), (100, 285), (200, 270), (290, 300), (380, 290), (470, 275), (560, 290), (700, 310), (850, 320), (900, 275), (1013, 320)]}
G = lambda a, sx, sy=None: cv2.GaussianBlur(a, (0, 0), sx, sigmaY=sy or sx, borderType=cv2.BORDER_REFLECT)
sst = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
lum = lambda c: c @ np.float32([.2126, .7152, .0722])
def lab(c): return cv2.cvtColor(np.clip(c, 0, 1).astype(np.float32) ** (1 / 2.2), cv2.COLOR_RGB2LAB)
def load(n, ends):
    im = cv2.imread(f'{RAW}/{n}.jpg')[2:-2, 2:-2]
    if n.startswith('needles'): # single bright leaves would show that the strip comes again
        L = cv2.cvtColor(np.float32(im) / 255, cv2.COLOR_BGR2LAB); m = ((L[..., 2] > 26) & (L[..., 0] > 42)).astype(np.uint8); m = cv2.dilate(cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3))), np.ones((9, 9))); im = cv2.inpaint(im, m, 5, cv2.INPAINT_TELEA)
    c = (np.float32(im[..., ::-1]) / 255) ** 2.2; h0, w0 = c.shape[:2]; h = H // 2 + OV
    y = np.linspace(0, h0 - 1, h, dtype=np.float32); d = np.interp(y, [0, h0 - 1], ends); s = w0 / W # the end of the asphalt at the joints in the middle of the strip
    mx = (np.arange(W, dtype=np.float32)[None] - W / 2 + .5) * s + d[:, None]; c = cv2.remap(c, np.float32(mx), np.repeat(np.float32(y)[:, None], W, 1), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT); c = np.clip(c, .002, 1)
    P = np.float32(LINE[n]); e = (np.interp(y, P[:, 0], P[:, 1]) - d) / s + W / 2; return c, e
def even(a, b): # the light of a picture drifts from top to bottom: taken out, the profile across the road stays
    La, Lb = [G(np.log(lum(x)), 45, 150) for x in (a, b)]; T = (La.mean(0) + Lb.mean(0)) / 2; return [x * np.exp((T[None] - L) * .85)[..., None] for x, L in ((a, La), (b, Lb))]
def seam(A, B): # the last OV rows of A over the first OV rows of B: the cheapest way across
    d = np.abs(G(A ** .5, 1.2) - G(B ** .5, 1.2)).sum(2); d += .02 * np.abs(np.linspace(-1, 1, OV))[:, None] ** 4; C = d.copy()
    for x in range(1, W): p = C[:, x - 1]; q = np.minimum(np.minimum(p, np.r_[9e9, p[:-1]] + .01), np.r_[p[1:], 9e9] + .01); C[:, x] += q
    r = np.zeros(W, int); r[-1] = C[:, -1].argmin()
    for x in range(W - 2, -1, -1): j = r[x + 1]; k = [i for i in (j - 1, j, j + 1) if 0 <= i < OV]; r[x] = min(k, key=lambda i: C[i, x] + (.01 if i != j else 0))
    return sst(-4, 4, np.arange(OV)[:, None] - r[None]) # 0: A, 1: B
cols, mats = [], []
for name, (e1, e2, flip) in K.items():
    a, ea = load(name + '1', e1); b, eb = load(name + '2', e2); a, b = even(a, b)
    if flip: b, eb = b[::-1], eb[::-1]
    h = H // 2; s1, s2 = seam(a[-OV:], b[:OV]), seam(b[-OV:], a[:OV]); o = np.zeros((H, W, 3), np.float32); e = np.zeros(H, np.float32)
    o[OV:h] = a[OV:h]; o[h + OV:] = b[OV:h]; o[h:h + OV] = a[-OV:] * (1 - s1[..., None]) + b[:OV] * s1[..., None]; o[:OV] = b[-OV:] * (1 - s2[..., None]) + a[:OV] * s2[..., None]; e[:h] = ea[:h]; e[h:] = eb[:h]
    wrap = lambda f, x: f(np.concatenate([x[-200:], x, x[:200]]))[200:-200]; L = wrap(lambda x: G(lab(x), 1.4), o); L[..., 1:] = wrap(lambda x: G(x, {'needles': 1.2, 'grown': 1.5}.get(name, 3.2)), L[..., 1:].copy()); C = np.hypot(L[..., 1], L[..., 2]); x = np.arange(W)[None] - e[:, None]
    col = {'broken': 1.0, 'gravel': 1.6, 'grown': 2.2, 'needles': 2.2, 'earth': 1.8}[name]; far = L[:, :70][lum(o[:, :70]) > 0]; b0 = np.percentile(L[:, 20:230, 2], {'broken': 60, 'gravel': 45, 'grown': 45, 'needles': 35, 'earth': 25}[name]); print(name, 'b* of asphalt', round(float(b0), 1), 'chroma', np.percentile(C, [10, 50, 90]).round(1))
    S = np.clip(-x / 16, -1.4, 1.1) + col * np.clip((b0 + 2.2 - L[..., 2]) / 2.2, -1, .8); S = wrap(lambda q: G(np.float32(q), 1.6), S); m = sst(-.15, .35, S)
    # plants and needles: duller and darker than the camera had them, no bright tips (the land behind has colours of that kind)
    pl = wrap(lambda q: G(np.float32(q), 2), sst(*{'broken': (8, 13), 'gravel': (14, 22), 'grown': (7, 12), 'needles': (6, 11), 'earth': (16, 24)}[name], C)); g = sst(-3, 3, -L[..., 1]); l = lum(o); lm = wrap(lambda q: G(np.float32(q), 7), l); l2 = np.minimum(l, lm * 1.35 + .25 * (l - lm)); want = l2[..., None] * (np.float32([1.02, 1.02, .50]) * g[..., None] + np.float32([1.36, .94, .56]) * (1 - g[..., None])); o = o * (1 - pl[..., None]) + pl[..., None] * (.35 * o * (l2 / l)[..., None] + .65 * want) * {'grown': .92, 'broken': .95, 'needles': .82}.get(name, .9)
    lo, hi = {'broken': (9, 15), 'gravel': (12, 20), 'grown': (8, 13), 'needles': (6, 11), 'earth': (13, 21)}[name]; soft = wrap(lambda q: G(np.float32(q), 3), sst(lo, hi, C)) * (1 - .8 * m); rough = wrap(lambda q: G(np.abs(np.float32(q) - G(np.float32(q), 2.5)), 7), lum(o) ** .5) / (lum(o) ** .5).mean(); mud = 1 - sst(*np.percentile(rough[m < .1], [22, 62]), rough); soft = np.maximum(soft, .45 * (1 - mud) * (1 - m)) # smooth wet mud shines, gravel only a little, plants not at all
    Y = lum(o) ** .5; D = 0
    for s, w in ((1, .5), (2, .8), (4, 1.0), (8, .9), (16, .5)): q = wrap(lambda z: G(np.float32(z), s) - G(np.float32(z), s * 2), Y); D = D + w * q / (q.std() + 1e-6)
    D = D * (1 - .55 * mud * (1 - m))
    ht = np.clip(.44 + .085 * D * (1 - .35 * m) + .10 * wrap(lambda q: G(np.float32(q), 2.5), m) - .03, 0, 1)
    l = lum(o); lm = wrap(lambda q: G(np.float32(q), 9), l); lift = np.maximum(1, (.42 * lm / l) ** .8); o *= lift[..., None] # gaps and shadows are not black holes
    k = .070 / lum(o)[(m > .9)].mean(); o *= k * (1 + (.075 / lum(o)[(m < .1) & (pl < .1)].mean() / k - 1) * ((1 - m) * (1 - pl))[..., None]) # gravel and mud are paler than the asphalt beside them
    print('  scale', round(float(k), 2), 'asphalt share', round(float(m[:, :256].mean()), 2), 'across', [round(float(lum(o)[:, i:i + 64].mean()), 3) for i in range(0, W, 64)])
    cols.append(np.clip(o, 0, 1) ** .5); mats.append(np.dstack([ht, m, soft]))
os.makedirs(OUT, exist_ok=True)
for n, l, q in (('edge_c', cols, 82), ('edge_m', mats, 80)): i = np.uint8(np.clip(np.hstack(l), 0, 1) * 255 + .5)[..., ::-1]; cv2.imwrite(f'{OUT}/{n}.webp', i, [cv2.IMWRITE_WEBP_QUALITY, q]); print(n, i.shape, os.path.getsize(f'{OUT}/{n}.webp') >> 10, 'KB')
