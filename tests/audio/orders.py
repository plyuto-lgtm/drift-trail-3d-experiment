# How an engine clip is built: python3 tests/audio/orders.py <file.wav>:<rpm guess>[:start:length] ...
# Follows the crank by the phase of its strongest order, resamples to crank angle and tells what repeats every cycle (the note)
# from what does not (gas noise, uneven firing). Works on recordings and on renders alike, so they can be laid side by side.
import sys, numpy as np, soundfile as sf
from scipy.signal import butter, sosfiltfilt, welch, resample_poly
BANDS = [(40, 120), (120, 300), (300, 700), (700, 1500), (1500, 3000), (3000, 6000), (6000, 11000)]
def crank(m, sr, rpm, fire=3):
    n = len(m); W = int(sr * .18); H = int(sr * .02); w = np.hanning(W); T = []; F = []
    lo = m; f = np.fft.rfftfreq(W * 4, 1 / sr); g0 = rpm / 120; cyc = np.linspace(g0 * .8, g0 * 1.25, 900)
    ks = np.arange(1, 13) * fire
    def score(s, c):
        S = np.log(np.abs(np.fft.rfft(s * w, W * 4)) + 1e-7); S = S - np.median(S); r = 0
        for k in ks: r = r + np.interp(c * k * 1., f, np.maximum(S, 0)) * (c * k < 3500)
        for k in range(1, 40): r = r + .25 * np.interp(c * k, f, np.maximum(S, 0)) * (c * k < 3500)
        return r
    prev = None
    for i in range(0, n - W, H):
        c = cyc if prev is None else np.linspace(prev * .97, prev * 1.03, 121); r = score(lo[i:i + W], c); prev = c[r.argmax()] if prev is None else prev + .5 * (c[r.argmax()] - prev); T.append((i + W / 2) / sr); F.append(prev)
    t = np.arange(n) / sr; f0 = np.interp(t, T, F); ph = np.cumsum(f0) / sr
    # refine with the strongest order
    best = max(range(1, 25), key=lambda k: np.abs(np.mean((m * np.exp(-2j * np.pi * k * ph)).reshape(-1)[:n // 2048 * 2048].reshape(-1, 2048).mean(1) ** 1 * 1)).real if False else np.sqrt(np.mean(np.abs((m * np.exp(-2j * np.pi * k * ph))[:n // 2048 * 2048].reshape(-1, 2048).mean(1)) ** 2)))
    for _ in range(2):
        z = m * np.exp(-2j * np.pi * best * ph); s = butter(2, max(4, .12 * rpm / 120), fs=sr, output='sos'); z = sosfiltfilt(s, z.real) + 1j * sosfiltfilt(s, z.imag); a = np.unwrap(np.angle(z)) / (2 * np.pi * best); ph = ph + a
    return ph, best
def look(path, rpm, a=0, l=None, fire=3):
    x, sr = sf.read(path, always_2d=True); m = x.mean(1)[int(a * sr):int((a + l) * sr) if l else None]
    if sr != 48000: from math import gcd; g = gcd(48000, sr); m = resample_poly(m, 48000 // g, sr // g); sr = 48000
    m = m / (np.sqrt(np.mean(m ** 2)) + 1e-12); ph, best = crank(m, sr, rpm, fire); K = 1024; c0, c1 = int(np.ceil(ph[50])), int(ph[-50]); mono = np.maximum.accumulate(ph)
    g = np.interp(np.arange(c0 * K, c1 * K) / K, mono, np.arange(len(m))); Y = np.interp(g, np.arange(len(m)), m).reshape(-1, K); C = len(Y); r = (c1 - c0) / ((g[-1] - g[0]) / sr) * 120
    win = 9; ker = np.ones(win) / win; avg = np.apply_along_axis(lambda v: np.convolve(np.pad(v, win // 2, 'edge'), ker, 'valid'), 0, Y); res = (Y - avg) * np.sqrt(win / (win - 1)); fs = K * r / 120
    def bp(y, lo, hi): y = y.reshape(-1); return sosfiltfilt(butter(3, [lo, min(hi, fs * .45)], 'bp', fs=fs, output='sos'), y)
    out = dict(rpm=r, best=best / 2, cycles=C); tot = np.mean(Y ** 2); B = []; H = []; EV = []; CR = []
    for lo, hi in BANDS:
        if lo > fs * .4: B.append(np.nan); H.append(np.nan); CR.append(np.nan); continue
        b = bp(Y, lo, hi); s = bp(avg, lo, hi); q = bp(res, lo, hi); B.append(10 * np.log10(np.mean(b ** 2) / tot)); H.append(10 * np.log10(np.mean(s ** 2) / np.mean(q ** 2))); e = np.abs(b); CR.append(20 * np.log10(np.percentile(e, 99.9) / np.sqrt(np.mean(b ** 2))))
    out['band'], out['hnr'], out['crest'] = B, H, CR
    S = np.sqrt(np.mean(np.abs(np.fft.rfft(Y[:C // 8 * 8].reshape(-1, 8 * K) * np.hanning(8 * K), axis=1)) ** 2, 0)); od = lambda o: S[int(o * 16) - 1:int(o * 16) + 2].max(); out['ord'] = {o: 20 * np.log10(od(o) / max(od(q) for q in (3, 6, 9))) for o in [.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7.5, 9, 10.5, 12, 13.5, 15, 18, 21, 24]}
    hp = bp(Y, 150, 11000).reshape(Y.shape); six = np.sqrt(np.mean(hp[:, :K // 6 * 6].reshape(C, 6, -1) ** 2, 2)); out['cov'] = 100 * np.std(six / six.mean(0), 0).mean(); out['fire'] = 20 * np.log10(np.abs(hp).max() / np.sqrt(np.mean(hp ** 2)))
    return out
if __name__ == '__main__':
    R = []
    for a in sys.argv[1:]:
        p = a.rsplit(':', a.count(':')); f = p[0]; q = [float(v) for v in p[1:]]; fire = int(q.pop(3)) if len(q) > 3 else 3; o = look(f, *q[:3], fire=fire); o['n'] = f.split('/')[-1][:22]; R.append(o)
    print('clip                    rpm  cyc | band level dB  ' + ' '.join(f'{b[0]:>5}' for b in BANDS) + ' | note over noise ' + ' '.join(f'{b[0]:>5}' for b in BANDS) + ' | crest ' + ' '.join(f'{b[0]:>5}' for b in BANDS) + ' | cov% peak')
    for o in R: print(f"{o['n']:22} {o['rpm']:5.0f} {o['cycles']:4d} |                " + ' '.join(f'{v:5.0f}' for v in o['band']) + ' |                 ' + ' '.join(f'{v:5.1f}' for v in o['hnr']) + ' |       ' + ' '.join(f'{v:5.1f}' for v in o['crest']) + f" | {o['cov']:4.1f} {o['fire']:4.1f}")
    print('\norders re the strongest of 3/6/9   ' + ' '.join(f'{k:>4}' for k in R[0]['ord']))
    for o in R: print(f"{o['n']:22} {o['rpm']:5.0f}       " + ' '.join(f'{v:4.0f}' for v in o['ord'].values()))
