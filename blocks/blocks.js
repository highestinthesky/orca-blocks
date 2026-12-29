/* Sliding wood blocks for Orca. The title bar, the top row of tabs, the status bar and the icon rail are a fixed frame. Everything else is a
   block lying flat inside that frame, as in a sliding puzzle: blocks slide under the frame, and never over or under each other.
   - When a tab, workspace or page changes, the old one drops out under the status bar, and then the new one comes in from the side: the right if
     that is clear, or else the left. With something standing on both sides, it follows the old one down from under the top row instead.
   - The left panel slides out under the icon rail and the right panel by its own edge of the window. The page stays against them.
   - A pane with other panes above or below it does the same between its own row of tabs and whatever is under it.
   The old block is the real element, not a picture. The browser's compositor runs the movement. Nothing here blocks or replays a click, and
   nothing runs while the screen is still. If a part can't be found, that change simply happens at once, the way Orca does it. */
(() => {
  const root = document.documentElement, $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)];
  const still = matchMedia('(prefers-reduced-motion: reduce)'), win = /^Win/.test(navigator.platform);
  const WOOD = '.titlebar-left,nav[aria-label="App navigation"],[data-sidebar-content-shell],[data-shell-card] .titlebar,[data-tab-group-strip-id],:is([data-retained-pane-host],[data-browser-overlay-tab-id]),[data-tab-group-body-id],[data-right-sidebar-panel-column]>:first-child,[data-right-sidebar-panel-card],[data-orca-status-bar],[data-settings-sidebar],[data-bk-page]';
  // From one place to another with no jerk, picking up whatever speed it already had.
  const curve = (q0, v0, q1, ms, t0) => { const d = q1 - q0, a = v0 * ms, c3 = 10 * d - 6 * a, c4 = 8 * a - 15 * d, c5 = 6 * d - 3 * a, u = t => Math.max(0, Math.min(1, (t - t0) / ms)); return { q1, end: t0 + ms, at: t => { const k = u(t); return k === 1 ? q1 : q0 + a * k + c3 * k ** 3 + c4 * k ** 4 + c5 * k ** 5; }, speed: t => { const k = u(t); return (a + 3 * c3 * k ** 2 + 4 * c4 * k ** 3 + 5 * c5 * k ** 4) / ms; } }; };
  // Where a block lives, whatever slide it is in the middle of.
  const box = e => { const r = e.getBoundingClientRect(), [x, y] = (/\d/.test(getComputedStyle(e).translate) ? getComputedStyle(e).translate : '0 0').split(' ').map(parseFloat); return { x: r.x - x, y: r.y - (y || 0), w: r.width, h: r.height }; };
  const seen = e => e.isConnected && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.offsetWidth > 1 && e.offsetHeight > 1;
  const quiet = () => still.matches || document.hidden;

  let frame = null, layer = null, last = null, moving = false; const copies = new Map(), shots = new Map(), scrolls = new WeakMap();

  /* ---- what is on screen now ---- */
  // Blocks being kept on screen are left out by switching their styles off while looking.
  function scan() { root.dataset.bkScan = ''; try { return look(); } finally { root.removeAttribute('data-bk-scan'); } }
  const web = el => $$('[data-browser-page-pane-id]', el).find(seen); // the page showing in a browser tab
  function look() {
    const page = $('[data-app-page-column]'); if (!page) return null;
    const bench = $('[data-terminal-workbench-container]', page), main = bench && seen(bench) ? bench : null;
    const now = { page, stage: box(page), wt: '', view: 'work', groups: new Map(), slabs: [], l: null, r: null };
    if (main) {
      now.wt = $('[data-rendered-active-worktree-id]', main)?.dataset.renderedActiveWorktreeId || '';
      const hosts = $$(':is([data-retained-pane-host],[data-browser-overlay-tab-id])', main).filter(seen);
      $$('[data-tab-group-body-id]', main).filter(seen).forEach(body => {
        const id = body.dataset.tabGroupBodyId, r = box(body), strip = $(`[data-tab-group-strip-id="${CSS.escape(id)}"]`, main), tab = strip && $('[data-tab-id][data-active=true]', strip);
        const mine = hosts.filter(h => { const b = box(h); return Math.abs(b.x - r.x) < 3 && Math.abs(b.y - r.y) < 3; });
        const inner = mine.length ? null : [...body.children].filter(seen).sort((a, b) => b.offsetHeight - a.offsetHeight)[0], els = mine.length ? mine : [body];
        now.groups.set(id, { r, els: els.map(el => ({ el, r: box(el), inner, id, web: web(el) })), tab: tab?.dataset.tabId || '', order: strip ? $$('[data-tab-id]', strip).map(t => t.dataset.tabId) : [] });
        if (strip && seen(strip)) { const top = box(strip).y < 3; strip.toggleAttribute('data-bk-lower', !top); now.slabs.push({ el: strip, r: box(strip), strip: id, frame: top }); }
        els.forEach(el => now.slabs.push({ el, r: box(el), inner, id, web: web(el) }));
      });
    }
    [...page.children].forEach(el => { if (el === bench || !seen(el) || el.offsetHeight < 80 || /\bbk-/.test(el.className)) return; el.dataset.bkPage = ''; now.slabs.push({ el, r: box(el), page: true }); if (!main) now.view = 'page'; });
    now.bars = main ? $$('[role=separator].tab-group-split-resize-handle', main).filter(e => e.offsetHeight > 0 && e.checkVisibility()).map(el => ({ el, r: box(el) })) : [];
    if (now.view === 'page') { const on = $('nav[aria-label="App navigation"] :is([aria-current]:not([aria-current=false]),[aria-pressed=true],[data-active=true])'); now.view = on?.dataset.appRailItem || 'page'; }
    const l = $$('[data-sidebar-content-shell]').find(e => !e.closest('.bk-layer')), hold = l?.closest('[data-left-column-list]'); if (l && hold && hold.offsetWidth > 40 && !hold.hasAttribute('data-bk-hold')) now.l = { el: l, hold, r: box(l), body: $('[data-sidebar-content-viewport]', l) };
    const rr = $('[data-right-sidebar-open]:not([data-bk-ghost])'); const card = rr && rr.offsetWidth > 40 && $('[data-right-sidebar-panel-card]', rr); if (card) now.r = { el: card, r: box(card), body: win && card.childElementCount > 1 ? card : card.firstElementChild }; // on Windows its row of buttons is inside the card
    now.top = $$('.titlebar-left,.titlebar').find(seen) || null; now.topR = now.top && box(now.top); const foot = $('[data-orca-status-bar]'); now.low = foot && seen(foot) ? box(foot).y : innerHeight; // the frame
    const nav = $$('nav[aria-label="App navigation"]').find(seen); now.railR = nav ? box(nav).x + box(nav).w : 0; return now;
  }
  /* A block keeps the piece of plank it was cut from, so its grain only joins up when it is home. */
  function grain() {
    const k = Math.max(innerWidth / 1600, innerHeight / 1000); root.style.setProperty('--bk-w', `${1600 * k}px`); root.style.setProperty('--bk-h', `${1000 * k}px`);
    $$(WOOD).forEach(e => { if (e.closest('.bk-layer') || e.hasAttribute('data-bk-ghost') || !e.offsetWidth) return; const r = box(e); e.style.setProperty('--bx', Math.round(r.x)); e.style.setProperty('--by', Math.round(r.y)); });
  }
  const settle = () => { if (moving) return; watch(); last = scan(); grain(); };
  // Orca mounts some parts late and replaces others, so this is checked again each time things come to rest.
  function watch() {
    [['[data-app-page-column]', { childList: true }], ['[data-left-column-list]', { attributes: true, attributeFilter: ['class'] }], ['[data-terminal-workbench-container]', { attributes: true, attributeFilter: ['class'] }]].forEach(([q, how]) => { const e = $(q); const old = watched.get(q); if (!e || old === e) return; if (old) sizes.unobserve(old); watched.set(q, e); marks.observe(e, how); sizes.observe(e); });
  }

  /* ---- keeping the old one ---- */
  const pin = (el, r) => { const o = el.offsetParent ? box(el.offsetParent) : { x: 0, y: 0 }; el.style.setProperty('--gl', `${r.x - o.x}px`); el.style.setProperty('--gt', `${r.y - o.y}px`); };
  function keep({ el, r, inner, id, web }) {
    if (inner) { // a file: Orca keeps the frame and changes what is in it
      const c = copies.get(id); copies.delete(id); if (!c || performance.now() - c.t > 2500) return null; inner = c.el; // the editor wipes itself when it closes, so only the copy will do
      el = inner; el.dataset.bkFramed = '';
    }
    const g = { el, r, undo: [] }; if (web) { web.dataset.bkWeb = ''; g.undo.push(() => web.removeAttribute('data-bk-web')); }
    if (shots.has(el)) { el.dataset.bkShot = ''; g.undo.push(() => { el.removeAttribute('data-bk-shot'); $$('.bk-shot', el).forEach(e => e.remove()); }); hang(el); }
    ['l', 't', 'w', 'h'].forEach((k, i) => el.style.setProperty(`--g${k}`, `${[r.x, r.y, r.w, r.h][i]}px`));
    if (!el.isConnected || !el.closest('.app-layout')) {
      const home = el.parentNode, was = el.inert; el.inert = true; g.undo.push(() => { el.inert = was; }); layer.append(el); el.dataset.bkGhost = getComputedStyle(el).display === 'block' ? 'block' : '';
      g.undo.push(() => { if (el.parentNode === layer) home ? home.append(el) : el.remove(); });
      $$('*', el).forEach(e => { const s = scrolls.get(e); if (s) { e.scrollTop = s[0]; e.scrollLeft = s[1]; } });
    } else {
      if (seen(el)) return null; // Orca reused it for the new content
      el.dataset.bkGhost = '';
      for (let a = el.parentElement; a && !a.matches('[data-app-page-column]'); a = a.parentElement) if (getComputedStyle(a).display === 'none') { a.dataset.bkOpen = ''; g.undo.push(() => a.removeAttribute('data-bk-open')); }
      pin(el, r);
    }
    // Orca already marks its own hidden tabs inert, and that is left alone.
    g.undo.push(() => { el.removeAttribute('data-bk-ghost'); el.removeAttribute('data-bk-framed'); ['l', 't', 'w', 'h'].forEach(k => el.style.removeProperty(`--g${k}`)); });
    return g;
  }
  const drop = g => g.undo.forEach(f => f());

  // A hidden browser page stops painting, so a picture taken just before stands in for it.
  function hang(el) {
    const s = shots.get(el); if (!s?.img || !el.hasAttribute('data-bk-shot') || $('.bk-shot', el)) return;
    const i = new Image(); i.className = 'bk-shot'; i.src = s.img.toDataURL(); i.style.cssText = `left:${s.x}px;top:${s.y}px;width:${s.w}px;height:${s.h}px`; el.append(i);
  }

  /* ---- where everything is at a given moment ---- */
  // A lane is the space between the top row and the status bar, as wide as what is changing. A pane with others above or below it has a shorter
  // lane, and its blocks are cut off at the ends. If one side of it is clear, its position runs from 0 (the old one is home) through 1 (the old one
  // is out and the new one is about to come in) to 2. If not, its blocks stand exactly one lane apart, so they touch and can only push.
  const lanes = new Map(), panels = { l: null, r: null }, extras = new Set(); let glides = [], anims = [], lead = null, base = 0, held = 0;
  const clock = () => base + (Number(lead?.currentTime) || 0);
  const where = (t, b, at, o) => {
    const q = t.y.at(at); if (!t.side) return [0, (b.slot - q) * t.h]; if (b !== t.live) { const late = o?.late || 0; return [b.x ? b.x.at(at) : 0, Math.max(0, Math.min(1, (q - late) / (1 - late))) * t.h]; } // one that joins part way still leaves with the rest
    return t.back ? [0, q * t.h] : [Math.min(1, 2 - q) * t.far, 0];
  };
  const extra = (cls, css, home = layer) => { const e = document.createElement('div'); e.className = cls; e.inert = true; e.style.cssText = css; home === layer ? home.append(e) : home.prepend(e); extras.add(e); return e; };

  /* ---- movement ---- */
  // Every change re-plans all of it from this moment on, as one set of animations that start together.
  function plan() {
    const now = clock(), els = new Map(), add = (el, f) => els.has(el) ? els.get(el).push(f) : els.set(el, [f]); let end = held ? now + 450 : now;
    lanes.forEach(t => { end = Math.max(end, t.y.end); [...t.old, t.live].forEach(b => b?.items.forEach(o => add(o.el, at => { const [x, y] = where(t, b, at, o); return [x, y, t.ends && [Math.max(2, t.ends[0] - o.r.y - y), Math.max(2, o.r.y + o.r.h + y - t.ends[1])]]; }))); t.live?.items.forEach(o => { o.el.dataset.bkLive = ''; }); });
    ['l', 'r'].forEach(k => { const p = panels[k]; if (!p) return; end = Math.max(end, p.c.end); add(p.el, at => [p.c.at(at) * p.far, 0]); });
    glides.forEach(g => { end = Math.max(end, g.c.end); add(g.el, at => [g.dx * (g.open ? g.c.at(at) : 1 - g.c.at(at)), 0]); });
    const ms = end - now; if (ms < 1 || !els.size) return rest();
    const n = Math.ceil(ms / 8), old = anims; moving = true; base = now; anims = [];
    els.forEach((fs, el) => {
      if (!el.isConnected) return; loosen(el); const frames = [];
      for (let i = 0; i <= n; i++) { let x = 0, y = 0, c; fs.forEach(f => { const v = f(now + ms * i / n); x += v[0]; y += v[1]; c ||= v[2]; }); frames.push({ translate: `${x.toFixed(2)}px ${y.toFixed(2)}px`, ...(c && { clipPath: `inset(${c[0].toFixed(2)}px 2px ${c[1].toFixed(2)}px 2px round 3px)` }) }); }
      anims.push(el.animate(frames, { duration: ms, fill: 'both' }));
    });
    old.forEach(a => a.cancel()); lead = anims[0] || null; if (!lead) return rest();
    const mine = lead; mine.finished.then(() => { if (lead !== mine) return; if (held) release(); else rest(); }, () => {});
  }
  // Containers that crop would cut a block off on its way across, so they stop cropping until it is home.
  function loosen(el) { for (let a = el.parentElement; a && !a.matches('.app-layout'); a = a.parentElement) if (!a.matches('.bk-layer,[data-bk-loose]') && getComputedStyle(a).overflow !== 'visible') a.dataset.bkLoose = ''; }
  const MARKS = ['bkLive', 'bkLoose', 'bkOpenSide', 'bkOver', 'bkPlain', 'bkTrim'], VARS = ['--bk-over', '--bk-end'];
  // Everything goes home at once. Used at the end of a slide, and when a change of another kind arrives in the middle of one.
  let undo = 0;
  function finish() {
    clearTimeout(undo); undo = 0; lead = null; base = 0; held = 0; anims.forEach(a => a.cancel()); anims = [];
    lanes.forEach(t => [...t.old, t.live].forEach(b => b && toss(b))); lanes.clear();
    ['l', 'r'].forEach(k => { const p = panels[k]; panels[k] = null; p?.undo && drop(p); }); glides = []; extras.forEach(e => e.remove()); extras.clear();
    MARKS.forEach(k => $$(`[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}]`).forEach(e => { delete e.dataset[k]; VARS.forEach(v => e.style.removeProperty(v)); })); delete root.dataset.bkMove; moving = false;
  }
  function rest() { copies.clear(); shots.clear(); finish(); settle(); }

  /* ---- one block out, the next one in ---- */
  const still0 = q => ({ q1: q, end: 0, at: () => q, speed: () => 0 });
  const aim = (c, to, ms) => { const now = clock(); return curve(c.at(now), c.speed(now), to, ms, now); };
  const real = o => ({ el: o.el, r: o.r }), toss = b => b.items.forEach(o => o.undo && drop(o));
  function send(id, from, to, olds, news, ms, kind, low, side, ends) {
    const all = [...olds, ...news], x0 = Math.min(...all.map(o => o.r.x)), x1 = Math.max(...all.map(o => o.r.x + o.r.w)); const same = lanes.get(id); if (same && same.side !== side) { if (same.side && !side && !same.old.some(b => b.key === to)) finish(); else side = same.side; } // a slide that's under way keeps its direction
    let t = lanes.get(id); const now = clock(), fresh = new Set(news.map(o => o.el)); if (!t) lanes.set(id, t = { y: still0(0), old: [], live: null, h: low - Math.min(...(olds.length ? olds : news).map(o => o.r.y)), ends, side });
    const far0 = t.far; t.far = side > 0 ? innerWidth - x0 : -x1; const far = win ? far0 : t.far, slot = t.live?.slot || 0, q = t.y.at(now), v = t.y.speed(now), wasLive = t.live, homing = wasLive && side && !t.back, partIn = homing && q >= 1;
    const out = b => side ? q >= 1 : b.key !== to && Math.abs(where(t, b, now)[1]) >= t.h;
    t.old = t.old.filter(b => { b.items = b.items.filter(o => !fresh.has(o.el) || (b.key === to || (o.undo && drop(o)), b.key === to)); if (out(b)) toss(b); return !out(b) && b.items.length; });
    wasLive?.items.forEach(o => { delete o.el.dataset.bkLive; });
    const unseen = homing && q < 1, gone = unseen ? [] : olds.filter(o => o.inner || !fresh.has(o.el)).map(o => o.ghost ? o.ghost() : keep(o)).filter(Boolean); // one that hadn't come in yet needn't leave
    if (unseen && t.old.length) olds.forEach(o => { // a side panel that was standing still when the change came
      if (fresh.has(o.el) || wasLive.items.some(i => i.el === o.el)) return; const g = o.ghost ? o.ghost() : keep(o); if (g) t.old[t.old.length - 1].items.push(Object.assign(g, { late: Math.min(.9, Math.max(0, q)) }));
    });
    if (!gone.length && !unseen && olds.some(o => fresh.has(o.el))) { if (!t.old.length) { lanes.delete(id); return moving; } t.live = { key: to, slot, items: news.map(real) }; return true; }
    const hit = t.old.find(b => b.key === to); if (hit) { toss(hit); t.old = t.old.filter(b => b !== hit); } let slot1 = 0;
    if (side) {
      const dx = partIn ? (2 - q) * far : 0, sx = partIn ? -v * far : 0; // one caught on its way in slows to a stop and drops from there, measured by the distance it set out on
      if (gone.length) t.old.push({ key: from, items: gone, x: dx ? curve(dx, sx, side * Math.max(0, side * (dx + sx * 70)), 180, now) : null });
      t.back = !!hit; t.y = partIn ? still0(0) : { q1: null, end: 0, at: () => q, speed: () => v }; // going back to one that is still on its way out lifts it again
    } else { if (gone.length) t.old.push({ key: from, slot, items: gone }); slot1 = hit ? hit.slot : Math.min(slot, ...t.old.map(b => b.slot)) - 1; }
    const b = t.live = { key: to, slot: slot1, items: news.map(real), go: () => { const home = t.side ? t.back ? 0 : 2 : b.slot; if (t.y.q1 !== home) t.y = aim(t.y, home, t.back ? ms / 2 : ms); } };
    root.dataset.bkMove = kind; if (news.length) { held = 0; b.go(); } else { held = 1; heldAt = now; } // Orca is still building the new one: the old one stays until it's ready
    return true;
  }
  let heldAt = 0, asking = 0; // a slow page gets up to 1.2 seconds
  function release() { if (!undo && !lanes.get('main')?.live?.items.length && clock() - heldAt < 1200) return plan(); held = 0; lanes.forEach(t => t.live?.go?.()); plan(); }
  // Parts Orca adds or swaps a moment later join the block they belong to.
  function join(now) {
    const t = lanes.get('main'); if (!t?.live) return false; const b = t.live, news = pieces(now, b.wide ? b.skip : null, b.wide), have = new Set(b.items.map(o => o.el)), more = news.filter(o => !have.has(o.el)); if (!more.length) return false;
    b.items.push(...more.map(real)); if (held) { held = 0; b.go(); } return true;
  }
  // Orca takes the side panels away a moment after the page they belong to. They still leave with it.
  function leave(was, now) {
    const t = lanes.get('main'), b = t.old[t.old.length - 1]; let any = false;
    ['l', 'r'].forEach(k => { if (!t.live.skip.has(k) || (was[k] && now[k] && was[k].el === now[k].el)) return; t.live.skip.delete(k); any = true; const g = was[k] && b && side(k, was[k]); if (g) b.items.push(Object.assign(g, { late: t.side ? Math.min(.9, Math.max(0, t.y.at(clock()))) : 0 })); });
    if (any && held) { const s = [...b.items, ...t.live.items], x0 = Math.min(...s.map(o => o.r.x)), x1 = Math.max(...s.map(o => o.r.x + o.r.w)); t.side = clearSide(now, x0, x1, t.live.skip.has('r')); t.far = t.side > 0 ? innerWidth - x0 : -x1; }
    return any;
  }
  const pieces = (n, skip, wide) => [...n.slabs.filter(s => !s.frame), ...(wide ? ['l', 'r'].filter(k => n[k] && !skip?.has(k)).map(k => ({ el: n[k].el, r: n[k].r, ghost: () => side(k, n[k]) })) : [])];
  function tab(id, now, o, g) {
    const r = g.r, end = r.y + r.h, alone = r.y < 40 && end > now.low - 3;
    return send(id, o.tab, g.tab, o.els, g.els, 580, 'tab', end, clearSide(now, r.x, r.x + r.w, now.r), alone ? null : [r.y, end]);
  }
  // Which edge of the window a block can come in from without meeting another one: 1 right, -1 left, 0 neither. The rail is part of the frame.
  const clearSide = (n, x0, x1, right) => !right && x1 > innerWidth - 12 ? 1 : x0 < n.railR + 3 ? -1 : 0;

  // The right panel shows the workspace's own files, so it leaves with the workspace. Orca refills the same panel, so the old one is a copy.
  function withRight(was, now) {
    const c = copies.get('right'); if (!was.r || !now.r || !c || performance.now() - c.t > 2500) return null;
    const o = { el: was.r.el, r: was.r.r, inner: was.r.body, ghost: () => { copies.delete('right'); return side('r', { el: was.r.el, r: was.r.r, body: c.el }); } };
    return [[...pieces(was), o], [...pieces(now), { el: now.r.el, r: now.r.r }]];
  }

  /* ---- side panels ---- */
  // Orca empties a side panel when it closes. This puts what was in it on a block that can leave.
  function side(k, was) {
    if (!was.el.isConnected) return keep(was);
    if (was.body === was.el) { const c = copies.get('right'); copies.delete('right'); if (!c || performance.now() - c.t > 2500) return null; was = { ...was, body: c.el }; } // on Windows Orca keeps the card and its buttons, so a copy leaves
    if (was.body && !was.body.isConnected) {
      const el = document.createElement('div'); el.className = 'bk-panel'; el.inert = true; el.style.cssText = `position:fixed;left:${was.r.x}px;top:${was.r.y}px;width:${was.r.w}px;height:${was.r.h}px;--bx:${was.r.x};--by:${was.r.y}`;
      if (k === 'r' && !was.body.matches('[data-right-sidebar-panel-card]')) { const card = document.createElement('div'); card.dataset.rightSidebarPanelCard = ''; card.className = 'flex min-h-0 flex-1 flex-col overflow-hidden'; card.append(was.body); el.append(card); } else el.append(was.body);
      layer.append(el); $$('*', el).forEach(e => { const s = scrolls.get(e); if (s) { e.scrollTop = s[0]; e.scrollLeft = s[1]; } }); return { el, r: was.r, undo: [() => el.remove()] };
    }
    if (k !== 'l' || !was.hold) return null;
    const h = was.hold, o = box(h.offsetParent || document.body); h.style.setProperty('--gl', `${was.r.x - o.x}px`); h.style.setProperty('--gt', `${was.r.y - o.y}px`); h.style.setProperty('--gw', `${was.r.w}px`); h.dataset.bkHold = '';
    return { el: was.el, r: was.r, undo: [() => { h.removeAttribute('data-bk-hold'); h.style.removeProperty('--gl'); h.style.removeProperty('--gt'); h.style.removeProperty('--gw'); }] };
  }
  function panel(k, was, is) {
    const now = clock(), p = panels[k], e = p ? p.c.at(now) : is ? 1 : 0, v = p ? p.c.speed(now) : 0; if (p?.undo) drop(p);
    const g = is ? { el: is.el, r: is.r } : side(k, was); if (!g) { panels[k] = null; return false; }
    panels[k] = { ...g, far: k === 'r' ? innerWidth - g.r.x : -(g.r.x + g.r.w), c: curve(e, v, is ? 0 : 1, 460, now) }; root.dataset.bkMove = 'panel'; return true;
  }
  // The page gives way to the panel, or follows it out, and stays in touch with its edge the whole way. In the top row only the tab names shift.
  const clear = (n, s) => n.top && Math.abs(s.r.y - n.topR.y) < 3 ? Math.max(s.r.x, n.topR.x + n.topR.w) : s.r.x;
  function follow(k, was, now) {
    let n = 0; const p = panels[k], is = !!now[k], next = [], near = k === 'l' ? p.r.x : 0, whole = k === 'l' ? p.far / -(p.r.w) : 1;
    const c = whole === 1 ? p.c : { end: p.c.end, at: t => Math.min(1, p.c.at(t) * whole), speed: () => 0 }; // the left panel is out of the page's way before it is out of the window
    const glide = (el, dx) => { if (Math.abs(dx) > 1) next.push({ el, dx, open: is, c }); };
    glides = []; $$('.bk-fill,.bk-lip,.bk-rail').forEach(e => { extras.delete(e); e.remove(); });
    [...now.groups].sort((a, b) => a[1].r.x - b[1].r.x).forEach(([id, g]) => {
      const o = was.groups.get(id); if (!o) return; const dx = o.r.x - g.r.x, gap = o.r.w - g.r.w, strip = now.slabs.find(s => s.strip === id), before = was.slabs.find(s => s.strip === id);
      if (strip && before) { glide(strip.el, clear(was, before) - clear(now, strip)); if (strip.frame) strip.el.dataset.bkPlain = ''; }
      [strip?.el, ...g.els.map(o => o.el)].forEach(el => { if (el) { el.dataset.bkOver = ''; el.style.setProperty('--bk-over', 12 + n); } }); n++; // a pane that is changing width ends where the next one begins
      g.els.forEach(({ el }) => { glide(el, dx); const chat = $('[data-native-chat-root]', el); if (chat) { el.dataset.bkOpenSide = ''; loosen(chat); glide(chat, o.r.x + o.r.w / 2 - g.r.x - g.r.w / 2 - dx); } });
      if (Math.abs(gap) > 1) { const x = g.r.x + g.r.w - 9, lip = extra('bk-lip', `left:${x}px;width:9px;top:${g.r.y}px;height:${g.r.h}px;--bx:${Math.round(x)};--by:${Math.round(g.r.y)}`); glide(lip, o.r.x + o.r.w - g.r.x - g.r.w); } // its own right-hand edge, at the width it has just then
      if (gap > 1 && g.els[0]) { // it just got narrower: paper and wood fill the difference until the panel has arrived
        const el = g.els[0].el, tint = []; for (let a = document.elementFromPoint(g.r.x + g.r.w - 24, g.r.y + g.r.h - 60); a && el.contains(a) && a !== el; a = a.parentElement) { const c = getComputedStyle(a).backgroundColor; if (!/, 0\)|\/ 0\)|transparent/.test(c)) tint.push(`linear-gradient(${c},${c})`); }
        const x = g.r.x + g.r.w - 11, f = extra('bk-fill', `left:${x}px;top:${g.r.y}px;width:${gap + 11}px;height:${g.r.h}px;${tint.length ? `--bk-tint:${tint.join(',')};` : ''}`, now.page); el.dataset.bkOpenSide = ''; glide(f, dx);
      }
    });
    now.bars.forEach((b, i) => { const o = was.bars[i]; if (o && was.bars.length === now.bars.length) glide(b.el, o.r.x - b.r.x); });
    // The wood of the top row lies still behind the tab names. The title bar shows only as much of itself as fits both before and after.
    if (now.view === 'work' && now.top && was.top) { const end = Math.min(now.topR.x + now.topR.w, was.topR.x + was.topR.w), to = now.r ? now.r.r.x : innerWidth; if (now.topR.w - end > 1) { now.top.dataset.bkOver = ''; now.top.dataset.bkTrim = 'end'; now.top.style.setProperty('--bk-end', `${now.topR.w - end}px`); } extra('bk-rail', `left:${end}px;width:${to - end}px;top:0;height:${now.topR.h}px;--bx:${Math.round(end)};--by:0`, now.page); }
    glides = next;
  }

  /* ---- a change ---- */
  function changed() {
    if (!frame?.isConnected) return find();
    const was = last, now = scan(); watch(); if (!was || !now) { last = now; return; }
    if (quiet()) { if (moving) rest(); else settle(); return; }
    last = now; if (undo) return; let go = false; const kind = root.dataset.bkMove, main = lanes.get('main'), swap = was.view !== now.view || (!now.slabs.length && was.slabs.length) || (now.view !== 'work' && now.slabs[0]?.el !== was.slabs[0]?.el);
    if (main?.live?.wide) go = leave(was, now);
    if (held && now.slabs.length && main?.live?.wide && main.old.some(b => b.key === now.view)) { // back before the other page was ready: nothing has moved, so nothing needs to
      if (win) main.old.forEach(b => b.items.forEach(o => o.el.style.getPropertyValue('--gt') && pin(o.el, o.r))); // what they were placed against has moved
      undo = setTimeout(() => { undo = 0; rest(); last = scan(); }, 140); return; // the old blocks stay on top while Orca puts its own back
    }
    if (held && !was.slabs.length && now.slabs.length) { const b = main?.live; if (b?.wide) b.key = now.view; go = join(now) || go; }
    else if (swap) {
      if (moving && kind !== 'page' && kind !== 'space') finish(); const skip = new Set(['l', 'r'].filter(k => was[k] && now[k] && was[k].el === now[k].el)); // a side panel both pages share stays put
      const a = pieces(was, skip, true), z = pieces(now.slabs.length ? now : { slabs: [] }, skip, true); go = send('main', was.view, now.slabs.length ? now.view : '', // until Orca has built it, there's no telling which page it is
        a, z, 700, 'page', now.low, clearSide(now, skip.has('l') ? was.l.r.x + was.l.r.w : 0, skip.has('r') ? was.r.r.x : innerWidth, skip.has('r'))); const t = lanes.get('main'); if (t?.live) Object.assign(t.live, { wide: true, skip });
    } else if (was.wt !== now.wt) {
      if (moving && kind !== 'space') finish(); const s = now.stage, both = withRight(was, now), [a, z] = both || [pieces(was), pieces(now)]; go = send('main', was.wt, now.wt, a, z, 640, 'space', now.low, clearSide(now, s.x, both ? innerWidth : s.x + s.w, now.r && !both));
    } else {
      const sides = ['l', 'r'].filter(k => !!was[k] !== !!now[k]);
      if (sides.length) { if (moving && (kind !== 'panel' || !panels[sides[0]])) finish(); if (sides.length === 1 && panel(sides[0], was[sides[0]], now[sides[0]])) { follow(sides[0], was, now); go = true; } else finish(); }
      else if (main) go = join(now) || go; // a tab changed inside a block that is still arriving: it arrives with the new one
      else now.groups.forEach((g, id) => {
        const o = was.groups.get(id); if (!o || o.tab === g.tab || !o.els.length || !g.els.length || (o.els[0].el === g.els[0].el && !o.els[0].inner)) return;
        if (moving && root.dataset.bkMove && kind !== 'tab') finish(); go = tab(id, now, o, g) || go;
      });
    }
    if (go) { root.style.setProperty('--bk-low', `${now.low}px`); plan(); ask(); }
    if (!moving) settle(); else grain();
  }

  // Orca builds some pages a moment later without saying so, so while blocks are moving this looks again every 60 ms.
  function ask() {
    clearTimeout(asking); if (!moving || !lanes.has('main')) return;
    asking = setTimeout(() => { if (!moving || !lanes.has('main')) return; if (held) changed(); else { const n = scan(); if (n && n.view === last?.view && n.wt === last?.wt) { last = n; if (join(n)) plan(); } } ask(); }, 60);
  }

  /* ---- listening ---- */
  let due = false, sizes = null, sides = null, span = ''; const watched = new Map();
  const soon = () => { if (due) return; due = true; queueMicrotask(() => { due = false; try { changed(); } catch (e) { console.warn('[blocks]', e); try { rest(); } catch { last = null; moving = false; } } }); };
  const marks = new MutationObserver(soon);
  function find() {
    const f = $('.app-shell-frame'); if (!f || f === frame) return; const first = !frame; frame = f; layer = document.createElement('div'); layer.className = 'bk-layer'; layer.setAttribute('aria-hidden', 'true'); f.append(layer);
    marks.disconnect(); marks.observe(f, { subtree: true, childList: false, attributes: true, attributeFilter: ['data-active', 'data-right-sidebar-open', 'data-rendered-active-worktree-id'] }); sides?.disconnect(); sides = new MutationObserver(soon); sides.observe(f, { childList: true });
    sizes?.disconnect(); sizes = new ResizeObserver(() => { const w = `${innerWidth} ${innerHeight}`; const same = w === span; span = w; if (!same) moving ? rest() : settle(); else if (!moving) soon(); }); sizes.observe(f); watched.clear();
    settle(); if (first) open(); [400, 1200, 3000, 6000].forEach(ms => setTimeout(settle, ms)); // Orca fills the window in over the first few seconds
  }
  addEventListener('scroll', e => { const t = e.target; if (t.nodeType === 1) scrolls.set(t, [t.scrollTop, t.scrollLeft]); }, { capture: true, passive: true });
  // Orca reuses one editor for every file, so its visible lines are copied just before a click or shortcut might change them.
  const before = () => {
    copies.clear(); shots.clear(); if (quiet()) return; if (!moving) settle(); if (!last) return;
    last.groups.forEach(g => g.els.forEach(({ el, inner }) => { const w = !inner && $$('webview', el).find(seen); if (!w?.capturePage) return; const a = box(el), b = box(w), s = { x: b.x - a.x, y: b.y - a.y, w: b.w, h: b.h }; shots.set(el, s); try { w.capturePage().then(img => { s.img = img; if (shots.get(el) === s) hang(el); }, () => {}); } catch { /* the page isn't ready yet */ } }));
    [...[...last.groups].map(([id, g]) => [id, g.els[0]?.inner]), ['right', last.r?.body]].forEach(([id, from]) => {
      if (!from?.isConnected) return; const a = $$('*', from); if (a.length > 6000) return;
      const el = from.cloneNode(true), b = $$('*', el); if (a.length === b.length) a.forEach((e, i) => { if (e.scrollTop || e.scrollLeft) scrolls.set(b[i], [e.scrollTop, e.scrollLeft]); });
      $$('[id]', el).forEach(e => e.removeAttribute('id')); $$('iframe,webview,video', el).forEach(e => e.remove()); copies.set(id, { el, t: performance.now() });
    });
  };
  // Orca catches some shortcuts before the page sees them, so pressing Command by itself counts too.
  addEventListener('keydown', e => { if (!e.repeat && (e.metaKey || e.ctrlKey)) before(); }, { capture: true, passive: true });
  addEventListener('pointerdown', e => { if (!e.target.closest?.('[data-tab-group-body-id]')) before(); else if (!moving && !quiet()) settle(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden && moving) rest(); });
  /* Once, when the window opens: the frame is already there. The left panel comes in under the icon rail, the right panel from its own edge, and
     the panes from below, under the status bar. */
  function open() {
    if (quiet() || !last) return; const n = last, go = (el, from) => { loosen(el); el.animate([{ translate: from }, { translate: '0 0' }], { duration: 640, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }); };
    root.style.setProperty('--bk-low', `${n.low}px`); root.dataset.bkMove = 'open'; pieces(n).forEach(o => go(o.el, `0 ${n.low - 36}px`)); if (n.l) go(n.l.el, `${-n.l.r.x - n.l.r.w}px 0`); if (n.r) go(n.r.el, `${innerWidth - n.r.r.x}px 0`);
    setTimeout(() => { if (root.dataset.bkMove === 'open') delete root.dataset.bkMove; if (!moving) $$('[data-bk-loose]').forEach(e => delete e.dataset.bkLoose); }, 700);
  }
  const wait = new MutationObserver(() => { if ($('.app-shell-frame') && (!frame || !frame.isConnected)) find(); });
  const go = () => { const app = $('#root') || document.body; wait.observe(app, { childList: true }); const l = $('.app-layout'); l && wait.observe(l, { childList: true }); find(); if (!frame) { const t = setInterval(() => { find(); const a = $('.app-layout'); if (frame) { clearInterval(t); a && wait.observe(a, { childList: true }); } }, 120); setTimeout(() => clearInterval(t), 60000); } };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', go) : go();
  window.__blocks = { get moving() { return moving; }, get ghosts() { return $$('[data-bk-ghost],.bk-panel').length; }, rest };
})();
// Orca keeps terminal colors apart from the app's theme, so with Chart Room the terminals stay grey. On Windows this picks
// the matching ones, once for dark and once for light, and only in place of the colors Orca comes with.
(() => {
  const own = window.api?.settings; if (!/^Win/.test(navigator.platform) || !own?.getSync) return;
  let s; try { s = own.getSync(); } catch { return; } if (!s) return;
  const change = {}, used = [s.pluginAppTheme, s.pluginAppThemeDark, s.pluginAppThemeLight].find(t => /[.:]chart-room\//.test(t || '')); if (!used) return;
  for (const [k, stock, ours] of [['terminalThemeDark', 'Ghostty Default Style Dark', 'dark-oak'], ['terminalThemeLight', 'Builtin Tango Light', 'paper']]) {
    if (localStorage.getItem(`bk-${k}`)) continue;
    localStorage.setItem(`bk-${k}`, '1'); if (!s[k] || s[k] === stock) change[k] = used.replace(/\/.*/, `/${ours}`);
  }
  if (Object.keys(change).length) own.set(change).then(() => location.reload()); // Orca only reads them as it starts
})();
