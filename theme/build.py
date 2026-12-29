"""Writes themes/*.json and terminal/*.json, and checks every text color against its background."""
import json, math, pathlib, sys
R = pathlib.Path(__file__).parent
def rgb(L, C, H):
    h = math.radians(H); a, b = C*math.cos(h), C*math.sin(h)
    l, m, s = (L+.3963377774*a+.2158037573*b)**3, (L-.1055613458*a-.0638541728*b)**3, (L-.0894841775*a-1.291485548*b)**3
    lin = (4.0767416621*l-3.3077115913*m+.2309699292*s, -1.2684380046*l+2.6097574011*m-.3413193965*s, -.0041960863*l-.7034186147*m+1.707614701*s)
    return tuple(round(255*(12.92*x if x <= .0031308 else 1.055*x**(1/2.4)-.055)) for x in (min(1, max(0, v)) for v in lin))
hx = lambda c, a=None: "#%02x%02x%02x" % rgb(*c) + ("" if a is None else "%02x" % round(a*255))
def lum(h):
    v = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]; v = [x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in v]
    return .2126*v[0]+.7152*v[1]+.0722*v[2]
def over(top, base):
    a = int(top[7:9], 16)/255 if len(top) == 9 else 1
    return "#" + "".join("%02x" % round(int(top[i:i+2], 16)*a + int(base[i:i+2], 16)*(1-a)) for i in (1, 3, 5))
def cr(a, b): x, y = sorted((lum(a), lum(b))); return (y+.05)/(x+.05)

INK, INK2, PAPER, PAPER_HI = (.24,.025,50), (.36,.035,55), (.94,.025,85), (.97,.016,88)
DRAWER, ON_WOOD, OAK, OAK_PALE = (.80,.08,73), (.94,.035,85), (.745,.09,70), (.80,.075,74)
RED, BRASS, BAIZE = (.43,.13,28), (.80,.095,88), (.33,.05,160)
def theme(light):
    fg, fg2 = (INK, INK2) if light else (ON_WOOD, (.81,.04,80))
    # Orca draws its icons, and small secondary text, in muted-foreground, so that color carries the accent
    icon = (.32,.115,27) if light else (.87,.115,88)
    bg = PAPER if light else (.24,.032,50); card = PAPER_HI if light else (.28,.036,52)
    fill = (.89,.035,82) if light else (.33,.04,55); hover = (.87,.045,78) if light else (.36,.045,57)
    line = (.76,.05,75) if light else (.42,.045,58); side = (.91,.03,84) if light else (.21,.03,50)
    pri, on = (RED, (.96,.02,85)) if light else (BRASS, INK); ring = (.47,.15,255) if light else (.82,.10,90)
    ok, bad, blue = ((.40,.09,150), (.43,.15,28), (.38,.09,250)) if light else ((.80,.11,150), (.76,.13,28), (.80,.08,240))
    amber, plum = ((.45,.09,70), (.42,.12,340)) if light else ((.83,.11,85), (.79,.10,340))
    wood, tabs, tabsoff = DRAWER if light else (.20,.03,48), OAK if light else (.19,.028,48), OAK_PALE if light else (.25,.032,50)
    t = {
     "background": bg, "editor-surface": card, "foreground": fg, "card": card, "card-foreground": fg, "popover": card, "popover-foreground": fg,
     "primary": pri, "primary-foreground": on, "secondary": fill, "secondary-foreground": fg, "muted": fill, "muted-foreground": icon,
     "accent": hover, "accent-foreground": fg, "border": line, "floating-border": (.60,.06,65) if light else (.50,.05,60), "input": (.60,.05,65) if light else (.52,.05,60), "ring": ring,
     "chart-1": (.50,.15,27), "chart-2": (.57,.10,165), "chart-3": (.66,.12,82), "chart-4": blue, "chart-5": plum,
     "sidebar": side, "sidebar-foreground": fg, "sidebar-primary": pri, "sidebar-primary-foreground": on, "sidebar-accent": hover, "sidebar-accent-foreground": fg, "sidebar-border": line,
     "worktree-sidebar": wood, "worktree-sidebar-foreground": fg, "worktree-sidebar-accent": (.85,.065,76) if light else (.34,.045,55), "worktree-sidebar-accent-foreground": fg,
     "worktree-sidebar-border": (.60,.08,65) if light else (.40,.05,58), "worktree-sidebar-section-divider": (.60,.08,65) if light else (.40,.05,58), "worktree-sidebar-ring": ring,
     "worktree-sidebar-active": PAPER_HI if light else (.42,.065,60), "worktree-sidebar-active-border": (.58,.09,75) if light else (.70,.09,80), "host-badge": (.87,.055,78) if light else (.34,.045,55), "host-badge-foreground": fg2,
     "tab-bar": tabs, "tab-active": PAPER_HI if light else (.36,.05,58), "tab-active-foreground": fg, "tab-inactive": tabsoff, "tab-inactive-foreground": (.31,.035,52) if light else (.78,.04,80),
     "split-divider": BAIZE, "split-divider-hover": (.57,.10,165),
     "chat-user-message": (.88,.045,72) if light else (.34,.045,55), "chat-bold-foreground": fg, "chat-muted-foreground": icon,
     "chat-inline-code": (.885,.035,82) if light else (.33,.04,55), "chat-inline-code-foreground": (.36,.10,28) if light else (.86,.08,80), "chat-code-block": card,
     "text-link": (.40,.11,250) if light else (.80,.08,240), "diff-added": ok, "diff-removed": bad,
     "git-decoration-added": ok, "git-decoration-modified": amber, "git-decoration-deleted": bad, "git-decoration-renamed": blue, "git-decoration-untracked": ok, "git-decoration-copied": blue, "git-decoration-ignored": (.55,.03,60) if light else (.60,.03,60)}
    tok = {"--"+k: hx(v) for k, v in t.items()}; tok["--editor-selection"] = hx(ring, .22)
    code = [(["comment", "punctuation.definition.comment"], (.50,.04,60) if light else (.66,.035,75)), (["keyword", "storage"], bad), (["string"], ok), (["constant", "constant.numeric"], amber),
            (["entity.name.function"], blue), (["entity.name.type", "entity.name.class", "support.type"], plum), (["markup.heading"], bad)]
    pairs = [("foreground","background"),("foreground","editor-surface"),("card-foreground","card"),("popover-foreground","popover"),("primary-foreground","primary"),("secondary-foreground","secondary"),("muted-foreground","background"),("muted-foreground","muted"),("muted-foreground","card"),("muted-foreground","worktree-sidebar"),("muted-foreground","worktree-sidebar-accent"),("muted-foreground","worktree-sidebar-active"),("muted-foreground","tab-bar"),("muted-foreground","tab-active"),("accent-foreground","accent"),
      ("sidebar-foreground","sidebar"),("muted-foreground","sidebar"),("sidebar-primary-foreground","sidebar-primary"),("sidebar-accent-foreground","sidebar-accent"),("worktree-sidebar-foreground","worktree-sidebar"),("worktree-sidebar-foreground","worktree-sidebar-active"),("worktree-sidebar-accent-foreground","worktree-sidebar-accent"),("host-badge-foreground","host-badge"),
      ("tab-active-foreground","tab-active"),("tab-inactive-foreground","tab-inactive"),("tab-inactive-foreground","tab-bar"),("foreground","chat-user-message"),("chat-bold-foreground","chat-user-message"),("chat-muted-foreground","background"),("chat-muted-foreground","chat-code-block"),("chat-inline-code-foreground","chat-inline-code"),("text-link","chat-inline-code"),("text-link","editor-surface"),("text-link","background"),("foreground","editor-selection")]
    low = []
    for a, b in pairs:
        r = cr(tok["--"+a], over(tok["--"+b], tok["--editor-surface"])); r < 4.5 and low.append(f"{a} on {b} {r:.1f}")
    for k in tok:
        if k.startswith("--git"): (r := cr(tok[k], tok["--sidebar"])) < 3 and low.append(f"{k} {r:.1f}")
    # icons are thin lines, so they need more contrast than text of the same color
    for b in ("worktree-sidebar","tab-bar","sidebar","card","background"):
        (r := cr(tok["--muted-foreground"], tok["--"+b])) < (5.5 if light else 8) and low.append(f"icon on {b} {r:.1f}")
    for s, c in code: (r := cr(hx(c), tok["--editor-surface"])) < 4.5 and low.append(f"code {s[0]} {r:.1f}")
    # chats paint their canvas at 82% over the oak image; check against the image's darkest and lightest grain
    for grain in ("#7a4a1c", "#dda65c"):
        base = over(tok["--background"]+"d1", grain)
        for k in ("foreground", "chat-muted-foreground", "text-link"): (r := cr(tok["--"+k], base)) < 4.5 and low.append(f"{k} over grain {grain} {r:.1f}")
    return {"schemaVersion": 1, "base": "light" if light else "dark", "tokens": tok, "tokenColors": [{"scope": s, "settings": {"foreground": hx(c)}} for s, c in code],
            "background": {"path": "images/oak.webp", "opacity": 1, "size": "cover", "position": "center"}}, low
bad = 0
for name, light in (("chart-room", True), ("chart-room-dark", False)):
    j, low = theme(light); (R/f"themes/{name}.json").write_text(json.dumps(j, indent=2)+"\n"); print(name, len(j["tokens"]), "colors;", "too faint: "+", ".join(low) if low else "contrast ok"); bad += len(low)
dark = dict(background=(.23,.032,50), foreground=ON_WOOD, cursor=(.80,.095,88), cursorAccent=(.23,.032,50), selectionBackground=(.42,.06,60), black=(.34,.035,52), red=(.75,.14,28), green=(.76,.11,155), yellow=(.82,.11,86), blue=(.76,.09,240), magenta=(.76,.11,345), cyan=(.80,.07,200), white=(.88,.03,85),
  brightBlack=(.74,.035,72), brightRed=(.81,.11,28), brightGreen=(.84,.11,155), brightYellow=(.90,.10,92), brightBlue=(.84,.07,235), brightMagenta=(.84,.09,345), brightCyan=(.88,.06,200), brightWhite=(.97,.016,88))
# on paper, "white" text has to be dark enough to read
paper = dict(background=PAPER, foreground=INK, cursor=RED, cursorAccent=PAPER, selectionBackground=(.84,.055,78), black=INK, red=(.45,.15,28), green=(.42,.10,150), yellow=(.46,.09,75), blue=(.42,.11,250), magenta=(.44,.13,340), cyan=(.43,.07,205), white=(.45,.03,60),
  brightBlack=(.45,.035,58), brightRed=(.47,.17,28), brightGreen=(.445,.115,150), brightYellow=(.455,.095,75), brightBlue=(.45,.13,250), brightMagenta=(.47,.15,340), brightCyan=(.44,.075,205), brightWhite=(.36,.035,55))
for name, pal, mode in (("dark-oak", dark, "dark"), ("paper", paper, "light")):
    th = {k: hx(v) for k, v in pal.items()}; (R/f"terminal/{name}.json").write_text(json.dumps({"schemaVersion": 1, "mode": mode, "terminal": th}, indent=2)+"\n")
    low = [f"{k} {cr(v, over(th['background']+'d1', g)):.1f}" for k, v in th.items() for g in ("#7a4a1c", "#dda65c") if k not in ("background","cursorAccent","selectionBackground") and not (name == "dark-oak" and k == "black") and cr(v, over(th["background"]+"d1", g)) < 4.5]
    print("terminal", name, "too faint over grain: "+", ".join(low) if low else "contrast ok"); bad += len(low)
sys.exit(bool(bad))
