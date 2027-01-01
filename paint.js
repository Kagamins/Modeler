// Textures and the brushes that paint on them.
// A finished texture is immutable: { w, h, tiles, base, under? }. Undo steps share every
// tile that did not change. A Board is the working copy that the graphics card sees.
// Row 0 is the bottom of the picture, where v is 0. Colours are plain sRGB bytes.
import { flatOf, blocksOf } from './fast.js';
export const TILE = 128;
export const PAINTS = {
  draw: { name: 'Draw', icon: 'pDraw' }, air: { name: 'Airbrush', icon: 'pAir' }, line: { name: 'Line', icon: 'line' }, soft: { name: 'Soften', icon: 'relax' }, smear: { name: 'Smear', icon: 'smear' }, erase: { name: 'Erase', icon: 'pErase' }, light: { name: 'Lighten', icon: 'lighter' }, dark: { name: 'Darken', icon: 'darker' },
  fill: { name: 'Fill', icon: 'pFill' }, grad: { name: 'Gradient', icon: 'pGrad' }, clone: { name: 'Clone', icon: 'pClone' }, stamp: { name: 'Stamp', icon: 'image' }, pick: { name: 'Pick', icon: 'pPick' }
};
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hexOf = c => '#' + c.map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
const cols = w => Math.ceil(w / TILE);

export function blank(w, h, color) { const t = new Uint8Array(TILE * TILE * 4), [r, g, b] = rgb(color); for (let i = 0; i < t.length; i += 4) { t[i] = r; t[i + 1] = g; t[i + 2] = b; t[i + 3] = 255; } return { w, h, base: color, tiles: new Array(cols(w) * cols(h)).fill(t) }; }
// From pixels as a canvas gives them, top row first.
export function fromPixels(w, h, d, base = '#ffffff', keep = true) {
  const n = cols(w), tiles = [], [br, bg, bb] = rgb(base); for (let ty = 0; ty < cols(h); ty++) for (let tx = 0; tx < n; tx++) { const t = new Uint8Array(TILE * TILE * 4); for (let y = 0; y < TILE && ty * TILE + y < h; y++) for (let x = 0; x < TILE && tx * TILE + x < w; x++) { const s = ((h - 1 - ty * TILE - y) * w + tx * TILE + x) * 4, o = (y * TILE + x) * 4, a = d[s + 3] / 255; t[o] = d[s] * a + br * (1 - a); t[o + 1] = d[s + 1] * a + bg * (1 - a); t[o + 2] = d[s + 2] * a + bb * (1 - a); t[o + 3] = 255; } tiles.push(t); }
  return { w, h, base, tiles, ...(keep ? { under: tiles } : {}) };
}
export function toPixels({ w, h, tiles }, out = new Uint8ClampedArray(w * h * 4)) { const n = cols(w); for (let y = 0; y < h; y++) for (let tx = 0; tx < n; tx++) { const t = tiles[(y / TILE | 0) * n + tx], o = y % TILE * TILE * 4, l = Math.min(TILE, w - tx * TILE) * 4; out.set(t.subarray(o, o + l), ((h - 1 - y) * w + tx * TILE) * 4); } return out; }
export function toCanvas(tex) { const c = document.createElement('canvas'); c.width = tex.w; c.height = tex.h; c.getContext('2d', { alpha: false }).putImageData(new ImageData(toPixels(tex), tex.w, tex.h), 0, 0); return c; }
export const toPNG = async tex => { const b = await new Promise(q => toCanvas(tex).toBlob(q, 'image/png')); return new Uint8Array(await b.arrayBuffer()); };
export async function fromImage(blob, base = '#ffffff', cap = 2048) { const b = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), k = Math.min(1, cap / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k)); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); return fromPixels(c.width, c.height, g.getImageData(0, 0, c.width, c.height).data, base); }
export function resized(tex, w, h) { const s = toCanvas(tex), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, w, h); return fromPixels(w, h, g.getImageData(0, 0, w, h).data, tex.base, !!tex.under); }
// A numbered grid that shows stretching and direction.
export function checker(size = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }), n = 8, s = size / n; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${s * .34}px "Barlow Semi Condensed",sans-serif`;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const hue = (x * 40 + y * 13) % 360, odd = (x + y) & 1; g.fillStyle = `hsl(${hue} ${odd ? 45 : 38}% ${odd ? 62 : 44}%)`; g.fillRect(x * s, y * s, s, s); g.fillStyle = odd ? '#1d1e21' : '#f2f1ec'; g.fillText('ABCDEFGH'[n - 1 - y] + (x + 1), (x + .5) * s, (y + .52) * s); g.strokeStyle = '#0003'; g.lineWidth = size / 512; g.beginPath(); for (let k = 1; k < 4; k++) { g.moveTo((x + k / 4) * s, y * s); g.lineTo((x + k / 4) * s, (y + 1) * s); g.moveTo(x * s, (y + k / 4) * s); g.lineTo((x + 1) * s, (y + k / 4) * s); } g.stroke(); }
  return fromPixels(size, size, g.getImageData(0, 0, size, size).data);
}

/* ---------- the working copy ---------- */
export class Board {
  constructor(T, tex, plain) { this.T = T; this.plain = plain; this.size(tex); }
  size(tex) {
    const { T } = this, { w, h } = tex; this.map?.dispose(); this.w = w; this.h = h; this.n = cols(w); this.data = new Uint8Array(w * h * 4); this.tiles = new Array(tex.tiles.length).fill(null); this.touched = new Uint8Array(tex.tiles.length); this.mask = this.round = null; this.box = this.wait = null; const m = this.map = new T.DataTexture(this.data, w, h, T.RGBAFormat); m.colorSpace = this.plain ? T.NoColorSpace : T.SRGBColorSpace; m.wrapS = m.wrapT = T.RepeatWrapping; m.magFilter = T.LinearFilter; m.minFilter = T.LinearMipmapLinearFilter; m.generateMipmaps = true; m.anisotropy = 4; this.fresh = true; this.load(tex);
  }
  load(tex) {
    if (tex === this.tex && !this.dirty) return; if (tex.w !== this.w || tex.h !== this.h) return this.size(tex); const { w, h, n } = this; if (this.tex && tex.d !== this.tex.d) this.tiles.fill(undefined);
    tex.tiles.forEach((t, i) => { if (this.tiles[i] === t && !this.touched[i]) return; this.tiles[i] = t; this.touched[i] = 0; const tx = i % n * TILE, ty = (i / n | 0) * TILE, l = Math.min(TILE, w - tx) * 4; this.put(t, tx, ty, l, tex); this.grow(tx, ty, tx + l / 4 - 1, Math.min(h, ty + TILE) - 1); });
    this.tex = tex; this.dirty = false; this.flush();
  }
  put(t, tx, ty, l) { const { w, h, data } = this; for (let y = 0; y < TILE && ty + y < h; y++) data.set(t.subarray(y * TILE * 4, y * TILE * 4 + l), ((ty + y) * w + tx) * 4); }
  grow(a, b, c, d) { const q = this.box; if (!q) this.box = [a, b, c, d]; else { if (a < q[0]) q[0] = a; if (b < q[1]) q[1] = b; if (c > q[2]) q[2] = c; if (d > q[3]) q[3] = d; } }
  flush() { const b = this.box; if (!b) return; this.box = null; const { map, w, h } = this; if (this.wait !== 'all') { if (this.fresh || (b[2] - b[0] + 1) * (b[3] - b[1] + 1) > w * h * .4) { map.clearUpdateRanges(); this.wait = 'all'; this.fresh = false; } else for (let y = b[1]; y <= b[3]; y++) map.addUpdateRange((y * w + b[0]) * 4, (b[2] - b[0] + 1) * 4); } map.onUpdate = () => { this.wait = null; }; map.needsUpdate = true; }
  finish() { // the texture with this stroke in it
    const { w, h, n, data, tex } = this, tiles = tex.tiles.slice(); let any = false; for (let i = 0; i < tiles.length; i++) { if (!this.touched[i]) continue; const t = new Uint8Array(TILE * TILE * 4), tx = i % n * TILE, ty = (i / n | 0) * TILE, l = Math.min(TILE, w - tx) * 4; for (let y = 0; y < TILE && ty + y < h; y++) { const s = ((ty + y) * w + tx) * 4; t.set(data.subarray(s, s + l), y * TILE * 4); } tiles[i] = this.tiles[i] = t; this.touched[i] = 0; any = true; }
    this.dirty = false; if (any) this.tex = { ...tex, tiles }; return this.tex;
  }
  color(u, v) { const { w, h } = this, x = ((Math.floor(u * w) % w) + w) % w, y = ((Math.floor(v * h) % h) + h) % h, k = (y * w + x) * 4; return [this.data[k], this.data[k + 1], this.data[k + 2]]; }
  dispose() { this.map.dispose(); }
  // The pixel as it was before the stroke.
  peek(i, tiles, k) { const { w, n } = this, x = i % w, y = i / w | 0; return tiles[(y / TILE | 0) * n + (x / TILE | 0)][((y % TILE) * TILE + x % TILE) * 4 + k]; }
  // Takes finished pixels of tile i (the part R) from outside, without making them a step.
  lay(i, R, t) { const { w, h, n, data } = this, tx = i % n * TILE, ty = (i / n | 0) * TILE, l = Math.min(R[2], w - tx - 1), b = Math.min(R[3], h - ty - 1); for (let y = R[1]; y <= b; y++) data.set(t.subarray((y * TILE + R[0]) * 4, (y * TILE + l) * 4 + 4), ((ty + y) * w + tx + R[0]) * 4); this.touched[i] = 1; this.dirty = true; if (l >= R[0] && b >= R[1]) this.grow(tx + R[0], ty + R[1], tx + l, ty + b); }
}
const uvAt = (m, F, I, t) => { const f = m.f[F[t]]; if (!f.uv) return null; const o = []; for (let j = 0; j < 3; j++) { const k = f.indexOf(I[t * 3 + j]) * 2; o.push(f.uv[k], f.uv[k + 1]); } return o; };
// Texture place under a hit on triangle t at point p.
export function uvHit(m, t, p) { const { P, I, F } = flatOf(m), q = uvAt(m, F, I, t); if (!q) return null; const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, u = [0, 1, 2].map(i => P[b + i] - P[a + i]), v = [0, 1, 2].map(i => P[c + i] - P[a + i]), w = [0, 1, 2].map(i => p[i] - P[a + i]), d = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], uu = d(u, u), vv = d(v, v), uv = d(u, v), D = uu * vv - uv * uv || 1, s = (d(w, u) * vv - d(w, v) * uv) / D, r = (d(w, v) * uu - d(w, u) * uv) / D; return [q[0] + (q[2] - q[0]) * s + (q[4] - q[0]) * r, q[1] + (q[3] - q[1]) * s + (q[5] - q[1]) * r]; }

/* ---------- a stroke ---------- */
const EDGE = 1.6; // texels painted past the rim of a triangle, so that seams stay closed
export class Stroke {
  constructor(board, mesh, kind) { this.b = board; this.m = mesh; this.kind = kind; const n = board.w * board.h; this.mask = board.mask ||= new Uint8Array(n); this.used = []; this.flat = flatOf(mesh); this.blocks = blocksOf(mesh); this.uv = new Map(); this.any = false; }
  // Calls put(texel, x, y, z) for every texel of triangle t near the ball.
  texels(t, c, R, put) {
    let q = this.uv.get(t); const { w, h } = this.b, { P, I, F } = this.flat, a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3;
    if (q === undefined) { q = uvAt(this.m, F, I, t); if (q) { q = q.map((x, i) => x * (i & 1 ? h : w)); const det = (q[2] - q[0]) * (q[5] - q[1]) - (q[4] - q[0]) * (q[3] - q[1]); q.det = det; if (!(Math.abs(det) > 1e-9)) q = null; } this.uv.set(t, q); } if (!q) return;
    const ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[d] - ax, vy = P[d + 1] - ay, vz = P[d + 2] - az, D = q.det, e1x = q[2] - q[0], e1y = q[3] - q[1], e2x = q[4] - q[0], e2y = q[5] - q[1];
    let x0 = Math.min(q[0], q[2], q[4]) - EDGE, x1 = Math.max(q[0], q[2], q[4]) + EDGE, y0 = Math.min(q[1], q[3], q[5]) - EDGE, y1 = Math.max(q[1], q[3], q[5]) + EDGE;
    if ((x1 - x0) * (y1 - y0) > 64) { // only the part the ball reaches
      const uu = ux * ux + uy * uy + uz * uz, vv = vx * vx + vy * vy + vz * vz, uv = ux * vx + uy * vy + uz * vz, G = uu * vv - uv * uv; if (G > 1e-24) { const wx = c[0] - ax, wy = c[1] - ay, wz = c[2] - az, wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz, s = (wu * vv - wv * uv) / G, r = (wv * uu - wu * uv) / G, cx = q[0] + e1x * s + e2x * r, cy = q[1] + e1y * s + e2y * r, len = (p, z) => Math.sqrt(Math.max(0, (p * p * vv - 2 * p * z * uv + z * z * uu) / G)) * R + EDGE, rx = len(e1x, e2x), ry = len(e1y, e2y); x0 = Math.max(x0, cx - rx); x1 = Math.min(x1, cx + rx); y0 = Math.max(y0, cy - ry); y1 = Math.min(y1, cy + ry); }
    }
    x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.ceil(x1); y1 = Math.ceil(y1); if (x1 < x0 || y1 < y0) return; if (x1 - x0 > w) x1 = x0 + w - 1; if (y1 - y0 > h) y1 = y0 + h - 1;
    const l1 = Math.hypot(e1x, e1y), l2 = Math.hypot(e2x, e2y), l3 = Math.hypot(e1x - e2x, e1y - e2y), aD = Math.abs(D), m1 = -EDGE * l2 / aD, m2 = -EDGE * l1 / aD, m3 = 1 + EDGE * l3 / aD, inn = x0 >= 0 && y0 >= 0 && x1 < w && y1 < h, R2 = R * R;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5 - q[0], py = y + .5 - q[1]; let s = (px * e2y - e2x * py) / D, r = (e1x * py - px * e1y) / D; if (s < m1 || r < m2 || s + r > m3) continue;
      if (s < 0) s = 0; if (r < 0) r = 0; const k = s + r; if (k > 1) { s /= k; r /= k; } const X = ax + ux * s + vx * r, Y = ay + uy * s + vy * r, Z = az + uz * s + vz * r, dx = X - c[0], dy = Y - c[1], dz = Z - c[2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > R2) continue;
      put(inn ? y * w + x : ((y % h + h) % h) * w + (x % w + w) % w, dx, dy, dz, d2);
    }
  }
  near(c, R, eye, sign, cb) { const { only } = this, { P, I, F } = this.flat, { at, order } = this.blocks, R2 = R * R; this.blocks.ball(c, R, b => { for (let k = at[b]; k < at[b + 1]; k++) { const t = order[k]; if (only && !only.has(F[t])) continue; const a = I[t * 3] * 3, e = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3; let far = 0; for (let j = 0; j < 3; j++) { const lo = Math.min(P[a + j], P[e + j], P[d + j]) - c[j], hi = c[j] - Math.max(P[a + j], P[e + j], P[d + j]), g = lo > 0 ? lo : hi > 0 ? hi : 0; far += g * g; } if (far > R2) continue; const ux = P[e] - P[a], uy = P[e + 1] - P[a + 1], uz = P[e + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2]; if (((uy * vz - uz * vy) * eye[0] + (uz * vx - ux * vz) * eye[1] + (ux * vy - uy * vx) * eye[2]) * sign <= 0) continue; cb(t); } }); }
  mark(i) { const { b } = this, x = i % b.w, y = i / b.w | 0; b.touched[(y / TILE | 0) * b.n + (x / TILE | 0)] = 1; b.dirty = this.any = true; if (b.near) return b.near(x, y); if (!b.box) b.box = [x, y, x, y]; else { const q = b.box; if (x < q[0]) q[0] = x; if (y < q[1]) q[1] = y; if (x > q[2]) q[2] = x; if (y > q[3]) q[3] = y; } }
  was(i, tiles, k) { return this.b.peek(i, tiles, k); }
  // Lays a colour over what was there before the stroke, m of 255 strong. Layers keep how solid they are.
  blend(i, r, g, b, m) {
    const { data, tex } = this.b, o = i * 4, a = m / 255, t = tex.tiles; if (tex.alpha) {
      const A = this.was(i, t, 3) / 255; if (this.kind === 'erase') { if (tex.lock) return; data[o] = this.was(i, t, 0); data[o + 1] = this.was(i, t, 1); data[o + 2] = this.was(i, t, 2); data[o + 3] = A * (1 - a) * 255 + .5; return this.mark(i); }
      if (tex.lock || this.keep) { if (!A) return; } else { const q = a + A * (1 - a); if (q <= 0) return; const w = a / q; data[o] = this.was(i, t, 0) * (1 - w) + r * w + .5; data[o + 1] = this.was(i, t, 1) * (1 - w) + g * w + .5; data[o + 2] = this.was(i, t, 2) * (1 - w) + b * w + .5; data[o + 3] = q * 255 + .5; return this.mark(i); }
    }
    data[o] = this.was(i, t, 0) * (1 - a) + r * a + .5; data[o + 1] = this.was(i, t, 1) * (1 - a) + g * a + .5; data[o + 2] = this.was(i, t, 2) * (1 - a) + b * a + .5; this.mark(i);
  }
  // One touch. eye points to the viewer, sign tells which side of a face counts as its front.
  dab(c, R, eye, sign, { color, s, hard, tip, side = 0 }) {
    const { kind, mask, used, b } = this, under = kind === 'erase' && !b.tex.alpha && b.tex.under, tone = kind === 'light' ? 255 : kind === 'dark' ? 0 : -1, round = kind === 'air' ? b.round ||= new Uint8Array(mask.length) : null, turn = b.turn = (b.turn || 0) % 255 + 1, solid = kind === 'erase' ? rgb(b.tex.base) : color, inner = hard * .98, shape = d2 => { const d = Math.sqrt(d2) / R; if (d <= inner) return 1; const x = (1 - d) / (1 - inner); return x * x * (3 - 2 * x); };
    if (kind === 'soft') return this.soften(c, R, eye, sign, s, shape); if (kind === 'smear') return this.smear(c, R, eye, sign, s, shape, side); this.keep = tone >= 0;
    this.near(c, R, eye, sign, t => this.texels(t, c, R, (i, x, y, z, d2) => {
      let m = shape(d2) * s; if (tip) { m *= tip(x, y, z, R); if (m <= 0) return; } const old = mask[i]; if (round) { if (round[i] === turn) return; round[i] = turn; } if (kind === 'air') m = old + (255 - old) * m * .12; else m *= 255; if (kind === 'air' && m > old) m = Math.ceil(m); if (m <= old) return; if (!old) used.push(i); mask[i] = m; const M = mask[i]; if (tone >= 0) { const t = b.tex.tiles, q = k => this.was(i, t, k) * .4 + tone * .6; this.blend(i, q(0), q(1), q(2), M); } else if (under) this.blend(i, this.was(i, under, 0), this.was(i, under, 1), this.was(i, under, 2), M); else this.blend(i, solid[0], solid[1], solid[2], M);
    }));
  }
  // Averages colours in space rather than in the picture, so seams do not show.
  soften(c, R, eye, sign, s, shape) {
    const N = 9, G = new Float32Array(N * N * N * 4), H = new Float32Array(N * N * N), list = [], pos = [], { data } = this.b, k = (N - 1) / 2 / R, seen = new Set(); this.near(c, R, eye, sign, t => this.texels(t, c, R, (i, x, y, z, d2) => { if (seen.has(i)) return; seen.add(i); list.push(i); pos.push(x, y, z, d2); }));
    const cells = (j, fn) => { const x = (pos[j] + R) * k, y = (pos[j + 1] + R) * k, z = (pos[j + 2] + R) * k, X = Math.min(N - 2, x | 0), Y = Math.min(N - 2, y | 0), Z = Math.min(N - 2, z | 0), fx = x - X, fy = y - Y, fz = z - Z; for (let q = 0; q < 8; q++) fn((((Z + (q >> 2)) * N + Y + (q >> 1 & 1)) * N + X + (q & 1)) * 4, (q & 1 ? fx : 1 - fx) * (q & 2 ? fy : 1 - fy) * (q & 4 ? fz : 1 - fz)); };
    const al = !!this.b.tex.alpha, lock = this.b.tex.lock; list.forEach((i, n) => { const o = i * 4, A = al ? data[o + 3] / 255 : 1; cells(n * 4, (g, w) => { G[g] += data[o] * w * A; G[g + 1] += data[o + 1] * w * A; G[g + 2] += data[o + 2] * w * A; G[g + 3] += w; if (al) H[g >> 2] += w * A; }); });
    list.forEach((i, n) => { const o = i * 4; let r = 0, g_ = 0, b = 0, W = 0, Q = 0; cells(n * 4, (g, w) => { if (G[g + 3] > 1e-6) { const q = w / G[g + 3]; r += G[g] * q; g_ += G[g + 1] * q; b += G[g + 2] * q; W += w; if (al) Q += H[g >> 2] * q; } }); if (!W) return; this.pull(o, r / W, g_ / W, b / W, al ? Q / W : 1, shape(pos[n * 4 + 3]) * s * .5, al, lock); this.mark(i); });
  }
  // Moves a pixel a part of the way to a colour that is already multiplied by its cover q.
  pull(o, r, g, b, q, a, al, lock) {
    const { data } = this.b; if (!al) { data[o] += Math.round((r - data[o]) * a); data[o + 1] += Math.round((g - data[o + 1]) * a); data[o + 2] += Math.round((b - data[o + 2]) * a); return; }
    const A = data[o + 3] / 255, n = A + (q - A) * a; if (lock) { if (q > .004) { data[o] += Math.round((r / q - data[o]) * a); data[o + 1] += Math.round((g / q - data[o + 1]) * a); data[o + 2] += Math.round((b / q - data[o + 2]) * a); } return; } if (n > .002) { data[o] = (data[o] * A * (1 - a) + r * a) / n + .5; data[o + 1] = (data[o + 1] * A * (1 - a) + g * a) / n + .5; data[o + 2] = (data[o + 2] * A * (1 - a) + b * a) / n + .5; } data[o + 3] = Math.round(n * 255);
  }
  // Drags wet colour along: the brush carries a small block of it from touch to touch.
  smear(c, R, eye, sign, s, shape, side) {
    const N = 13, M = N * N * N, list = [], pos = [], { data, tex } = this.b, al = !!tex.alpha, k = (N - 1) / 2 / R, seen = new Set(), G = new Float32Array(M * 5); this.near(c, R, eye, sign, t => this.texels(t, c, R, (i, x, y, z, d2) => { if (seen.has(i)) return; seen.add(i); list.push(i); pos.push(x, y, z, d2); }));
    const cells = (j, fn) => { const x = (pos[j] + R) * k, y = (pos[j + 1] + R) * k, z = (pos[j + 2] + R) * k, X = Math.min(N - 2, x | 0), Y = Math.min(N - 2, y | 0), Z = Math.min(N - 2, z | 0), fx = x - X, fy = y - Y, fz = z - Z; for (let q = 0; q < 8; q++) fn((((Z + (q >> 2)) * N + Y + (q >> 1 & 1)) * N + X + (q & 1)) * 5, (q & 1 ? fx : 1 - fx) * (q & 2 ? fy : 1 - fy) * (q & 4 ? fz : 1 - fz)); };
    list.forEach((i, n) => { const o = i * 4, A = al ? data[o + 3] / 255 : 1; cells(n * 4, (g, w) => { G[g] += data[o] * w * A; G[g + 1] += data[o + 1] * w * A; G[g + 2] += data[o + 2] * w * A; G[g + 3] += A * w; G[g + 4] += w; }); }); for (let g = 0; g < M * 5; g += 5) if (G[g + 4] > 1e-6) { const q = 1 / G[g + 4]; for (let j = 0; j < 4; j++) G[g + j] *= q; G[g + 4] = 1; } else G[g + 4] = 0;
    const held = this.held ||= [], K = held[side]; if (!K) { held[side] = G; return; }
    list.forEach((i, n) => { const o = i * 4; let r = 0, g_ = 0, b = 0, q = 0, W = 0; cells(n * 4, (g, w) => { const S = K[g + 4] ? K : G[g + 4] ? G : null; if (!S) return; r += S[g] * w; g_ += S[g + 1] * w; b += S[g + 2] * w; q += S[g + 3] * w; W += w; }); if (W < .01) return; this.pull(o, r / W, g_ / W, b / W, q / W, shape(pos[n * 4 + 3]) * (.35 + s * .63), al, tex.lock); this.mark(i); });
    const keep = .55 + s * .42; for (let g = 0; g < M * 5; g += 5) { if (!G[g + 4]) continue; if (!K[g + 4]) { for (let j = 0; j < 5; j++) K[g + j] = G[g + j]; continue; } for (let j = 0; j < 4; j++) K[g + j] = K[g + j] * keep + G[g + j] * (1 - keep); }
  }
  // Lays a picture on the surface around c. right and up span it, both of length 1.
  // With soft, only a round spot of it, fading out to the rim.
  stamp(c, R, eye, sign, right, up, pic, s, soft) {
    const a = pic.w / pic.h, W = a >= 1 ? R : R * a, H = a >= 1 ? R / a : R, r = Math.hypot(W, H); this.near(c, r, eye, sign, t => this.texels(t, c, r, (i, x, y, z) => {
      const u = ((x * right[0] + y * right[1] + z * right[2]) / W + 1) / 2, v = ((x * up[0] + y * up[1] + z * up[2]) / H + 1) / 2; if (u < 0 || v < 0 || u > 1 || v > 1) return; const p = sample(pic, u, 1 - v), m = p[3] * s * (soft ? soft((x * x + y * y + z * z) / R / R) : 1); if (m <= this.mask[i]) return; if (!this.mask[i]) this.used.push(i); this.mask[i] = m; this.blend(i, p[0], p[1], p[2], m);
    }));
  }
  // Back to the state before the stroke, to lay it down again.
  clear() { this.held = null; for (const i of this.used) this.mask[i] = 0; this.used.length = 0; if (this.any) { this.b.dirty = true; this.b.load(this.b.tex); } this.any = false; }
  end() { for (const i of this.used) this.mask[i] = 0; this.used.length = 0; }
}
function sample({ w, h, d }, u, v) { const x = clamp(u * w - .5, 0, w - 1), y = clamp(v * h - .5, 0, h - 1), X = Math.min(w - 2, x | 0), Y = Math.min(h - 2, y | 0), fx = x - Math.max(0, X), fy = y - Math.max(0, Y), o = [0, 0, 0, 0]; let A = 0; for (let q = 0; q < 4; q++) { const g = (Math.max(0, Y + (q >> 1)) * w + Math.max(0, X + (q & 1))) * 4, k = (q & 1 ? fx : 1 - fx) * (q & 2 ? fy : 1 - fy), a = d[g + 3] * k; for (let j = 0; j < 3; j++) o[j] += d[g + j] * a; A += a; } if (A > 0) for (let j = 0; j < 3; j++) o[j] /= A; o[3] = A; return o; }
export async function stampPic(blob) { const b = await createImageBitmap(blob), k = Math.min(1, 1024 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(b.width * k)); c.height = Math.max(2, Math.round(b.height * k)); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0, c.width, c.height); return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data, url: c.toDataURL('image/png') }; }
// Paints every pixel of some faces, or of all: fn(x, y, z, out) fills out with a colour and a strength of 0 to 255.
export function flood(s, faces, fn) {
  const { F, tris, P, I } = s.flat, q = [0, 0, 0, 255]; for (let t = 0; t < tris; t++) if (!faces || faces.has(F[t])) { const a = I[t * 3] * 3, A = [P[a], P[a + 1], P[a + 2]]; s.texels(t, A, 1e9, (i, x, y, z) => { fn(A[0] + x, A[1] + y, A[2] + z, q); if (q[3] > 0) s.blend(i, q[0], q[1], q[2], q[3]); }); } return s.any;
}
// Fills whole faces with one colour.
export const fillFaces = (board, m, faces, color) => flood(new Stroke(board, m, 'draw'), faces, (x, y, z, q) => { q[0] = color[0]; q[1] = color[1]; q[2] = color[2]; });

/* ---------- brush tips ---------- */
const nz = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }, sn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (nz(i, j) * (1 - a) + nz(i + 1, j) * a) * (1 - b) + (nz(i, j + 1) * (1 - a) + nz(i + 1, j + 1) * a) * b; }, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// u and v run from -1 to 1. turn: 'way' follows the stroke, 'any' is turned at random each time.
export const TIPS = {
  round: { name: 'Round' }, bristle: { name: 'Bristles', turn: 'way', f: (u, v) => sm(.3, .62, sn(u * 1.5 + 9, v * 16) * .75 + sn(u * 4, v * 7 + 31) * .35) }, chalk: { name: 'Chalk', turn: 'any', f: (u, v) => sm(.34, .62, sn(u * 9, v * 9) * .5 + sn(u * 21 + 5, v * 21) * .5) }, sponge: { name: 'Sponge', turn: 'any', f: (u, v) => sm(.42, .6, sn(u * 4 + 3, v * 4) * .6 + sn(u * 11, v * 11 + 7) * .4) },
  spatter: { name: 'Spatter', turn: 'any', gap: .55, f: (u, v) => { let m = 0; for (let i = 0; i < 26; i++) { const a = nz(i, 3) * 6.283, r = Math.sqrt(nz(i, 7)) * .9, s = .025 + nz(i, 11) ** 3 * .13, d = Math.hypot(u - Math.cos(a) * r, v - Math.sin(a) * r); m = Math.max(m, 1 - sm(s * .75, s, d)); } return m; } },
  pencil: { name: 'Pencil', turn: 'any', f: (u, v) => sm(.25, .8, sn(u * 15, v * 15)) * .8 }, flat: { name: 'Flat', turn: 'way', f: (u, v) => Math.abs(u) < .24 ? 1 : 0 }, square: { name: 'Square', turn: 'way', f: (u, v) => Math.abs(u) < .7 && Math.abs(v) < .7 ? 1 : 0 }
};
const baked = {}, TN = 96; export function tipAt(k, right, up, turn) { // a function that gives the strength of the tip at a place under the brush
  const d = TIPS[k]; if (!d?.f) return null; const a = baked[k] ||= Float32Array.from({ length: TN * TN }, (_, i) => d.f((i % TN + .5) / TN * 2 - 1, ((i / TN | 0) + .5) / TN * 2 - 1)), c = Math.cos(turn), s = Math.sin(turn);
  return (x, y, z, R) => { const p = (x * right[0] + y * right[1] + z * right[2]) / R, q = (x * up[0] + y * up[1] + z * up[2]) / R, u = ((p * c + q * s) * .5 + .5) * TN - .5, v = ((q * c - p * s) * .5 + .5) * TN - .5, X = clamp(u | 0, 0, TN - 2), Y = clamp(v | 0, 0, TN - 2), fx = clamp(u - X, 0, 1), fy = clamp(v - Y, 0, 1), o = Y * TN + X; return (a[o] * (1 - fx) + a[o + 1] * fx) * (1 - fy) + (a[o + TN] * (1 - fx) + a[o + TN + 1] * fx) * fy; };
}
