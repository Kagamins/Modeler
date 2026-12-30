// Polygon mesh kernel. No rendering and no DOM, so it can be tested on its own.
//
// A mesh is { v: [[x,y,z]...], f: [[i,j,k,...]...], e: [[a,b]...] }.
//   f  faces, n-gons, counter-clockwise seen from outside
//   e  loose edges only (edges that belong to no face)
// Meshes are treated as immutable: every operation returns a new one, which
// makes undo snapshots free.

/* ---------- vectors ---------- */
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mean = pts => { let s = [0, 0, 0]; for (const p of pts) s = add(s, p); return mul(s, 1 / (pts.length || 1)); };

/* ---------- edges ---------- */
const BIG = 16777216;
export const ekey = (a, b) => a < b ? a * BIG + b : b * BIG + a;
export const everts = k => [Math.floor(k / BIG), k % BIG];

const range = n => Array.from({ length: n }, (_, i) => i);
const uniq = f => { const o = f.filter((x, i) => x !== f[(i + 1) % f.length]); return o; };

export function faceNormal(m, f) {
  let n = [0, 0, 0];
  for (let i = 0; i < f.length; i++) {
    const a = m.v[f[i]], b = m.v[f[(i + 1) % f.length]];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return norm(n);
}
export const faceCenter = (m, f) => mean(f.map(i => m.v[i]));

// Edge key -> list of face indices, read like a Map but held in flat arrays so a
// million edges stay cheap. Loose edges have an empty list.
class Edges {
  constructor(m) {
    const n = m.v.length, at = new Uint32Array(n + 1); let c = m.e.length; for (const f of m.f) for (let i = 0, a = f[f.length - 1]; i < f.length; i++) { const b = f[i]; at[(a < b ? a : b) + 1]++; a = b; c++; } for (const [a, b] of m.e) at[(a < b ? a : b) + 1]++; for (let i = 0; i < n; i++) at[i + 1] += at[i];
    const end = at.slice(0, n), to = new Uint32Array(c), f1 = new Int32Array(c).fill(-1), f2 = new Int32Array(c).fill(-1), more = new Map(); let u = 0;
    const put = (a, b, fi) => { if (a > b) { const x = a; a = b; b = x; } let k = at[a]; const z = end[a]; while (k < z && to[k] !== b) k++; if (k === z) { to[z] = b; end[a]++; u++; } if (fi < 0) return; if (f1[k] < 0) f1[k] = fi; else if (f2[k] < 0) f2[k] = fi; else (more.get(k) || more.set(k, []).get(k)).push(fi); };
    m.f.forEach((f, fi) => { for (let i = 0, a = f[f.length - 1]; i < f.length; i++) { put(a, f[i], fi); a = f[i]; } }); for (const [a, b] of m.e) put(a, b, -1);
    Object.assign(this, { nv: n, at, end, to, f1, f2, more, size: u });
  }
  slot(k) { const [a, b] = everts(k); if (!(a < this.nv)) return -1; for (let i = this.at[a]; i < this.end[a]; i++) if (this.to[i] === b) return i; return -1; }
  faces(i) { const o = []; if (this.f1[i] >= 0) o.push(this.f1[i]); if (this.f2[i] >= 0) o.push(this.f2[i]); const x = this.more.get(i); return x ? o.concat(x) : o; }
  has(k) { return this.slot(k) >= 0; }
  get(k) { const i = this.slot(k); return i < 0 ? undefined : this.faces(i); }
  *keys() { for (let a = 0; a < this.nv; a++) for (let i = this.at[a]; i < this.end[a]; i++) yield a * BIG + this.to[i]; }
  *[Symbol.iterator]() { for (let a = 0; a < this.nv; a++) for (let i = this.at[a]; i < this.end[a]; i++) yield [a * BIG + this.to[i], this.faces(i)]; }
  // Both ends of every edge as flat arrays.
  get pairs() { if (this.ab) return this.ab; const A = new Uint32Array(this.size), B = new Uint32Array(this.size); let u = 0; for (let a = 0; a < this.nv; a++) for (let i = this.at[a]; i < this.end[a]; i++) { A[u] = a; B[u++] = this.to[i]; } return this.ab = { A, B, n: u }; }
  // Neighbours of each vertex: to[at[i]] .. to[at[i + 1]].
  get near() { if (this.nb) return this.nb; const { A, B, n } = this.pairs, at = new Uint32Array(this.nv + 1); for (let i = 0; i < n; i++) { at[A[i] + 1]++; at[B[i] + 1]++; } for (let i = 0; i < this.nv; i++) at[i + 1] += at[i]; const f = at.slice(0, this.nv), to = new Uint32Array(n * 2); for (let i = 0; i < n; i++) { to[f[A[i]]++] = B[i]; to[f[B[i]]++] = A[i]; } return this.nb = { at, to, of: v => to.subarray(at[v], at[v + 1]) }; }
}
const edgeCache = new WeakMap(); // keyed on the face list, which survives moving vertices
export function edgeMap(m) { let c = edgeCache.get(m.f); if (!c || c.e !== m.e || c.map.nv !== m.v.length) edgeCache.set(m.f, c = { e: m.e, map: new Edges(m) }); return c.map; }

/* ---------- texture coordinates ---------- */
// A face array can carry `uv` and `sm` (see uv.js) and `mt`, its material slot. These hand them on to a new face.
export const like = (q, p) => { if (p.uv) q.uv = p.uv; if (p.sm) q.sm = p.sm; if (p.mt) q.mt = p.mt; if (p.hd) q.hd = 1; return q; };
const turned = (q, p) => { const n = p.length; if (p.mt) q.mt = p.mt; if (p.hd) q.hd = 1; if (p.uv) { const u = q.uv = []; for (let i = n - 1; i >= 0; i--) u.push(p.uv[i * 2], p.uv[i * 2 + 1]); } if (p.sm) { const o = q.sm = []; for (let i = 0; i < n; i++) o.push(p.sm[(2 * n - 2 - i) % n]); } return q; };
const tinted = (q, p) => { if (p.mt) q.mt = p.mt; if (p.hd) q.hd = 1; return q; };
export const flipped = p => turned(p.slice().reverse(), p);
// q lies inside p. Its corners are corners of p or sit at a known mix of them: at(id) -> [[corner id, weight]...].
export function within(q, p, at) {
  if (p.mt) q.mt = p.mt; if (p.hd) q.hd = 1; if (!p.uv && !p.sm) return q; const w = i => p.includes(i) ? [[i, 1]] : at?.(i); if (p.uv) { const u = []; for (const i of q) { let x = 0, y = 0; const l = w(i); if (!l) return q; for (const [c, k] of l) { const j = p.indexOf(c) * 2; if (j < 0) return q; x += p.uv[j] * k; y += p.uv[j + 1] * k; } u.push(x, y); } q.uv = u; }
  if (p.sm) { const n = p.length, on = i => { const l = w(i)?.map(c => p.indexOf(c[0])); return !l ? [] : l.length === 1 ? [l[0], (l[0] + n - 1) % n] : l.length === 2 ? [(l[0] + 1) % n === l[1] ? l[0] : l[1]] : []; }; q.sm = q.map((a, i) => { const x = on(a), y = on(q[(i + 1) % q.length]); let b = 0; for (const e of x) if (y.includes(e) && p.sm[e] > b) b = p.sm[e]; return b; }); } return q;
}

/* ---------- selection ---------- */
// sel is { mode: 'v'|'e'|'f', set: Set } holding vertex ids, edge keys or face ids.
export function selVerts(m, sel) {
  if (sel.mode === 'v') return new Set(sel.set);
  const o = new Set();
  if (sel.mode === 'e') for (const k of sel.set) { const [a, b] = everts(k); o.add(a); o.add(b); }
  else for (const fi of sel.set) for (const i of m.f[fi]) o.add(i);
  return o;
}
export function selFaces(m, sel) {
  if (sel.mode === 'f') return new Set(sel.set);
  const o = new Set();
  m.f.forEach((f, fi) => {
    if (f.hd) return; const all = sel.mode === 'v' ? f.every(i => sel.set.has(i)) : f.every((a, i) => sel.set.has(ekey(a, f[(i + 1) % f.length])));
    if (all) o.add(fi);
  });
  return o;
}
export function selEdges(m, sel) {
  if (sel.mode === 'e') return new Set(sel.set);
  const o = new Set();
  if (sel.mode === 'f') { for (const fi of sel.set) { const f = m.f[fi]; f.forEach((a, i) => o.add(ekey(a, f[(i + 1) % f.length]))); } return o; }
  for (const k of edgeMap(m).keys()) { const [a, b] = everts(k); if (sel.set.has(a) && sel.set.has(b)) o.add(k); }
  return o;
}
export function convertSel(m, sel, mode) {
  if (sel.mode === mode) return sel;
  const fn = { v: selVerts, e: selEdges, f: selFaces }[mode];
  return { mode, set: fn(m, sel) };
}
const fromVerts = (m, set, mode) => convertSel(m, { mode: 'v', set }, mode);

/* ---------- cleanup ---------- */
// Drops the vertices in `kill` (default: those used by nothing) and renumbers.
export function compact(m, keepVert = () => false) {
  const used = new Uint8Array(m.v.length), to = new Int32Array(m.v.length).fill(-1), v = [];
  for (const f of m.f) for (const i of f) used[i] = 1; for (const e of m.e) used[e[0]] = used[e[1]] = 1; let same = true;
  m.v.forEach((p, i) => { if (used[i] || keepVert(i)) { to[i] = v.length; if (v.length !== i) same = false; v.push(p); } });
  const go = l => same ? l : l.map(f => { for (const i of f) if (to[i] !== i) return like(f.map(j => to[j]), f); return f; });
  return { mesh: { v, f: go(m.f), e: go(m.e) }, map: { get: i => to[i] } };
}
function isolated(m) { const used = new Uint8Array(m.v.length), o = new Set(); for (const f of m.f) for (const i of f) used[i] = 1; for (const e of m.e) used[e[0]] = used[e[1]] = 1; used.forEach((u, i) => { if (!u) o.add(i); }); return o; }
// Replace vertex ids through `to`, dropping anything that collapses.
export function remap(m, to) {
  const f = []; for (const p of m.f) { let same = true; for (const i of p) if (to(i) !== i) { same = false; break; } if (same) { f.push(p); continue; } const w = p.map(to), q = uniq(w); if (q.length > 2 && new Set(q).size === q.length) { if (q.length === p.length) like(q, p); else if (p.uv) q.uv = q.flatMap(i => { const j = w.indexOf(i) * 2; return [p.uv[j], p.uv[j + 1]]; }); f.push(q); } }
  if (!m.e.length) return { v: m.v, f, e: [] }; const inFace = new Set();
  for (const p of f) p.forEach((a, i) => inFace.add(ekey(a, p[(i + 1) % p.length])));
  const seen = new Set(), e = [];
  for (const [a, b] of m.e) { const x = to(a), y = to(b), k = ekey(x, y); if (x !== y && !inFace.has(k) && !seen.has(k)) { seen.add(k); e.push([x, y]); } }
  return { v: m.v, f, e };
}

/* ---------- triangulation ---------- */
// Which diagonal splits a quad: true for 0-2. Keeps to the inside and prefers the shorter one.
export function diagonal(A, B, C, D) {
  const ax = C[0] - A[0], ay = C[1] - A[1], az = C[2] - A[2], bx = D[0] - B[0], by = D[1] - B[1], bz = D[2] - B[2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  const conv = (P, Q, R) => { const ux = Q[0] - P[0], uy = Q[1] - P[1], uz = Q[2] - P[2], vx = R[0] - Q[0], vy = R[1] - Q[1], vz = R[2] - Q[2]; return (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz; };
  const s1 = Math.min(conv(A, B, C), conv(A, C, D)), s2 = Math.min(conv(B, C, D), conv(B, D, A)); return s1 > 0 && s2 > 0 ? Math.sqrt(ax * ax + ay * ay + az * az) <= Math.sqrt(bx * bx + by * by + bz * bz) + 1e-9 : s1 >= s2;
}
export function triangulate(m, f) {
  if (f.length === 3) return [f];
  if (f.length === 4) { const [a, b, c, d] = f; return diagonal(m.v[a], m.v[b], m.v[c], m.v[d]) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]; }
  const n = faceNormal(m, f);
  // Ear clipping on the face's own plane.
  const u = norm(Math.abs(n[2]) < .9 ? cross([0, 0, 1], n) : cross([1, 0, 0], n)), w = cross(n, u);
  const P = f.map(i => [dot(m.v[i], u), dot(m.v[i], w)]);
  const area = (a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]);
  const idx = range(f.length), out = [];
  while (idx.length > 3) {
    let best = -1, bestQ = -Infinity;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      const ar = area(a, b, c); if (ar <= 1e-14) continue;
      if (idx.some(p => p !== a && p !== b && p !== c && area(a, b, p) >= 0 && area(b, c, p) >= 0 && area(c, a, p) >= 0)) continue;
      const q = -Math.hypot(P[a][0] - P[c][0], P[a][1] - P[c][1]);
      if (q > bestQ) { bestQ = q; best = i; }
    }
    if (best < 0) best = 0;
    const L = idx.length; out.push([f[idx[(best + L - 1) % L]], f[idx[best]], f[idx[(best + 1) % L]]]);
    idx.splice(best, 1);
  }
  out.push(idx.map(i => f[i]));
  return out;
}

/* ---------- primitives ---------- */
export function primitive(kind, o = {}) {
  const v = [], f = [], T = Math.PI * 2;
  const ring = (n, r, z) => { const s = v.length; for (let i = 0; i < n; i++) v.push([Math.cos(i / n * T) * r, Math.sin(i / n * T) * r, z]); return s; };
  const wall = (a, b, n) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([a + i, a + j, b + j, b + i]); } };
  if (kind === 'cube') {
    for (const z of [-1, 1]) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) v.push([x, y, z]);
    f.push([0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]);
  } else if (kind === 'plane') { v.push([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]); f.push([0, 1, 2, 3]); }
  else if (kind === 'grid') {
    const n = o.segments || 10;
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) v.push([x / n * 2 - 1, y / n * 2 - 1, 0]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = y * (n + 1) + x; f.push([a, a + 1, a + n + 2, a + n + 1]); }
  } else if (kind === 'circle') { const n = o.segments || 24; ring(n, 1, 0); f.push(range(n)); }
  else if (kind === 'cylinder') {
    const n = o.segments || 24, a = ring(n, 1, -1), b = ring(n, 1, 1); wall(a, b, n);
    f.push(range(n).map(i => b + i), range(n).map(i => a + n - 1 - i));
  } else if (kind === 'cone') {
    const n = o.segments || 24, a = ring(n, 1, -1); v.push([0, 0, 1]);
    for (let i = 0; i < n; i++) f.push([a + i, a + (i + 1) % n, n]);
    f.push(range(n).map(i => n - 1 - i));
  } else if (kind === 'sphere') {
    const n = o.segments || 24, r = o.rings || 12, rows = [];
    v.push([0, 0, -1]);
    for (let i = 1; i < r; i++) { const t = -Math.PI / 2 + i / r * Math.PI; rows.push(ring(n, Math.cos(t), Math.sin(t))); }
    const top = v.push([0, 0, 1]) - 1;
    for (let i = 0; i < n; i++) f.push([0, rows[0] + (i + 1) % n, rows[0] + i]);
    for (let i = 0; i + 1 < rows.length; i++) wall(rows[i], rows[i + 1], n);
    for (let i = 0; i < n; i++) f.push([rows.at(-1) + i, rows.at(-1) + (i + 1) % n, top]);
  } else if (kind === 'torus') {
    const n = o.segments || 32, k = 12;
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
      const a = i / n * T, b = j / k * T, r = 1 + .3 * Math.cos(b); v.push([Math.cos(a) * r, Math.sin(a) * r, .3 * Math.sin(b)]);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const i2 = (i + 1) % n, j2 = (j + 1) % k; f.push([i * k + j, i2 * k + j, i2 * k + j2, i * k + j2]); }
  }
  return { v, f, e: [] };
}

/* ---------- transform ---------- */
// `clip` is a set of mirror planes as bits (1 = X, 2 = Y, 4 = Z). A vertex that
// starts on one of those planes stays on it, and one that would cross stops there.
const ON = 1e-3, hold = (p, from, clip) => { if (clip) for (let i = 0; i < 3; i++) if (clip & (1 << i) && (Math.abs(from[i]) < ON || p[i] * from[i] <= 0)) p[i] = 0; return p; };
// fn maps a point to its new place; `weights` (vertex -> 0..1) blends it in.
export function transformVerts(m, weights, fn, clip) {
  const v = m.v.slice();
  for (const [i, w] of weights) {
    v[i] = hold(mix(m.v[i], fn(m.v[i], i), w), m.v[i], clip);
  }
  return { ...m, v };
}
// Proportional editing: smooth falloff from the nearest selected vertex.
export function weightsFor(m, verts, radius) {
  const w = new Map(); for (const i of verts) w.set(i, 1);
  if (!radius || !verts.size) return w;
  const cell = new Map(), key = (x, y, z) => Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791), g = x => Math.floor(x / radius); for (const i of verts) { const p = m.v[i], k = key(g(p[0]), g(p[1]), g(p[2])); (cell.get(k) || cell.set(k, []).get(k)).push(p); }
  m.v.forEach((p, i) => {
    if (w.has(i)) return; let d = radius; const x = g(p[0]), y = g(p[1]), z = g(p[2]);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const l = cell.get(key(x + a, y + b, z + c)); if (l) for (const s of l) { const q = Math.hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]); if (q < d) d = q; } }
    if (d < radius) { const t = 1 - d / radius; w.set(i, t * t * (3 - 2 * t)); }
  });
  return w;
}

/* ---------- extrude and inset ---------- */
// Splits a set of faces off along its border and walls the gap.
// Returns { mesh, faces, border: Map newVert -> [{prev,next,normal}] , verts }.
// With `mirror`, border edges on the mirror plane stay open so no wall is left inside.
function splitRegion(m, faces, mirror) {
  const own = new Map(); // directed edges of the region
  for (const fi of faces) { const f = m.f[fi]; f.forEach((a, i) => own.set(a + '_' + f[(i + 1) % f.length], fi)); }
  const border = [];
  for (const [k, fi] of own) { const [a, b] = k.split('_').map(Number); if (!own.has(b + '_' + a)) border.push([a, b, fi]); }
  const v = m.v.slice(), to = new Map();
  const dupe = i => { if (!to.has(i)) { to.set(i, v.length); v.push(m.v[i]); } return to.get(i); };
  for (const [a, b] of border) { dupe(a); dupe(b); }
  // A sheet with nothing behind it keeps its original faces as the back, so it becomes a solid.
  const em = edgeMap(m), sheet = border.length && border.every(([a, b]) => em.get(ekey(a, b)).length === 1);
  if (sheet) for (const fi of faces) m.f[fi].forEach(dupe);
  const at = i => to.has(i) ? to.get(i) : i;
  const f = m.f.map((p, fi) => faces.has(fi) ? like(p.map(at), p) : p);
  const seam = ([a, b]) => mirror && [0, 1, 2].some(i => mirror & (1 << i) && Math.abs(m.v[a][i]) < ON && Math.abs(m.v[b][i]) < ON);
  for (const x of border) if (!seam(x)) f.push(tinted([x[0], x[1], at(x[1]), at(x[0])], m.f[x[2]]));
  return { v, f, e: m.e, to, at, border: border.filter(x => !seam(x)), sheet };
}
// Every face lifts off on its own; `place` gives its new corners.
function apart(m, faces, mirror, place) {
  const v = m.v.slice(), f = m.f.slice(), em = edgeMap(m); const seam = (a, b) => mirror && [0, 1, 2].some(i => mirror & (1 << i) && Math.abs(m.v[a][i]) < ON && Math.abs(m.v[b][i]) < ON);
  for (const fi of faces) { const p = m.f[fi], P = place(p.map(i => m.v[i]), faceNormal(m, p)), q = p.map((i, k) => v.push(hold(P[k], m.v[i], mirror)) - 1), lone = p.every((a, i) => em.get(ekey(a, p[(i + 1) % p.length])).length === 1); f[fi] = like(q, p); p.forEach((a, i) => { const j = (i + 1) % p.length; if (!seam(a, p[j])) f.push(tinted([a, p[j], q[j], q[i]], p)); }); if (lone) f.push(flipped(p)); }
  return { mesh: compact({ v, f, e: m.e }).mesh, sel: { mode: 'f', set: new Set(faces) } };
}
export function extrudeFaces(m, faces, amount, { individual = false, dir = null, mirror = false } = {}) {
  if (individual) {
    return apart(m, faces, mirror, (P, n) => P.map(p => mad(p, dir || n, amount)));
  }
  const s = splitRegion(m, faces, mirror), offs = new Map();
  for (const fi of faces) { const n = faceNormal(m, m.f[fi]); for (const i of m.f[fi]) { const l = offs.get(i) || []; l.push(n); offs.set(i, l); } }
  const avg = norm([...faces].reduce((a, fi) => add(a, faceNormal(m, m.f[fi])), [0, 0, 0]));
  for (const i of offs.keys()) s.v[s.at(i)] = hold(mad(m.v[i], dir || avg, amount), m.v[i], mirror);
  if (s.sheet) for (const fi of faces) s.f.push(flipped(m.f[fi]));
  if (s.sheet && amount * (dir ? dot(dir, avg) : 1) < 0) s.f = s.f.map((f, i) => i >= m.f.length || faces.has(i) ? flipped(f) : f);
  return { mesh: { v: s.v, f: s.f, e: s.e }, sel: { mode: 'f', set: new Set(faces) } };
}
// Does some face walk from a to b?
const runsOf = m => { const em = edgeMap(m); return (a, b) => (em.get(ekey(a, b)) || []).some(fi => { const p = m.f[fi], i = p.indexOf(a); return p[(i + 1) % p.length] === b; }); };
export function extrudeEdges(m, edges, offset, clip) {
  const v = m.v.slice(), to = new Map(), f = m.f.slice(), set = new Set(), runs = runsOf(m);
  const at = i => { if (!to.has(i)) { to.set(i, v.length); v.push(hold(add(m.v[i], offset), m.v[i], clip)); } return to.get(i); };
  for (const k of edges) {
    let [a, b] = everts(k); if (runs(a, b)) [a, b] = [b, a];
    f.push([a, b, at(b), at(a)]); set.add(ekey(at(a), at(b)));
  }
  return { mesh: { v, f, e: m.e.filter(([a, b]) => !edges.has(ekey(a, b))) }, sel: { mode: 'e', set } };
}
export function extrudeVerts(m, verts, offset, clip) {
  const v = m.v.slice(), e = m.e.slice(), set = new Set();
  for (const i of verts) { const n = v.push(hold(add(m.v[i], offset), m.v[i], clip)) - 1; e.push([i, n]); set.add(n); }
  return { mesh: { v, f: m.f, e }, sel: { mode: 'v', set } };
}
export function insetFaces(m, faces, width, { individual = false, depth = 0, mirror = false } = {}) {
  if (individual) {
    return apart(m, faces, mirror, (P, n) => P.map((p, i) => { const l = P.length, a = norm(cross(n, sub(p, P[(i + l - 1) % l]))), b = norm(cross(n, sub(P[(i + 1) % l], p))); return mad(mad(p, add(a, b), width / Math.max(.15, 1 + dot(a, b))), n, depth); }));
  }
  const s = splitRegion(m, faces, mirror), into = new Map();
  for (const [a, b, fi] of s.border) {
    const side = norm(cross(faceNormal(m, m.f[fi]), sub(m.v[b], m.v[a])));
    for (const i of [a, b]) { const l = into.get(i) || []; l.push(side); into.set(i, l); }
  }
  const avg = norm([...faces].reduce((a, fi) => add(a, faceNormal(m, m.f[fi])), [0, 0, 0]));
  const region = new Set(); for (const fi of faces) for (const i of m.f[fi]) region.add(i);
  for (const i of region) {
    let p = m.v[i]; const l = into.get(i);
    if (l) { const a = l[0], b = l[1] || l[0]; p = mad(p, add(a, b), width / Math.max(.15, 1 + dot(a, b))); }
    s.v[s.at(i)] = mad(p, avg, depth);
  }
  return { mesh: { v: s.v, f: s.f, e: s.e }, sel: { mode: 'f', set: new Set(faces) } };
}

/* ---------- bevel ---------- */
// Every unselected edge that meets a bevelled one gets one point slid along it;
// every corner between two bevelled edges gets one point inset into its face.
// Faces, edge strips and corner caps are then built from those shared points.
export function bevelEdges(m, edges, width, segments = 1) {
  const em = edgeMap(m), hot = new Set([...edges].filter(k => em.get(k)?.length === 2));
  if (!hot.size || width <= 0) return { mesh: m, sel: { mode: 'e', set: new Set(edges) } };
  const hv = new Set(); for (const k of hot) everts(k).forEach(i => hv.add(i));
  let max = Infinity;
  for (const a of hv) for (const b of em.near.of(a)) max = Math.min(max, len(sub(m.v[a], m.v[b])) * (hv.has(b) ? .495 : .98));
  const w = Math.min(width, max), v = m.v.slice(), slid = new Map(), corner = new Map();
  const slide = (i, j) => { const k = i + '_' + j; if (!slid.has(k)) slid.set(k, v.push(mad(m.v[i], norm(sub(m.v[j], m.v[i])), w)) - 1); return slid.get(k); };
  const inset = (fi, i, p, n) => {
    const k = fi + '_' + i;
    if (!corner.has(k)) {
      const a = norm(sub(m.v[p], m.v[i])), b = norm(sub(m.v[n], m.v[i])), s = Math.max(.2, len(cross(a, b)));
      corner.set(k, v.push(mad(m.v[i], add(a, b), w / s)) - 1);
    }
    return corner.get(k);
  };
  const ends = new Map(), caps = new Map(); // ends: "face_vert_other" -> point beside that edge
  const cap = (i, a, b) => { if (a === b) return; const l = caps.get(i) || []; l.push([a, b]); caps.set(i, l); };
  const f = m.f.map((p, fi) => {
    let any = false; for (const i of p) if (hv.has(i)) { any = true; break; } if (!any) return p; const o = [];
    p.forEach((i, x) => {
      if (!hv.has(i)) return o.push(i);
      const prev = p[(x + p.length - 1) % p.length], next = p[(x + 1) % p.length];
      const hp = hot.has(ekey(prev, i)), hn = hot.has(ekey(i, next));
      if (hp && hn) { const c = inset(fi, i, prev, next); ends.set(fi + '_' + i + '_' + prev, c); ends.set(fi + '_' + i + '_' + next, c); o.push(c); }
      else if (hp) { const c = slide(i, next); ends.set(fi + '_' + i + '_' + prev, c); o.push(c); }
      else if (hn) { const c = slide(i, prev); ends.set(fi + '_' + i + '_' + next, c); o.push(c); }
      else { const a = slide(i, prev), b = slide(i, next); o.push(a); if (a !== b) o.push(b); cap(i, b, a); }
    });
    return uniq(o);
  });
  const made = new Set();
  // Points across the bevel at one end of an edge, following a round profile.
  const profile = (i, j, a, b) => {
    if (segments < 2 || a === b) return [a, b];
    const d = norm(sub(m.v[j], m.v[i])), C = mad(m.v[i], d, dot(sub(mix(v[a], v[b], .5), m.v[i]), d));
    const pa = sub(v[a], C), pb = sub(v[b], C), c = Math.max(-1, Math.min(1, dot(norm(pa), norm(pb)))), W = Math.sin(Math.acos(c) / 2);
    const o = [a];
    for (let s = 1; s < segments; s++) {
      const t = s / segments, x = (1 - t) ** 2, y = 2 * t * (1 - t) * W, z = t * t, q = x + y + z;
      o.push(v.push(mul(add(add(mul(v[a], x), mul(C, y)), mul(v[b], z)), 1 / q)) - 1);
    }
    o.push(b); return o;
  };
  for (const k of hot) {
    let [a, b] = everts(k); const fs = em.get(k);
    const f1 = fs.find(fi => { const p = m.f[fi], x = p.indexOf(a); return p[(x + 1) % p.length] === b; });
    if (f1 === undefined) continue;
    const f2 = fs[0] === f1 ? fs[1] : fs[0];
    const A = profile(a, b, ends.get(f1 + '_' + a + '_' + b), ends.get(f2 + '_' + a + '_' + b));
    const B = profile(b, a, ends.get(f1 + '_' + b + '_' + a), ends.get(f2 + '_' + b + '_' + a));
    const n = Math.max(A.length, B.length), at = (l, s) => l[Math.min(s, l.length - 1)];
    for (let s = 0; s + 1 < n; s++) {
      const q = uniq([at(B, s), at(A, s), at(A, s + 1), at(B, s + 1)]);
      if (q.length > 2) { made.add(f.length); f.push(q); }
      cap(a, at(A, s + 1), at(A, s)); cap(b, at(B, s), at(B, s + 1));
    }
  }
  for (const segs of caps.values()) {
    const next = new Map(segs); let start = segs[0][0], loop = [start], c = next.get(start);
    while (c !== undefined && c !== start && loop.length <= segs.length) { loop.push(c); c = next.get(c); }
    if (c === start && loop.length > 2) { made.add(f.length); f.push(loop); }
  }
  const good = f.map((p, i) => [p, i]).filter(([p]) => p.length > 2);
  const c = compact({ v, f: good.map(g => g[0]), e: m.e });
  const set = new Set(); good.forEach(([, i], n) => { if (made.has(i)) set.add(n); });
  return { mesh: c.mesh, sel: { mode: 'f', set }, width: w };
}

/* ---------- loops ---------- */
// The ring of edges crossed by a loop cut: [[a,b]...] with a's all on one side.
export function edgeRing(m, k) {
  const em = edgeMap(m), [a0, b0] = everts(k), faces = new Set();
  const walk = (a, b, fi) => {
    const out = [];
    while (fi !== undefined && m.f[fi].length === 4 && !faces.has(fi)) {
      faces.add(fi);
      const p = m.f[fi], x = p.indexOf(a), fwd = p[(x + 1) % 4] === b;
      const na = p[(x + (fwd ? 3 : 1)) % 4], nb = p[(x + 2) % 4];
      if (ekey(na, nb) === k) return { out, closed: true };
      out.push([na, nb]); [a, b] = [na, nb];
      const cur = fi; fi = em.get(ekey(a, b)).find(g => g !== cur);
    }
    return { out, closed: false };
  };
  const [f1, f2] = em.get(k) || [];
  const r1 = walk(a0, b0, f1); if (r1.closed) return { ring: [[a0, b0], ...r1.out], closed: true, faces };
  const r2 = walk(a0, b0, f2);
  return { ring: [...r2.out.reverse(), [a0, b0], ...r1.out], closed: false, faces };
}
export function loopCut(m, k, cuts = 1, slide = 0) {
  const { ring, faces } = edgeRing(m, k), v = m.v.slice(), pts = new Map(), mixOf = new Map(), at = i => mixOf.get(i);
  for (const [a, b] of ring) {
    const l = []; for (let c = 1; c <= cuts; c++) { const t = Math.min(.999, Math.max(.001, c / (cuts + 1) + slide / (cuts + 1))), i = v.push(mix(m.v[a], m.v[b], t)) - 1; mixOf.set(i, [[a, 1 - t], [b, t]]); l.push(i); }
    pts.set(a + '_' + b, l); pts.set(b + '_' + a, l.slice().reverse());
  }
  const f = [], set = new Set(), hot = new Uint8Array(m.v.length); for (const [a, b] of ring) hot[a] = hot[b] = 1;
  m.f.forEach((p, fi) => {
    let any = false; for (const i of p) if (hot[i]) { any = true; break; } if (!any) { f.push(p); return; }
    if (faces.has(fi)) {
      const x = [0, 1].find(i => pts.has(p[i] + '_' + p[(i + 1) % 4]) && pts.has(p[(i + 2) % 4] + '_' + p[(i + 3) % 4]));
      if (x !== undefined) {
        const [a, b, c, d] = [0, 1, 2, 3].map(i => p[(x + i) % 4]);
        const ab = [a, ...pts.get(a + '_' + b), b], dc = [d, ...pts.get(d + '_' + c), c];
        for (let i = 0; i + 1 < ab.length; i++) f.push(within([ab[i], ab[i + 1], dc[i + 1], dc[i]], p, at));
        for (let i = 1; i + 1 < ab.length; i++) set.add(ekey(ab[i], dc[i]));
        return;
      }
    }
    const o = []; p.forEach((a, i) => { o.push(a); const l = pts.get(a + '_' + p[(i + 1) % p.length]); if (l) o.push(...l); });
    f.push(within(o, p, at));
  });
  const e = []; for (const [a, b] of m.e) { const l = pts.get(a + '_' + b); if (l) [a, ...l, b].forEach((x, i, r) => i && e.push([r[i - 1], x])); else e.push([a, b]); }
  return { mesh: { v, f, e }, sel: { mode: 'e', set } };
}
// Edge loop through quads (Alt-click in Blender). Border edges follow the border.
export function edgeLoop(m, k) {
  const em = edgeMap(m), at = { get: i => Array.from(em.near.of(i), j => ekey(i, j)) };
  const out = new Set([k]), rim = em.get(k).length === 1;
  for (let dir = 0; dir < 2; dir++) {
    let cur = k, i = everts(k)[dir];
    for (;;) {
      const near = at.get(i); let next;
      if (rim) next = near.find(q => q !== cur && em.get(q).length === 1);
      else if (near.length === 4 && near.every(q => em.get(q).length === 2)) next = near.find(q => q !== cur && !em.get(q).some(fi => em.get(cur).includes(fi)));
      if (next === undefined || out.has(next)) break;
      out.add(next); const [a, b] = everts(next); i = a === i ? b : a; cur = next;
    }
  }
  return out;
}
export function linkedVerts(m, start) { const near = edgeMap(m).near, seen = new Set(start), q = [...start]; while (q.length) for (const n of near.of(q.pop())) if (!seen.has(n)) { seen.add(n); q.push(n); } return seen; }

export function concat(a, b) {
  const n = a.v.length, up = l => l.map(p => like(p.map(i => i + n), p));
  return { v: [...a.v, ...b.v], f: [...a.f, ...up(b.f)], e: [...a.e, ...up(b.e)] };
}

/* ---------- topology edits ---------- */
export function deleteElems(m, sel, what) {
  const em = edgeMap(m); let f, e = m.e, keep;
  if (what === 'v' || what === 'e') {
    // Edges that outlive their face stay behind as loose edges, as in Blender.
    const s = what === 'v' ? selVerts(m, sel) : selEdges(m, sel), hit = what === 'v' ? k => everts(k).some(i => s.has(i)) : k => s.has(k), gone = new Set(), left = new Set(); f = m.f.filter((p, fi) => { const x = what === 'v' ? p.some(i => s.has(i)) : p.some((a, i) => s.has(ekey(a, p[(i + 1) % p.length]))); if (x) gone.add(fi); return !x; });
    for (const fi of gone) m.f[fi].forEach((a, i, p) => { const k = ekey(a, p[(i + 1) % p.length]); if (!hit(k) && em.get(k).every(g => gone.has(g))) left.add(k); }); e = [...m.e.filter(([a, b]) => !hit(ekey(a, b)) && !left.has(ekey(a, b))), ...[...left].map(everts)];
    if (what === 'v') keep = i => !s.has(i); else { const iso = isolated(m); keep = i => iso.has(i); }
  } else { const s = selFaces(m, sel), iso = isolated(m); f = m.f.filter((_, i) => !s.has(i)); keep = i => iso.has(i); }
  return { mesh: compact({ v: m.v, f, e }, keep).mesh, sel: { mode: sel.mode, set: new Set() } };
}
function joinFaces(m, groups) {
  const gone = new Set(), born = [];
  for (const g of groups) {
    if (g.size < 2) continue;
    const dir = new Set(); for (const fi of g) m.f[fi].forEach((a, i, p) => dir.add(a + '_' + p[(i + 1) % p.length]));
    const next = new Map(); let ok = true;
    for (const k of dir) { const [a, b] = k.split('_').map(Number); if (dir.has(b + '_' + a)) continue; if (next.has(a)) ok = false; next.set(a, b); }
    if (!ok || !next.size) continue;
    const s = next.keys().next().value, loop = [s]; let c = next.get(s);
    while (c !== s && c !== undefined && loop.length <= next.size) { loop.push(c); c = next.get(c); }
    if (loop.length !== next.size || loop.length < 3) continue;
    for (const fi of g) gone.add(fi); born.push(loop);
  }
  return { v: m.v, f: [...m.f.filter((_, i) => !gone.has(i)), ...born], e: m.e, born: born.length };
}
export function dissolve(m, sel) {
  const em = edgeMap(m); let groups = [], tidy = new Set();
  if (sel.mode === 'v') {
    const seen = new Set();
    for (const i of sel.set) {
      const g = new Set(), nb = em.near.of(i); for (const j of nb) for (const fi of em.get(ekey(i, j))) if (!seen.has(fi)) g.add(fi);
      if (g.size === 2 && nb.length === 2) { tidy.add(i); continue; }
      for (const fi of g) seen.add(fi); groups.push(g);
    }
  } else {
    const edges = sel.mode === 'e' ? sel.set : new Set([...selEdges(m, sel)].filter(k => { const fs = em.get(k); return fs.length === 2 && fs.every(fi => sel.set.has(fi)); }));
    const root = new Map(), find = x => { while (root.has(x)) x = root.get(x); return x; };
    for (const k of edges) { const fs = em.get(k) || []; if (fs.length === 2) { const a = find(fs[0]), b = find(fs[1]); if (a !== b) root.set(a, b); } if (sel.mode === 'e') everts(k).forEach(i => tidy.add(i)); }
    const by = new Map(); new Set([...edges].flatMap(k => em.get(k) || [])).forEach(fi => { const r = find(fi); (by.get(r) || by.set(r, new Set()).get(r)).add(fi); });
    groups = [...by.values()];
  }
  let o = joinFaces(m, groups);
  // Points left in the middle of a straight run have no job any more.
  const nb = edgeMap(o).near, iso = isolated(m), drop = i => tidy.has(i) && nb.of(i).length === 2;
  const f = o.f.map(p => { if (tidy.size && p.some(drop)) { const q = p.filter(i => !drop(i)); if (q.length > 2) return q; } return p; });
  const n = f.length; const c = compact({ v: o.v, f, e: o.e }, i => iso.has(i));
  return { mesh: c.mesh, sel: { mode: sel.mode, set: sel.mode === 'f' ? new Set(range(o.born).map(i => n - 1 - i)) : new Set() } };
}
export function mergeVerts(m, sel) {
  const s = [...selVerts(m, sel)]; if (s.length < 2) return { mesh: m, sel };
  const v = m.v.slice(); v[s[0]] = mean(s.map(i => m.v[i]));
  const set = new Set(s), r = remap({ ...m, v }, i => set.has(i) ? s[0] : i);
  const c = compact(r, i => i === s[0]);
  return { mesh: c.mesh, sel: { mode: sel.mode, set: sel.mode === 'v' ? new Set([c.map.get(s[0])]) : new Set() } };
}
const cellKey = (x, y, z) => Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
export function mergeByDistance(m, dist = 1e-3) {
  const cell = new Map(), to = new Int32Array(m.v.length); let merged = 0;
  m.v.forEach((p, i) => {
    const x = Math.floor(p[0] / dist), y = Math.floor(p[1] / dist), z = Math.floor(p[2] / dist); to[i] = i;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { if (to[i] !== i) continue; const l = cell.get(cellKey(x + a, y + b, z + c)); if (l) for (const j of l) if (len(sub(p, m.v[j])) <= dist) { to[i] = j; merged++; break; } }
    if (to[i] === i) { const k = cellKey(x, y, z), l = cell.get(k); if (l) l.push(i); else cell.set(k, [i]); }
  });
  return { mesh: compact(remap(m, i => to[i])).mesh, merged };
}
// Weld vertices that share a position. Fast path for imported triangle soup.
export function weld(m, tol = 1e-5) {
  const n = m.v.length, cell = new Map(), to = new Int32Array(n), next = new Int32Array(n).fill(-1), q = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) { const p = m.v[i], x = Math.round(p[0] / tol), y = Math.round(p[1] / tol), z = Math.round(p[2] / tol), k = cellKey(x, y, z), head = cell.get(k); q[i * 3] = x; q[i * 3 + 1] = y; q[i * 3 + 2] = z; let j = head ?? -1; while (j >= 0 && (q[j * 3] !== x || q[j * 3 + 1] !== y || q[j * 3 + 2] !== z)) j = next[j]; if (j >= 0) to[i] = j; else { to[i] = i; next[i] = head ?? -1; cell.set(k, i); } }
  return compact(remap(m, i => to[i])).mesh;
}
// Join triangle pairs that make good quads, best pairs first.
export function trisToQuads(m, maxAngle = 40) {
  const N = m.f.map(f => faceNormal(m, f)), lim = Math.cos(maxAngle * Math.PI / 180), cand = [];
  for (const [k, fs] of edgeMap(m)) {
    if (fs.length !== 2 || m.f[fs[0]].length !== 3 || m.f[fs[1]].length !== 3) continue; const n = dot(N[fs[0]], N[fs[1]]); if (n < lim) continue;
    const [a, b] = everts(k), p = m.f[fs[0]], x = p.indexOf(a), fwd = p[(x + 1) % 3] === b, c = p.find(i => i !== a && i !== b), d = m.f[fs[1]].find(i => i !== a && i !== b); if (c === d || (p.mt || 0) !== (m.f[fs[1]].mt || 0)) continue; if (p.uv) { const g = m.f[fs[1]]; if (!g.uv || [a, b].some(i => { const x = p.indexOf(i) * 2, y = g.indexOf(i) * 2; return Math.abs(p.uv[x] - g.uv[y]) + Math.abs(p.uv[x + 1] - g.uv[y + 1]) > 1e-5; })) continue; }
    const q = fwd ? [a, d, b, c] : [b, d, a, c], nn = norm(add(N[fs[0]], N[fs[1]])); let worst = 0, ok = true;
    for (let i = 0; i < 4; i++) { const u = norm(sub(m.v[q[i]], m.v[q[(i + 3) % 4]])), w = norm(sub(m.v[q[(i + 1) % 4]], m.v[q[i]])); if (dot(cross(u, w), nn) < .02) ok = false; worst = Math.max(worst, Math.abs(dot(u, w))); }
    if (ok) cand.push([worst + (1 - n) * 2, fs[0], fs[1], q]);
  }
  cand.sort((a, b) => a[0] - b[0]); const gone = new Set(), born = []; for (const [, a, b, q] of cand) if (!gone.has(a) && !gone.has(b)) { gone.add(a); gone.add(b); if (m.f[a].uv) q.uv = q.flatMap(i => { const s = m.f[a].includes(i) ? m.f[a] : m.f[b], j = s.indexOf(i) * 2; return [s.uv[j], s.uv[j + 1]]; }); if (m.f[a].sm || m.f[b].sm) q.sm = q.map((i, k) => { const n = q[(k + 1) % 4], s = m.f[a].includes(i) && m.f[a].includes(n) ? m.f[a] : m.f[b]; return s.sm?.[s.indexOf(i)] || 0; }); tinted(q, m.f[a]); born.push(q); }
  return { v: m.v, f: [...m.f.filter((_, i) => !gone.has(i)), ...born], e: m.e };
}
export function subdivide(m, sel) {
  const edges = selEdges(m, sel), faces = selFaces(m, sel), v = m.v.slice(), mid = new Map(), mixOf = new Map();
  for (const k of edges) { const [a, b] = everts(k); const i = v.push(mix(m.v[a], m.v[b], .5)) - 1; mid.set(k, i); mixOf.set(i, [[a, .5], [b, .5]]); }
  const at = i => mixOf.get(i), f = [], keep = selVerts(m, sel);
  m.f.forEach((p, fi) => {
    const m2 = p.map((a, i) => mid.get(ekey(a, p[(i + 1) % p.length])));
    if (faces.has(fi)) {
      const c = v.push(faceCenter(m, p)) - 1; keep.add(c); mixOf.set(c, p.map(i => [i, 1 / p.length]));
      p.forEach((a, i) => f.push(within([a, m2[i], c, m2[(i + p.length - 1) % p.length]], p, at)));
    } else f.push(m2.every(x => x === undefined) ? p : within(p.flatMap((a, i) => m2[i] === undefined ? [a] : [a, m2[i]]), p, at));
  });
  const e = m.e.flatMap(([a, b]) => { const x = mid.get(ekey(a, b)); return x === undefined ? [[a, b]] : [[a, x], [x, b]]; });
  for (const x of mid.values()) keep.add(x);
  const mesh = { v, f, e };
  return { mesh, sel: fromVerts(mesh, keep, sel.mode) };
}
export function fill(m, sel) {
  const s = [...selVerts(m, sel)]; if (s.length < 2) return null;
  const em = edgeMap(m);
  if (s.length === 2) { const k = ekey(s[0], s[1]); return em.has(k) ? null : { mesh: { ...m, e: [...m.e, s] }, sel }; }
  // Follow open edges when they close a loop, otherwise go round the centre by angle.
  const set = new Set(s), near = new Map();
  for (const [k, fs] of em) { const [a, b] = everts(k); if (set.has(a) && fs.length < 2 && set.has(b)) { (near.get(a) || near.set(a, []).get(a)).push(b); (near.get(b) || near.set(b, []).get(b)).push(a); } }
  let loop = [s[0]];
  if (s.every(i => near.get(i)?.length === 2)) { let p = -1, c = s[0]; for (;;) { const n = near.get(c).find(x => x !== p); p = c; c = n; if (c === s[0] || loop.length > s.length) break; loop.push(c); } }
  if (loop.length !== s.length) {
    const c = mean(s.map(i => m.v[i])), r = s.map(i => sub(m.v[i], c)); let n = [0, 0, 0];
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const x = cross(r[i], r[j]); if (len(x) > len(n)) n = x; }
    n = norm(n); if (!len(n)) return null;
    const u = norm(r.reduce((a, b) => len(b) > len(a) ? b : a)), w = cross(n, u);
    loop = s.map((i, x) => [Math.atan2(dot(r[x], w), dot(r[x], u)), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  }
  if (em.near.of(loop[0]).length && Array.from(em.near.of(loop[0])).some(j => em.get(ekey(loop[0], j)).some(fi => m.f[fi].length === loop.length && m.f[fi].every(i => set.has(i))))) return null; const runs = runsOf(m);
  const clash = loop.filter((a, i) => runs(a, loop[(i + 1) % loop.length])).length, okay = loop.filter((a, i) => runs(loop[(i + 1) % loop.length], a)).length;
  if (clash > okay) loop.reverse();
  const inNew = new Set(loop.map((a, i) => ekey(a, loop[(i + 1) % loop.length])));
  const mesh = { v: m.v, f: [...m.f, loop], e: m.e.filter(([a, b]) => !inNew.has(ekey(a, b))) };
  return { mesh, sel: sel.mode === 'f' ? { mode: 'f', set: new Set([m.f.length]) } : sel };
}
export function duplicate(m, sel) {
  const vs = selVerts(m, sel), fs = selFaces(m, sel), v = m.v.slice(), to = new Map();
  for (const i of vs) to.set(i, v.push(m.v[i]) - 1);
  const f = m.f.slice(), nf = new Set(); for (const fi of fs) { nf.add(f.length); f.push(like(m.f[fi].map(i => to.get(i)), m.f[fi])); }
  const covered = new Set(); for (const fi of fs) m.f[fi].forEach((a, i, p) => covered.add(ekey(a, p[(i + 1) % p.length])));
  const e = m.e.slice(); for (const k of selEdges(m, sel)) if (!covered.has(k)) { const [a, b] = everts(k); e.push([to.get(a), to.get(b)]); }
  const mesh = { v, f, e };
  return { mesh, sel: sel.mode === 'f' ? { mode: 'f', set: nf } : fromVerts(mesh, new Set(to.values()), sel.mode) };
}
export function flipFaces(m, sel) {
  const s = selFaces(m, sel); return { mesh: { ...m, f: m.f.map((p, i) => s.has(i) ? flipped(p) : p) }, sel };
}
// Make every connected shell wind consistently, facing out.
export function recalcNormals(m) {
  const f = m.f.map(p => like(p.slice(), p)), rev = p => turned(p, { ...p, length: p.length, uv: p.uv, sm: p.sm, mt: p.mt, hd: p.hd }).reverse(), em = edgeMap(m), seen = new Set();
  for (let s = 0; s < f.length; s++) {
    if (seen.has(s)) continue; const q = [s], shell = [s]; seen.add(s);
    while (q.length) {
      const fi = q.pop(), p = f[fi];
      p.forEach((a, i) => { const b = p[(i + 1) % p.length]; for (const g of em.get(ekey(a, b))) if (!seen.has(g)) { seen.add(g); shell.push(g); q.push(g); const r = f[g], x = r.indexOf(a); if (r[(x + 1) % r.length] === b) rev(r); } });
    }
    let vol = 0; const c = mean(shell.flatMap(fi => f[fi].map(i => m.v[i])));
    for (const fi of shell) for (const [a, b, d] of triangulate(m, f[fi])) vol += dot(sub(m.v[a], c), cross(sub(m.v[b], c), sub(m.v[d], c)));
    if (vol < 0) for (const fi of shell) rev(f[fi]);
  }
  return { ...m, f };
}

// Knife: cut the faces in `able` along the plane dot(n, p) = d, only where within(p) holds.
export function slice(m, n, d, able, inside = () => true) {
  const s = m.v.map(p => { const x = dot(n, p) - d; return Math.abs(x) < 1e-6 ? 0 : x; }), v = m.v.slice(), pt = new Map(), splits = new Map(), mixOf = new Map();
  const cross_ = (a, b) => { const k = ekey(a, b); if (!pt.has(k)) { const t = s[a] / (s[a] - s[b]), p = mix(m.v[a], m.v[b], t); pt.set(k, inside(p) ? { p, id: -1, w: [[a, 1 - t], [b, t]] } : null); } return pt.get(k); };
  for (const fi of able) {
    const f = m.f[fi], hit = [];
    f.forEach((a, i) => { const b = f[(i + 1) % f.length]; if (!s[a] && inside(m.v[a])) hit.push({ at: i, vert: a }); if (s[a] * s[b] < 0) { const c = cross_(a, b); if (c) hit.push({ at: i + .5, edge: ekey(a, b) }); } });
    if (hit.length !== 2) continue; const [x, y] = hit, gap = y.at - x.at; if (x.vert !== undefined && y.vert !== undefined && (gap === 1 || gap === f.length - 1)) continue; splits.set(fi, hit);
  }
  for (const h of splits.values()) for (const q of h) if (q.edge !== undefined) { const c = pt.get(q.edge); if (c.id < 0) { c.id = v.push(c.p) - 1; mixOf.set(c.id, c.w); } }
  const set = new Set(), born = [], at = i => mixOf.get(i), f = m.f.map((p, fi) => {
    const o = []; p.forEach((a, i) => { o.push(a); const c = pt.get(ekey(a, p[(i + 1) % p.length])); if (c && c.id >= 0) o.push(c.id); }); const h = splits.get(fi); if (!h) return o.length === p.length ? p : within(o, p, at);
    const [a, b] = h.map(q => q.vert ?? pt.get(q.edge).id), i = o.indexOf(a), j = o.indexOf(b), lo = Math.min(i, j), hi = Math.max(i, j); set.add(ekey(a, b)); born.push(within([...o.slice(hi), ...o.slice(0, lo + 1)], p, at)); return within(o.slice(lo, hi + 1), p, at);
  });
  const e = m.e.flatMap(([a, b]) => { const c = pt.get(ekey(a, b)); return c && c.id >= 0 ? [[a, c.id], [c.id, b]] : [[a, b]]; });
  return { mesh: { v, f: [...f, ...born], e }, sel: { mode: 'e', set }, cuts: splits.size };
}
// Bridge two edge loops, or two faces (or patches) that then open up into a tunnel.
export function bridge(m, sel) {
  const fs = selFaces(m, sel); let edges = selEdges(m, sel), base = m;
  if (sel.mode !== 'e' && fs.size) { const n = new Map(); for (const fi of fs) m.f[fi].forEach((a, i, p) => { const k = ekey(a, p[(i + 1) % p.length]); n.set(k, (n.get(k) || 0) + 1); }); edges = new Set([...n].filter(x => x[1] === 1).map(x => x[0])); base = { ...m, f: m.f.filter((_, i) => !fs.has(i)) }; }
  const near = new Map(); for (const k of edges) { const [a, b] = everts(k); (near.get(a) || near.set(a, []).get(a)).push(b); (near.get(b) || near.set(b, []).get(b)).push(a); }
  if ([...near.values()].some(l => l.length > 2)) return null; const left = new Set(near.keys()), loops = [];
  while (left.size) { const s = [...left].find(i => near.get(i).length === 1) ?? left.values().next().value, l = [s]; left.delete(s); for (let c = s; ;) { c = near.get(c).find(i => left.has(i)); if (c === undefined) break; l.push(c); left.delete(c); } loops.push({ l, closed: near.get(s).length === 2 }); }
  if (loops.length !== 2 || loops[0].closed !== loops[1].closed) return null; const closed = loops[0].closed; let [A, B] = loops.map(x => x.l); if (A.length < B.length) [A, B] = [B, A];
  const na = A.length, nb = B.length, cost = q => { let c = 0; for (let i = 0; i < na; i++) c += len(sub(m.v[A[i]], m.v[q[Math.min(nb - 1, Math.floor(i / na * nb))]])); return c; }; let best = null, bc = Infinity;
  for (const q of [B, B.slice().reverse()]) for (let s = 0; s < (closed ? nb : 1); s++) { const t = [...q.slice(s), ...q.slice(0, s)], c = cost(t); if (c < bc - 1e-9) { bc = c; best = t; } }
  B = best; const ea = closed ? na : na - 1, eb = closed ? nb : nb - 1, add_ = []; let i = 0, j = 0; const a = x => A[x % na], b = x => B[x % nb];
  while (i < ea || j < eb) { const x = (i + 1) / ea, y = (j + 1) / eb; if (Math.abs(x - y) < 1e-9) { add_.push([a(i), a(i + 1), b(j + 1), b(j)]); i++; j++; } else if (x < y) { add_.push([a(i), a(i + 1), b(j)]); i++; } else { add_.push([a(i), b(j + 1), b(j)]); j++; } }
  const dirs = new Set(); for (const p of base.f) p.forEach((q, k) => dirs.add(q + '_' + p[(k + 1) % p.length])); let clash = 0; for (const p of add_) p.forEach((q, k) => { const w = p[(k + 1) % p.length]; if (dirs.has(q + '_' + w)) clash++; if (dirs.has(w + '_' + q)) clash--; });
  const born = clash > 0 ? add_.map(p => p.slice().reverse()) : add_, used = new Set(born.flatMap(p => p.map((q, k) => ekey(q, p[(k + 1) % p.length])))), n0 = base.f.length, c = compact({ v: m.v, f: [...base.f, ...born], e: m.e.filter(([x, y]) => !used.has(ekey(x, y))) });
  return { mesh: c.mesh, sel: { mode: 'f', set: new Set(born.map((_, k) => n0 + k)) } };
}
export function vertNormals(m) { const n = new Float64Array(m.v.length * 3); for (const f of m.f) { const q = faceNormal(m, f); for (const i of f) { n[i * 3] += q[0]; n[i * 3 + 1] += q[1]; n[i * 3 + 2] += q[2]; } } return m.v.map((_, i) => norm([n[i * 3], n[i * 3 + 1], n[i * 3 + 2]])); }
export function fatten(m, verts, amount, clip) { const n = vertNormals(m), v = m.v.slice(); for (const i of verts) v[i] = hold(mad(m.v[i], n[i], amount), m.v[i], clip); return { ...m, v }; }
export function smoothVerts(m, verts, factor, times, clip) {
  const { at, to } = edgeMap(m).near; let v = m.v; const mid = i => { let x = 0, y = 0, z = 0; for (let k = at[i]; k < at[i + 1]; k++) { const p = v[to[k]]; x += p[0]; y += p[1]; z += p[2]; } const c = at[i + 1] - at[i]; return [x / c, y / c, z / c]; };
  for (let t = 0; t < times; t++) { const w = v.slice(); for (const i of verts) if (at[i + 1] > at[i]) w[i] = hold(mix(v[i], mid(i), factor), m.v[i], clip); v = w; }
  return { ...m, v };
}
export function growSel(m, sel, more) {
  const s = selVerts(m, sel);
  if (sel.mode === 'f') return { mode: 'f', set: more ? new Set(range(m.f.length).filter(i => m.f[i].some(x => s.has(x)))) : (() => { const rim = new Uint8Array(m.v.length); m.f.forEach((f, i) => { if (!sel.set.has(i)) for (const x of f) rim[x] = 1; }); return new Set([...sel.set].filter(fi => !m.f[fi].some(x => rim[x]))); })() };
  const o = new Set(s); for (const k of edgeMap(m).keys()) { const [a, b] = everts(k); if (more) { if (s.has(a)) o.add(b); if (s.has(b)) o.add(a); } else { if (!s.has(a)) o.delete(b); if (!s.has(b)) o.delete(a); } } return fromVerts(m, o, sel.mode);
}
// Split the selected faces off into a mesh of their own.
export function separate(m, sel) {
  const fs = selFaces(m, sel); if (!fs.size || fs.size === m.f.length) return null;
  return { part: compact({ v: m.v, f: m.f.filter((_, i) => fs.has(i)), e: [] }).mesh, rest: compact({ ...m, f: m.f.filter((_, i) => !fs.has(i)) }).mesh };
}

/* ---------- modifiers ---------- */
// offset -1 grows the shell inwards, 1 outwards. Corners move further so walls keep their thickness.
export function solidify(m, t, offset = -1) {
  const N = vertNormals(m), n = m.v.length, thick = new Array(n).fill(0), cnt = new Array(n).fill(0), dir = new Set(); for (const f of m.f) { const q = faceNormal(m, f); f.forEach((a, i) => { dir.add(a + '_' + f[(i + 1) % f.length]); thick[a] += dot(q, N[a]); cnt[a]++; }); }
  const k = i => t / Math.max(.3, cnt[i] ? thick[i] / cnt[i] : 1), out = (offset + 1) / 2;
  const f = [...m.f, ...m.f.map(p => flipped(like(p.map(i => i + n), p)))]; for (const d of dir) { const [a, b] = d.split('_').map(Number); if (!dir.has(b + '_' + a)) f.push([b, a, a + n, b + n]); }
  const o = compact({ v: [...m.v.map((p, i) => mad(p, N[i], k(i) * out)), ...m.v.map((p, i) => mad(p, N[i], k(i) * (out - 1)))], f, e: m.e }).mesh; return t < 0 ? { ...o, f: o.f.map(flipped) } : o;
}
export function arrayMesh(m, n, d) { let o = m; for (let i = 1; i < n; i++) o = concat(o, { ...m, v: m.v.map(p => mad(p, d, i)) }); return o; }
// Cut at 0 on one axis and keep the positive half, ready for mirroring.
export function bisect(m, ax = 0) {
  const v = m.v.map(p => { if (Math.abs(p[ax]) >= 1e-5) return p; const q = p.slice(); q[ax] = 0; return q; }), cut = new Map(), mixOf = new Map();
  const at = (a, b) => { const k = ekey(a, b); if (!cut.has(k)) { const A = v[a], B = v[b], t = A[ax] / (A[ax] - B[ax]), p = mix(A, B, t); p[ax] = 0; const i = v.push(p) - 1; cut.set(k, i); mixOf.set(i, [[a, 1 - t], [b, t]]); } return cut.get(k); };
  const f = [];
  for (const p of m.f) {
    const o = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; if (v[a][ax] >= 0) o.push(a); if (v[a][ax] * v[b][ax] < 0) o.push(at(a, b)); });
    const q = uniq(o); if (q.length > 2 && q.some(i => v[i][ax] > 0)) f.push(within(q, p, i => mixOf.get(i)));
  }
  const e = []; for (const [a, b] of m.e) { const A = v[a][ax], B = v[b][ax]; if (A >= 0 && B >= 0) e.push([a, b]); else if (A * B < 0) e.push([A > 0 ? a : b, at(a, b)]); }
  return compact({ v, f, e }).mesh;
}
// Points closer to the plane than `tol` are shared by both halves. A face that lies
// in the plane would end up as a wall inside, so it is left out.
export function mirror(m, ax = 0, tol = 1e-4) {
  const v = m.v.slice(), to = m.v.map((p, i) => { if (Math.abs(p[ax]) <= tol) { if (p[ax]) { v[i] = p.slice(); v[i][ax] = 0; } return i; } const q = p.slice(); q[ax] = -q[ax]; return v.push(q) - 1; });
  const flat = p => p.every(i => to[i] === i), walls = m.f.some(p => !flat(p)), f = walls ? m.f.filter(p => !flat(p)) : m.f.slice(); for (const p of m.f) if (!p.every(i => to[i] === i)) f.push(flipped(like(p.map(i => to[i]), p)));
  const e = m.e.slice(); for (const [a, b] of m.e) if (to[a] !== a || to[b] !== b) e.push([to[a], to[b]]);
  return { v, f, e };
}
// Edge marks: `sm` holds one number per corner for the edge that starts there. Bit 0 is a
// seam, the rest is the crease in hundredths, so every tool that hands on seams hands on creases.
const SHARP = Float64Array.from({ length: 128 }, (_, c) => c >= 100 ? Infinity : c * c / 1000), childMark = x => { const s = SHARP[x >> 1] - 1; return x & 1 | (s === Infinity ? 100 : s > 0 ? Math.round(Math.sqrt(s * 1000)) : 0) << 1; };
export function creases(m) { const o = new Map(); for (const p of m.f) if (p.sm) p.sm.forEach((x, i) => { if (x > 1) o.set(ekey(p[i], p[(i + 1) % p.length]), (x >> 1) / 100); }); return o; }
export function setCrease(m, edges, to) { // `to` is a number from 0 to 1, or a rule (edge) => number
  const c = new Map(); for (const k of edges) c.set(k, Math.round(Math.max(0, Math.min(1, typeof to === 'function' ? to(k) : to)) * 100)); const em = edgeMap(m), hit = new Set(); for (const k of edges) for (const fi of em.get(k) || []) hit.add(fi); if (!hit.size) return null;
  const f = m.f.slice(); for (const fi of hit) { const p = m.f[fi], q = p.slice(), sm = p.map((a, i) => { const k = ekey(a, p[(i + 1) % p.length]), x = p.sm?.[i] || 0; return c.has(k) ? x & 1 | c.get(k) << 1 : x; }); if (p.uv) q.uv = p.uv; if (p.mt) q.mt = p.mt; if (p.hd) q.hd = 1; if (sm.some(Boolean)) q.sm = sm; f[fi] = q; } return { ...m, f };
}
export function catmullClark(m) {
  const em = edgeMap(m), n = m.v.length, F = m.f.length, { at, end, to, f1, f2, more } = em, v = new Array(n), id = new Int32Array(to.length).fill(-1), Q = new Float64Array(n * 3), R = new Float64Array(n * 3), rim = new Float64Array(n * 3), nf = new Uint32Array(n), ne = new Uint32Array(n), nb = new Uint32Array(n);
  const fc = new Array(F); m.f.forEach((p, fi) => { let x = 0, y = 0, z = 0; const l = p.length; for (const i of p) { const a = m.v[i]; x += a[0]; y += a[1]; z += a[2]; } x /= l; y /= l; z /= l; fc[fi] = [x, y, z]; for (const i of p) { Q[i * 3] += x; Q[i * 3 + 1] += y; Q[i * 3 + 2] += z; nf[i]++; } });
  const cr = m.f.some(p => p.sm) ? creases(m) : null, tight = cr?.size ? cr : null, cs = tight && new Map();
  const ep = []; for (let a = 0; a < n; a++) for (let k = at[a]; k < end[a]; k++) {
    if (f1[k] < 0) continue; const b = to[k], A = m.v[a], B = m.v[b], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2], pair = f2[k] >= 0 && !more.has(k); id[k] = n + F + ep.length; let e = M; if (pair) { const p = fc[f1[k]], q = fc[f2[k]]; e = [M[0] / 2 + (p[0] + q[0]) / 4, M[1] / 2 + (p[1] + q[1]) / 4, M[2] / 2 + (p[2] + q[2]) / 4]; } if (tight && pair) { const c = tight.get(ekey(a, b)); if (c) { const s = SHARP[Math.round(c * 100)]; e = mix(e, M, Math.min(1, s)); for (const [i, B_] of [[a, B], [b, A]]) { const w = cs.get(i) || cs.set(i, { n: 0, s: 0, x: [0, 0, 0] }).get(i); w.n++; w.s += Math.min(1, s); w.x = add(w.x, B_); } } } ep.push(e);
    for (const i of [a, b]) { ne[i]++; for (let j = 0; j < 3; j++) { R[i * 3 + j] += M[j]; if (!pair) rim[i * 3 + j] += M[j]; } if (!pair) nb[i]++; }
  }
  for (let i = 0; i < n; i++) { const P = m.v[i], j = i * 3; if (!nf[i] || (nb[i] && nb[i] !== 2)) { v[i] = P; continue; } if (nb[i]) { v[i] = [P[0] * .75 + rim[j] / 8, P[1] * .75 + rim[j + 1] / 8, P[2] * .75 + rim[j + 2] / 8]; continue; } const k = nf[i], e = 2 / ne[i], g = c => (Q[j + c] / k + R[j + c] * e + P[c] * (k - 3)) / k; v[i] = [g(0), g(1), g(2)]; }
  if (cs) for (const [i, w] of cs) { // three or more sharp edges make a corner, two a ridge
    const P = m.v[i], j = i * 3, all = w.n + nb[i]; if (all < 2) continue; let to_ = P; if (all === 2) to_ = [0, 1, 2].map(c => P[c] * .75 + (w.x[c] + (nb[i] ? 2 * rim[j + c] - nb[i] * P[c] : 0)) / 8); v[i] = mix(v[i], to_, Math.min(1, w.s / w.n));
  }
  const slot = (a, b) => { if (a > b) { const x = a; a = b; b = x; } let k = at[a]; while (to[k] !== b) k++; return id[k]; }, f = [];
  m.f.forEach((p, fi) => { const l = p.length, U = p.uv; let prev = slot(p[l - 1], p[0]), cu = 0, cv = 0; if (U) { for (let i = 0; i < l; i++) { cu += U[i * 2] / l; cv += U[i * 2 + 1] / l; } } for (let i = 0; i < l; i++) { const next = slot(p[i], p[(i + 1) % l]); const q = [p[i], next, n + fi, prev]; if (U) { const j = (i + 1) % l, h = (i + l - 1) % l; q.uv = [U[i * 2], U[i * 2 + 1], (U[i * 2] + U[j * 2]) / 2, (U[i * 2 + 1] + U[j * 2 + 1]) / 2, cu, cv, (U[i * 2] + U[h * 2]) / 2, (U[i * 2 + 1] + U[h * 2 + 1]) / 2]; } if (p.sm) { const x = childMark(p.sm[i]), y = childMark(p.sm[(i + l - 1) % l]); if (x || y) q.sm = [x, 0, 0, y]; } if (p.mt) q.mt = p.mt; if (p.hd) q.hd = 1; f.push(q); prev = next; } });
  return { v: v.concat(fc, ep), f, e: m.e };
}

/* ---------- OBJ ---------- */
export function parseOBJ(text) {
  const all = [], tex = [], objs = [], ink = new Map(); let cur = null;
  const start = name => { cur = { name, f: [], e: [] }; objs.push(cur); };
  const id = s => { const i = parseInt(s, 10); return i < 0 ? all.length + i : i - 1; };
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'v') { const p = [+t[1], +t[2], +t[3]]; all.push(p); if (t.length > 6) ink.set(p, [+t[4] * 255, +t[5] * 255, +t[6] * 255]); }
    else if (t[0] === 'vt') tex.push([+t[1], +t[2] || 0]);
    else if (t[0] === 'o' || (t[0] === 'g' && !objs.length)) start(t.slice(1).join(' ') || 'Object');
    else if (t[0] === 'usemtl' && cur) cur.mtl ??= t[1];
    else if (t[0] === 'f') { if (!cur) start('Object'); const p = uniq(t.slice(1).map(id)); if (p.length > 2 && new Set(p).size === p.length) { if (tex.length && p.length === t.length - 1) { const u = t.slice(1).map(s => { const i = parseInt(s.split('/')[1], 10); return tex[i < 0 ? tex.length + i : i - 1]; }); if (u.every(Boolean)) p.uv = u.flat(); } cur.f.push(p); } }
    else if (t[0] === 'l') { if (!cur) start('Object'); const p = t.slice(1).map(id); for (let i = 1; i < p.length; i++) cur.e.push([p[i - 1], p[i]]); }
  }
  const ok = i => all[i] && all[i].every(Number.isFinite);
  return objs.map(o => ({ name: o.name, mtl: o.mtl, mesh: compact({ v: all, f: o.f.filter(p => p.every(ok)), e: o.e.filter(p => p.every(ok)) }).mesh })).filter(o => o.mesh.v.length).map(o => ink.size ? { ...o, tone: o.mesh.v.map(p => ink.get(p)) } : o);
}
// parts: [{ name, mesh }] with vertices already in world space
export function toOBJ(parts, { lib = '', yup = true } = {}) {
  const out = ['# Modler'], n = x => +x.toFixed(6); let base = 1, tb = 1; if (lib) out.push('mtllib ' + lib);
  for (const { name, mesh, mtl, mtls, VC } of parts) {
    out.push('o ' + name.replace(/\s+/g, '_'));
    mesh.v.forEach(([x, y, z], i) => out.push((yup ? `v ${n(x)} ${n(z)} ${n(-y)}` : `v ${n(x)} ${n(y)} ${n(z)}`) + (VC ? ' ' + [0, 1, 2].map(k => +(VC[i * 4 + k] / 255).toFixed(4)).join(' ') : '')));
    const T = new Map(), ids = mesh.f.map(f => f.uv && f.map((_, i) => { const k = n(f.uv[i * 2]) + ' ' + n(f.uv[i * 2 + 1]); let j = T.get(k); if (j === undefined) { T.set(k, j = tb + T.size); out.push('vt ' + k); } return j; })); if (mtl) out.push('usemtl ' + mtl);
    let cur = 0; mesh.f.forEach((f, k) => { if (mtls && (f.mt || 0) !== cur) out.push('usemtl ' + mtls[cur = f.mt || 0]); out.push('f ' + f.map((i, c) => ids[k] ? i + base + '/' + ids[k][c] : i + base).join(' ')); });
    for (const e of mesh.e) out.push('l ' + e.map(i => i + base).join(' '));
    base += mesh.v.length; tb += T.size;
  }
  return out.join('\n') + '\n';
}
