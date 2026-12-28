# python3 tests/audio/analyze.py <dir> [<dir to compare>] [--spec sheet.png] [--only a,b]
# Per scene: LUFS integrated / loudest 3 s, true peak dB, crest, share of energy per band, sharpness (DIN 45692 weighting on a simple bark loudness),
# roughness proxy (30..150 Hz envelope modulation over bark bands), strongest tone above 2 kHz over its surroundings, clicks, DC, texture periodicity.
import sys, os, numpy as np, soundfile as sf, warnings; warnings.filterwarnings('ignore')
import pyloudnorm as pyln
from scipy.signal import welch, butter, sosfilt, resample_poly, hilbert, stft
a = sys.argv[1:]; spec = a[a.index('--spec') + 1] if '--spec' in a else None; only = a[a.index('--only') + 1].split(',') if '--only' in a else None
dirs = [x for i, x in enumerate(a) if not x.startswith('--') and (i == 0 or a[i - 1] not in ('--spec', '--only'))]
SR = 48000; bark_f = np.array([100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320, 2700, 3150, 3700, 4400, 5300, 6400, 7700, 9500, 12000, 15500]); lo = np.r_[20, bark_f[:-1]]
def load(d, n): x, _ = sf.read(f'{d}/{n}.wav'); return x
def lufs(x):
    m = pyln.Meter(SR); w = SR * 3; I = m.integrated_loudness(x); s = [m.integrated_loudness(x[i:i + w]) for i in range(0, max(1, len(x) - w), SR)]; return I, max(s)
def bark(x):
    f, P = welch(x, SR, nperseg=8192); P = P * 10 ** (np.interp(f, [20, 100, 500, 1000, 3000, 5000, 10000, 16000], [-40, -19, -3, 0, 1.2, .5, -2.5, -7]) / 10); E = np.array([P[(f >= a) & (f < b)].sum() * f[1] for a, b in zip(lo, bark_f)])
    for i in range(1, 24): E[i] = max(E[i], E[i - 1] * 10 ** -1.3)
    return (E / 1e-10) ** .23
def sharp(x):
    N = np.maximum(bark(x) - .9, 0); z = np.arange(24) + .5; g = np.where(z > 15.8, .15 * np.exp(.42 * (z - 15.8)) + .85, 1); return .11 * (N * g * z).sum() / N.sum()
def rough(x):
    N = np.maximum(bark(x) - .9, 0); r = 0
    for i in range(0, 20):
        y = sosfilt(butter(2, [max(lo[i], 25), bark_f[i]], 'bp', fs=SR, output='sos'), x); e = np.abs(hilbert(y[:SR * 8])); e = resample_poly(e, 1, 40); m = e.mean() + 1e-9; f, P = welch(e - m, 1200, nperseg=1200); w = np.exp(-((np.log(np.maximum(f, 1) / 70)) / .55) ** 2); r += N[i] / N.sum() * np.sqrt((P * w).sum() * f[1]) / m
    return r
def tone(x):
    best = (0, 0)
    for i in range(0, max(1, len(x) - SR), SR // 2):
        s = x[i:i + 16384]; 
        if len(s) < 16384: break
        S = np.abs(np.fft.rfft(s * np.hanning(len(s)))) ** 2; f = np.fft.rfftfreq(len(s), 1 / SR); tot = S.sum() + 1e-12
        S3 = np.convolve(S, np.ones(3), 'same'); k = 120; med = np.convolve(S, np.ones(k), 'same') / k * 3
        q = (f > 2000) & (f < 12000) & (10 * np.log10(S3 / tot + 1e-15) > -48); 
        if q.any(): p = np.where(q, S3 / med, 0); j = p.argmax(); v = 10 * np.log10(p[j]); best = max(best, (v, f[j]))
    return best
def clicks(x): # sample jumps far out of the local high band level
    y = np.abs(sosfilt(butter(4, 7000, 'hp', fs=SR, output='sos'), x)); w = 960; n = len(y) // w; b = y[:n * w].reshape(n, w); r = np.sqrt((b ** 2).mean(1)) + 2e-5; pk = b.max(1); nb = np.minimum(np.r_[r[0], r[:-1]], np.r_[r[1:], r[-1]]); return int(((pk > 14 * nb) & (pk > .004)).sum())
def period(x): # strongest repeat of the band envelopes, lag 0.6..7 s
    f, t, Z = stft(x, SR, nperseg=2048, noverlap=1024); A = np.log(np.abs(Z)[4:400:6] + 1e-5); A = A - A.mean(1, keepdims=True); n = A.shape[1]; F = np.fft.rfft(A, 2 * n, axis=1); c = np.fft.irfft((np.abs(F) ** 2).sum(0)); c = c / c[0]; dt = 1024 / SR; i0, i1 = int(.6 / dt), min(int(7 / dt), int(n * .7)); j = i0 + c[i0:i1].argmax(); return c[j], j * dt
names = [n for n in ['idle', 'start', 'sweep', 'part', 'pull', 'overrun', 'cruise', 'cruise120', 'hand', 'puddle', 'scrape', 'crash', 'gravel', 'rain', 'slowmo', 'pause', 'limit', 'brake', 'drive', 'drift', 'real', 'demo'] if os.path.exists(f'{dirs[0]}/{n}.wav') and (not only or n in only)]
B = [(20, 60), (60, 160), (160, 400), (400, 1000), (1000, 2500), (2500, 6000), (6000, 16000)]
print('scene      |  LUFS  max3s  TP dB crest |' + ''.join(f'{b[0]:>6}-' for b in B) + ' dB of total | sharp rough | tone>2k      | clicks   DC    | repeat')
for n in names:
    for d in dirs:
        x = load(d, n); m = x.mean(1); I, S = lufs(x); tp = 20 * np.log10(np.abs(resample_poly(x, 4, 1)).max() + 1e-9); cr = 20 * np.log10(np.abs(x).max() / np.sqrt((x ** 2).mean())); f, P = welch(m, SR, nperseg=8192); T = P[f > 20].sum(); t = tone(m); p = period(m)
        print(f'{n if d == dirs[0] else " vs":10} | {I:6.1f} {S:6.1f} {tp:6.1f} {cr:5.1f} |' + ''.join(f'{10 * np.log10(P[(f >= a) & (f < b)].sum() / T + 1e-9):7.1f}' for a, b in B) + f'             | {sharp(m):4.2f}  {rough(m):4.2f} | {t[0]:4.1f} @{t[1]:6.0f} | {clicks(x[:, 0]) + clicks(x[:, 1]):4d} {m.mean():8.0e} | {p[0]:.2f} @{p[1]:.1f}s')
# engine orders on the sweeps: rpm 900 -> 7400 in 12 s, resampled to crank angle
O = [.5, 1, 1.5, 2, 2.5, 3, 3.5, 4.5, 6, 7.5, 9, 10.5, 12, 15, 18]
for n in ['sweep', 'part']:
    if n not in names: continue
    print(f'\n{n}: level of engine orders re order 3, dB   ' + ' '.join(f'{o:>5}' for o in O) + '   floor')
    for rpm in [1500, 2500, 3500, 4500, 5500, 6500, 7200]:
        for d in dirs:
            x = load(d, n); ts = np.arange(len(x)) / SR; rev = (900 * ts + (6500 / 12) * ts ** 2 / 2) / 60; t = (rpm - 900) / 6500 * 12; r0 = np.interp(t, ts, rev); k = 256; rr = r0 + (np.arange(k * 32) - k * 16) / k
            g = np.interp(rr, rev, ts); S = np.sqrt(np.mean([np.abs(np.fft.rfft(np.interp(g, ts, x[:, e]) * np.hanning(k * 32))) ** 2 for e in (0, 1)], 0)); q = lambda o: S[int(o * 32) - 1:int(o * 32) + 2].max(); fl = np.median(np.concatenate([S[int(o * 32) + 6:int(o * 32) + 11] for o in np.arange(1, 9, .5)])); z = q(3)
            print(f'{rpm if d == dirs[0] else "vs":>6}  3rd {20 * np.log10(z / (k * 8)):6.1f} dBFS                   ' + ' '.join(f'{20 * np.log10(q(o) / z):5.0f}' for o in O) + f'   {20 * np.log10(fl / z):5.0f}')
if spec:
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    k = len(dirs); fig, ax = plt.subplots(-(-len(names) // (4 // k)), 4, figsize=(17, 2.5 * -(-len(names) // (4 // k))), dpi=70, squeeze=False); ax = ax.ravel(); [q.axis('off') for q in ax]
    for i, n in enumerate(names):
        for j, d in enumerate(dirs): q = ax[i * k + j]; q.axis('on'); q.specgram(load(d, n).mean(1) + 1e-7 * np.random.randn(len(load(d, n))), NFFT=4096, Fs=SR, noverlap=3072, vmin=-115, vmax=-40, cmap='magma'); q.set_yscale('symlog', linthresh=250); q.set_ylim(20, 14000); q.set_title(f'{n}  {os.path.basename(d.rstrip("/"))}', fontsize=9); q.tick_params(labelsize=6)
    plt.tight_layout(pad=.4); plt.savefig(spec)
