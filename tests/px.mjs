// px.py without Python: the frame's pixels don't change. Uses pictures from plane2.mjs: node px.mjs tabR,tabL
import fs from 'node:fs'; import { inflateSync } from 'node:zlib'; const O = process.env.OUT || 'pl';
const png = f => { const d = fs.readFileSync(f), w = d.readUInt32BE(16), h = d.readUInt32BE(20), n = { 2: 3, 6: 4 }[d[25]], z = []; if (d[24] !== 8 || !n || d[28]) throw Error(`${f}: not a plain 8-bit color picture`); for (let i = 8; i < d.length; i += d.readUInt32BE(i) + 12) if (d.toString('latin1', i + 4, i + 8) === 'IDAT') z.push(d.subarray(i + 8, i + 8 + d.readUInt32BE(i)));
  const s = inflateSync(Buffer.concat(z)), l = w * n, o = Buffer.alloc(l * h); for (let y = 0; y < h; y++) for (let x = 0, t = s[y * (l + 1)]; x < l; x++) { const a = x < n ? 0 : o[y * l + x - n], b = y ? o[(y - 1) * l + x] : 0, c = x < n || !y ? 0 : o[(y - 1) * l + x - n], p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); o[y * l + x] = s[y * (l + 1) + 1 + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][t]; }
  return { w, h, at: (x, y) => { const i = y * l + x * n; return [o[i], o[i + 1], o[i + 2]]; } }; };
let bad = 0; for (const n of process.argv[2].split(',')) {
  const e = png(`${O}/end-${n}.png`), { w, h } = e, r = [], fs1 = fs.readdirSync(O).filter(f => f.startsWith(`${n}-.`)).sort(); if (!fs1.length) { bad++; console.log('no pictures', n); continue; }
  for (const f of fs1) { const i = png(`${O}/${f}`); for (const [name, [x0, y0, x1, y1]] of Object.entries({ top: [0, 0, w, 36], bottom: [0, h - 24, w, h], rail: [0, 36, 40, h - 24] })) {
    let k = 0, bx = [w, h, 0, 0]; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const a = i.at(x, y), b = e.at(x, y), v = .299 * Math.abs(a[0] - b[0]) + .587 * Math.abs(a[1] - b[1]) + .114 * Math.abs(a[2] - b[2]); if (v > 40) { k++; bx = [Math.min(bx[0], x), Math.min(bx[1], y), Math.max(bx[2], x), Math.max(bx[3], y)]; } }
    if (k > 12) r.push(`${name} ${f.slice(n.length + 1, -4)}: ${k}px (${bx})`); } }
  bad += !!r.length; console.log('frame pixels', n, r.length ? r.slice(0, 6) : 'same'); }
process.exitCode = bad ? 1 : 0;
