// Sculpting works on flat arrays instead of the immutable mesh, so a dab only
// touches what is under the brush. `finish` turns the result back into a mesh.
import { edgeMap } from './mesh.js';
import { flatOf, around, Blocks } from './fast.js';

export const BRUSHES = {
  draw: { name: 'Draw', icon: 'bDraw' }, clay: { name: 'Clay', icon: 'bClay' }, inflate: { name: 'Inflate', icon: 'fatten' }, crease: { name: 'Crease', icon: 'bCrease' },
  strips: { name: 'Strips', icon: 'bStrips', full: 'Clay strips' }, layer: { name: 'Layer', icon: 'layers' }, sharp: { name: 'Sharp', icon: 'bSharp', full: 'Draw sharp' }, blob: { name: 'Blob', icon: 'ball' }, scrape: { name: 'Scrape', icon: 'bScrape' }, filldeep: { name: 'Fill in', icon: 'bFill' },
  elastic: { name: 'Elastic', icon: 'bElastic', full: 'Elastic grab' }, snake: { name: 'Snake', icon: 'bSnake', full: 'Snake hook' }, thumb: { name: 'Thumb', icon: 'bThumb' }, nudge: { name: 'Nudge', icon: 'bNudge' }, twist: { name: 'Twist', icon: 'rotate' }, slip: { name: 'Slide', icon: 'bSlip', full: 'Slide relax' },
  grab: { name: 'Grab', icon: 'move' }, pinch: { name: 'Pinch', icon: 'merge' }, flatten: { name: 'Flatten', icon: 'bFlat' }, relax: { name: 'Smooth', icon: 'relax' }, mask: { name: 'Mask', icon: 'mask' }
};

// How a brush fades from its middle (1) to its edge (0).
export const FALLS = { soft: ['Smooth', f => f * f], round: ['Round', f => Math.sqrt(f)], spike: ['Sharp', f => { const x = 1 - Math.sqrt(1 - f); return x * x; }], flat: ['Flat', f => Math.min(1, f * 7)] };
// Brushes that hold what they touched first, and brushes that carry it along.
export const HELD = /^(grab|elastic|thumb|twist)$/, CARRY = /^(snake|nudge)$/;

export class Session {
  constructor(mesh, seen = mesh) { // `seen` is the mesh without its hidden faces
    const flat = flatOf(seen), n = this.n = flat.n; this.I = flat.I; this.P = flat.P.slice(); this.N = new Float32Array(n * 3); this.vt = around(this.I, n);
    this.vv = edgeMap(seen).near;
    this.mark = new Uint32Array(n); this.tick = 0; this.moved = new Uint8Array(n); this.blocks = new Blocks(this.P, this.I); this.lo = 0; this.hi = 0; this.load(mesh);
  }
  // Mirror planes, as bits: points on one stay on it and the rest cannot cross it.
  clipTo(bits) { if (this.clip === bits && this.sideOf === this.mesh) return; this.clip = bits; this.sideOf = this.mesh; if (!bits) return; this.side = new Int8Array(this.n * 3); for (let k = 0; k < this.n * 3; k++) this.side[k] = Math.abs(this.P[k]) < 1e-3 ? 0 : Math.sign(this.P[k]); }
  stop(i) { const { P, side, clip } = this; for (let a = 0; a < 3; a++) if (clip & (1 << a) && P[i * 3 + a] * side[i * 3 + a] <= 0) P[i * 3 + a] = 0; }
  load(mesh) { this.mesh = mesh; for (let i = 0, k = 0; i < this.n; i++) { const p = mesh.v[i]; this.P[k++] = p[0]; this.P[k++] = p[1]; this.P[k++] = p[2]; } this.moved.fill(0); for (let i = 0; i < this.n; i++) this.normal(i); for (let b = 0; b < this.blocks.n; b++) this.blocks.fit(b); this.lo = 0; this.hi = this.n; }
  normal(i) {
    const { P, I, vt } = this; let x = 0, y = 0, z = 0;
    for (let k = vt.at[i]; k < vt.at[i + 1]; k++) { const t = vt.to[k] * 3, a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; x += uy * vz - uz * vy; y += uz * vx - ux * vz; z += ux * vy - uy * vx; }
    const l = Math.hypot(x, y, z) || 1; this.N[i * 3] = x / l; this.N[i * 3 + 1] = y / l; this.N[i * 3 + 2] = z / l;
  }
  ray(o, d) { const h = this.blocks.ray(o, d); return h && { t: h.t, p: [o[0] + d[0] * h.t, o[1] + d[1] * h.t, o[2] + d[2] * h.t] }; }
  // Vertices within r of c, with a soft falloff.
  under(c, r) {
    const fall = (FALLS[this.fall] || FALLS.soft)[1], { P, I, mark, blocks } = this, t0 = ++this.tick, ids = [], w = [], r2 = r * r;
    blocks.ball(c, r, b => { for (let q = blocks.at[b]; q < blocks.at[b + 1]; q++) for (let j = 0; j < 3; j++) { const i = I[blocks.order[q] * 3 + j]; if (mark[i] === t0) continue; mark[i] = t0; const k = i * 3, x = P[k] - c[0], y = P[k + 1] - c[1], z = P[k + 2] - c[2], d = x * x + y * y + z * z; if (d < r2) { const f = 1 - d / r2; ids.push(i); w.push(fall(f)); } } }); return { ids, w };
  }
  // The mask: 0 is free, 255 does not move.
  blank() { this.mk = new Uint8Array(this.n); this.from = null; this.col = null; this.mlo = 0; this.mhi = this.n; }
  wear(from, again) { if (from === this.from && !again) return; this.from = from; if (!from) { this.mk = null; if (this.col) { this.geo?.deleteAttribute('color'); this.col = null; } return; } const a = this.mk ||= new Uint8Array(this.n); for (let i = 0; i < this.n; i++) a[i] = from[i * 4]; this.mlo = 0; this.mhi = this.n; }
  taken() { const a = this.mk; if (!a || !a.some(Boolean)) return this.from = null; const o = new Uint8Array(this.n * 4); for (let i = 0; i < this.n; i++) o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = o[i * 4 + 3] = a[i]; return this.from = o; }
  put(i, x) { const v = Math.max(0, Math.min(255, Math.round(x))); if (v === this.mk[i]) return; this.mk[i] = v; if (i < this.mlo) this.mlo = i; if (i >= this.mhi) this.mhi = i + 1; }
  shift(i, x, y, z) { const k = i * 3; if (this.mk) { const g = 1 - this.mk[i] / 255; if (!g) return; x *= g; y *= g; z *= g; } this.P[k] += x; this.P[k + 1] += y; this.P[k + 2] += z; if (this.clip) this.stop(i); this.moved[i] = 1; }
  relight(ids) {
    const { vt, I, mark, blocks } = this, t0 = ++this.tick, fit = new Set(); for (const i of ids) for (let k = vt.at[i]; k < vt.at[i + 1]; k++) { const t = vt.to[k]; fit.add(blocks.of[t]); for (let j = 0; j < 3; j++) { const a = I[t * 3 + j]; if (mark[a] !== t0) { mark[a] = t0; this.normal(a); if (a < this.lo) this.lo = a; if (a >= this.hi) this.hi = a + 1; } } } for (const b of fit) blocks.fit(b);
  }
  // Called once before a stroke; the Layer brush needs to know where everything was.
  begin(kind) { this.way = null; if (kind !== 'layer') { this.was = null; return; } this.was = { P: this.P.slice(), N: this.N.slice(), h: new Float32Array(this.n) }; }
  // One touch of the brush. s is 0..1 or more, dir is -1 when inverted.
  dab(kind, c, r, s, dir = 1) {
    const { P, N, vv } = this, { ids, w } = this.under(c, r); if (!ids.length) return; let nx = 0, ny = 0, nz = 0, mx = 0, my = 0, mz = 0, W = 0;
    ids.forEach((i, j) => { const k = i * 3, f = w[j]; nx += N[k] * f; ny += N[k + 1] * f; nz += N[k + 2] * f; mx += P[k] * f; my += P[k + 1] * f; mz += P[k + 2] * f; W += f; }); const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; mx /= W || 1; my /= W || 1; mz /= W || 1;
    if (kind === 'mask') { ids.forEach((i, j) => { const k = i * 3; if (N[k] * nx + N[k + 1] * ny + N[k + 2] * nz < -.2) return; const f = Math.min(1, w[j] * 2.2) * s; this.put(i, this.mk[i] + dir * Math.max(f * 130, f > .05 ? 2 : 0)); }); return; }
    if (kind === 'maskSoft') { const to = ids.map(i => { let a = 0, c = 0; for (let k = vv.at[i]; k < vv.at[i + 1]; k++) { a += this.mk[vv.to[k]]; c++; } return c ? a / c : this.mk[i]; }); ids.forEach((i, j) => this.put(i, this.mk[i] + (to[j] - this.mk[i]) * Math.min(1, w[j] * s * 2))); return; }
    if (kind === 'layer' && this.was) { const { N: N0, h } = this.was, top = r * .16 * s * dir; ids.forEach((i, j) => { const k = i * 3; if (N0[k] * nx + N0[k + 1] * ny + N0[k + 2] * nz < -.2) return; const t = top * Math.min(1, w[j] * 2.2); if (Math.abs(t) <= Math.abs(h[i]) && t * h[i] >= 0) return; const d = t - h[i]; h[i] = t; this.shift(i, N0[k] * d, N0[k + 1] * d, N0[k + 2] * d); }); return this.relight(ids); }
    if (kind === 'slip') { const to = ids.map(i => { let x = 0, y = 0, z = 0, c = 0; const k = i * 3; for (let q = vv.at[i]; q < vv.at[i + 1]; q++) { const a = vv.to[q] * 3; x += P[a]; y += P[a + 1]; z += P[a + 2]; c++; } if (!c) return null; x = x / c - P[k]; y = y / c - P[k + 1]; z = z / c - P[k + 2]; const u = x * N[k] + y * N[k + 1] + z * N[k + 2]; return [x - N[k] * u, y - N[k + 1] * u, z - N[k + 2] * u]; }); ids.forEach((i, j) => { if (!to[j]) return; const f = Math.min(1, w[j] * s * 1.4); this.shift(i, to[j][0] * f, to[j][1] * f, to[j][2] * f); }); return this.relight(ids); }
    if (kind === 'relax') { const to = ids.map(i => { let x = 0, y = 0, z = 0, c = 0; for (let k = vv.at[i]; k < vv.at[i + 1]; k++) { const a = vv.to[k] * 3; x += P[a]; y += P[a + 1]; z += P[a + 2]; c++; } return c ? [x / c, y / c, z / c] : null; }); ids.forEach((i, j) => { if (!to[j]) return; const k = i * 3, f = Math.min(1, w[j] * s); this.shift(i, (to[j][0] - P[k]) * f, (to[j][1] - P[k + 1]) * f, (to[j][2] - P[k + 2]) * f); }); return this.relight(ids); }
    const h = r * .05 * s * dir; let ax, ay, az, bx, by, bz; // a square tip that turns with the stroke
    if (kind === 'strips') { let [x, y, z] = this.way || (Math.abs(nz) < .9 ? [0, 0, 1] : [0, 1, 0]); const u = x * nx + y * ny + z * nz; x -= nx * u; y -= ny * u; z -= nz * u; const q = Math.hypot(x, y, z) || 1; ax = x / q; ay = y / q; az = z / q; bx = ny * az - nz * ay; by = nz * ax - nx * az; bz = nx * ay - ny * ax; }
    ids.forEach((i, j) => {
      const k = i * 3, f = w[j]; if (N[k] * nx + N[k + 1] * ny + N[k + 2] * nz < -.2) return; // the far side of thin parts stays put
      if (kind === 'draw') return this.shift(i, nx * h * f, ny * h * f, nz * h * f); if (kind === 'inflate') return this.shift(i, N[k] * h * f, N[k + 1] * h * f, N[k + 2] * h * f);
      if (kind === 'sharp') { const q = 1 - Math.hypot(P[k] - c[0], P[k + 1] - c[1], P[k + 2] - c[2]) / r, g = q > 0 ? -h * 1.5 * q * q * q : 0; return this.shift(i, nx * g, ny * g, nz * g); }
      if (kind === 'blob') { const q = r * .55 * dir, x = P[k] - c[0] + nx * q, y = P[k + 1] - c[1] + ny * q, z = P[k + 2] - c[2] + nz * q, u = Math.hypot(x, y, z) || 1, g = h * f / u * dir; return this.shift(i, x * g, y * g, z * g); }
      const x = P[k], y = P[k + 1], z = P[k + 2], off = (x - mx) * nx + (y - my) * ny + (z - mz) * nz; // height over the average plane
      if (kind === 'flatten') { const q = -off * Math.min(1, f * s * .5) * dir; return this.shift(i, nx * q, ny * q, nz * q); }
      if (kind === 'scrape' || kind === 'filldeep') { const up = (kind === 'scrape') === (dir > 0), g = off + (up ? r * .03 : -r * .03); if (up ? g <= 0 : g >= 0) return; const q = -g * Math.min(1, f * s * .6); return this.shift(i, nx * q, ny * q, nz * q); }
      if (kind === 'strips') { const X = x - c[0], Y = y - c[1], Z = z - c[2], a = Math.max(Math.abs(X * ax + Y * ay + Z * az), Math.abs(X * bx + Y * by + Z * bz)) / r, g = Math.max(0, Math.min(1, (.68 - a) * 6)), q = r * .17 * dir - off, m = q * dir > 0 ? q * g * s * .5 : 0; return this.shift(i, nx * m, ny * m, nz * m); }
      if (kind === 'clay') { const q = r * .14 * dir - off, m = q * dir > 0 ? q * Math.min(1, f * s * .35) : 0; return this.shift(i, nx * m, ny * m, nz * m); }
      const tx = c[0] - x, ty = c[1] - y, tz = c[2] - z, u = tx * nx + ty * ny + tz * nz, p = Math.min(.5, f * s * .16) * (kind === 'pinch' ? dir : 1), d = kind === 'crease' ? -h * f * f * 1.4 : 0; this.shift(i, (tx - nx * u) * p + nx * d, (ty - ny * u) * p + ny * d, (tz - nz * u) * p + nz * d);
    }); this.relight(ids);
  }
  facing(c, r) { const { ids, w } = this.under(c, r), n = [0, 0, 0]; ids.forEach((i, j) => { for (let k = 0; k < 3; k++) n[k] += this.N[i * 3 + k] * w[j]; }); const l = Math.hypot(...n); return l ? n.map(v => v / l) : [0, 0, 1]; }
  hold(c, r) { const h = this.under(c, r); h.from = h.ids.map(i => [this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]]); return h; }
  // Grab: every held set moves from where it started, so nothing drifts. Overlapping sets add up.
  pull(holds, moves) { const at = new Map(); holds.forEach((h, n) => h.ids.forEach((i, j) => { let a = at.get(i); if (!a) at.set(i, a = h.from[j].slice()); if (typeof moves[n] === 'function') { const d = moves[n](h.from[j], h.w[j]); for (let k = 0; k < 3; k++) a[k] += d[k]; } else for (let k = 0; k < 3; k++) a[k] += moves[n][k] * h.w[j]; })); for (const [i, p] of at) { if (this.mk?.[i]) { const h = this.home ||= new Map(), g = 1 - this.mk[i] / 255; let q = h.get(i); if (!q || h.key !== holds) { if (h.key !== holds) { h.clear(); h.key = holds; } for (const s of holds) { const j = s.ids.indexOf(i); if (j >= 0) { q = s.from[j]; break; } } h.set(i, q); } for (let k = 0; k < 3; k++) p[k] = q[k] + (p[k] - q[k]) * g; } this.P.set(p, i * 3); if (this.clip) this.stop(i); this.moved[i] = 1; } this.relight(at.keys()); }
  // Snake hook and Nudge: what is under the brush now goes along with the pen. Returns where the brush is next.
  carry(kind, c, r, d, s) {
    const { N } = this, { ids, w } = this.under(c, r); if (!ids.length) return c; if (kind === 'nudge') { let x = 0, y = 0, z = 0; ids.forEach((i, j) => { const k = i * 3; x += N[k] * w[j]; y += N[k + 1] * w[j]; z += N[k + 2] * w[j]; }); const l = Math.hypot(x, y, z) || 1, u = (d[0] * x + d[1] * y + d[2] * z) / l; d = [d[0] - x / l * u, d[1] - y / l * u, d[2] - z / l * u]; }
    ids.forEach((i, j) => { const f = Math.min(1, w[j] * (.5 + s)); this.shift(i, d[0] * f, d[1] * f, d[2] * f); }); this.relight(ids); return [c[0] + d[0], c[1] + d[1], c[2] + d[2]];
  }
  finish() { const { P, moved } = this, v = this.mesh.v.map((p, i) => moved[i] ? [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]] : p); this.moved.fill(0); return this.mesh = { ...this.mesh, v }; }
}
// The brush and its reflections: a list of sign triples for the symmetry axes that are on.
export const reflections = sym => [0, 1, 2].reduce((l, i) => sym[i] ? l.flatMap(s => [s, s.map((x, k) => k === i ? -x : x)]) : l, [[1, 1, 1]]);
