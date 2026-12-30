// Texture coordinates. A face array may carry two extra properties:
//   uv  two numbers per corner, u then v, with v pointing up
//   sm  one flag per edge (corner i to i + 1) that marks a seam
// Everything here returns a new mesh with new face arrays, as in mesh.js.
import * as K from './mesh.js';
import { flatOf, blocksOf } from './fast.js';
const { sub, dot, cross, len, norm, add, mul, everts, ekey, edgeMap } = K;

const known = new WeakMap();
export function hasUV(m) { let h = known.get(m.f); if (h === undefined) known.set(m.f, h = m.f.some(f => f.uv)); return h; }
const keep = (p, uv, sm = p.sm) => { const q = p.slice(); if (uv) q.uv = uv; if (sm && sm.some(Boolean)) q.sm = sm; if (p.mt) q.mt = p.mt; if (p.hd) q.hd = 1; return q; };
export const setUV = (m, map) => ({ ...m, f: m.f.map((p, i) => map.has(i) ? keep(p, map.get(i)) : p) });
export const dropUV = m => ({ ...m, f: m.f.map(p => p.uv ? keep(p, null) : p) });

/* ---------- seams ---------- */
export function seams(m) { const s = new Set(); for (const p of m.f) if (p.sm) p.sm.forEach((x, i) => { if (x & 1) s.add(ekey(p[i], p[(i + 1) % p.length])); }); return s; }
export function markSeams(m, edges, on) {
  const em = edgeMap(m), hit = new Set(); for (const k of edges) for (const fi of em.get(k) || []) hit.add(fi); if (!hit.size) return null;
  return { ...m, f: m.f.map((p, fi) => { if (!hit.has(fi)) return p; const sm = p.map((a, i) => edges.has(ekey(a, p[(i + 1) % p.length])) ? (p.sm?.[i] || 0) & ~1 | +on : p.sm?.[i] || 0); return keep(p, p.uv, sm); }) };
}

/* ---------- charts ---------- */
// Groups faces that hang together over edges for which cut() is false. Corners that
// meet over such an edge share one point of the chart.
function charts(m, faces, cut) {
  const at = new Map(); let n = 0; for (const fi of faces) { at.set(fi, n); n += m.f[fi].length; } const up = new Int32Array(n).map((_, i) => i), find = x => { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; }, root = new Map(), fr = x => { while (root.has(x)) x = root.get(x); return x; };
  const closed = new Set(), rim = new Set();
  for (const [k, fs] of edgeMap(m)) {
    const [a, b] = everts(k), l = fs.filter(i => at.has(i)); if (l.length !== 2 || cut(k, l[0], l[1])) { for (const i of l) rim.add(i); continue; }
    const [f, g] = l, F = m.f[f], G = m.f[g]; for (const v of [a, b]) up[find(at.get(f) + F.indexOf(v))] = find(at.get(g) + G.indexOf(v)); const x = fr(f), y = fr(g); if (x !== y) root.set(x, y);
  }
  const by = new Map(); for (const fi of faces) { const r = fr(fi); (by.get(r) || by.set(r, []).get(r)).push(fi); }
  return [...by.values()].map(fs => {
    const id = new Map(), pt = [], c = new Map(); let open = false; for (const fi of fs) { if (rim.has(fi)) open = true; const o = at.get(fi); c.set(fi, m.f[fi].map((v, i) => { const r = find(o + i); let x = id.get(r); if (x === undefined) { id.set(r, x = pt.length); pt.push(v); } return x; })); } return { faces: fs, corner: c, pt, open };
  });
}
const areaOf = (m, f) => { let s = [0, 0, 0]; for (let i = 1; i + 1 < f.length; i++) s = add(s, cross(sub(m.v[f[i]], m.v[f[0]]), sub(m.v[f[i + 1]], m.v[f[0]]))); return len(s) / 2; };
const frame = n => { const u = norm(Math.abs(n[2]) < .9 ? cross([0, 0, 1], n) : cross([1, 0, 0], n)); return [u, cross(n, u)]; };
function flat(m, c) { let n = [0, 0, 0]; for (const fi of c.faces) n = add(n, mul(K.faceNormal(m, m.f[fi]), areaOf(m, m.f[fi]))); n = norm(n); if (!len(n)) n = [0, 0, 1]; const [u, w] = frame(n), P = new Float64Array(c.pt.length * 2); c.pt.forEach((v, i) => { P[i * 2] = dot(m.v[v], u); P[i * 2 + 1] = dot(m.v[v], w); }); c.P = P; let off = 0; for (const fi of c.faces) off = Math.max(off, 1 - dot(K.faceNormal(m, m.f[fi]), n)); c.bent = off > 1e-4; return c; }
// Triangles of a chart, each laid flat on its own: ids and the 2D places of its corners.
function tris(m, c) {
  const I = [], X = []; for (const fi of c.faces) { const f = m.f[fi], q = c.corner.get(fi); for (const t of K.triangulate(m, f)) { const [a, b, d] = t.map(v => m.v[v]), e = sub(b, a), l = len(e), g = sub(d, a); if (l < 1e-12) continue; const x = dot(g, e) / l, y = len(cross(e, g)) / l; if (y < l * 1e-6) continue; I.push(...t.map(v => q[f.indexOf(v)])); X.push(0, 0, l, 0, x, y); } } return { I: Uint32Array.from(I), X: Float64Array.from(X), n: I.length / 3 };
}
// Least squares conformal map: keeps angles, solved by conjugate gradients.
function lscm(m, c, T) {
  const n = c.pt.length, x = c.P.slice(); let a = 0, b = 0, far = -1; const D = (i, j) => len(sub(m.v[c.pt[i]], m.v[c.pt[j]])); for (let i = 0; i < n; i++) { const d = D(0, i); if (d > far) { far = d; a = i; } } far = -1; for (let i = 0; i < n; i++) { const d = D(a, i); if (d > far) { far = d; b = i; } } if (a === b || far <= 0) return false;
  { const dx = x[b * 2] - x[a * 2], dy = x[b * 2 + 1] - x[a * 2 + 1], l = dx * dx + dy * dy, ox = x[a * 2], oy = x[a * 2 + 1]; if (l > far * far * 1e-6) { const cs = far * dx / l, sn = -far * dy / l; for (let i = 0; i < n; i++) { const p = x[i * 2] - ox, q = x[i * 2 + 1] - oy; x[i * 2] = p * cs - q * sn; x[i * 2 + 1] = p * sn + q * cs; } } x[a * 2] = x[a * 2 + 1] = x[b * 2 + 1] = 0; x[b * 2] = far; }
  const W = new Float64Array(T.n * 6), diag = new Float64Array(n * 2); for (let t = 0; t < T.n; t++) { const k = t * 6, [x1, y1, x2, y2, x3, y3] = T.X.subarray(k, k + 6), s = 1 / Math.sqrt(x2 * y3); W.set([(x3 - x2) * s, (y3 - y2) * s, (x1 - x3) * s, (y1 - y3) * s, (x2 - x1) * s, (y2 - y1) * s], k); for (let j = 0; j < 3; j++) { const w = W[k + j * 2] ** 2 + W[k + j * 2 + 1] ** 2, i = T.I[t * 3 + j] * 2; diag[i] += w; diag[i + 1] += w; } }
  const hold = [a * 2, a * 2 + 1, b * 2, b * 2 + 1], fwd = p => { const r = new Float64Array(T.n * 2); for (let t = 0; t < T.n; t++) for (let j = 0; j < 3; j++) { const k = t * 6 + j * 2, i = T.I[t * 3 + j] * 2, u = p[i], v = p[i + 1]; r[t * 2] += W[k] * u - W[k + 1] * v; r[t * 2 + 1] += W[k + 1] * u + W[k] * v; } return r; }, adj = r => { const o = new Float64Array(n * 2); for (let t = 0; t < T.n; t++) for (let j = 0; j < 3; j++) { const k = t * 6 + j * 2, i = T.I[t * 3 + j] * 2, u = r[t * 2], v = r[t * 2 + 1]; o[i] += W[k] * u + W[k + 1] * v; o[i + 1] += -W[k + 1] * u + W[k] * v; } for (const h of hold) o[h] = 0; return o; };
  const r = fwd(x).map(v => -v); let g = adj(r), z = g.map((v, i) => v / (diag[i] || 1)), p = z.slice(), gz = 0; for (let i = 0; i < g.length; i++) gz += g[i] * z[i]; const g0 = gz;
  for (let it = 0, max = Math.min(3000, 60 + n * 3); it < max && gz > g0 * 1e-14 && gz > 1e-22; it++) { const q = fwd(p); let qq = 0; for (const v of q) qq += v * v; if (!qq) break; const al = gz / qq; for (let i = 0; i < x.length; i++) x[i] += al * p[i]; for (let i = 0; i < r.length; i++) r[i] -= al * q[i]; g = adj(r); let nz = 0; for (let i = 0; i < g.length; i++) { z[i] = g[i] / (diag[i] || 1); nz += g[i] * z[i]; } const be = nz / gz; gz = nz; for (let i = 0; i < p.length; i++) p[i] = z[i] + be * p[i]; }
  c.P = x; return x.every(Number.isFinite);
}
const signed = (P, I, t) => { const a = I[t * 3] * 2, b = I[t * 3 + 1] * 2, c = I[t * 3 + 2] * 2; return ((P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a])) / 2; };
// Evens out areas: every triangle asks for its true shape, turned, and the points settle on a compromise.
function rigid(c, T, rounds) {
  let P = c.P, A = 0, B = 0; const n = P.length / 2; for (let t = 0; t < T.n; t++) { A += signed(P, T.I, t); B += T.X[t * 6 + 2] * T.X[t * 6 + 5] / 2; } if (!A) return; const k = Math.sqrt(B / Math.abs(A)); for (let i = 0; i < n; i++) { P[i * 2] *= k; P[i * 2 + 1] *= A < 0 ? -k : k; }
  const cot = new Float64Array(T.n * 3), diag = new Float64Array(n); for (let t = 0; t < T.n; t++) for (let j = 0; j < 3; j++) { const X = T.X, o = t * 6, a = o + (j + 1) % 3 * 2, b = o + (j + 2) % 3 * 2, q = o + j * 2, ux = X[a] - X[q], uy = X[a + 1] - X[q + 1], vx = X[b] - X[q], vy = X[b + 1] - X[q + 1], w = Math.max(.02, (ux * vx + uy * vy) / Math.max(1e-12, Math.abs(ux * vy - uy * vx)) / 2); cot[t * 3 + j] = w; diag[T.I[t * 3 + (j + 1) % 3]] += w; diag[T.I[t * 3 + (j + 2) % 3]] += w; }
  const L = (p, o) => { o.fill(0); for (let t = 0; t < T.n; t++) for (let j = 0; j < 3; j++) { const a = T.I[t * 3 + (j + 1) % 3] * 2, b = T.I[t * 3 + (j + 2) % 3] * 2, w = cot[t * 3 + j], x = (p[a] - p[b]) * w, y = (p[a + 1] - p[b + 1]) * w; o[a] += x; o[a + 1] += y; o[b] -= x; o[b + 1] -= y; } o[0] = o[1] = 0; };
  const N = n * 2, R = new Float64Array(N), z = new Float64Array(N), p = new Float64Array(N), q = new Float64Array(N);
  for (let it = 0; it < rounds; it++) {
    const rhs = new Float64Array(N); for (let t = 0; t < T.n; t++) { let cs = 0, sn = 0; for (let j = 0; j < 3; j++) { const a = (j + 1) % 3, b = (j + 2) % 3, w = cot[t * 3 + j], ex = T.X[t * 6 + a * 2] - T.X[t * 6 + b * 2], ey = T.X[t * 6 + a * 2 + 1] - T.X[t * 6 + b * 2 + 1], i = T.I[t * 3 + a] * 2, k2 = T.I[t * 3 + b] * 2, fx = P[i] - P[k2], fy = P[i + 1] - P[k2 + 1]; cs += w * (ex * fx + ey * fy); sn += w * (ex * fy - ey * fx); } const l = Math.hypot(cs, sn) || 1; cs /= l; sn /= l;
      for (let j = 0; j < 3; j++) { const a = (j + 1) % 3, b = (j + 2) % 3, w = cot[t * 3 + j], ex = T.X[t * 6 + a * 2] - T.X[t * 6 + b * 2], ey = T.X[t * 6 + a * 2 + 1] - T.X[t * 6 + b * 2 + 1], x = w * (cs * ex - sn * ey), y = w * (sn * ex + cs * ey), i = T.I[t * 3 + a] * 2, k2 = T.I[t * 3 + b] * 2; rhs[i] += x; rhs[i + 1] += y; rhs[k2] -= x; rhs[k2 + 1] -= y; } }
    L(P, q); let rz = 0; for (let i = 0; i < N; i++) { R[i] = i < 2 ? 0 : rhs[i] - q[i]; z[i] = R[i] / (diag[i >> 1] || 1); p[i] = z[i]; rz += R[i] * z[i]; } const r0 = rz;
    for (let s = 0; s < 60 && rz > r0 * 1e-8 && rz > 1e-24; s++) { L(p, q); let pq = 0; for (let i = 0; i < N; i++) pq += p[i] * q[i]; if (pq <= 0) break; const al = rz / pq; let nz = 0; for (let i = 0; i < N; i++) { P[i] += al * p[i]; R[i] -= al * q[i]; z[i] = R[i] / (diag[i >> 1] || 1); nz += R[i] * z[i]; } const be = nz / rz; rz = nz; for (let i = 0; i < N; i++) p[i] = z[i] + be * p[i]; }
  }
}
// Regions of similar direction: a few main directions are found first, then every face
// joins the one it is closest to, which gives compact islands.
function byAngle(m, faces, deg, cut) {
  const lim = Math.cos(deg * Math.PI / 180), em = edgeMap(m), l = [...faces], N = l.map(i => K.faceNormal(m, m.f[i])), A = l.map(i => areaOf(m, m.f[i]) + 1e-12), at = new Map(l.map((f, i) => [f, i])), near = new Float64Array(l.length).fill(-2), dirs = []; if (!l.length) return () => true; let s = A.indexOf(A.reduce((a, b) => a > b ? a : b));
  while (dirs.length < 60) { let d = N[s]; for (let k = 0; k < 2; k++) { let q = [0, 0, 0]; for (let i = 0; i < l.length; i++) if (dot(N[i], d) > lim) { const a = A[i]; q[0] += N[i][0] * a; q[1] += N[i][1] * a; q[2] += N[i][2] * a; } q = norm(q); if (len(q) && dot(q, N[s]) > lim) d = q; } dirs.push(d); let low = 2; for (let i = 0; i < l.length; i++) { const x = dot(N[i], d); if (x > near[i]) near[i] = x; if (near[i] < low) { low = near[i]; s = i; } } if (low > lim) break; }
  const id = N.map(n => { let b = 0, x = -2; dirs.forEach((d, i) => { const y = dot(n, d); if (y > x + 1e-6) { x = y; b = i; } }); return b; }), next = (i, fn) => { const p = m.f[l[i]]; for (let e = 0; e < p.length; e++) { const k = ekey(p[e], p[(e + 1) % p.length]); for (const g of em.get(k)) { const j = at.get(g); if (j !== undefined && j !== i && !cut(k, l[i], g)) fn(j); } } };
  for (let pass = 0; pass < 2; pass++) { // crumbs join the neighbour that fits best
    const seen = new Uint8Array(l.length); for (let i = 0; i < l.length; i++) { if (seen[i]) continue; const q = [i], me = id[i]; seen[i] = 1; for (let x = 0; x < q.length; x++) next(q[x], j => { if (!seen[j] && id[j] === me) { seen[j] = 1; q.push(j); } }); if (q.length > Math.max(3, l.length * .01)) continue; const by = new Map(); for (const x of q) next(x, j => { if (id[j] !== me) by.set(id[j], (by.get(id[j]) || 0) + 1); }); let b = null, n = 0; for (const [d, c] of by) if (c > n && q.every(x => dot(N[x], dirs[d]) > .3)) { n = c; b = d; } if (b !== null) for (const x of q) id[x] = b; }
  }
  return (k, a, b) => id[at.get(a)] !== id[at.get(b)] || cut(k, a, b);
}

/* ---------- packing ---------- */
// Turns each island to its smallest box, then lays the boxes on shelves inside the unit square.
function pack(list, gap = .006, turn = true) {
  for (const c of list) {
    const P = c.P, n = P.length / 2, step = Math.max(1, Math.floor(n / 1500)); let best = null, base = 0, span = 90; if (turn) { let X = 0, Y = 0, L = 0; for (const q of c.corner.values()) for (let i = 0; i < q.length; i++) { const a = q[i] * 2, b = q[(i + 1) % q.length] * 2, x = P[b] - P[a], y = P[b + 1] - P[a + 1], l = Math.hypot(x, y), t = Math.atan2(y, x) * 4; X += Math.cos(t) * l; Y += Math.sin(t) * l; L += l; } if (Math.hypot(X, Y) > L * .7) { base = -Math.atan2(Y, X) / 4 * 180 / Math.PI; span = 1; } } // mostly square islands sit straight
    for (let a = base; a < base + (turn ? span : 1); a += 5) { const cs = Math.cos(a * Math.PI / 180), sn = Math.sin(a * Math.PI / 180); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < n; i += step) { const x = P[i * 2] * cs - P[i * 2 + 1] * sn, y = P[i * 2] * sn + P[i * 2 + 1] * cs; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } const s = (x1 - x0) * (y1 - y0); if (!best || s < best.s * .985) best = { s, cs, sn, tall: y1 - y0 > x1 - x0 }; }
    if (turn && !best.tall) { const { cs, sn } = best; best.cs = -sn; best.sn = cs; } let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < n; i++) { const x = P[i * 2] * best.cs - P[i * 2 + 1] * best.sn, y = P[i * 2] * best.sn + P[i * 2 + 1] * best.cs; P[i * 2] = x; P[i * 2 + 1] = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } for (let i = 0; i < n; i++) { P[i * 2] -= x0; P[i * 2 + 1] -= y0; } c.w = Math.max(x1 - x0, 1e-9); c.h = Math.max(y1 - y0, 1e-9);
  }
  const total = list.reduce((a, c) => a + c.w * c.h, 0), wide = Math.max(...list.map(c => c.w)), order = [...list].sort((a, b) => b.h - a.h); let best = null, pad = Math.sqrt(total) * gap;
  for (let k = .9; k < 2.2; k += .06) { const W = Math.max(wide, Math.sqrt(total) * k) + pad * 2, spots = [], line = [{ x: 0, y: 0, w: W }]; let top = 0; // skyline: lowest place that fits
    for (const c of order) { const w = c.w + pad, h = c.h + pad; let b = null; for (let i = 0; i < line.length; i++) { const x = line[i].x; if (x + w > W + 1e-9) break; let y = 0, j = i; for (; j < line.length && line[j].x < x + w - 1e-9; j++) y = Math.max(y, line[j].y); if (!b || y + h < b.y + h - 1e-12) b = { x, y }; if (line.length > 300 && i > 300) break; } if (!b) { b = { x: 0, y: top }; } spots.push(b); top = Math.max(top, b.y + h); const e = b.x + w, nl = []; let done = false; for (const s of line) { const z = s.x + s.w; if (z <= b.x + 1e-9 || s.x >= e - 1e-9) { if (!done && s.x >= e - 1e-9) { nl.push({ x: b.x, y: b.y + h, w }); done = true; } nl.push(s); continue; } if (s.x < b.x - 1e-9) nl.push({ x: s.x, y: s.y, w: b.x - s.x }); if (!done) { nl.push({ x: b.x, y: b.y + h, w }); done = true; } if (z > e + 1e-9) nl.push({ x: e, y: s.y, w: z - e }); } line.splice(0, line.length, ...nl); }
    const used = Math.max(...order.map((c, i) => spots[i].x + c.w + pad)), side = Math.max(used, top) + pad; if (!best || side < best.side) best = { side, spots }; if (list.length > 1500) break; }
  order.forEach((c, i) => { const s = best.spots[i], k = 1 / best.side; for (let j = 0; j < c.P.length; j += 2) { c.P[j] = (c.P[j] + s.x + pad) * k; c.P[j + 1] = (c.P[j + 1] + s.y + pad) * k; } });
}
const write = (m, list) => { const o = new Map(); for (const c of list) for (const fi of c.faces) { const uv = []; for (const i of c.corner.get(fi)) uv.push(c.P[i * 2], c.P[i * 2 + 1]); o.set(fi, uv); } return setUV(m, o); };
const evenOut = (m, list) => { for (const c of list) { let a = 0, b = 0; for (const fi of c.faces) { const q = c.corner.get(fi); b += areaOf(m, m.f[fi]); let s = 0; q.forEach((i, k) => { const j = q[(k + 1) % q.length]; s += c.P[i * 2] * c.P[j * 2 + 1] - c.P[j * 2] * c.P[i * 2 + 1]; }); a += Math.abs(s) / 2; } const k = a > 1e-20 && b > 0 ? Math.sqrt(b / a) : 1; for (let i = 0; i < c.P.length; i++) c.P[i] *= k; } };
const faceSet = (m, faces) => faces?.size ? faces : new Set(m.f.keys());
const isSeam = m => { const s = seams(m); return s.size ? k => s.has(k) : () => false; };

/* ---------- unwrapping ---------- */
export function smart(m, faces, deg = 50) {
  const fs = faceSet(m, faces), list = charts(m, fs, byAngle(m, fs, deg, isSeam(m))).map(c => flat(m, c)); let left = 60000; for (const c of list) if (c.bent && c.pt.length < 30000 && (left -= c.pt.length) > 0) { const was = c.P.slice(), T = tris(m, c); rigid(c, T, 6); for (let t = 0; t < T.n; t++) if (signed(c.P, T.I, t) < 0) { c.P = was; break; } } evenOut(m, list); pack(list); return { mesh: write(m, list), islands: list.length };
}
// Follows the seams. Shells without any opening cannot be laid flat, so those are split by angle.
export function unwrap(m, faces) {
  const fs = faceSet(m, faces), cut = isSeam(m); let list = [], split = 0; for (const c of charts(m, fs, cut)) { let ok = false; if (c.open && c.pt.length < 80000) { flat(m, c); if (!c.bent) ok = true; else { const T = tris(m, c); ok = lscm(m, c, T); if (ok) { rigid(c, T, c.pt.length < 20000 ? 14 : 5); let bad = 0; for (let t = 0; t < T.n; t++) if (signed(c.P, T.I, t) <= 0) bad++; ok = c.P.every(Number.isFinite) && bad < T.n * .2; } } } if (ok) list.push(c); else { split++; const own = new Set(c.faces); list.push(...charts(m, own, byAngle(m, own, 50, cut)).map(q => flat(m, q))); } }
  evenOut(m, list); pack(list); return { mesh: write(m, list), islands: list.length, split };
}
export function project(m, faces, kind, view) {
  const fs = faceSet(m, faces), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const fi of fs) for (const i of m.f[fi]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.v[i][k]); hi[k] = Math.max(hi[k], m.v[i][k]); } const c = K.mix(lo, hi, .5), size = Math.max(...hi.map((h, k) => h - lo[k]), 1e-9), o = new Map();
  if (kind === 'view') { const P = new Map(); let a = Infinity, b = Infinity, d = -Infinity, e = -Infinity; for (const fi of fs) for (const i of m.f[fi]) if (!P.has(i)) { const q = view(m.v[i]); P.set(i, q); a = Math.min(a, q[0]); d = Math.max(d, q[0]); b = Math.min(b, q[1]); e = Math.max(e, q[1]); } const s = 1 / Math.max(d - a, e - b, 1e-9); for (const fi of fs) o.set(fi, m.f[fi].flatMap(i => [(P.get(i)[0] - a) * s, (P.get(i)[1] - b) * s])); return setUV(m, o); }
  for (const fi of fs) {
    const f = m.f[fi], n = K.faceNormal(m, f); if (kind === 'face') { const [u, w] = frame(n), q = f.map(i => [dot(m.v[i], u), dot(m.v[i], w)]); if (f.length === 4) o.set(fi, [0, 0, 1, 0, 1, 1, 0, 1]); else { const x0 = Math.min(...q.map(p => p[0])), y0 = Math.min(...q.map(p => p[1])), s = 1 / Math.max(Math.max(...q.map(p => p[0])) - x0, Math.max(...q.map(p => p[1])) - y0, 1e-9); o.set(fi, q.flatMap(p => [(p[0] - x0) * s, (p[1] - y0) * s])); } continue; }
    if (kind === 'box') { const a = n.map(Math.abs), x = a[2] >= a[0] && a[2] >= a[1] ? 2 : a[0] >= a[1] ? 0 : 1, s = n[x] < 0 ? -1 : 1; o.set(fi, f.flatMap(i => { const p = sub(m.v[i], c).map(t => t / size); return x === 2 ? [p[0] * s + .5, p[1] + .5] : x === 0 ? [p[1] * s + .5, p[2] + .5] : [-p[0] * s + .5, p[2] + .5]; })); continue; }
    const mid = sub(K.faceCenter(m, f), c), t0 = Math.atan2(mid[1], mid[0]); o.set(fi, f.flatMap(i => { const p = sub(m.v[i], c), r = Math.hypot(p[0], p[1]); let t = r < size * 1e-5 ? t0 : Math.atan2(p[1], p[0]); while (t - t0 > Math.PI) t -= 2 * Math.PI; while (t - t0 < -Math.PI) t += 2 * Math.PI; return [t / (2 * Math.PI) + .5, kind === 'cylinder' ? (p[2] / ((hi[2] - lo[2]) || 1)) + .5 : Math.atan2(p[2], r) / Math.PI + .5]; }));
  }
  return setUV(m, o);
}
// Islands as they stand: faces whose shared corners sit on the same spot.
const near = (a, b) => Math.abs(a - b) < 1e-6, isles = new WeakMap();
export function islands(m) {
  let l = isles.get(m.f); if (l) return l; const has = new Set(); m.f.forEach((p, i) => { if (p.uv) has.add(i); }); l = charts(m, has, (k, a, b) => { const [x, y] = everts(k), A = m.f[a], B = m.f[b]; return [x, y].some(v => { const i = A.indexOf(v) * 2, j = B.indexOf(v) * 2; return !near(A.uv[i], B.uv[j]) || !near(A.uv[i + 1], B.uv[j + 1]); }); }); for (const c of l) { c.P = new Float64Array(c.pt.length * 2); for (const fi of c.faces) c.corner.get(fi).forEach((i, k) => { c.P[i * 2] = m.f[fi].uv[k * 2]; c.P[i * 2 + 1] = m.f[fi].uv[k * 2 + 1]; }); } isles.set(m.f, l); return l;
}
export function repack(m, faces, turn = true) { const l = islands(m).filter(c => !faces?.size || c.faces.some(i => faces.has(i))).map(c => ({ ...c, P: c.P.slice() })); if (!l.length) return null; evenOut(m, l); pack(l, .006, turn); return write(m, l); }
export function islandSeams(m) { const s = new Set(); for (const [k, fs] of edgeMap(m)) { if (fs.length !== 2) continue; const [A, B] = fs.map(i => m.f[i]); if (!A.uv || !B.uv) continue; if (everts(k).some(v => { const i = A.indexOf(v) * 2, j = B.indexOf(v) * 2; return !near(A.uv[i], B.uv[j]) || !near(A.uv[i + 1], B.uv[j + 1]); })) s.add(k); } return s; }

/* ---------- keeping them ---------- */
// Tools that build faces of their own leave them without coordinates. Those faces take
// over what lay under them in `src`, and new walls get a flat projection of matching size.
const under = (B, dst, p) => { const c = K.faceCenter(dst, p), n = K.faceNormal(dst, p); let size = 0, hit = null; for (const i of p) size = Math.max(size, len(sub(dst.v[i], c))); let d = size * .6 + 1e-5; for (const s of [1, -1]) { const h = B.ray(K.mad(c, n, -s * d * 1e-3), mul(n, s), d); if (h) { d = h.t; hit = h.tri; } } return hit; };
export function inherit(src, dst) {
  if (src === dst || src.f === dst.f) return dst; if (src.f.some(p => p.mt)) { const old = new Set(src.f), l = dst.f.filter(p => p.mt === undefined && !old.has(p)); if (l.length && l.length < 6e4) { const F = flatOf(src), B = blocksOf(src); for (const p of l) { const h = under(B, dst, p); if (h !== null) { const k = src.f[F.F[h]].mt; if (k) p.mt = k; } } } } if (!hasUV(src)) return dst; const todo = dst.f.filter(p => !p.uv); if (!todo.length) return dst; const old = new Set(src.f), F = flatOf(src), B = blocksOf(src); let ua = 0, wa = 0, seen = 0;
  for (const p of src.f) if (p.uv) { let s = 0; for (let i = 0, n = p.length; i < n; i++) { const j = (i + 1) % n; s += p.uv[i * 2] * p.uv[j * 2 + 1] - p.uv[j * 2] * p.uv[i * 2 + 1]; } ua += Math.abs(s) / 2; wa += areaOf(src, p); if (++seen > 5000) break; } const scale = wa > 0 ? Math.sqrt(ua / wa) : .1;
  for (const p of todo) {
    if (old.has(p)) continue; const c = K.faceCenter(dst, p), n = K.faceNormal(dst, p); let size = 0; for (const i of p) size = Math.max(size, len(sub(dst.v[i], c))); let hit = null, d = size * .6 + 1e-5; for (const s of [1, -1]) { const h = B.ray(K.mad(c, n, -s * d * 1e-3), mul(n, s), d); if (h) { d = h.t; hit = h.tri; } }
    if (hit !== null) { const I = F.I, a = I[hit * 3], b = I[hit * 3 + 1], e = I[hit * 3 + 2], q = src.f[F.F[hit]], A = src.v[a], u = sub(src.v[b], A), v = sub(src.v[e], A), m = cross(u, v), mm = dot(m, m); if (q.uv && mm > 1e-24 && Math.abs(dot(m, n)) > Math.sqrt(mm) * .5) { const at = i => { const k = q.indexOf(i) * 2; return [q.uv[k], q.uv[k + 1]]; }, ta = at(a), tb = at(b), te = at(e); p.uv = p.flatMap(i => { const w = sub(dst.v[i], A), y = dot(cross(w, v), m) / mm, z = dot(cross(u, w), m) / mm; return [ta[0] + (tb[0] - ta[0]) * y + (te[0] - ta[0]) * z, ta[1] + (tb[1] - ta[1]) * y + (te[1] - ta[1]) * z]; }); continue; } }
    const [u, w] = frame(n); p.uv = p.flatMap(i => [dot(dst.v[i], u) * scale, dot(dst.v[i], w) * scale]);
  }
  known.delete(dst.f); return dst;
}

// Moves chart points: moves is a Map of chart -> Map(point -> [u, v]).
export function movePoints(m, moves) { const o = new Map(); for (const [c, q] of moves) for (const fi of c.faces) { const l = c.corner.get(fi); if (!l.some(i => q.has(i))) continue; o.set(fi, l.flatMap(i => q.get(i) || [c.P[i * 2], c.P[i * 2 + 1]])); } return setUV(m, o); }

/* ---------- arranging ---------- */
const picked = (m, faces) => islands(m).filter(c => !faces?.size || c.faces.some(i => faces.has(i)));
// The same number of texels per area for every island, without moving their middles.
export function sameScale(m, faces) { const l = picked(m, faces); if (!l.length) return null; const A = l.map(c => { let u = 0, w = 0; for (const fi of c.faces) { const uv = m.f[fi].uv; let s = 0; for (let i = 0, n = uv.length; i < n; i += 2) { const j = (i + 2) % n; s += uv[i] * uv[j + 1] - uv[j] * uv[i + 1]; } u += Math.abs(s) / 2; w += areaOf(m, m.f[fi]); } return [u, w]; }), U = A.reduce((a, x) => a + x[0], 0), Wd = A.reduce((a, x) => a + x[1], 0), k = U / (Wd || 1), mv = new Map(); l.forEach((c, i) => { const s = A[i][0] > 1e-14 ? Math.sqrt(k * A[i][1] / A[i][0]) : 1, q = new Map(); let x = 0, y = 0; const n = c.pt.length; for (let j = 0; j < n; j++) { x += c.P[j * 2] / n; y += c.P[j * 2 + 1] / n; } for (let j = 0; j < n; j++) q.set(j, [x + (c.P[j * 2] - x) * s, y + (c.P[j * 2 + 1] - y) * s]); mv.set(c, q); }); return movePoints(m, mv); }
// Lays an island of quads out as a straight grid, as wide and tall as the quads are on the model.
export function straighten(m, faces) {
  const l = picked(m, faces), mv = new Map(); if (!l.length) return null; const em = edgeMap(m);
  for (const c of l) {
    const own = new Set(c.faces), quads = c.faces.filter(i => m.f[i].length === 4); if (!quads.length) continue; const start = quads.find(i => faces?.has(i)) ?? quads[0], at = new Map(), done = new Set([start]), q = [start]; { const p = c.corner.get(start), x = i => [c.P[p[i] * 2], c.P[p[i] * 2 + 1]], d = [x(1)[0] - x(0)[0], x(1)[1] - x(0)[1]], t = Math.round(Math.atan2(d[1], d[0]) / (Math.PI / 2)), T = [[0, 0], [1, 0], [1, 1], [0, 1]], area = (() => { let s = 0; for (let i = 0; i < 4; i++) { const a = x(i), b = x((i + 1) % 4); s += a[0] * b[1] - b[0] * a[1]; } return s; })(); p.forEach((k, i) => { let [a, b] = T[i]; if (area < 0) b = -b; for (let r = 0; r < ((t % 4) + 4) % 4; r++) [a, b] = [-b, a]; at.set(k, [a, b]); }); }
    while (q.length) { const fi = q.shift(), f = m.f[fi], p = c.corner.get(fi); for (let i = 0; i < 4; i++) { const g = em.get(ekey(f[i], f[(i + 1) % 4])).find(z => z !== fi && own.has(z) && !done.has(z) && m.f[z].length === 4); if (g === undefined) continue; const r = c.corner.get(g), j = r.indexOf(p[(i + 1) % 4]), a = p[i], b = p[(i + 1) % 4]; if (j < 0 || r[(j + 1) % 4] !== a) continue; const A = at.get(a), B = at.get(b), D = at.get(p[(i + 3) % 4]), s = [A[0] * 2 - D[0], A[1] * 2 - D[1]], u = [B[0] + A[0] - D[0], B[1] + A[1] - D[1]], n1 = r[(j + 2) % 4], n2 = r[(j + 3) % 4], fit = (k, w) => !at.has(k) || (at.get(k)[0] === w[0] && at.get(k)[1] === w[1]); if (!fit(n1, s) || !fit(n2, u)) continue; at.set(n1, s); at.set(n2, u); done.add(g); q.push(g); } }
    const W = [new Map(), new Map()]; for (const fi of done) { const f = m.f[fi], p = c.corner.get(fi); for (let i = 0; i < 4; i++) { const a = at.get(p[i]), b = at.get(p[(i + 1) % 4]), k = a[0] !== b[0] ? 0 : 1, lo = Math.min(a[k], b[k]), s = W[k].get(lo) || [0, 0]; s[0] += len(sub(m.v[f[i]], m.v[f[(i + 1) % 4]])); s[1]++; W[k].set(lo, s); } }
    const run = W.map(w => { const ks = [...w.keys()].sort((a, b) => a - b), o = new Map(); let x = 0; for (const k of ks) { o.set(k, x); const [s, n] = w.get(k); x += s / n; o.set(k + 1, x); } return o; }); let A0 = 0, A1 = 0; const cen = [0, 0, 0, 0], N = at.size, pos = new Map(); for (const [k, [a, b]] of at) { const p = [run[0].get(a), run[1].get(b)]; pos.set(k, p); cen[0] += p[0] / N; cen[1] += p[1] / N; cen[2] += c.P[k * 2] / N; cen[3] += c.P[k * 2 + 1] / N; } const ar = (p, g) => { let s = 0; p.forEach((k, i) => { const a = g(k), b = g(p[(i + 1) % p.length]); s += a[0] * b[1] - b[0] * a[1]; }); return Math.abs(s) / 2; }; for (const fi of done) { const p = c.corner.get(fi); A0 += ar(p, k => [c.P[k * 2], c.P[k * 2 + 1]]); A1 += ar(p, k => pos.get(k)); }
    const s = Math.sqrt((A0 || 1) / (A1 || 1)), o = new Map(); for (const [k, p] of pos) o.set(k, [cen[2] + (p[0] - cen[0]) * s, cen[3] + (p[1] - cen[1]) * s]); mv.set(c, o);
  }
  return mv.size ? movePoints(m, mv) : null;
}
// Brings the islands on the far side of the picked edges over and joins them there.
export function stitch(m, edges) {
  let o = m, joined = 0; const em = edgeMap(m), ks = [...edges].filter(k => em.get(k)?.length === 2);
  for (const k of ks) {
    const [f, g] = em.get(k); if (!o.f[f].uv || !o.f[g].uv) continue; const l = islands(o), A = l.find(c => c.corner.has(f)), B = l.find(c => c.corner.has(g)); if (!A || !B) continue; const [a, b] = everts(k), at = (fi, v) => { const i = o.f[fi].indexOf(v) * 2; return [o.f[fi].uv[i], o.f[fi].uv[i + 1]]; }, sides = A.faces.length >= B.faces.length ? [f, g, B] : [g, f, A], [keep, move, isle] = sides;
    if (A !== B) { const p = at(keep, a), q = at(keep, b), r = at(move, a), s = at(move, b), d1 = [q[0] - p[0], q[1] - p[1]], d2 = [s[0] - r[0], s[1] - r[1]], n = d2[0] ** 2 + d2[1] ** 2; if (n < 1e-16) continue; const c = (d1[0] * d2[0] + d1[1] * d2[1]) / n, t = (d1[1] * d2[0] - d1[0] * d2[1]) / n, mv = new Map(); for (let i = 0; i < isle.pt.length; i++) { const x = isle.P[i * 2] - r[0], y = isle.P[i * 2 + 1] - r[1]; mv.set(i, [p[0] + x * c - y * t, p[1] + x * t + y * c]); } o = movePoints(o, new Map([[isle, mv]])); joined++; }
  }
  if (!joined) return null; { const w = new Map(); for (const k of ks) { const [f, g] = em.get(k); if (!o.f[f].uv || !o.f[g].uv) continue; const uv = (w.get(g) || o.f[g].uv).slice(), src = w.get(f) || o.f[f].uv; for (const v of everts(k)) { const i = o.f[f].indexOf(v) * 2, j = o.f[g].indexOf(v) * 2; if (Math.hypot(src[i] - uv[j], src[i + 1] - uv[j + 1]) < .02) { uv[j] = src[i]; uv[j + 1] = src[i + 1]; } } w.set(g, uv); } o = setUV(o, w); } return markSeams(o, new Set(ks), false);
}
// How far each face is from its true size: below 0 squeezed, above 0 stretched.
export function stretch(m) { let U = 0, S = 0; const l = m.f.map(p => { if (!p.uv) return null; let s = 0; for (let i = 0, n = p.uv.length; i < n; i += 2) { const j = (i + 2) % n; s += p.uv[i] * p.uv[j + 1] - p.uv[j] * p.uv[i + 1]; } const a = areaOf(m, p), u = Math.abs(s) / 2; U += u; S += a; return [u, a]; }), k = U / (S || 1); return l.map(x => x && x[1] > 1e-14 ? Math.log2(Math.max(1e-6, x[0] / x[1] / k)) : 0); }
