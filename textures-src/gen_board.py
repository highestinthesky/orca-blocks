"""Draws the one wide plank that every block is cut from. numpy + Pillow, no photos. Run from this folder."""
import pathlib, sys
import numpy as np
sys.argv = ["gen", "none"]
here = pathlib.Path("gen_textures.py").resolve(); src = here.read_text()
ns = {"__file__": str(here), "__name__": "g"}; exec(compile(src[:src.index("def wood(")], str(here), "exec"), ns)
noise, ramp, save = ns["noise"], ns["ramp"], ns["save"]
h, w = 1000, 1600
y, x = np.mgrid[0:h, 0:w].astype(float)
heart = h * .52 + 46 * noise(h, w, 300, 1500, 11) + .035 * (x - w / 2)
d = (y - heart) / h
r = np.sqrt(d * d + (.10 + .055 * np.sin(x / w * 2 * np.pi + .6)) ** 2)
v = r * 34 + x / w * 5.2 + .42 * noise(h, w, 70, 700, 12) + .07 * noise(h, w, 16, 420, 13)
KNOTS = ((.088, .52, 50, 2.6, 13), (.935, .47, 44, 2.2, 10))
for kx, ky, s, a, _ in KNOTS: v += a * np.exp(-(((x - kx * w) / (s * 2.1)) ** 2 + ((y - ky * h) / s) ** 2))
ph = v - np.floor(v); ring = ph ** 2.5 * (1 - np.clip((ph - .955) / .045, 0, 1))
t = .2 + .46 * ring * (.55 + .45 * np.clip(.5 + .5 * noise(h, w, 46, 1200, 14), 0, 1))
t += .055 * noise(h, w, 240, 900, 15) + .05 * noise(h, w, 1.5, 90, 16) + .035 * noise(h, w, 4, 240, 17)
t += .16 * np.clip((noise(h, w, 1.6, 24, 18) - 1.6) / .7, 0, 1)
for kx, ky, _, _, s in KNOTS:
    q = np.sqrt(((x - kx * w) / (s * 1.5)) ** 2 + ((y - ky * h) / s) ** 2)
    t += .62 * np.clip(1.25 - q, 0, 1) + .05 * np.exp(-3 * (q - 1.6) ** 2) * (1 + np.sin(q * 9))
save("board", ramp(t, ["#dcae70", "#cd9a59", "#b67f42", "#8f5c2b", "#5c3718", "#3b220f"]), q=72)
