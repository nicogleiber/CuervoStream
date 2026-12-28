# Genera los sonidos incluidos en la botonera (envivo/web/sfx). Son sintetizados: no dependen de terceros.
import os, subprocess, numpy as np
SR = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'envivo', 'web', 'sfx')
rng = np.random.default_rng(7)

def t(s): return np.arange(int(SR * s)) / SR
def noise(s): return rng.uniform(-1, 1, int(SR * s))
def band(x, lo, hi):
    f = np.fft.rfft(x); hz = np.fft.rfftfreq(len(x), 1 / SR)
    f *= 1 / (1 + (lo / np.maximum(hz, 1)) ** 4) / (1 + (hz / hi) ** 4)
    return np.fft.irfft(f, len(x))
def place(buf, x, at):
    i = int(at * SR); n = min(len(x), len(buf) - i)
    if n > 0: buf[i:i + n] += x[:n]
def env(x, attack, decay):
    n = np.arange(len(x)) / SR
    return x * np.minimum(1, n / attack) * np.exp(-n / decay)
def tone(f, s, harmonics=(1,)):
    return sum(a * np.sin(2 * np.pi * f * (i + 1) * t(s)) for i, a in enumerate(harmonics))

def ting():
    x = sum(a * np.sin(2 * np.pi * f * t(1.8)) * np.exp(-t(1.8) / d) for f, a, d in [(2093, 1, .55), (4186, .35, .3), (6280, .15, .18), (2105, .3, .5)])
    return x * np.minimum(1, t(1.8) / .002)

def aplausos():
    buf = np.zeros(int(SR * 4.5))
    for _ in range(38):  # cada persona aplaude a su ritmo
        rate, tone_hz, when, gain = rng.uniform(3.2, 5), rng.uniform(900, 2400), rng.uniform(0, .5), rng.uniform(.3, 1)
        while when < 4.3:
            clap = env(band(noise(.05), tone_hz * .6, tone_hz * 2.2), .001, .008)
            place(buf, clap * gain, when); when += 1 / rate * rng.uniform(.9, 1.1)
    n = np.arange(len(buf)) / SR
    return buf * np.minimum(1, n / .4) * np.clip((4.5 - n) / 1.3, 0, 1)

def voice(f0, s, formants):
    ph = 2 * np.pi * np.cumsum(f0) / SR
    glottis = sum(np.sin(k * ph) / k ** 1.1 for k in range(1, 26))
    breath = noise(s) * .5
    return sum(g * band(glottis + breath, f * .85, f * 1.15) for f, g in formants)

def risas():
    buf = np.zeros(int(SR * 3.6))
    for _ in range(14):
        base, when, gain = rng.uniform(130, 330), rng.uniform(0, .7), rng.uniform(.3, 1)
        step = rng.uniform(.17, .24)
        for k in range(int(rng.integers(5, 11))):
            s = step * .75
            f0 = base * (1.25 - .04 * k) * np.linspace(1.08, .9, int(SR * s))
            shift = rng.uniform(.9, 1.2)
            ha = voice(f0, s, [(750 * shift, 1), (1250 * shift, .7), (2700, .25)])
            shape = np.sin(np.pi * np.linspace(0, 1, len(ha))) ** .7
            place(buf, ha * shape * gain * (1 - k / 14), when); when += step
    n = np.arange(len(buf)) / SR
    return buf * np.clip((3.6 - n) / 1, 0, 1)

def snare():
    return env(band(noise(.12), 300, 7000), .001, .03) + env(tone(190, .12), .001, .025) * .6
def cymbal(s=2.2):
    return env(band(noise(s), 3500, 14000), .002, s / 4)

def redoble():
    buf = np.zeros(int(SR * 4.3)); when = 0; step = .06
    while when < 2.0:
        place(buf, snare() * (.25 + .6 * when / 2), when); when += step; step = max(.032, step * .985)
    place(buf, snare() * 1.4, 2.05); place(buf, cymbal() * 1.6, 2.05)
    place(buf, env(tone(70, .4), .002, .12) * 1.5, 2.05)
    return buf

def platillo():  # el "ba-dum-tss" de los chistes
    buf = np.zeros(int(SR * 2.4))
    place(buf, env(tone(130, .3), .002, .08), 0)
    place(buf, env(tone(95, .3), .002, .09), .2)
    place(buf, cymbal(1.8) * 1.3, .46); place(buf, env(tone(65, .3), .002, .1), .46)
    return buf

def error():
    buf = np.zeros(int(SR * .9))
    for at, f in [(0, 311), (.22, 233)]:
        place(buf, env(tone(f, .55 if at else .2, (1, .5, .4, .3, .2)), .005, .4), at)
    return buf

def chicharra():
    x = tone(150, 1.1, (1, .8, .7, .6, .5, .4, .35, .3)) + tone(156, 1.1, (1, .8, .7, .6, .5, .4))
    return np.tanh(x) * np.minimum(1, t(1.1) / .01) * np.clip((1.1 - t(1.1)) / .05, 0, 1)

def suspenso():
    buf = np.zeros(int(SR * 3.4))
    for at, f, s in [(0, 146.8, .45), (.55, 146.8, .45), (1.1, 138.6, 2.2)]:
        x = sum(tone(f * m * d, s, (1, .5, .33, .25, .2)) for m in (1, 2) for d in (1, 1.006))
        place(buf, env(x, .02, s * .8), at); place(buf, env(tone(55, .5), .003, .18) * 4, at)
    return buf

def note(f, s, d=.3):
    return env(tone(f, s, (1, .6, .35, .2, .1)) + tone(f * 1.004, s, (1, .5, .25)), .008, d)

def cortina(notes, final, length):
    buf = np.zeros(int(SR * length))
    for at, f in notes: place(buf, note(f, .35, .18), at)
    at, chord = final
    for f in chord: place(buf, note(f, length - at, .7), at); place(buf, note(f / 2, length - at, .7) * .6, at)
    place(buf, cymbal(1.2) * .5, at)
    return buf * np.clip((length - np.arange(len(buf)) / SR) / .5, 0, 1)

sounds = {
    'ting': ting, 'aplausos': aplausos, 'risas': risas, 'redoble': redoble, 'platillo': platillo,
    'error': error, 'chicharra': chicharra, 'suspenso': suspenso,
    'cortina-entrada': lambda: cortina([(0, 392), (.16, 523), (.32, 659), (.48, 784)], (.68, [523, 659, 784, 1047]), 2.8),
    'cortina-salida': lambda: cortina([(0, 784), (.18, 659), (.36, 523), (.54, 440)], (.76, [349, 440, 523, 698]), 2.8),
}
os.makedirs(OUT, exist_ok=True)
for name, make in sounds.items():
    x = make(); x = (x / np.abs(x).max() * .89 * 32767).astype('<i2')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '3', os.path.join(OUT, name + '.ogg')], input=x.tobytes(), check=True)
