# Builds assets/audio/bank.mp3 + bank.json from CC0 recordings (sources and licences: assets/CREDITS.md).
#   python3 -I tests/audio/build_bank.py <folder with the cloned source repositories> <game root>
# One mono sprite. A sync click at 50 ms lets the player find the real start, whatever padding the mp3 decoder adds.
import sys, os, json, subprocess, numpy as np
from scipy.signal import butter, sosfiltfilt, iirnotch, filtfilt
SRC, ROOT = sys.argv[1], sys.argv[2]; SR = 44100
L, E, K = 'lavenderdotpet_cc0-public-domain-sounds/', 'karolpiczak_esc-50/audio/', 'KenneyNL_Starter-Kit-Racing/audio/'
R, W, F, I = L + '40-cc0-water-splash-slime-sfx/', L + '100-CC0-wood-metal-SFX/', L + '75-cc0-breaking-falling-hit-sfx/', L + 'kenney_impactsounds/Audio/'
# name: file, high-pass Hz, from s, to s, kind (loop = level by rms, hit = level by peak)
CL = [
 ('roofA', E + '2-73260-A-10.wav', 130, 0, 5, 'loop'), ('roofB', E + '3-140774-A-10.wav', 130, 0, 5, 'loop'), ('roofC', E + '3-132852-A-10.wav', 160, 0, 5, 'loop'), ('rainOut', E + '4-163264-A-10.wav', 220, 0, 5, 'loop'),
 ('road', E + '3-143929-A-10.wav', 32, 0, 5, 'loop'),
 ('skid', K + 'skid.ogg', 300, 0, 9, 'loop'),
 *[(f'splash{i}', R + f'splash_{n}.ogg', 60, 0, 1.4, 'hit') for i, n in enumerate(['01', '03', '05', '07', '13'])],
 *[(f'plate{i}', I + f'impactPlate_heavy_00{i}.ogg', 35, 0, 1, 'hit') for i in range(3)], *[(f'soft{i}', I + f'impactSoft_heavy_00{i}.ogg', 30, 0, 1, 'hit') for i in range(2)], *[(f'punch{i}', I + f'impactPunch_heavy_00{i}.ogg', 30, 0, 1, 'hit') for i in range(2)],
 ('slam', W + 'metal_slam_01.ogg', 40, 0, 1, 'hit'), *[(f'sheet{i}', W + f'metal_sheet_0{n}.ogg', 60, 0, 1, 'hit') for i, n in enumerate([1, 3, 5])], ('fall0', W + 'metal_falling_01.ogg', 100, 0, 2, 'hit'),
 ('glass0', E + '3-203371-A-39.wav', 120, 0, 1.25, 'hit'), ('glass1', E + '3-203375-A-39.wav', 120, 0, 1.5, 'hit'), ('glass2', E + '2-141563-A-39.wav', 120, 0.1, 1.7, 'hit'),
 *[(f'crunch{i}', I + f'footstep_snow_00{i}.ogg', 60, 0, 1, 'hit') for i in range(5)], *[(f'rock{i}', F + f'bfh1_rock_falling_0{n}.ogg', 80, 0, 1, 'hit') for i, n in enumerate([1, 2, 4])],
]
def load(f):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(SRC, f), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).astype(float)
gap = np.zeros(int(.06 * SR)); head = np.zeros(int(.2 * SR)); head[int(.05 * SR)] = .9; head[int(.05 * SR) + 1] = -.9
out, idx, n = [head], {}, len(head)
for name, f, hp, a, b, kind in CL:
    x = load(f); x = np.pad(x, 2000)
    x = sosfiltfilt(butter(2, hp, 'hp', fs=SR, output='sos'), x)[2000:-2000]; x = x[int(a * SR):int(b * SR)]
    e = np.abs(x); th = e.max() * (.02 if kind == 'hit' else .004); w = np.where(e > th)[0]; x = x[max(0, w[0] - 40):w[-1] + 200]
    if kind == 'loop':
        if name == 'road':  # take out engine hum lines so that only tyres, water and air stay
            for _ in range(8):
                S = np.abs(np.fft.rfft(x * np.hanning(len(x)))); fr = np.fft.rfftfreq(len(x), 1 / SR); sm = np.convolve(S, np.ones(61) / 61, 'same'); q = (fr > 45) & (fr < 900); i = np.argmax(np.where(q, S / sm, 0))
                if S[i] / sm[i] < 5.5: break
                x = filtfilt(*iirnotch(fr[i], 25, SR), x)
        # flatten slow level changes, so random grains join without steps
        m = int(.4 * SR); env = np.sqrt(np.convolve(np.pad(x * x, m, 'edge'), np.hanning(m) / np.hanning(m).sum(), 'same')[m:-m]) + 1e-5; x = x / np.maximum(env, env.max() * .2) if not name.startswith('skid') else x / np.maximum(env, env.max() * .35)
        x *= .1 / np.sqrt((x * x).mean()); x = np.tanh(x * 1.1) / 1.1
    else: x *= .7 / np.abs(x).max()
    k = 60; x[:k] *= np.linspace(0, 1, k); x[-400:] *= np.linspace(1, 0, 400)
    idx[name] = [round((n - .05 * SR) / SR, 6), round(len(x) / SR, 6)]; out += [x, gap]; n += len(x) + len(gap)
x = np.concatenate(out); d = os.path.join(ROOT, 'assets/audio'); os.makedirs(d, exist_ok=True)
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '160k', '-cutoff', '16000', os.path.join(d, 'bank.mp3')], stdin=subprocess.PIPE); p.communicate(x.astype(np.float32).tobytes())
json.dump({'note': 'seconds from the sync click: [start, length]', 'clips': idx}, open(os.path.join(d, 'bank.json'), 'w'))
print(f'{n / SR:.1f} s, {os.path.getsize(os.path.join(d, "bank.mp3")) / 1024:.0f} kB, {len(idx)} clips')
