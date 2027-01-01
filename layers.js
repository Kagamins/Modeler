// Paint layers: what a layered texture is, and how it is flattened into the one picture that
// the viewport, the UV editor and the exporters use.
// An object keeps { tex, lay }. lay = { list, act, on, n, depth }: list runs from the bottom up,
// act is the layer being worked on, on the mask being painted (or null). Everything in it is
// immutable, and a tile that did not change is shared between undo steps.
// Pictures in a layer are tiles with see-through parts (null: nothing there). Masks and
// generated values are tiles of one byte a pixel (null: the value d).
import { TILE, Board, Stroke, rgb, hexOf } from './paint.js';
import { patternAt, PATTERNS } from './shaders.js';
import { flatOf, blocksOf } from './fast.js';

const N = TILE * TILE, I = 1 / 255, cl = x => x < 0 ? 0 : x > 1 ? 1 : x, lumOf = (r, g, b) => r * .2126 + g * .7152 + b * .0722, cols = w => Math.ceil(w / TILE);
export const BLENDS = { mix: 'Mix', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', soft: 'Soft light', hard: 'Hard light', add: 'Add', subtract: 'Subtract', difference: 'Difference', darken: 'Darken', lighten: 'Lighten', dodge: 'Colour dodge', burn: 'Colour burn', linear: 'Linear light', divide: 'Divide', hue: 'Hue', saturation: 'Saturation', color: 'Colour', value: 'Value' };
const B = {
  multiply: (d, s) => d * s, screen: (d, s) => d + s - d * s, overlay: (d, s) => d < .5 ? 2 * d * s : 1 - 2 * (1 - d) * (1 - s), hard: (d, s) => s < .5 ? 2 * d * s : 1 - 2 * (1 - d) * (1 - s), soft: (d, s) => s < .5 ? d - (1 - 2 * s) * d * (1 - d) : d + (2 * s - 1) * ((d < .25 ? ((16 * d - 12) * d + 4) * d : Math.sqrt(d)) - d),
  add: (d, s) => Math.min(1, d + s), subtract: (d, s) => Math.max(0, d - s), difference: (d, s) => Math.abs(d - s), darken: Math.min, lighten: Math.max, dodge: (d, s) => d <= 0 ? 0 : s >= 1 ? 1 : Math.min(1, d / (1 - s)), burn: (d, s) => d >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - d) / s), linear: (d, s) => cl(d + 2 * s - 1), divide: (d, s) => s <= 0 ? 1 : Math.min(1, d / s)
};
const hsvOf = (r, g, b, o) => { const x = Math.max(r, g, b), d = x - Math.min(r, g, b); o[0] = d ? ((x === r ? (g - b) / d + 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6) % 1 : 0; o[1] = x ? d / x : 0; o[2] = x; return o; };
const rgbOf = (h, s, v, o) => { const q = h * 6, i = Math.floor(q), f = q - i, a = v * (1 - s), b = v * (1 - s * f), c = v * (1 - s * (1 - f)); switch (((i % 6) + 6) % 6) { case 0: o[0] = v; o[1] = c; o[2] = a; break; case 1: o[0] = b; o[1] = v; o[2] = a; break; case 2: o[0] = a; o[1] = v; o[2] = c; break; case 3: o[0] = a; o[1] = b; o[2] = v; break; case 4: o[0] = c; o[1] = a; o[2] = v; break; default: o[0] = v; o[1] = a; o[2] = b; } return o; };
const h1 = [0, 0, 0], h2 = [0, 0, 0], h3 = [0, 0, 0];
function tone(mode, dr, dg, db, r, g, b) { const d = hsvOf(dr, dg, db, h1), s = hsvOf(r, g, b, h2); if (mode === 'hue') return s[1] ? rgbOf(s[0], d[1], d[2], h3) : (h3[0] = dr, h3[1] = dg, h3[2] = db, h3); if (mode === 'saturation') return rgbOf(d[0], s[1], d[2], h3); if (mode === 'color') return rgbOf(s[0], s[1], d[2], h3); return rgbOf(d[0], d[1], s[2], h3); }

/* ---------- effects: they change the colours of one layer, or with an adjustment layer everything below it ---------- */
const f = (k, name, def, min, max, step = .005, x) => ({ k, name, def, min, max, step, ...x });
export const FX = {
  hsv: { name: 'Hue, saturation', f: [f('h', 'Hue', 0, -180, 180, .6, { unit: '°' }), f('s', 'Saturation', 1, 0, 3), f('v', 'Value', 1, 0, 3)] },
  bc: { name: 'Brightness, contrast', f: [f('b', 'Brightness', 0, -1, 1), f('c', 'Contrast', 0, -1, 1)] },
  levels: { name: 'Levels', mask: true, f: [f('lo', 'Dark end', 0, 0, 1), f('hi', 'Light end', 1, 0, 1), f('g', 'Middle', 1, .1, 6, .01)] },
  ramp: { name: 'Colour ramp', c: [['c1', '#1d1e21', 'Dark colour'], ['c2', '#f2f1ec', 'Light colour']], f: [f('lo', 'From', 0, 0, 1), f('hi', 'To', 1, 0, 1)] },
  invert: { name: 'Invert', mask: true, f: [] },
  solid: { name: 'One colour', c: [['c1', '#d9794f', 'Colour']], f: [] },
  key: { name: 'Brightness to see-through', f: [f('lo', 'From', 0, 0, 1), f('hi', 'To', 1, 0, 1)] },
  poster: { name: 'Posterize', mask: true, f: [f('n', 'Steps', 4, 2, 24, .05, { int: true })] },
  math: { name: 'Multiply and add', mask: true, f: [f('m', 'Multiply', 1, 0, 8, .01), f('a', 'Add', 0, -1, 1)] }
};
export const fxNew = k => { const d = FX[k], o = { k }; for (const x of d.f) o[x.k] = x.def; for (const [n, v] of d.c || []) o[n] = v; return o; };
const ramp = (lo, hi, x) => { const t = cl((x - lo) / ((hi - lo) || 1e-4)); return t; };
function grey(q, v) { switch (q.k) { case 'invert': return 1 - v; case 'levels': return ramp(q.lo, q.hi, v) ** (1 / q.g); case 'poster': return Math.round(v * (q.n - 1)) / (q.n - 1); case 'math': return cl(v * q.m + q.a); default: return v; } }
function effect(q, S, R) {
  const [x0, y0, x1, y1] = R, c1 = q.c1 && rgb(q.c1).map(x => x * I), c2 = q.c2 && rgb(q.c2).map(x => x * I), T = /^(levels|poster|math|invert)$/.test(q.k) ? Float32Array.from({ length: 1025 }, (_, i) => grey(q, i / 1024)) : null, co = q.k === 'bc' ? q.c >= 0 ? 1 / Math.max(.01, 1 - q.c) : 1 + q.c : 1;
  for (let y = y0; y <= y1; y++) for (let k = (y * TILE + x0) * 4, e = (y * TILE + x1) * 4; k <= e; k += 4) {
    if (S[k + 3] <= 0) continue; let r = S[k], g = S[k + 1], b = S[k + 2];
    if (T) { r = T[cl(r) * 1024 + .5 | 0]; g = T[cl(g) * 1024 + .5 | 0]; b = T[cl(b) * 1024 + .5 | 0]; }
    else if (q.k === 'hsv') { hsvOf(r, g, b, h1); rgbOf(h1[0] + q.h / 360 + 1, cl(h1[1] * q.s), cl(h1[2] * q.v), h3); r = h3[0]; g = h3[1]; b = h3[2]; }
    else if (q.k === 'bc') { r = cl((r - .5) * co + .5 + q.b); g = cl((g - .5) * co + .5 + q.b); b = cl((b - .5) * co + .5 + q.b); }
    else if (q.k === 'ramp') { const t = ramp(q.lo, q.hi, lumOf(r, g, b)); r = c1[0] + (c2[0] - c1[0]) * t; g = c1[1] + (c2[1] - c1[1]) * t; b = c1[2] + (c2[2] - c1[2]) * t; }
    else if (q.k === 'solid') { r = c1[0]; g = c1[1]; b = c1[2]; } else if (q.k === 'key') S[k + 3] *= ramp(q.lo, q.hi, lumOf(r, g, b));
    S[k] = r; S[k + 1] = g; S[k + 2] = b;
  }
}

/* ---------- flattening one tile ---------- */
const spare = { 1: [], 4: [], 5: [] }, grab = n => spare[n].pop() || new Float32Array(N * n), back = (n, a) => spare[n].push(a), FULL = [0, 0, TILE - 1, TILE - 1];
const bytes = (m, i) => (m.gen ? m.val?.tiles : m.tiles)?.[i] || null;
// How much of a layer shows through its masks: W, 0 to 1.
function cover(L, i, R, W, live) {
  const [x0, y0, x1, y1] = R; W.fill(1); for (const m of L.masks || []) {
    if (m.off || (m.gen && !m.val)) continue; const t = live?.mask === m.id && live.id === L.id ? live.tile(i, R) : bytes(m, i), T = new Float32Array(256), o = m.op ?? 1, how = m.blend || 'mul'; for (let v = 0; v < 256; v++) { let x = v * I; for (const q of m.fx || []) x = grey(q, x); if (m.inv) x = 1 - x; T[v] = how === 'mul' ? 1 - o + x * o : x * o; }
    const d = m.d || 0; if (!t && how === 'mul' && T[d] === 1) continue;
    for (let y = y0; y <= y1; y++) for (let k = y * TILE + x0, e = y * TILE + x1; k <= e; k++) { const v = T[t ? t[k] : d]; W[k] = how === 'mul' ? W[k] * v : how === 'add' ? Math.min(1, W[k] + v) : how === 'sub' ? Math.max(0, W[k] - v) : how === 'max' ? Math.max(W[k], v) : Math.min(W[k], v); }
  } return W;
}
// The layer's own colours into S. false when there is nothing.
function source(L, i, R, S, live) {
  const [x0, y0, x1, y1] = R; if (L.kind === 'paint') { const t = live && live.id === L.id && !live.mask ? live.tile(i, R) : L.tiles[i]; if (!t) return false; for (let y = y0; y <= y1; y++) for (let k = (y * TILE + x0) * 4, e = (y * TILE + x1) * 4 + 3; k <= e; k++) S[k] = t[k] * I; return true; }
  const a = rgb(L.color || '#ffffff').map(x => x * I); if (L.kind === 'fill') { for (let y = y0; y <= y1; y++) for (let k = (y * TILE + x0) * 4, e = (y * TILE + x1) * 4; k <= e; k += 4) { S[k] = a[0]; S[k + 1] = a[1]; S[k + 2] = a[2]; S[k + 3] = 1; } return true; }
  if (!L.val) return false; const t = L.val.tiles[i], b = rgb(L.color2 || '#000000').map(x => x * I); for (let y = y0; y <= y1; y++) for (let k = y * TILE + x0, e = y * TILE + x1; k <= e; k++) { const v = t ? t[k] * I : 0, o = k * 4; S[o] = b[0] + (a[0] - b[0]) * v; S[o + 1] = b[1] + (a[1] - b[1]) * v; S[o + 2] = b[2] + (a[2] - b[2]) * v; S[o + 3] = L.see ? v : 1; } return true;
}
function over(C, S, A, mode, R) { // S onto C, by A
  const [x0, y0, x1, y1] = R, fn = B[mode], hs = !fn && mode && mode !== 'mix';
  for (let y = y0; y <= y1; y++) for (let k = y * TILE + x0, e = y * TILE + x1; k <= e; k++) {
    const a = A[k]; if (a <= 0) continue; const o = k * 4, da = C[o + 3], dr = C[o], dg = C[o + 1], db = C[o + 2]; let r = S[o], g = S[o + 1], b = S[o + 2];
    if (fn) { r += (fn(dr, r) - r) * da; g += (fn(dg, g) - g) * da; b += (fn(db, b) - b) * da; } else if (hs) { const t = tone(mode, dr, dg, db, r, g, b); r += (t[0] - r) * da; g += (t[1] - g) * da; b += (t[2] - b) * da; }
    const n = (1 - a) * da, q = a + n; C[o] = (r * a + dr * n) / q; C[o + 1] = (g * a + dg * n) / q; C[o + 2] = (b * a + db * n) / q; C[o + 3] = q;
  }
}
// D holds height, roughness and its cover, metal and its cover. Heights add up; the others mix.
function stack(list, par, i, R, C, D, live, cap) {
  const [x0, y0, x1, y1] = R, last = grab(1).fill(1), W = grab(1), S = grab(4), A = grab(1);
  for (const L of list) {
    if ((L.par ?? null) !== par) continue; const want = cap && cap.id === L.id; if (L.off && !want) { if (!L.clip) last.fill(0); continue; }
    let any = true, G = null; if (L.kind === 'group') { S.fill(0); G = D ? grab(5).fill(0) : null; stack(list, L.id, i, R, S, G, live, cap); } else if (L.kind === 'adjust') { S.set(C); } else any = source(L, i, R, S, live);
    if (!any) { if (want) { cap.S = null; } if (!L.clip) last.fill(0); if (G) back(5, G); continue; } for (const q of L.fx || []) if (!q.off && FX[q.k]) effect(q, S, R); cover(L, i, R, W, live); const op = L.op ?? 1;
    for (let y = y0; y <= y1; y++) for (let k = y * TILE + x0, e = y * TILE + x1; k <= e; k++) { const a = S[k * 4 + 3] * W[k]; A[k] = a * op * (L.clip ? last[k] : 1); if (!L.clip) last[k] = L.kind === 'adjust' ? last[k] : a; }
    if (want) { cap.S = (cap.S || new Float32Array(N * 4)); cap.S.set(S); cap.A = (cap.A || new Float32Array(N)); cap.A.set(A); } if (L.off) continue;
    if (L.kind === 'adjust') { const fn = B[L.blend], m = L.blend || 'mix'; for (let y = y0; y <= y1; y++) for (let k = y * TILE + x0, e = y * TILE + x1; k <= e; k++) { const a = W[k] * op * (L.clip ? last[k] : 1), o = k * 4; if (a <= 0) continue; if (fn) for (let j = 0; j < 3; j++) C[o + j] += (fn(C[o + j], S[o + j]) - C[o + j]) * a; else if (m !== 'mix') { const t = tone(m, C[o], C[o + 1], C[o + 2], S[o], S[o + 1], S[o + 2]); for (let j = 0; j < 3; j++) C[o + j] += (t[j] - C[o + j]) * a; } else for (let j = 0; j < 3; j++) C[o + j] += (S[o + j] - C[o + j]) * a; } continue; }
    if (L.col !== false) over(C, S, A, L.blend || 'mix', R);
    if (D) {
      const ch = [[L.rough, 1], [L.metal, 3]], bump = L.bump; for (let y = y0; y <= y1; y++) for (let k = y * TILE + x0, e = y * TILE + x1; k <= e; k++) {
        const o = k * 5, a = A[k]; if (a <= 0) continue; const l = L.tone ? lumOf(S[k * 4], S[k * 4 + 1], S[k * 4 + 2]) : 1; if (bump !== undefined) D[o] += bump * a * l;
        for (const [v, j] of ch) if (v !== undefined) { const n = (1 - a) * D[o + j + 1], q = a + n; D[o + j] = (v * l * a + D[o + j] * n) / q; D[o + j + 1] = q; }
        if (G) { const w = S[k * 4 + 3] > 0 ? a / S[k * 4 + 3] : 0, h = k * 5; D[o] += G[h] * w; for (const j of [1, 3]) { const ga = G[h + j + 1] * w; if (ga > 0) { const n = (1 - ga) * D[o + j + 1], q = ga + n; D[o + j] = (G[h + j] * ga + D[o + j] * n) / q; D[o + j + 1] = q; } } }
      }
    } if (G) back(5, G);
  } back(1, last); back(1, W); back(1, A); back(4, S);
}
export const usesData = list => list.some(L => L.rough !== undefined || L.metal !== undefined || L.bump !== undefined);
// set: { list, base, rough, metal, data }. Writes the finished pixels of one tile into out and dat.
export function flatten(set, i, R, out, dat, live, solo) {
  const C = grab(4), D = set.data ? grab(5) : null, [r, g, b] = rgb(set.base).map(x => x * I), [x0, y0, x1, y1] = R, cap = solo?.id ? { id: solo.id } : null; for (let k = 0; k < N * 4; k += 4) { C[k] = r; C[k + 1] = g; C[k + 2] = b; C[k + 3] = 1; } if (D) for (let k = 0; k < N * 5; k += 5) { D[k] = 0; D[k + 1] = set.rough; D[k + 2] = 1; D[k + 3] = set.metal; D[k + 4] = 1; }
  stack(set.list, null, i, R, C, D, live, cap);
  let W = null; if (solo?.what === 'mask') { const L = set.list.find(q => q.id === solo.id); W = grab(1); if (L) cover(L, i, R, W, live); }
  for (let y = y0; y <= y1; y++) for (let x = x0, k = y * TILE + x0; x <= x1; x++, k++) {
    const o = k * 4, q = k * 5; if (D && dat) { dat[o] = cl(D[q] * .5 + .5) * 255 + .5; dat[o + 1] = cl(D[q + 1]) * 255 + .5; dat[o + 2] = cl(D[q + 3]) * 255 + .5; dat[o + 3] = 255; } if (!out) continue;
    if (!solo) { out[o] = C[o] * 255 + .5; out[o + 1] = C[o + 1] * 255 + .5; out[o + 2] = C[o + 2] * 255 + .5; }
    else if (solo.what === 'layer') { const a = cap.S ? cap.A[k] : 0, z = ((x >> 4) + (y >> 4)) & 1 ? .32 : .22; for (let j = 0; j < 3; j++) out[o + j] = (cap.S ? cap.S[o + j] * a + z * (1 - a) : z) * 255 + .5; }
    else { const v = solo.what === 'mask' ? W[k] : solo.what === 'alpha' ? cap?.S ? cap.A[k] : 0 : solo.what === 'rough' ? D ? D[q + 1] : set.rough : solo.what === 'metal' ? D ? D[q + 3] : set.metal : D ? cl(D[q] * .5 + .5) : .5; out[o] = out[o + 1] = out[o + 2] = cl(v) * 255 + .5; }
    out[o + 3] = 255;
  } if (W) back(1, W); back(4, C); if (D) back(5, D);
}
// Which tiles look different between two lists of layers: a test for tile i.
export function changes(was, now) {
  if (!was) return () => true; const old = new Map(was.map(L => [L.id, L])), same = was.filter(L => now.some(q => q.id === L.id)).map(L => L.id).join() === now.filter(L => old.has(L.id)).map(L => L.id).join(); if (!same) return () => true;
  const tests = [], ids = new Set(now.map(L => L.id)), some = L => L.kind === 'paint' ? i => !!L.tiles[i] : () => true;
  for (const L of was) if (!ids.has(L.id)) tests.push(some(L)); for (const L of now) { const o = old.get(L.id); if (o === L) continue; if (!o) { tests.push(some(L)); continue; } const keys = new Set([...Object.keys(o), ...Object.keys(L)]); keys.delete('tiles'); keys.delete('name'); keys.delete('open'); keys.delete('lock');
    const plain = [...keys].every(k => k === 'masks' ? (o.masks || []).length === (L.masks || []).length && (L.masks || []).every((m, j) => { const p = o.masks[j]; return Object.keys({ ...p, ...m }).every(z => z === 'tiles' || p[z] === m[z]); }) : o[k] === L[k]);
    if (!plain) tests.push(i => L.kind !== 'paint' || !!(L.tiles[i] || o.tiles?.[i])); else tests.push(i => o.tiles?.[i] !== L.tiles?.[i] || (L.masks || []).some((m, j) => m.tiles?.[i] !== o.masks[j].tiles?.[i])); }
  return i => tests.some(t => t(i));
}

/* ---------- the layer that the brush changes ---------- */
// The same working copy a Board is, without a picture on the graphics card. Masks are widened to
// grey pixels here, so that every brush works on them too.
export class Sheet extends Board {
  constructor(tex) { super(null, tex); }
  size(tex) { const { w, h } = tex; this.w = w; this.h = h; this.n = cols(w); this.data = new Uint8Array(w * h * 4); this.tiles = new Array(tex.tiles.length).fill(undefined); this.touched = new Uint8Array(tex.tiles.length); this.mask = this.round = null; this.spots = new Map(); this.load(tex); this.spots.clear(); }
  put(t, tx, ty, l, { mask, d }) { const { w, h, data } = this; for (let y = 0; y < TILE && ty + y < h; y++) { const o = ((ty + y) * w + tx) * 4; if (mask) for (let x = 0; x < l / 4; x++) { const v = t ? t[y * TILE + x] : d; data[o + x * 4] = data[o + x * 4 + 1] = data[o + x * 4 + 2] = v; data[o + x * 4 + 3] = 255; } else if (t) data.set(t.subarray(y * TILE * 4, y * TILE * 4 + l), o); else data.fill(0, o, o + l); } }
  peek(i, tiles, k) { const { w, n } = this, x = i % w, y = i / w | 0, t = tiles[(y / TILE | 0) * n + (x / TILE | 0)], o = (y % TILE) * TILE + x % TILE; return this.tex.mask ? k === 3 ? 255 : t ? t[o] : this.tex.d : t ? t[o * 4 + k] : 0; }
  flush() { }
  // What changed, kept for each tile on its own: a stroke can touch islands that lie far apart.
  near(x, y) { const i = (y / TILE | 0) * this.n + (x / TILE | 0), q = this.spots.get(i); x %= TILE; y %= TILE; if (!q) { this.spots.set(i, [x, y, x, y]); return; } if (x < q[0]) q[0] = x; if (y < q[1]) q[1] = y; if (x > q[2]) q[2] = x; if (y > q[3]) q[3] = y; }
  grow(a, b, c, d) { this.spots.set((b / TILE | 0) * this.n + (a / TILE | 0), [0, 0, c % TILE, d % TILE]); }
  // Pixels of tile i as they are now, in the shape that layers keep them.
  tile(i, R = FULL) { const { w, h, n, data } = this, one = this.tex.mask, t = one ? this.t1 ||= new Uint8Array(N) : this.t4 ||= new Uint8Array(N * 4), tx = i % n * TILE, ty = (i / n | 0) * TILE, l = Math.min(R[2], w - tx - 1); for (let y = R[1]; y <= R[3] && ty + y < h; y++) { const o = ((ty + y) * w + tx) * 4; if (one) for (let x = R[0]; x <= l; x++) t[y * TILE + x] = data[o + x * 4]; else t.set(data.subarray(o + R[0] * 4, o + l * 4 + 4), (y * TILE + R[0]) * 4); } return t; }
  done() { const tiles = this.tex.tiles.slice(), { mask, d } = this.tex; for (let i = 0; i < tiles.length; i++) if (this.touched[i]) { let t = (mask ? this.t1 && this.t1.fill(0) : this.t4 && this.t4.fill(0), this.tile(i).slice()), any = false; if (mask) { for (let k = 0; k < N && !any; k++) any = t[k] !== d; } else for (let k = 3; k < t.length && !any; k += 4) any = t[k] > 0; if (!any) t = null; tiles[i] = this.tiles[i] = t; this.touched[i] = 0; } this.dirty = false; this.tex = { ...this.tex, tiles }; return tiles; }
  dispose() { }
}

/* ---------- making and changing lists ---------- */
export const empty = tex => new Array(tex.tiles.length).fill(null);
export const layerOf = (o, id = o?.lay?.act) => o?.lay?.list.find(L => L.id === id) || null;
export const maskOf = (o, L = layerOf(o)) => o?.lay?.on ? L?.masks?.find(m => m.id === o.lay.on) || null : null;
// A plain texture as the bottom layer of a stack.
export const start = o => o.lay || { list: [{ id: 1, kind: 'paint', name: 'Base', tiles: o.tex.tiles }], act: 1, on: null, n: 2, depth: .5 };
export function insert(lay, L, above = lay.act) { const id = lay.n, at = lay.list.find(q => q.id === above), q = { id, op: 1, blend: 'mix', par: at?.kind === 'group' ? at.id : at?.par ?? null, ...L }; let i = lay.list.indexOf(at); i = at ? i + 1 : lay.list.length; if (at?.kind === 'group') while (lay.list[i - 1] !== at && inside(lay.list, lay.list[i - 1], at.id)) i++; const list = lay.list.slice(); list.splice(i, 0, q); return { ...lay, n: id + 1, act: id, on: null, list }; }
export const inside = (list, L, g) => { for (let p = L?.par; p != null; p = list.find(q => q.id === p)?.par) if (p === g) return true; return false; };
export const patch = (lay, id, p) => ({ ...lay, list: lay.list.map(L => L.id === id ? typeof p === 'function' ? p(L) : { ...L, ...p } : L) });
export const patchMask = (lay, id, mid, p) => patch(lay, id, L => ({ ...L, masks: L.masks.map(m => m.id === mid ? { ...m, ...p } : m) }));

/* ---------- generated values ---------- */
const g_ = (name, f, x) => ({ name, f, ...x }), sc = f('s', 'Scale', 3, .05, 60, .02), det = f('d', 'Detail', 3, 1, 8, .04, { int: true }), wrp = f('w', 'Distort', .5, 0, 5, .01), con = f('x', 'Contrast', .3, 0, 1);
export const GENS = {
  ao: g_('Ambient occlusion', [f('r', 'Distance', .4, .01, 3, .004)], { mesh: true }), cavity: g_('Dents', [f('r', 'Distance', .08, .005, 1, .001), f('w', 'Break up', 0, 0, 1), f('s', 'Grain', 6, .2, 60, .03)], { mesh: true }), edge: g_('Worn edges', [f('r', 'Width', .06, .005, 1, .001), f('w', 'Break up', .5, 0, 1), f('s', 'Grain', 6, .2, 60, .03)], { mesh: true }),
  light: g_('Fake light', [f('a', 'Ambient', .15, 0, 1)], { mesh: true }), up: g_('Facing up', [], { mesh: true }), high: g_('Height', [], { mesh: true }),
  ...Object.fromEntries(Object.entries(PATTERNS).filter(([k]) => k !== 'none').map(([k, n]) => [k, g_(n, [sc, ...(/checker|dots/.test(k) ? [] : [det]), /checker|dots|brick|wave|grad/.test(k) ? { ...wrp, def: 0 } : wrp, ...(/checker|dots|brick|cells/.test(k) ? [] : [con])])]))
};
export const genNew = (k, x) => { const o = { k }; for (const q of GENS[k].f) o[q.k] = q.def; if (k === 'light') o.l = [-.4, -.6, .7]; return { ...o, ...x }; };
const pause = () => new Promise(r => setTimeout(r));
// Works a generated value out over the surface. Gives tiles of bytes, or null when stop() says so.
export async function bake(gen, mesh, smooth, w, h, stop) {
  const rays = /^(ao|cavity|edge)$/.test(gen.k), flat = flatOf(mesh), { P, I: X, F, tris, n } = flat, most = rays ? tris > 4000 ? 256 : 448 : 2048, k = Math.min(1, most / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)), T = W * H;
  const at = new Float32Array(T * 3), nr = new Int8Array(T * 3), has = new Uint8Array(T), s = new Stroke({ w: W, h: H, data: null }, mesh, 'draw'), FN = new Float32Array(tris * 3), VN = new Float32Array(n * 3);
  const lo = [1, 1, 1].map(() => Infinity), hi = lo.map(() => -Infinity); for (let i = 0; i < n * 3; i++) { const j = i % 3; if (P[i] < lo[j]) lo[j] = P[i]; if (P[i] > hi[j]) hi[j] = P[i]; } const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 || 1;
  for (let t = 0; t < tris; t++) { const a = X[t * 3] * 3, b = X[t * 3 + 1] * 3, c = X[t * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], q = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...q) || 1; for (let j = 0; j < 3; j++) { FN[t * 3 + j] = q[j] / l; VN[a + j] += q[j]; VN[b + j] += q[j]; VN[c + j] += q[j]; } }
  for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(VN[i], VN[i + 1], VN[i + 2]) || 1; VN[i] /= l; VN[i + 1] /= l; VN[i + 2] /= l; }
  let clock = performance.now(); const rest = async () => { if (performance.now() - clock > 14) { await pause(); clock = performance.now(); } return stop(); };
  for (let t = 0; t < tris; t++) {
    if (!(t & 63) && await rest()) return null; const a = X[t * 3] * 3, b = X[t * 3 + 1] * 3, c = X[t * 3 + 2] * 3, A = [P[a], P[a + 1], P[a + 2]], u = [P[b] - A[0], P[b + 1] - A[1], P[b + 2] - A[2]], v = [P[c] - A[0], P[c + 1] - A[1], P[c + 2] - A[2]], d = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], uu = d(u, u), vv = d(v, v), uv = d(u, v), D = uu * vv - uv * uv || 1, fn = [FN[t * 3], FN[t * 3 + 1], FN[t * 3 + 2]], own = i => { const q = [VN[i], VN[i + 1], VN[i + 2]]; return smooth && d(q, fn) > .8 ? q : fn; }, na = own(a), nb = own(b), nc = own(c), one = na === fn && nb === fn && nc === fn;
    s.texels(t, A, 1e9, (i, x, y, z) => { const o = i * 3; at[o] = A[0] + x; at[o + 1] = A[1] + y; at[o + 2] = A[2] + z; has[i] = 1; if (one) { nr[o] = fn[0] * 127; nr[o + 1] = fn[1] * 127; nr[o + 2] = fn[2] * 127; return; } const e = [x, y, z], eu = d(e, u), ev = d(e, v), p = (eu * vv - ev * uv) / D, r = (ev * uu - eu * uv) / D; for (let j = 0; j < 3; j++) nr[o + j] = (na[j] * (1 - p - r) + nb[j] * p + nc[j] * r) * 127; });
  }
  const out = new Uint8Array(T), M = 28, dirs = Array.from({ length: M }, (_, i) => { const r = Math.sqrt((i + .5) / M), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]; }), blocks = rays && blocksOf(mesh), far = size * (gen.r || .1), inn = gen.k === 'edge', L = gen.l || [0, 0, 1], ll = Math.hypot(...L) || 1, hz = hi[2] - lo[2] || 1;
  for (let i = 0; i < T; i++) {
    if (!(i & (rays ? 63 : 1023)) && await rest()) return null; if (!has[i]) continue; const o = i * 3, p = [at[o], at[o + 1], at[o + 2]], l = Math.hypot(nr[o], nr[o + 1], nr[o + 2]) || 1, q = [nr[o] / l, nr[o + 1] / l, nr[o + 2] / l]; let v;
    if (rays) {
      const g = inn ? q.map(x => -x) : q, t = Math.abs(g[2]) < .9 ? [g[1], -g[0], 0] : [0, g[2], -g[1]], tl = Math.hypot(...t), a = t.map(x => x / tl), b = [g[1] * a[2] - g[2] * a[1], g[2] * a[0] - g[0] * a[2], g[0] * a[1] - g[1] * a[0]], from = p.map((x, j) => x + g[j] * size * .0015); let hit = 0;
      for (const z of dirs) { const r = blocks.ray(from, [0, 1, 2].map(j => a[j] * z[0] + b[j] * z[1] + g[j] * z[2]), far); if (r) hit += 1 - r.t / far * (gen.k === 'ao' ? .7 : 1); } hit /= M; v = gen.k === 'ao' ? 1 - hit : hit * 2.2; if (gen.w && gen.k !== 'ao') v = (v - gen.w * .55 * patternAt({ k: 'noise', s: gen.s / size, d: 4, w: 0, x: .2 }, p, q)) / (1 - gen.w * .45);
    } else if (gen.k === 'light') v = gen.a + (1 - gen.a) * Math.max(0, (q[0] * L[0] + q[1] * L[1] + q[2] * L[2]) / ll); else if (gen.k === 'up') v = q[2] * .5 + .5; else if (gen.k === 'high') v = (p[2] - lo[2]) / hz; else v = patternAt(gen, p, q); out[i] = cl(v) * 255 + .5;
  }
  for (let r = 0; r < 4; r++) { const add = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (has[i]) continue; let c = 0, v = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X_ = x + a, Y_ = y + b; if (X_ < 0 || Y_ < 0 || X_ >= W || Y_ >= H) continue; const j = Y_ * W + X_; if (has[j]) { c++; v += out[j]; } } if (c) add.push(i, v / c); } for (let j = 0; j < add.length; j += 2) { out[add[j]] = add[j + 1]; has[add[j]] = 1; } if (await rest()) return null; }
  const tn = cols(w), tiles = []; for (let i = 0; i < tn * cols(h); i++) { const t = new Uint8Array(N), tx = i % tn * TILE, ty = (i / tn | 0) * TILE; let any = 0; for (let y = 0; y < TILE && ty + y < h; y++) for (let x = 0; x < TILE && tx + x < w; x++) { let v; if (k === 1) v = out[(ty + y) * W + tx + x]; else { const gx = Math.max(0, (tx + x + .5) * W / w - .5), gy = Math.max(0, (ty + y + .5) * H / h - .5), a = gx | 0, b = gy | 0, fx = gx - a, fy = gy - b, a1 = Math.min(W - 1, a + 1), b1 = Math.min(H - 1, b + 1); v = (out[b * W + a] * (1 - fx) + out[b * W + a1] * fx) * (1 - fy) + (out[b1 * W + a] * (1 - fx) + out[b1 * W + a1] * fx) * fy + .5; } t[y * TILE + x] = v; any |= t[y * TILE + x]; } tiles.push(any ? t : null); if (await rest()) return null; }
  return tiles;
}

/* ---------- pictures in and out ---------- */
// Tiles to a canvas; one: one byte a pixel, d the value where there is no tile.
export function sheetCanvas(w, h, tiles, one, d = 0) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), n = cols(w); tiles.forEach((t, i) => { if (!t && !(one && d)) return; const m = new ImageData(TILE, TILE), p = m.data; for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const o = ((TILE - 1 - y) * TILE + x) * 4, k = y * TILE + x; if (one) { p[o] = p[o + 1] = p[o + 2] = t ? t[k] : d; p[o + 3] = 255; } else for (let j = 0; j < 4; j++) p[o + j] = t[k * 4 + j]; } g.putImageData(m, i % n * TILE, h - (i / n | 0) * TILE - TILE); }); if (one && !d) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#000'; g.fillRect(0, 0, w, h); } return c; }
export function tilesOf(w, h, px, one) { const n = cols(w), out = []; for (let ty = 0; ty < cols(h); ty++) for (let tx = 0; tx < n; tx++) { const t = new Uint8Array(one ? N : N * 4); let any = false; for (let y = 0; y < TILE && ty * TILE + y < h; y++) for (let x = 0; x < TILE && tx * TILE + x < w; x++) { const s = ((h - 1 - ty * TILE - y) * w + tx * TILE + x) * 4, o = y * TILE + x; if (one) { t[o] = px[s]; any ||= px[s] > 0; } else { for (let j = 0; j < 4; j++) t[o * 4 + j] = px[s + j]; any ||= px[s + 3] > 0; } } out.push(any ? t : null); } return out; }
export function resample(pic, w, h, one) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, w, h); return tilesOf(w, h, g.getImageData(0, 0, w, h).data, one); }
export const resizeLayers = (lay, tex, w, h) => ({ ...lay, list: lay.list.map(L => ({ ...L, ...(L.tiles ? { tiles: resample(sheetCanvas(tex.w, tex.h, L.tiles), w, h) } : {}), ...(L.gen ? { val: undefined } : {}), ...(L.masks ? { masks: L.masks.map(m => m.tiles ? { ...m, d: 0, tiles: resample(sheetCanvas(tex.w, tex.h, m.tiles, true, m.d), w, h, true) } : { ...m, val: undefined }) } : {}) })) });
// Layers in a project file: pictures as PNG, generated values are worked out again when it is opened.
export const packLayers = (lay, tex) => { const url = (t, one, d) => t.some(Boolean) || d ? sheetCanvas(tex.w, tex.h, t, one, d).toDataURL('image/png') : ''; return { ...lay, list: lay.list.map(({ val, ...L }) => ({ ...L, ...(L.tiles ? { tiles: url(L.tiles) } : {}), ...(L.masks ? { masks: L.masks.map(({ val, ...m }) => ({ ...m, ...(m.tiles ? { tiles: url(m.tiles, true, m.d), d: 0 } : {}) })) } : {}) })) }; };
const num = (x, a, b, d) => Number.isFinite(+x) && x !== null && x !== '' ? Math.min(b, Math.max(a, +x)) : d, hex = (c, d) => /^#[0-9a-f]{6}$/i.test(c) ? c : d, int = x => Number.isInteger(x) && x > 0 ? x : null;
// Checks everything, because a project file can come from anywhere.
export async function openLayers(q, tex) {
  const open = async (u, one) => { if (!u) return empty(tex); if (!/^data:image\/png;base64,/.test(u)) throw 0; const b = await createImageBitmap(await (await fetch(u)).blob(), { premultiplyAlpha: 'default', colorSpaceConversion: 'none' }); return resample(b, tex.w, tex.h, one); };
  const gen = g => { if (!GENS[g?.k]) throw 0; const o = genNew(g.k); for (const x of GENS[g.k].f) o[x.k] = num(g[x.k], x.min, x.max, x.def); if (o.l && Array.isArray(g.l)) o.l = [0, 1, 2].map(i => num(g.l[i], -1, 1, 0)); return o; }, fx = l => (Array.isArray(l) ? l : []).filter(x => FX[x?.k]).map(x => { const o = fxNew(x.k); for (const z of FX[x.k].f) o[z.k] = num(x[z.k], z.min, z.max, z.def); for (const [n, v] of FX[x.k].c || []) o[n] = hex(x[n], v); if (x.off) o.off = true; return o; });
  const ids = new Set(), list = []; let n = 1; for (const L of q.list.slice(0, 200)) {
    const id = int(L.id); if (!id || ids.has(id) || !/^(paint|fill|gen|adjust|group)$/.test(L.kind)) throw 0; ids.add(id); n = Math.max(n, id + 1); const o = { id, kind: L.kind, name: String(L.name || 'Layer').slice(0, 60), op: num(L.op, 0, 1, 1), blend: BLENDS[L.blend] ? L.blend : 'mix', par: int(L.par), fx: fx(L.fx) }; for (const k of ['off', 'clip', 'lock', 'tone', 'see', 'shut']) if (L[k]) o[k] = true; if (L.col === false) o.col = false;
    for (const [k, a] of [['rough', 0], ['metal', 0], ['bump', -1]]) if (L[k] !== undefined) o[k] = num(L[k], a, 1, 0); if (L.color) o.color = hex(L.color, '#ffffff'); if (L.color2) o.color2 = hex(L.color2, '#000000'); if (L.kind === 'paint') o.tiles = await open(L.tiles); if (L.kind === 'gen') o.gen = gen(L.gen);
    if (Array.isArray(L.masks)) { o.masks = []; for (const m of L.masks.slice(0, 30)) { const i = int(m.id); if (!i) throw 0; n = Math.max(n, i + 1); o.masks.push({ id: i, name: String(m.name || 'Mask').slice(0, 60), d: m.tiles !== undefined ? 0 : num(m.d, 0, 255, 0) | 0, op: num(m.op, 0, 1, 1), blend: /^(mul|add|sub|max|min)$/.test(m.blend) ? m.blend : 'mul', fx: fx(m.fx), ...(m.off ? { off: true } : {}), ...(m.inv ? { inv: true } : {}), ...(m.gen ? { gen: gen(m.gen) } : { tiles: await open(m.tiles, true) }) }); } } list.push(o);
  } for (const L of list) if (L.par && (list.find(x => x.id === L.par)?.kind !== 'group' || inside(list, L, L.id))) L.par = null; if (!list.length) throw 0; return { list, n, act: ids.has(q.act) ? q.act : list.at(-1).id, on: null, depth: num(q.depth, 0, 20, .5) };
}
// Bumps as a tangent space picture, for other programs. slope: height of one full step over one pixel.
export function normalPixels(dat, slope) { const { w, h, tiles } = dat, n = cols(w), H = (x, y) => { x = (x + w) % w; y = (y + h) % h; return tiles[(y / TILE | 0) * n + (x / TILE | 0)][((y % TILE) * TILE + x % TILE) * 4] * I * 2 - 1; }, out = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (H(x - 1, y) - H(x + 1, y)) * .5 * slope, b = (H(x, y - 1) - H(x, y + 1)) * .5 * slope, l = Math.hypot(a, b, 1), o = ((h - 1 - y) * w + x) * 4; out[o] = (a / l * .5 + .5) * 255; out[o + 1] = (b / l * .5 + .5) * 255; out[o + 2] = (1 / l * .5 + .5) * 255; out[o + 3] = 255; } return out; }
export { hexOf };
