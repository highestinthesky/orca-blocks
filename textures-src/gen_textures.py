"""Makes the wood, paper and brass textures. numpy + Pillow only, no source photos.
Run: python3 gen_textures.py [name ...]   Output: ../textures/*.webp
All noise is made in the frequency domain, so every tile repeats without a seam."""
import sys, pathlib
import numpy as np
from PIL import Image
OUT = pathlib.Path(__file__).resolve().parent.parent / "textures"
OUT.mkdir(exist_ok=True)

def noise(h, w, sy, sx, seed, power=2.0):
    """Tileable gaussian-ish noise. sy, sx = feature size in px. Zero mean, unit std."""
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.standard_normal((h, w)))
    fy = np.fft.fftfreq(h)[:, None] * sy
    fx = np.fft.fftfreq(w)[None, :] * sx
    f *= np.exp(-power * np.pi * (fy**2 + fx**2))
    n = np.real(np.fft.ifft2(f)); n -= n.mean()
    return n / (n.std() + 1e-9)

def hexrgb(s): return np.array([int(s[i:i+2], 16) for i in (1, 3, 5)], float)
def ramp(t, stops):
    t = np.clip(t, 0, 1); xs = np.linspace(0, 1, len(stops)); cs = np.array([hexrgb(s) for s in stops])
    return np.stack([np.interp(t, xs, cs[:, i]) for i in range(3)], -1)
def save(name, a, q=74, lossless=False):
    im = Image.fromarray(np.clip(a, 0, 255).astype("uint8"))
    p = OUT / f"{name}.webp"; im.save(p, quality=q, method=6, lossless=lossless); print(name, im.size, p.stat().st_size // 1024, "KB")

def wood(name, stops, seed, h=1024, w=2048, rings=16, warp=1.7, wave=0.35, pore=0.0, pore_len=26,
         ray=0.0, fiddle=0.0, late=2.6, fibre=0.10, tone=0.16, q=74):
    """Slice through growth rings: a repeating ring count, bent by slow noise along the grain."""
    y = np.arange(h)[:, None] / h
    slow = noise(h, w, 210, 1500, seed) * warp + noise(h, w, 60, 620, seed + 1) * wave
    drift = noise(h, w, 14, 420, seed + 2) * 0.05
    v = y * rings + slow + drift
    phase = v - np.floor(v)
    ring = phase ** late                                   # soft early wood, dark sharp late wood
    edge = np.clip((phase - 0.965) / 0.035, 0, 1)
    ring = ring * (1 - edge) + 0 * edge
    # each ring gets its own strength so lines never look printed
    strength = 0.55 + 0.45 * np.clip(0.5 + 0.5 * noise(h, w, 46, 1200, seed + 3), 0, 1)
    t = 0.30 + 0.42 * ring * strength
    t += tone * 0.55 * noise(h, w, 240, 900, seed + 4)
    t += fibre * 0.62 * noise(h, w, 1.5, 90, seed + 5) + fibre * 0.45 * noise(h, w, 4, 240, seed + 6)
    if pore:
        p = noise(h, w, 1.7, pore_len, seed + 7)
        mask = np.clip((p - 1.55) / 0.7, 0, 1) * np.clip(1.15 - phase * 1.1, 0.15, 1)
        t += pore * mask
    if ray:                                                 # quartersawn oak flecks, across the grain
        r = noise(h, w, 3.2, 30, seed + 8) + 0.7 * noise(h, w, 60, 200, seed + 9)
        fl = np.clip((r - 1.7) / 0.8, 0, 1)
        t -= ray * fl
    if fiddle:                                              # ripple figure
        ph = np.arange(w)[None, :] / w * 30 + 1.5 * noise(h, w, 260, 130, seed + 10)
        t += fiddle * np.sin(2 * np.pi * ph) * (0.6 + 0.4 * np.tanh(noise(h, w, 200, 260, seed + 11)))
    save(name, ramp(t, stops), q)

def paper(name, base, seed, size=768, fibre=1.7, mottle=1.6, foxing=0.0, q=82):
    n = noise(size, size, 1.1, 1.1, seed) * fibre + noise(size, size, 70, 70, seed + 1) * mottle
    n += (np.clip(noise(size, size, 1.6, 15, seed + 2) - 2.1, 0, 3) + np.clip(noise(size, size, 15, 1.6, seed + 3) - 2.1, 0, 3)) * -5
    a = hexrgb(base)[None, None] + n[..., None] * np.array([1, 1.02, 1.12])
    if foxing:
        f = np.clip(noise(size, size, 34, 34, seed + 4) - 1.7, 0, 1.4)
        a -= f[..., None] * np.array([3, 8, 16]) * foxing
    save(name, a, q)

def brass(name, stops, seed, h=256, w=1024):
    t = 0.5 + 0.11 * noise(h, w, 1.1, 150, seed) + 0.07 * noise(h, w, 3, 500, seed + 1) + 0.09 * noise(h, w, 120, 260, seed + 2)
    save(name, ramp(t, stops), 80)

def ebonite(name, base, seed, size=768):
    n = noise(size, size, 1.0, 1.0, seed) * 1.7 + noise(size, size, 90, 130, seed + 1) * 2.0
    sw = np.sin(6.28 * (noise(size, size, 160, 160, seed + 2) * 1.3)) * noise(size, size, 40, 40, seed + 5)
    n += sw * 1.1
    dust = np.clip(noise(size, size, 1.2, 1.2, seed + 3) - 3.0, 0, 1) * 26
    save(name, hexrgb(base)[None, None] + (n + dust)[..., None] * np.array([1.05, 1, .92]), 80)

def felt(name, base, seed, size=768):
    n = noise(size, size, 1.4, 5, seed) * 3.2 + noise(size, size, 5, 1.4, seed + 1) * 3.2 + noise(size, size, 60, 60, seed + 2) * 2.2
    save(name, hexrgb(base)[None, None] + n[..., None] * np.array([.8, 1, .85]), 76)

def chart():
    """An invented coastline. Depth bands, contour lines and soundings-free sea; no real place."""
    h, w = 1500, 2400
    S = 1.35
    z = noise(h, w, 620, 760, 71) * 1.0 + noise(h, w, 230, 260, 72) * 0.42 + noise(h, w, 80, 90, 73) * 0.13 + noise(h, w, 28, 28, 76) * 0.035
    yy, xx = np.mgrid[0:h, 0:w]
    z += 1.15 * ((xx / w - .5) ** 2 * 5.2 - .55) + 0.55 * (np.clip(.28 - yy / h, 0, 1) * 3)
    z -= 0.75
    grad = np.hypot(*np.gradient(z)) + 1e-6
    land, tidal, b1, b2, deep = map(hexrgb, ("#e6d3a1", "#bccba6", "#a9cdd6", "#c6dfe0", "#e4ebe2"))
    img = np.zeros((h, w, 3)) + deep
    def aa(level): return np.clip((z - level) / (grad * 1.2) + .5, 0, 1)[..., None]
    for lev, col in ((-.95, b2), (-.45, b1), (-.08, tidal), (0.06, land)):
        a = aa(lev); img = img * (1 - a) + col * a
    def line(level, col, width, alpha):
        d = np.abs(z - level) / grad
        a = np.clip(width - d + .5, 0, 1)[..., None] * alpha
        return img * (1 - a) + hexrgb(col) * a
    for lev in (-1.75, -1.45, -1.2, -.95, -.7, -.45): img = line(lev, "#5b93a6", .7, .55)
    img = line(0.06, "#4b3a24", 1.35, .95); img = line(-.08, "#5a6b4a", .6, .6)
    for lev in np.arange(.25, 3.4, .22): img = line(lev, "#a07a43", .6, .6)
    # sheet: old paper, folds, faint stains
    p = noise(h, w, 1.2, 1.2, 80) * 1.9 + noise(h, w, 260, 260, 81) * 2.4
    img += p[..., None] * np.array([1, 1.02, 1.15])
    for fx in (w // 4, w // 2, 3 * w // 4):
        d = xx - fx; img += (np.exp(-(d - 2.) ** 2 / 5) * 7 - np.exp(-(d + 2.) ** 2 / 5) * 10)[..., None]
    d = yy - h // 2; img += (np.exp(-(d - 2.) ** 2 / 5) * 7 - np.exp(-(d + 2.) ** 2 / 5) * 10)[..., None]
    save("chart-sea", img, 70)

def parquet(k0=2):
    """Block pattern cut from three veneers, like box-top parquetry. Straight-grain fill per block."""
    u = 60 * k0; W = u * 8
    ht = u * np.sqrt(3) / 2 * 2
    H = int(round(ht * 4)); 
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    r = u / np.sqrt(3) * 1.0
    # rhombille tiling: nearest hex centre, then a third by angle
    a = np.array([u * 1.0, 0]); hh = u * np.sqrt(3) / 2
    best = np.full((H, W), 1e9); cx = np.zeros((H, W)); cy = np.zeros((H, W))
    for j in range(-1, int(H / hh) + 2):
        for i in range(-1, W // u + 2):
            px = i * u + (u / 2 if j % 2 else 0); py = j * hh
            d = (xx - px) ** 2 + (yy - py) ** 2; m = d < best
            best[m] = d[m]; cx[m] = px; cy[m] = py
    ang = (np.degrees(np.arctan2(yy - cy, xx - cx)) + 360 + 90) % 360
    k = (ang // 120).astype(int)
    dirs = (30, 90, 150); pal = (("#ecd8ab", "#d3b57c"), ("#b5552c", "#8a3a1c"), ("#3b2a20", "#23170f"))
    out = np.zeros((H, W, 3))
    for q in range(3):
        th = np.radians(dirs[q]); s = xx * np.sin(th) - yy * np.cos(th)
        n = noise(H, W, 2, 2, 90 + q) * .12
        t = .5 + .28 * np.sin((s * 1.15 + 1.3 * np.sin(s * .21 / k0) * k0) / k0) + .2 * np.sin(s * .37 / k0) + n
        m = k == q; out[m] = ramp(t, pal[q])[m]
    e = np.minimum.reduce([np.abs((ang - a0 + 180) % 360 - 180) * np.pi / 180 * np.sqrt(best) for a0 in (0, 120, 240)])
    out *= (1 - .35 * np.clip(1.0 - e / k0, 0, 1))[..., None]
    im = Image.fromarray(np.clip(out, 0, 255).astype("uint8")); im = im.resize((W // 2, H // 2), Image.LANCZOS)
    save("parquet", np.asarray(im).astype(float), 86)

JOBS = {
 "oak": lambda: wood("oak", ["#d9a866", "#bf8743", "#99622a", "#6b3f17"], 11, rings=26, warp=1.0, wave=.3, pore=.24, ray=.15, late=1.9, q=84),
 "oak-dark": lambda: wood("oak-dark", ["#7d4f26", "#5f3818", "#43250e", "#2a1608"], 15, h=512, w=1024, rings=12, warp=.7, pore=.22, ray=.10, late=1.9, q=82),
 "walnut": lambda: wood("walnut", ["#80583a", "#5c3b25", "#3f2617", "#26150c"], 23, rings=13, warp=2.3, wave=.55, pore=.18, late=2.2, q=84),
 "mahogany": lambda: wood("mahogany", ["#a4552f", "#823b1e", "#602712", "#3f170a"], 37, h=768, w=2048, rings=9, warp=1.4, wave=.4, pore=.26, pore_len=16, fiddle=.05, late=1.6, q=82),
 "sycamore": lambda: wood("sycamore", ["#f6ead0", "#f0e0bf", "#e5cfa5", "#d2b685"], 41, rings=12, warp=1.2, wave=.3, fiddle=.055, late=3, fibre=.06, tone=.10, q=86),
 "padauk": lambda: wood("padauk", ["#b9583a", "#984026", "#772d19", "#561c0e"], 53, h=512, w=1024, rings=11, warp=1.1, pore=.2, late=1.8, q=82),
 "harewood": lambda: wood("harewood", ["#4f7364", "#3d5e50", "#2c473c", "#1d3129"], 59, h=512, w=1024, rings=8, warp=1.0, fiddle=.10, late=2.4, q=82),
 "bogoak": lambda: wood("bogoak", ["#4b3b30", "#36291f", "#261b14", "#170f0a"], 61, h=512, w=1024, rings=18, warp=.7, pore=.12, ray=.05, late=1.8, q=82),
 "card": lambda: paper("card", "#f3e9d0", 101, foxing=.5),
 "logpage": lambda: paper("logpage", "#f1ead6", 111, foxing=.25),
 "brass": lambda: brass("brass", ["#8d6a2c", "#b98f43", "#d8b566", "#f0d796"], 121),
 "ebonite": lambda: ebonite("ebonite", "#211f1b", 131),
 "baize": lambda: felt("baize", "#2f4a39", 141),
 "chart-sea": chart, "parquet": parquet,
}
for n in (sys.argv[1:] or JOBS): JOBS[n]()
