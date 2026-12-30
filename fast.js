// Flat typed copies of a mesh for everything that runs per frame or per tap.
// The triangle list of a mesh whose vertices only moved is patched from the last one.
import { triangulate, diagonal } from './mesh.js';

/* ---------- positions and triangles, keyed on the mesh ---------- */
const flats = new WeakMap(), last = new WeakMap(); // last: face list -> newest mesh that uses it
export function flatOf(m) {
  let t = flats.get(m); if (t) return t; t = patch(m); if (t) { flats.set(m, t); last.set(m.f, m); return t; } const n = m.v.length, P = new Float32Array(n * 3); for (let i = 0, k = 0; i < n; i++) { const p = m.v[i]; P[k++] = p[0]; P[k++] = p[1]; P[k++] = p[2]; }
  let c = 0; for (const f of m.f) c += f.length - 2; const I = new Uint32Array(c * 3), F = new Uint32Array(c); let k = 0;
  const v = m.v, put = (a, b, c, fi) => { I[k * 3] = a; I[k * 3 + 1] = b; I[k * 3 + 2] = c; F[k++] = fi; };
  m.f.forEach((f, fi) => { const l = f.length; if (l === 3) put(f[0], f[1], f[2], fi); else if (l === 4) { const a = f[0], b = f[1], c = f[2], d = f[3]; if (diagonal(v[a], v[b], v[c], v[d])) { put(a, b, c, fi); put(a, c, d, fi); } else { put(a, b, d, fi); put(b, c, d, fi); } } else for (const q of triangulate(m, f)) put(q[0], q[1], q[2], fi); });
  flats.set(m, t = { P, I, F, n, tris: k }); last.set(m.f, m); return t;
}
// Vertices that differ between two meshes. Untouched ones are the very same array.
export function diff(a, b) { const o = []; for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) o.push(i); return o; }
function patch(m) {
  const old = last.get(m.f), t = old && flats.get(old); if (!t || old.v.length !== m.v.length) return null; const d = diff(old.v, m.v); if (d.length > t.n / 3) return null;
  const vt = t.vt ||= around(t.I, t.n), P = t.P.slice(); let I = t.I; for (const i of d) P.set(m.v[i], i * 3); const faces = new Set(), fit = new Set(); for (const i of d) for (let k = vt.at[i]; k < vt.at[i + 1]; k++) { const q = vt.to[k]; faces.add(t.F[q]); if (t.blocks) fit.add(t.blocks.of[q]); }
  let own = false; t.first ||= (() => { const f = new Uint32Array(m.f.length); for (let q = t.tris - 1; q >= 0; q--) f[t.F[q]] = q; return f; })();
  for (const fi of faces) { const f = m.f[fi]; if (f.length === 3) continue; triangulate(m, f).forEach((q, j) => { const k = (t.first[fi] + j) * 3; if (I[k] !== q[0] || I[k + 1] !== q[1] || I[k + 2] !== q[2]) { if (!own) { I = I.slice(); own = true; } I[k] = q[0]; I[k + 1] = q[1]; I[k + 2] = q[2]; } }); }
  return { P, I, F: t.F, n: t.n, tris: t.tris, vt: own ? null : vt, first: t.first, blocks: t.blocks && t.blocks.copy(P, I, fit) };
}
// Give a rebuilt mesh the face list of the previous one when nothing but positions changed.
export function adopt(prev, next) {
  if (prev.f === next.f || prev.f.length !== next.f.length || prev.v.length !== next.v.length || prev.e.length !== next.e.length) return next; const same = (a, b) => { if (a === b) return true; if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  const list = (a, b) => a === b || (!!a && !!b && same(a, b)); for (let i = 0; i < next.f.length; i++) { const p = prev.f[i], q = next.f[i]; if (!same(p, q) || !list(p.uv, q.uv) || !list(p.sm, q.sm) || p.mt !== q.mt || p.hd !== q.hd) return next; } for (let i = 0; i < next.e.length; i++) if (!same(prev.e[i], next.e[i])) return next; return { ...next, f: prev.f, e: prev.e };
}
// The triangles that use each vertex.
export function around(I, n) { const at = new Uint32Array(n + 1); for (let i = 0; i < I.length; i++) at[I[i] + 1]++; for (let i = 0; i < n; i++) at[i + 1] += at[i]; const fill = at.slice(0, n), to = new Uint32Array(I.length); for (let i = 0; i < I.length; i++) to[fill[I[i]]++] = i / 3 | 0; return { at, to }; }

/* ---------- hidden faces ---------- */
// A face with `hd` is hidden while its object is being worked on. `visible` is the same
// mesh without those faces: the points keep their numbers, `was` gives each face its own.
const seenF = new WeakMap(), seenM = new WeakMap();
const sift = f => { let t = seenF.get(f); if (t === undefined) { t = null; if (f.some(p => p.hd)) { const o = [], was = []; f.forEach((p, i) => { if (!p.hd) { o.push(p); was.push(i); } }); t = { f: o, was: Uint32Array.from(was) }; } seenF.set(f, t); } return t; };
export const veiled = m => !!sift(m.f);
export function visible(m) { const t = sift(m.f); if (!t) return m; let r = seenM.get(m); if (!r) seenM.set(m, r = { v: m.v, f: t.f, e: m.e }); return r; }
export const faceOf = (m, i) => sift(m.f)?.was[i] ?? i;
// Points that only hidden faces use, as 0 or 1; null when nothing is hidden.
export function buried(m) { const t = sift(m.f); if (!t) return null; if (t.n === m.v.length && t.e === m.e) return t.shut; const s = new Uint8Array(m.v.length); for (const p of m.f) if (p.hd) for (const i of p) s[i] = 1; for (const p of t.f) for (const i of p) s[i] = 0; for (const [a, b] of m.e) s[a] = s[b] = 0; t.n = m.v.length; t.e = m.e; return t.shut = s; }

/* ---------- blocks ---------- */
// Triangles sorted into a coarse grid, each cell with its own bounds. Quick to
// build, quick to refit while sculpting, and enough to skip most of the mesh.
export class Blocks {
  constructor(P, I) {
    this.P = P; this.I = I; const T = I.length / 3, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < I.length; i++) for (let k = 0; k < 3; k++) { const x = P[I[i] * 3 + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
    const g = Math.max(1, Math.min(72, Math.round(Math.sqrt(T / 200)))), s = lo.map((l, k) => hi[k] > l ? g / (hi[k] - l) * .99999 : 0), cell = new Uint32Array(T), cnt = new Uint32Array(g * g * g + 1);
    for (let t = 0; t < T; t++) { let c = 0; for (let k = 2; k >= 0; k--) { const x = (P[I[t * 3] * 3 + k] + P[I[t * 3 + 1] * 3 + k] + P[I[t * 3 + 2] * 3 + k]) / 3; c = c * g + Math.min(g - 1, Math.max(0, Math.floor((x - lo[k]) * s[k]))); } cell[t] = c; cnt[c]++; }
    const name = new Int32Array(g * g * g).fill(-1), at = [0]; let n = 0, sum = 0; for (let c = 0; c < g * g * g; c++) if (cnt[c]) { name[c] = n++; at.push(sum += cnt[c]); } this.n = n; this.at = Uint32Array.from(at); const fill = this.at.slice(); this.order = new Uint32Array(T); this.of = new Uint32Array(T); for (let t = 0; t < T; t++) { const b = name[cell[t]]; this.of[t] = b; this.order[fill[b]++] = t; }
    this.box = new Float32Array(n * 6); for (let b = 0; b < n; b++) this.fit(b);
  }
  copy(P, I, dirty) { const c = Object.create(Blocks.prototype); Object.assign(c, { P, I, n: this.n, at: this.at, order: this.order, of: this.of, box: this.box.slice() }); for (const b of dirty) c.fit(b); return c; }
  fit(b) { const { P, I, order, at, box } = this; let a = Infinity, c = Infinity, d = Infinity, x = -Infinity, y = -Infinity, z = -Infinity; for (let k = at[b]; k < at[b + 1]; k++) for (let j = 0; j < 3; j++) { const i = I[order[k] * 3 + j] * 3, p = P[i], q = P[i + 1], r = P[i + 2]; if (p < a) a = p; if (p > x) x = p; if (q < c) c = q; if (q > y) y = q; if (r < d) d = r; if (r > z) z = r; } box.set([a, c, d, x, y, z], b * 6); }
  // Nearest triangle along a ray, or null. With `any`, the first one found nearer than `far`.
  ray(o, d, far = Infinity, any = false) {
    const { P, I, order, at, box, n } = this, [ox, oy, oz] = o, [dx, dy, dz] = d, ix = 1 / dx, iy = 1 / dy, iz = 1 / dz, eps = 1e-7; let best = far, hit = -1, m = 0; const near = this.near ||= new Float32Array(n), ids = this.ids ||= new Uint32Array(n);
    for (let b = 0, k = 0; b < n; b++, k += 6) {
      let t0 = 0, t1 = best, a, z; if (dx !== 0) { a = (box[k] - ox) * ix; z = (box[k + 3] - ox) * ix; if (a > z) { const q = a; a = z; z = q; } if (a > t0) t0 = a; if (z < t1) t1 = z; } else if (ox < box[k] || ox > box[k + 3]) continue;
      if (dy !== 0) { a = (box[k + 1] - oy) * iy; z = (box[k + 4] - oy) * iy; if (a > z) { const q = a; a = z; z = q; } if (a > t0) t0 = a; if (z < t1) t1 = z; } else if (oy < box[k + 1] || oy > box[k + 4]) continue;
      if (dz !== 0) { a = (box[k + 2] - oz) * iz; z = (box[k + 5] - oz) * iz; if (a > z) { const q = a; a = z; z = q; } if (a > t0) t0 = a; if (z < t1) t1 = z; } else if (oz < box[k + 2] || oz > box[k + 5]) continue; if (t0 <= t1 * 1.00001 + 1e-6) { near[b] = t0; ids[m++] = b; }
    }
    const list = ids.subarray(0, m); if (!any) list.sort((a, b) => near[a] - near[b]);
    for (let s = 0; s < m; s++) { const b = list[s]; if (near[b] > best) { if (any) continue; break; } for (let q = at[b]; q < at[b + 1]; q++) {
      const t = order[q], a = I[t * 3] * 3, e = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[e] - ax, uy = P[e + 1] - ay, uz = P[e + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az, px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz; if (det < 1e-14 && det > -1e-14) continue;
      const sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) / det; if (u < -eps || u > 1 + eps) continue; const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) / det; if (v < -eps || u + v > 1 + eps) continue; const r = (vx * qx + vy * qy + vz * qz) / det; if (r > eps && r < best) { best = r; hit = t; if (any) return { t: r, tri: t }; }
    } }
    return hit < 0 ? null : { t: best, tri: hit };
  }
  // Calls back with every block that a sphere touches.
  ball(c, r, cb) { const { box, n } = this; for (let b = 0, k = 0; b < n; b++, k += 6) { let d = 0; for (let j = 0; j < 3; j++) { const x = c[j] < box[k + j] ? box[k + j] - c[j] : c[j] > box[k + 3 + j] ? c[j] - box[k + 3 + j] : 0; d += x * x; } if (d <= r * r) cb(b); } }
}
// Triangles sorted by material slot: [index, [[start, count, slot]...]], or null when there is one.
export function bySlot(m, F, I) {
  if (!m.f.some(f => f.mt)) return null; const n = new Map(); for (let t = 0; t < F.length; t++) { const k = m.f[F[t]].mt || 0; n.set(k, (n.get(k) || 0) + 1); } const ks = [...n.keys()].sort((a, b) => a - b), at = new Map(), groups = []; let s = 0; for (const k of ks) { at.set(k, s); groups.push([s * 3, n.get(k) * 3, k]); s += n.get(k); }
  const o = new Uint32Array(I.length); for (let t = 0; t < F.length; t++) { const k = m.f[F[t]].mt || 0, d = at.get(k); at.set(k, d + 1); o[d * 3] = I[t * 3]; o[d * 3 + 1] = I[t * 3 + 1]; o[d * 3 + 2] = I[t * 3 + 2]; } return [o, groups];
}
export const blocksOf = m => { const t = flatOf(m); return t.blocks ||= new Blocks(t.P, t.I); };

/* ---------- shaded surface ---------- */
// Indexed triangles with only as many vertices as the shading needs. `update`
// follows a mesh whose vertices moved and reports the range that has to be sent
// to the graphics card, instead of rebuilding everything.
export class Skin {
  constructor(m, shade) { this.m = m; this.shade = shade; this.stale = false; this.build(); }
  faceN(fi) { const f = this.m.f[fi], v = this.m.v; let x = 0, y = 0, z = 0, a = v[f[f.length - 1]]; for (let i = 0; i < f.length; i++) { const b = v[f[i]]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); a = b; } const l = Math.sqrt(x * x + y * y + z * z) || 1, k = fi * 3; this.FN[k] = x / l; this.FN[k + 1] = y / l; this.FN[k + 2] = z / l; }
  build() {
    const { m, shade } = this, uv = this.uv = m.f.some(f => f.uv), flat = flatOf(m), { I, F, n } = flat, FN = this.FN = new Float32Array(m.f.length * 3); for (let i = 0; i < m.f.length; i++) this.faceN(i); this.I = I; this.F = F; const vt = this.vt = flat.vt ||= around(I, n);
    if (shade === 'smooth' && !uv) { this.P = flat.P.slice(); this.V = null; this.index = I; this.count = n; }
    else { // one render vertex per distinct normal at each corner
      const index = this.index = new Uint32Array(I.length), V = new Uint32Array(I.length), R = new Uint32Array(I.length), at = this.at = new Uint32Array(n + 1), seen = new Int32Array(m.f.length).fill(-1), auto = shade !== 'flat', bent = shade === 'auto', M = m.f; let c = 0;
      for (let v = 0; v < n; v++) {
        at[v] = c; const a = vt.at[v], z = vt.at[v + 1]; if (a === z) continue; let one = auto; const f0 = F[vt.to[a]] * 3; if (one && uv) { const p = M[f0 / 3], i = p.indexOf(v) * 2; for (let k = a + 1; k < z; k++) { const q = M[F[vt.to[k]]]; if (q === p) continue; const j = q.indexOf(v) * 2; if (!p.uv || !q.uv ? p.uv !== q.uv : Math.abs(p.uv[i] - q.uv[j]) + Math.abs(p.uv[i + 1] - q.uv[j + 1]) > 1e-6) { one = false; break; } } } if (one && bent) for (let k = a + 1; k < z; k++) { const g = F[vt.to[k]] * 3; if (FN[f0] * FN[g] + FN[f0 + 1] * FN[g + 1] + FN[f0 + 2] * FN[g + 2] < .95) { one = false; break; } }
        if (one) { V[c] = v; R[c] = F[vt.to[a]]; for (let k = a; k < z; k++) { const t = vt.to[k] * 3; for (let j = 0; j < 3; j++) if (I[t + j] === v) index[t + j] = c; } c++; continue; }
        for (let k = a; k < z; k++) { const fi = F[vt.to[k]], t = vt.to[k] * 3; if (seen[fi] < at[v]) { seen[fi] = c; V[c] = v; R[c++] = fi; } for (let j = 0; j < 3; j++) if (I[t + j] === v) index[t + j] = seen[fi]; }
      } at[n] = c; this.count = c; this.V = V.slice(0, c); this.R = R.slice(0, c); this.P = new Float32Array(c * 3); for (let i = 0; i < c; i++) this.P.set(m.v[this.V[i]], i * 3);
      if (uv) { const T = this.T = new Float32Array(c * 2); for (let i = 0; i < c; i++) { const f = m.f[this.R[i]]; if (f.uv) { const j = f.indexOf(this.V[i]) * 2; T[i * 2] = f.uv[j]; T[i * 2 + 1] = f.uv[j + 1]; } } }
    }
    this.N = new Int16Array(this.count * 4); this.S = new Int8Array(this.count * 4); for (let v = 0; v < n; v++) this.light(v);
  }
  // Normals for every render vertex of one mesh vertex.
  light(v) {
    const { vt, F, FN, N, S, shade } = this, a = vt.at[v], z = vt.at[v + 1]; let x = 0, y = 0, w = 0, p = -1; for (let k = a; k < z; k++) { const g = F[vt.to[k]]; if (g === p) continue; p = g; x += FN[g * 3]; y += FN[g * 3 + 1]; w += FN[g * 3 + 2]; } const l = Math.sqrt(x * x + y * y + w * w) || 1; x /= l; y /= l; w /= l;
    const put = (i, a, b, c) => { const k = i * 4; N[k] = a * 32767; N[k + 1] = b * 32767; N[k + 2] = c * 32767; S[k] = x * 127; S[k + 1] = y * 127; S[k + 2] = w * 127; }; if (shade === 'smooth') { if (!this.V) put(v, x, y, w); else for (let i = this.at[v]; i < this.at[v + 1]; i++) put(i, x, y, w); return; }
    for (let i = this.at[v]; i < this.at[v + 1]; i++) { const f = this.R[i] * 3, fx = FN[f], fy = FN[f + 1], fz = FN[f + 2]; if (shade === 'flat') { put(i, fx, fy, fz); continue; } let a_ = 0, b = 0, c = 0, p = -1; for (let k = a; k < z; k++) { const q = F[vt.to[k]], g = q * 3; if (q === p) continue; p = q; if (FN[g] * fx + FN[g + 1] * fy + FN[g + 2] * fz > .8) { a_ += FN[g]; b += FN[g + 1]; c += FN[g + 2]; } } const q = Math.sqrt(a_ * a_ + b * b + c * c) || 1; put(i, a_ / q, b / q, c / q); }
  }
  // false when a rebuild is needed; otherwise [first, last + 1] of what changed.
  update(m, live) {
    if (m.f !== this.m.f || m.v.length !== this.m.v.length || (this.stale && !live)) return false; const d = diff(this.m.v, m.v); this.m = m; if (!d.length) return [0, 0]; if (this.shade === 'auto') { if (!live) return false; this.stale = true; }
    if (d.length > m.v.length / 6) { // most of it moved: going through everything in order beats collecting what changed
      const n = m.v.length, { vt, F, P } = this, V = m.v, t = this.mark ||= { f: new Uint8Array(m.f.length), v: new Uint8Array(n) }; t.f.fill(0); t.v.fill(0); if (this.V) { for (let i = 0; i < this.count; i++) { const q = V[this.V[i]]; P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2]; } } else for (const v of d) { const q = V[v]; P[v * 3] = q[0]; P[v * 3 + 1] = q[1]; P[v * 3 + 2] = q[2]; }
      for (const v of d) for (let k = vt.at[v]; k < vt.at[v + 1]; k++) t.f[F[vt.to[k]]] = 1; let lo = -1, hi = 0; for (let f = 0; f < t.f.length; f++) if (t.f[f]) { this.faceN(f); const p = m.f[f]; for (let i = 0; i < p.length; i++) t.v[p[i]] = 1; } for (let v = 0; v < n; v++) if (t.v[v]) { this.light(v); if (lo < 0) lo = v; hi = v; } return lo < 0 ? [0, 0] : this.V ? [this.at[lo], this.at[hi + 1]] : [lo, hi + 1];
    }
    const { vt, F, P } = this, faces = new Set(), ring = new Set(); for (const v of d) { if (this.V) for (let i = this.at[v]; i < this.at[v + 1]; i++) P.set(m.v[v], i * 3); else P.set(m.v[v], v * 3); for (let k = vt.at[v]; k < vt.at[v + 1]; k++) faces.add(F[vt.to[k]]); }
    for (const f of faces) { this.faceN(f); for (const v of m.f[f]) ring.add(v); } let lo = Infinity, hi = 0; for (const v of ring) { this.light(v); const a = this.V ? this.at[v] : v, z = this.V ? this.at[v + 1] : v + 1; if (a < lo) lo = a; if (z > hi) hi = z; } return lo < hi ? [lo, hi] : [0, 0];
  }
}
