"""Ground textures out of photographic material (made with Google Gemini for this project, see assets/CREDITS.md).
Lays pieces of one or more pictures on a torus along the seam of least difference (graph cut, no cross-fading), takes the uneven light out, reads the height from the picture
(dark gaps low, several scales), and packs _a (colour), _n (normal xy), _m (occlusion, roughness, height) with the mean and the spread of the files they replace.
usage: photo.py <work dir with raw/*.webp and old/*.webp> <moss|rock|turf|floor|pebbles> [out dir]        needs numpy, opencv, PyMaxflow
In use: moss, rock, block, moor, heath (block first, the other two take their stones from it) and pebbles for the lake. turf and floor are candidates only: they write over the drawn files of ground.c, which are still in use."""
import sys, os, numpy as np, cv2, maxflow
N = 1024
T = sys.argv[1]; H = os.path.dirname(os.path.abspath(__file__)); A = H + '/../../assets/geo/'
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(np.float32)
enc = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)
def gb(a, s):  # gaussian blur on the torus
    r = int(min(3 * s + 2, a.shape[0] - 1)); p = cv2.copyMakeBorder(a, r, r, r, r, cv2.BORDER_WRAP); return cv2.GaussianBlur(p, (0, 0), s)[r:-r, r:-r]
def gr(a, s): return cv2.GaussianBlur(a, (0, 0), s, borderType=cv2.BORDER_REFLECT)
luma = lambda c: c @ np.float32([.2126, .7152, .0722])
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def source(name, px, even, hue=.5, sat=1.0, gain=1.0):
    """a picture scaled to px pixels a side, linear light, with the wide differences in brightness (even 0..1) and in colour (hue 0..1) taken out; the corner with the mark is cut off"""
    c = cv2.cvtColor(cv2.imread(f'{T}/raw/{name}.webp'), cv2.COLOR_BGR2RGB); k = c.shape[0]; c = c[int(k * .012):int(k * .955), int(k * .012):int(k * .955)]
    c = lin(cv2.resize(c, (int(px * .943),) * 2, interpolation=cv2.INTER_AREA).astype(np.float32) / 255); s = N * .11; L = luma(c); B = gr(L, s); m = L.mean()
    c = c * ((m / B) ** even)[..., None]; W = np.stack([gr(c[..., i], s) for i in range(3)], -1); w = W / luma(W)[..., None]; g = c.mean((0, 1)) / luma(c.mean((0, 1)))
    c = c * (g / w) ** hue; L = luma(c)[..., None]; c = np.maximum(L + (c - L) * sat, 1e-4) * gain; return c

def lay(src, P, seed, tries=60, step=None, more=2):
    """graph cut textures: patches of P pixels on the torus until it is full, then more over the worst seams"""
    r = np.random.default_rng(seed); nc = src[0].shape[2]; out = np.zeros((N, N, nc), np.float32); full = np.zeros((N, N), bool); used = [np.zeros(s.shape[:2], np.float32) for s in src]; seamE = np.zeros((N, N), np.float32); ps = lambda a: np.maximum(a, 0) ** (1 / 2.2)
    step = step or int(P * .68); n = int(np.ceil(N / step)); spots = [(int(j * N / n + (i % 2) * N / n * .5), int(i * N / n)) for i in range(n) for j in range(n)]
    def put(y, x, forced):
        ys = np.arange(y, y + P) % N; xs = np.arange(x, x + P) % N; I = np.ix_(ys, xs); old = ps(out[I][..., :3]); fu = full[I]; best = None
        q = 4; o4 = old[::q, ::q]; f4 = fu[::q, ::q]
        for _ in range(tries):
            k = r.integers(len(src)); s = src[k]; a = r.integers(0, s.shape[0] - P + 1); b = r.integers(0, s.shape[1] - P + 1); fl = r.integers(2); c = s[a:a + P, b:b + P, :3]; c = c[:, ::-1] if fl else c; e = ((ps(c[::q, ::q]) - o4) ** 2).sum(-1); e = e[f4].mean() if f4.any() else 0; e += .06 * used[k][a:a + P:8, b:b + P:8].mean() + .002 * r.random()
            if best is None or e < best[0]: best = (e, k, a, b, fl)
        e, k, a, b, fl = best; c = src[k][a:a + P, b:b + P]; c = c[:, ::-1] if fl else c; used[k][a:a + P, b:b + P] += 1; c3 = c[..., :3]; D = np.sqrt(((ps(c3) - old) ** 2).sum(-1)); g = np.abs(cv2.Sobel(ps(luma(c3)), cv2.CV_32F, 1, 0)) + np.abs(cv2.Sobel(ps(luma(c3)), cv2.CV_32F, 0, 1)); g = g / 8 + .02
        G = maxflow.Graph[float](); ids = G.add_grid_nodes((P, P)); h = D[:, :-1] + D[:, 1:]; h = h / (g[:, :-1] + g[:, 1:]); v = D[:-1] + D[1:]; v = v / (g[:-1] + g[1:])
        wh = np.zeros((P, P)); wh[:, :-1] = h + 1e-3; wv = np.zeros((P, P)); wv[:-1] = v + 1e-3
        yy, xx = np.mgrid[0:P, 0:P]; z = sum(w_ * match(cv2.GaussianBlur(r.random((P, P)).astype(np.float32), (0, 0), P * s_), 0, 1) for s_, w_ in ((.10, .6), (.04, .45), (.015, .3)))  # a ragged outline and an uneven cost: the cut never follows a straight edge
        rim = np.minimum(np.minimum(yy, P - 1 - yy), np.minimum(xx, P - 1 - xx)) < P * np.clip(.12 + .07 * z, .004, .3); k_ = np.exp(.55 * z); wh *= k_; wv *= k_;
        G.add_grid_edges(ids, weights=wh, structure=np.array([[0, 0, 0], [0, 0, 1], [0, 0, 0]]), symmetric=True); G.add_grid_edges(ids, weights=wv, structure=np.array([[0, 0, 0], [0, 0, 0], [0, 1, 0]]), symmetric=True)
        so = np.where(rim & fu, 1e6, 0.); si = np.where(~fu, 1e6, 0.)
        if not (~fu).any(): si = np.where(np.hypot(yy - P / 2, xx - P / 2) < P * .16, 1e6, 0.)
        G.add_grid_tedges(ids, so, si); G.maxflow(); new = G.get_grid_segments(ids) | ~fu  # sink side: the new piece
        w = cv2.GaussianBlur(new.astype(np.float32), (0, 0), .7); w = np.where(fu, w, 1.)[..., None]; out[I] = out[I] * (1 - w) + c * w
        ed = (new[:, 1:] != new[:, :-1]); E = np.zeros((P, P), np.float32); E[:, 1:][ed] = D[:, 1:][ed]; ed = (new[1:] != new[:-1]); E[1:][ed] = np.maximum(E[1:][ed], D[1:][ed]); s_ = seamE[I]; s_[new] = 0; seamE[I] = np.maximum(s_, E); full[I] = True
    for y, x in spots: put(y, x, 0)
    y0 = np.argwhere(~full)
    while len(y0): put(int(y0[0][0]) - P // 2, int(y0[0][1]) - P // 2, 0); y0 = np.argwhere(~full)
    for _ in range(n * more): e = gb(seamE, P * .12); y, x = np.unravel_index(e.argmax(), e.shape); put(int(y) - P // 2, int(x) - P // 2, 1)
    return out

def horizon(h, px_m, R, dirs=12, n=9):
    """how much of the sky a point sees, h in metres"""
    s = np.zeros_like(h)
    for k in range(dirs):
        a = k * 2 * np.pi / dirs; m = np.zeros_like(h)
        for i in range(1, n + 1): q = R * (i / n) ** 1.7 + 1 / px_m; d = np.roll(h, (-int(round(np.sin(a) * q * px_m)), -int(round(np.cos(a) * q * px_m))), (0, 1)); m = np.maximum(m, (d - h) / q)
        s += 1 - m / np.sqrt(1 + m * m)
    return s / dirs

def match(x, m, s): return (x - x.mean()) / x.std() * s + m
def bands(L, S):  # [(sigma in px, weight)]: differences of gaussians of the log of the brightness
    l = np.log(np.maximum(L, 1e-4)); o = np.zeros_like(l); p = gb(l, S[0][0]) if S[0][0] > 0 else l
    for (a, w), (b, _) in zip(S, S[1:]): q = gb(l, b); d = p - q; o += w * d / d.std(); p = q
    return o
SG = (1, 2, 4, 8, 16, 32, 64)
def equal(new, old, lo, hi, k=1., first=0):
    """band by band (octaves of blur) the new map gets the strength of the old one times k, gain between lo and hi: what the distance shows (mountain faces use the rock at 82 m) stays as strong as before"""
    o = np.zeros_like(new); a, b = new, old
    for i, s in enumerate(SG): p, q = gb(a, s), gb(b, s); d = a - p; g = np.clip(k * (b - q).std() / max(d.std(), 1e-6), lo, hi) if i >= first else 1.; o += d * g; a, b = p, q
    return o + (a - a.mean()) * np.clip(k * b.std() / max(a.std(), 1e-6), lo, hi) + new.mean()
def pack(nm, col, h, W, ao, ro, amp, q, std=None, nstd=None, oute=None, ns=(.8, .55, 6., .7), calm=None):
    """col linear, h 0 mean in units of its own spread, amp metres per unit; takes mean colour from the old file"""
    old = lambda e: cv2.cvtColor(cv2.imread(f'{T}/old/{nm}_{e}.webp'), cv2.COLOR_BGR2RGB).astype(np.float32) / 255; oa = old('a')
    pm = N / W; hm = h * amp; f = gb(hm, ns[0]); c = gb(hm, ns[2]); d = lambda z: ((np.roll(z, -1, 1) - np.roll(z, 1, 1)) * pm / 2, (np.roll(z, -1, 0) - np.roll(z, 1, 0)) * pm / 2)
    (dx, dy), (bx, by) = d(f), d(c); dx = dx * ns[1] + bx * ns[3]; dy = dy * ns[1] + by * ns[3]
    # contrast: spread of the brightness (display values) like the old file times std; colour: mean of the old file, the hues of the picture stay
    L = luma(col); e = enc(L); t = luma(oa).std() * (std or 1); g = match(e, luma(oa).mean(), t); g = np.clip(equal(g, luma(oa), .4, 1., calm) if calm else g, .02, 1); k = lin(g) / np.maximum(L, 1e-4); col = col * k[..., None]
    for _ in range(4): col = col * (lin(oa).mean((0, 1)) / np.clip(col, 0, 1).mean((0, 1)))
    a = np.clip(enc(np.clip(col, 0, 1)), 0, 1)
    for _ in range(6 if nstd else 0): s = nstd / 127.5 / np.std(np.stack([dx, dy]) / np.sqrt(1 + dx * dx + dy * dy)); dx *= s; dy *= s
    l = 1 / np.sqrt(1 + dx * dx + dy * dy); on = old('n'); nx, ny = [np.clip(equal(v, u - .5, 1, 3, 1, 3), -.49, .49) for v, u in ((-dx * l * .5, on[..., 0]), (dy * l * .5, on[..., 1]))]; n = np.stack([nx + .5, ny + .5, np.sqrt(np.maximum(1 - 4 * (nx * nx + ny * ny), .02)) * .5 + .5], -1)
    om = old('m'); hh = np.clip(match(equal(match(h, .5, om[..., 2].std()), om[..., 2], .6, 3, 1, 3), om[..., 2].mean(), om[..., 2].std()), 0, 1); m = np.stack([np.clip(ao, 0, 1), np.clip(ro, 0, 1), hh], -1)
    O = oute or f'{A}{nm}'; tot = 0; was = 0
    for x, i, qq in (('a', a, q[0]), ('n', n, q[1]), ('m', m, q[2])):
        fn = f'{O}_{x}.webp'; from PIL import Image; Image.fromarray((np.clip(i, 0, 1) * 255 + .5).astype(np.uint8)).save(fn, quality=qq, method=6); tot += os.path.getsize(fn); was += os.path.getsize(f'{T}/old/{nm}_{x}.webp'); print(x, os.path.getsize(fn) >> 10, 'KB', 'mean', (i.mean((0, 1)) * 255).round().tolist(), 'std', (i.std((0, 1)) * 255).round(1).tolist())
    print(nm, 'total', tot >> 10, 'KB, before', was >> 10, 'KB')

def moss():
    W = 2.56; p = N / W; S = [source('moss2', 1.75 * p, .8), source('moss3', 1.35 * p, .8, .8, .75), source('moss1', 1.5 * p, .85)]; m = np.mean([luma(s).mean() for s in S]); S = [s * m / luma(s).mean() for s in S]; tone(S)
    c = lay([S[0], S[1], S[0], S[1], S[2]], 430, 5); L = luma(c); h = bands(L, [(0, .16), (1.2, .30), (3, .55), (8, .9), (22, .8), (48, 0)]); h /= h.std(); np.save(T + '/moss_h.npy', h); np.save(T + '/moss_c.npy', c)
    ao = .30 + .70 * horizon(gb(h, 1) * .014, p, .16) ** 1.3; ao = np.clip(match(ao, .92, .085), .25, 1); pack('moss', c, h, W, ao, .85 - .04 * smooth(-1, 1.5, h), .017, (80, 76, 68), std=1.5, nstd=44)
def rock():
    W = 32 / 15; p = N / W; S = [source('rock2', 2.1 * p, .7, .7), source('rock1', 2.1 * p, .8, .8, .8)]; m = np.mean([luma(s).mean() for s in S]); S = [s * m / luma(s).mean() for s in S]; tone(S, .8)
    c = lay([S[0], S[0], S[1]], 560, 3); L = luma(c); h = bands(L, [(0, .10), (1.0, .22), (2.5, .5), (7, .9), (20, 1.0), (55, 0)]); h = np.where(h > 0, h * .62, h); h = (h - h.mean()) / h.std()  # what is dark is a crack or an underside, what is pale is mostly only lichen
    ao = horizon(gb(h, 1) * .013, p, .12); ao = np.clip(match(ao, .80, .115), .2, 1); lich = smooth(1.2, 2.6, bands(L, [(0, .3), (1.5, .6), (6, .5), (18, 0)])); pack('rock', c, h, W, ao, np.clip(.72 + .05 * smooth(-.5, 1.5, h) + .06 * lich, 0, 1), .012, (80, 78, 68), std=1.25, nstd=38)
def turf():
    W = 3.2; p = N / W; S = [source('turf1', 3.2 * p, .8, .6)]; c = lay(S, 520, 4, tries=140); L = luma(c); h = bands(L, [(0, .30), (1.0, .45), (2.5, .6), (7, .8), (20, 1.0), (50, 0)]); h /= h.std()
    ao = .25 + .75 * horizon(gb(h, .8) * .03, p, .25); ao = np.clip(match(ao, .70, .15), .1, 1); pack('turf', c, h, W, ao, np.clip(.86 + .05 * smooth(1, -1.5, h), 0, 1), .03, (78, 74, 64), std=1.0, nstd=24, calm=1.08)
def floor():
    W = 2.56; p = N / W; S = [source('floor1', 2.6 * p, .8, .35), source('floor2', 2.6 * p, .8, .35)]; m = np.mean([luma(s).mean() for s in S]); S = [s * m / luma(s).mean() for s in S]; tone(S)
    for s in S: L = luma(s); f = 1 - .75 * smooth(2.6, 4.5, gr(L, 1.2) / m); s *= f[..., None]  # yellow leaves: seen, but not from afar
    c = lay([S[1], S[0]], 520, 6, tries=140); L = luma(c); L = np.minimum(L, gb(L, 12) * 2.); h = bands(L, [(0, .35), (1.0, .55), (2.5, .7), (7, .7), (20, .8), (50, 0)]); g = c[..., 1] / np.maximum(luma(c), 1e-4); h = h / h.std() + .5 * match(gb(g, 4), 0, 1); h /= h.std()  # moss stands a little over the needles
    ao = .25 + .75 * horizon(gb(h, .8) * .018, p, .18); ao = np.clip(match(ao, .68, .19), .1, 1); wet = smooth(.6, -1.6, h); pack('floor', c, h, W, ao, np.clip(.87 - .06 * wet, 0, 1), .018, (78, 74, 64), std=1.0, nstd=24)
def pebbles():
    W = 2.; p = N / W; S = [source('pebble1', 2. * p, .8, .5)]; c = lay(S, 520, 2, tries=120); L = luma(c); l = np.log(np.maximum(gb(L, 1.), 1e-4))
    h = bands(L, [(0, .06), (1.5, .30), (4, .8), (10, 1.0), (26, .5), (60, 0)]); h = np.where(h > 0, h * .75, h); h = (h - h.mean()) / h.std(); ao = np.clip(match(horizon(gb(h, 1) * .014, p, .10), .80, .14), .15, 1)
    pack('gravel', c, h, W, ao, np.clip(.46 - .06 * smooth(-1, 1, h), 0, 1), .014, (74, 74, 68), std=1.2, nstd=42, oute=T + '/pebbles')
# ---- 25.6 m of open country, 40 px a metre: colour + height, normal xy + outline of the stones + what grows there (as tools/geo/land.c packs them). Everything is read from the same picture, so lumps, stones and colours fit together
def turns(S): return [np.ascontiguousarray(np.rot90(s, k)) for s in S for k in range(4)]
def stones(name, m, px):
    """picture of m metres: finds the stones (grey, lighter than the gaps), gives each a flat top with steep sides; returns colour, stone 0..1, height in metres"""
    S = 1330; c = source(name, S / .943, .6, .6); S = c.shape[0]; pm = S / (m * .943); el = lambda k: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)); im = (np.clip(enc(c), 0, 1) * 255).astype(np.uint8)
    f = cv2.pyrMeanShiftFiltering(cv2.medianBlur(im, 5), 7, 16).astype(np.float32) / 255; L = luma(c); lf = luma(lin(f)); l = lf / gr(lf, 60); warm = (f[..., 0] - f[..., 2]) / np.maximum(luma(f), .02); w0 = np.percentile(warm, 35)
    M = ((l > .72 + .5 * np.maximum(warm - w0 - .12, 0)) & (warm < w0 + .30)).astype(np.uint8); M = cv2.morphologyEx(M, cv2.MORPH_CLOSE, el(5)); hole = cv2.connectedComponentsWithStats(1 - M, connectivity=4); M[np.isin(hole[1], np.flatnonzero(hole[2][:, 4] < 130)[0:]) & (hole[1] > 0)] = 1; M = cv2.morphologyEx(M, cv2.MORPH_OPEN, el(9)); d = cv2.distanceTransform(M, cv2.DIST_L2, 5)
    r = np.where(M > 0, 2., 1.).astype(np.float32)  # half the width of the stone a point belongs to: the largest disc that fits into the outline and covers the point
    for k in (3, 4, 6, 8, 11, 15, 20, 26, 34, 44, 56): r[cv2.distanceTransform((d < k).astype(np.uint8), cv2.DIST_L2, 5) < k] = k
    r = np.minimum(r, np.maximum(r, 1)); r = np.where(M > 0, r, 1); r = gr(r * M, 2.) / np.maximum(gr(M.astype(np.float32), 2.), .05); ok = (M > 0) & (r > 4.); d = np.where(ok, d, 0); f3 = gr(L, 2.); face = np.clip(f3 / np.maximum(gr(L * M, 14) / np.maximum(gr(M.astype(np.float32), 14), .02), 1e-4) - 1, -.4, .4)
    h = np.where(ok, r / pm * (.60 * smooth(0, .45, d / r) + .40 * gr(face, 1.5) * smooth(.1, .5, d / r) + .08), 0) + .010 * np.clip(luma(c) / gr(L, 20) - 1, -1, 1); h = gr(h.astype(np.float32), 1.1); o = np.dstack([c, gr(ok.astype(np.float32), .8), h]); q = int(m * .943 * px); print(name, 'stones cover %.2f' % ok.mean())
    if '-v' in sys.argv: v = np.clip(enc(c), 0, 1); v[..., 0] = np.where(ok, v[..., 0], .6 * v[..., 0] + .3); v = np.hstack([v, np.repeat((np.clip(h, 0, 9) / h.max())[..., None], 3, -1)]); cv2.imwrite(f'{T}/seg_{name}.jpg', (v[..., ::-1] * 255).astype(np.uint8))
    return np.dstack([cv2.resize(o[..., i:j], (q, q), interpolation=cv2.INTER_AREA) for i, j in ((0, 3), (3, 5))])
def sdist(m, px):  # signed distance to the outline in metres, on the torus
    b = 64; e = cv2.copyMakeBorder((m > .5).astype(np.uint8), b, b, b, b, cv2.BORDER_WRAP); return ((cv2.distanceTransform(e, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - e, cv2.DIST_L2, 5))[b:-b, b:-b] - (e[b:-b, b:-b] - .5)) / px
def packland(nm, col, h, out, plants, std, nstd, q, calm=None):
    """h in metres; the mean colour, the middle and the spread of the height come from the old file"""
    rd = lambda e: cv2.cvtColor(cv2.imread(f'{T}/old/{nm}_{e}.webp', cv2.IMREAD_UNCHANGED), cv2.COLOR_BGRA2RGBA).astype(np.float32) / 255; oa = rd('a'); on = rd('n'); al = np.clip(match(equal(match(h, .3, oa[..., 3].std()), oa[..., 3], .7, 2, 1, 2), oa[..., 3].mean(), oa[..., 3].std()), 0, 1); hm = al * 1.02
    f = gb(hm, .7); dx = (np.roll(f, -1, 1) - np.roll(f, 1, 1)) * 20; dy = (np.roll(f, -1, 0) - np.roll(f, 1, 0)) * 20
    for _ in range(6): s = nstd / 127.5 / np.std(np.stack([dx, dy]) / np.sqrt(1 + dx * dx + dy * dy)); dx *= s; dy *= s
    l = 1 / np.sqrt(1 + dx * dx + dy * dy); L = luma(col); e = enc(L); g = match(e, luma(oa[..., :3]).mean(), luma(oa[..., :3]).std() * std); g = np.clip(equal(g, luma(oa[..., :3]), .4, 1., calm) if calm else g, .02, 1); col = col * (lin(g) / np.maximum(L, 1e-4))[..., None]
    for _ in range(4): col = col * (lin(oa[..., :3]).mean((0, 1)) / np.clip(col, 0, 1).mean((0, 1)))
    nx, ny = [np.clip(equal(v, u - .5, 1, 2.2, 1, 3), -.49, .49) for v, u in ((-dx * l * .5, on[..., 0]), (dy * l * .5, on[..., 1]))]; a = np.dstack([enc(np.clip(col, 0, 1)), al]); n = np.dstack([nx + .5, ny + .5, np.clip(.5 + out / .5, 0, 1), np.clip(plants, 0, 1)]); from PIL import Image; tot = was = 0
    for x, i, qq, aq in (('a', a, q[0], 76), ('n', n, q[1], 64)):
        fn = f'{A}{nm}_{x}.webp'; Image.fromarray((np.clip(i, 0, 1) * 255 + .5).astype(np.uint8)).save(fn, quality=qq, method=6, exact=True, alpha_quality=aq); tot += os.path.getsize(fn); was += os.path.getsize(f'{T}/old/{nm}_{x}.webp'); print(nm, x, os.path.getsize(fn) >> 10, 'KB mean', (i.mean((0, 1)) * 255).round().tolist(), 'std', (i.std((0, 1)) * 255).round(1).tolist(), 'before', (dict(a=oa, n=on)[x].mean((0, 1)) * 255).round().tolist(), (dict(a=oa, n=on)[x].std((0, 1)) * 255).round(1).tolist())
    print(nm, 'total', tot >> 10, 'KB, before', was >> 10, 'KB')
def oldlow(nm, s): a = cv2.imread(f'{T}/old/{nm}_a.webp', cv2.IMREAD_UNCHANGED)[..., 3].astype(np.float32) / 255 * 1.02; a = gb(a, s); return a - a.mean()
def block():
    px = 40; S = [stones(k, m, px) for k, m in (('block1', 10.5), ('block2', 12.5)) if os.path.exists(f'{T}/raw/{k}.webp')]; m = np.mean([luma(s[..., :3]).mean() for s in S])
    for s in S: s[..., :3] *= m / luma(s[..., :3]).mean()
    c = lay(turns(S), 300, 8, tries=120, more=3); st, h = c[..., 3], c[..., 4]; c = c[..., :3]; np.save(T + '/block.npy', np.dstack([c, st, h])); g = c[..., 1] / np.maximum(c[..., 0], 1e-4); moss_ = smooth(.985, 1.05, gb(g, 1.5)) * smooth(.80, .66, gb(c[..., 2] / np.maximum(c[..., 0], 1e-4), 1.5)) * (1 - st); print('moss between the stones %.2f' % moss_.mean())
    packland('block', c, h + .35 * oldlow('block', 40), sdist(st, px), .25 * gb(moss_, 1), 1.25, 42, (74, 72))
def moor():
    px = 40; S = [source('moor2', 10.5 * px, .8, .4), source('moor3', 12.5 * px, .8, .4)]; m = np.mean([luma(s).mean() for s in S]); S = [s * m / luma(s).mean() for s in S]; tone(S, .7); V = turns(S); c = lay(V, 300, 12, tries=120, more=3)
    L = luma(c); h = bands(L, [(0, .05), (.8, .22), (2, .55), (5, 1.0), (12, .9), (28, .3), (60, 0)]); h = np.where(h > 0, h * .8, h); h = (h - h.mean()) / h.std() * .085 + 1.0 * oldlow('moor', 30); r = gb(c[..., 0] / np.maximum(c[..., 1], 1e-4), 1.6); dk = gb(np.log(np.maximum(L, 1e-4)), 1.2); dk = dk - gb(dk, 20)
    r = gb(r, 4); r = (r - r.mean()) / r.std(); k = .25 + .26 * smooth(.35, 1.5, r) - .09 * smooth(-.35, -.75, dk); k, c, h = wet('moor', .16, .115, k, c, h, .50, (1.15, 1.0, .70), .10); out, c, h = scatter(c, h, 62, 3); packland('moor', c, h, out, np.where(out > 0, 0, gb(k.astype(np.float32), 1)), 1.35, 27, (74, 72))
def heath():
    px = 40; S = [source('heath1', 10.5 * px, .8, .4), source('heath2', 12.5 * px, .8, .5)]; m = np.mean([luma(s).mean() for s in S]); S = [s * m / luma(s).mean() for s in S]; tone(S, .6); c = lay(turns(S), 300, 21, tries=120, more=3)
    L = luma(c); b = gb(np.log(np.maximum(L, 1e-4)), 2.2); lo = b - np.median(b); r = gb(c[..., 0] / np.maximum(c[..., 1], 1e-4), 2.2); bl = gb(c[..., 2] / np.maximum(c[..., 0], 1e-4), 2.); r = r - np.median(r); bl = bl - np.median(bl)
    peat = smooth(.16, .34, bl) * smooth(-.1, -.4, lo); hea = smooth(-.12, -.38, lo) * smooth(-.05, .01, r) * (1 - peat); mos = smooth(-.005, -.06, r) * (1 - hea) * (1 - peat) * smooth(.45, .1, lo); k = .48 + .30 * hea - .24 * mos; k = k * (1 - .9 * peat)
    h = bands(L, [(0, .08), (.8, .30), (2, .7), (5, 1.0), (12, .6), (28, .2), (60, 0)]); h = h / h.std() * .07 + .09 * gb(hea, 3) - .05 * mos - .10 * gb(peat, 2) + 1.0 * oldlow('heath', 30); k, c, h = wet('heath', .24, .10, k, c, h, .42, (1.12, 1.0, .78), .05); out, c, h = scatter(c, h, 95, 5); print('heather %.2f moss %.2f peat %.2f' % (hea.mean(), mos.mean(), peat.mean()))
    packland('heath', c, h, out, np.where(out > 0, 0, gb(k.astype(np.float32), .8)), 1.35, 33, (74, 72))
def wet(nm, a, b, k, c, h, dark, hue, down):
    """pools and bare peat stay where the old piece has them (its plants channel): the shader lays black water there"""
    o = cv2.imread(f'{T}/old/{nm}_n.webp', cv2.IMREAD_UNCHANGED).astype(np.float32) / 255; m = gb(smooth(a, b, gb(o[..., 3], 1.)) * smooth(.45, .25, o[..., 0]), 1.2); print(nm, 'pools and peat %.3f' % m.mean()); L = luma(c); hu = np.float32(hue); hu = hu / luma(hu)
    d = (L ** .6 * L.mean() ** .4 * dark)[..., None] * hu; return k * (1 - m) + min(b, .11) * m, c * (1 - m[..., None]) + d * m[..., None], h - down * m
def scatter(c, h, n, seed):
    """stones taken out of the stone field, half sunk into the growth"""
    r = np.random.default_rng(seed); B = np.load(T + '/block.npy'); m = (B[..., 3] > .5).astype(np.uint8); k, lab, stat, _ = cv2.connectedComponentsWithStats(m, connectivity=4); ok = [i for i in range(1, k) if 40 < stat[i, 4] < 900 and max(stat[i, 2:4]) < 44 and stat[i, 4] > .55 * stat[i, 2] * stat[i, 3] and stat[i, 0] > 3 and stat[i, 1] > 3 and stat[i, 0] + stat[i, 2] < N - 3 and stat[i, 1] + stat[i, 3] < N - 3]
    M = np.zeros((N, N), np.float32); c = c.copy(); h = h.copy(); ratio = luma(c).mean() / luma(B[..., :3]).mean(); size = np.array([stat[i, 4] for i in ok]); pr = 1 / np.sqrt(size); pr /= pr.sum(); near = r.random((7, 2)) * N  # they lie in loose groups
    for j in range(n):
        i = r.choice(ok, p=pr); x, y, w, hh, _a = stat[i]; e = 3; b = B[y - e:y + hh + e, x - e:x + w + e]; mm = (lab[y - e:y + hh + e, x - e:x + w + e] == i).astype(np.float32); t = r.integers(4); b = np.rot90(b, t); mm = np.rot90(mm, t).copy(); q = near[r.integers(7)] + r.normal(0, 90, 2) if r.random() < .6 else r.random(2) * N
        I = np.ix_((int(q[0]) + np.arange(mm.shape[0])) % N, (int(q[1]) + np.arange(mm.shape[1])) % N); 
        if M[I].max() > .1: continue
        z = cv2.GaussianBlur(mm, (0, 0), .7); base = (h[I] * mm).sum() / mm.sum(); hs = b[..., 4]; rise = r.uniform(.45, .8); H_ = base + (hs - hs[mm > 0].mean() * (1 - rise)); z = z * smooth(-.01, .02, H_ - h[I]); c[I] = c[I] * (1 - .45 * cv2.GaussianBlur(mm, (0, 0), 2.2) * (1 - z))[..., None] * (1 - z)[..., None] + b[..., :3] * ratio * 1.05 * z[..., None]; h[I] = h[I] * (1 - z) + np.maximum(H_, h[I]) * z; M[I] = np.maximum(M[I], z)
    return sdist(M, 40), c, h
def tone(S, k=.6):  # bring the pictures of one material closer to one another in hue
    g = np.mean([s.mean((0, 1)) for s in S], 0)
    for s in S: s *= (g / s.mean((0, 1))) ** k
if __name__ == '__main__': globals()[sys.argv[2]]()
