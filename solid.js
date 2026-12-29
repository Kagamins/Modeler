// Heavier geometry used by the modifier stack: Boolean, voxel remesh, decimate.
// Like mesh.js this has no DOM and no renderer, and never changes its input.
import { add, sub, mul, mad, dot, cross, len, norm, mix, mean, ekey, everts, edgeMap, faceNormal, triangulate, compact } from './mesh.js';

/* ---------- box tree ---------- */
const boxOf = pts => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const p of pts) for (let i = 0; i < 3; i++) { if (p[i] < b[i]) b[i] = p[i]; if (p[i] > b[i + 3]) b[i + 3] = p[i]; } return b; };
function boxTree(boxes) {
  const build = ids => {
    const b = boxOf(ids.flatMap(i => [boxes[i].slice(0, 3), boxes[i].slice(3)])); if (ids.length <= 6) return { b, ids };
    const d = [0, 1, 2].map(i => b[i + 3] - b[i]), ax = d.indexOf(Math.max(...d)), s = ids.slice().sort((x, y) => boxes[x][ax] + boxes[x][ax + 3] - boxes[y][ax] - boxes[y][ax + 3]), h = s.length >> 1; return { b, l: build(s.slice(0, h)), r: build(s.slice(h)) };
  };
  const root = boxes.length ? build(boxes.map((_, i) => i)) : null;
  const walk = (hit, cb) => { const st = root ? [root] : []; while (st.length) { const n = st.pop(); if (!hit(n.b)) continue; if (n.ids) { for (const i of n.ids) if (hit(boxes[i])) cb(i); } else st.push(n.l, n.r); } };
  return {
    box: (q, e, cb) => walk(b => b[0] <= q[3] + e && b[3] >= q[0] - e && b[1] <= q[4] + e && b[4] >= q[1] - e && b[2] <= q[5] + e && b[5] >= q[2] - e, cb),
    ray: (o, d, cb) => walk(b => { let a = 0, z = Infinity; for (let i = 0; i < 3; i++) { const x = (b[i] - o[i]) / d[i], y = (b[i + 3] - o[i]) / d[i]; a = Math.max(a, Math.min(x, y)); z = Math.min(z, Math.max(x, y)); } return a <= z + 1e-9; }, cb)
  };
}
const TILT = norm([.0123, .0371, 1]); // a direction no modelled face lines up with
function solidOf(m) {
  const t = []; m.f.forEach((f, fi) => { for (const q of triangulate(m, f)) { const p = q.map(i => m.v[i]), c = cross(sub(p[1], p[0]), sub(p[2], p[0])); if (len(c) > 1e-14) t.push({ p, n: norm(c), fi, box: boxOf(p) }); } });
  const tree = boxTree(t.map(x => x.box)), out = [];
  return { t, tree,
    inside(o) { let n = 0; tree.ray(o, TILT, i => { const { p } = t[i], e1 = sub(p[1], p[0]), e2 = sub(p[2], p[0]), h = cross(TILT, e2), det = dot(e1, h); if (Math.abs(det) < 1e-16) return; const s = sub(o, p[0]), u = dot(s, h) / det; if (u < 0 || u > 1) return; const q = cross(s, e1), v = dot(TILT, q) / det; if (v < 0 || u + v > 1) return; if (dot(e2, q) / det > 0) n++; }); return n % 2 === 1; },
    // 1 or -1 when the point lies on a face that points the same or the opposite way
    on(o, n, e) { let r = 0; tree.box([...o, ...o], e, i => { const x = t[i], c = dot(x.n, n); if (r || Math.abs(c) < .9999 || Math.abs(dot(sub(o, x.p[0]), x.n)) > e) return; for (let k = 0; k < 3; k++) { const a = x.p[k], b = x.p[(k + 1) % 3]; if (dot(cross(sub(b, a), sub(o, a)), x.n) < -e * len(sub(b, a))) return; } r = c > 0 ? 1 : -1; }); return r; }
  };
}

/* ---------- boolean ---------- */
// Cut a convex polygon by a plane into the part in front and the part behind.
function cut(P, n, d, e) {
  const s = P.map(p => dot(n, p) - d); if (!s.some(x => x > e) || !s.some(x => x < -e)) return null; const F = [], B = [];
  P.forEach((p, i) => { const j = (i + 1) % P.length, a = s[i], b = s[j]; if (a >= -e) F.push(p); if (a <= e) B.push(p); if ((a > e && b < -e) || (a < -e && b > e)) { const q = mix(p, P[j], a / (a - b)); F.push(q); B.push(q); } });
  return F.length > 2 && B.length > 2 ? [F, B] : null;
}
// Where a polygon meets a plane, as up to two points.
function chord(P, n, d, e) { const o = []; P.forEach((p, i) => { const q = P[(i + 1) % P.length], a = dot(n, p) - d, b = dot(n, q) - d; if (Math.abs(a) <= e) o.push(p); if ((a > e && b < -e) || (a < -e && b > e)) o.push(mix(p, q, a / (a - b))); }); return o; }
// Pieces of A's faces after cutting them where they touch B.
function shatter(A, B, e) {
  const whole = new Map(), bits = [];
  for (const t of A.t) {
    const near = []; B.tree.box(t.box, e, i => near.push(B.t[i])); let list = [t.p], hit = false;
    for (const b of near) {
      const db = dot(b.n, b.p[0]), dt = dot(t.n, t.p[0]), flat = b.p.every(p => Math.abs(dot(t.n, p) - dt) <= e); let planes = null;
      if (flat) planes = b.p.map((p, k) => { const q = b.p[(k + 1) % 3], n = norm(cross(sub(q, p), t.n)); return [n, dot(n, p)]; });
      else { const s = chord(b.p, t.n, dt, e); if (s.length < 2) continue; let far = [s[0], s[1]]; for (const x of s) for (const y of s) if (len(sub(x, y)) > len(sub(...far))) far = [x, y]; if (len(sub(...far)) <= e) continue; planes = [[b.n, db, far]]; }
      if (flat) { // only when the two really overlap
        let in_ = [t.p]; for (const [n, d] of planes) in_ = in_.flatMap(P => { const c = cut(P, n, d, e); return c ? [c[1]] : P.every(p => dot(n, p) - d <= e) ? [P] : []; }); if (!in_.length) continue; hit = true;
      }
      for (const [n, d, seg] of planes) list = list.flatMap(P => {
        if (seg) { const c = chord(P, n, d, e); if (c.length < 2) return [P]; const u = norm(sub(seg[1], seg[0])), a = [dot(u, seg[0]), dot(u, seg[1])], q = c.map(p => dot(u, p)); if (Math.min(a[1], Math.max(...q)) - Math.max(a[0], Math.min(...q)) <= e) return [P]; hit = true; }
        return cut(P, n, d, e) || [P];
      });
    }
    (whole.get(t.fi) || whole.set(t.fi, { parts: [], hit: false }).get(t.fi)).hit ||= hit; for (const P of list) whole.get(t.fi).parts.push({ P, n: t.n, fi: t.fi });
  }
  return whole;
}
// Join two outlines that share one unbroken run of edges.
function fuse(p, q) {
  const at = new Map(q.map((x, i) => [x, i])), n = p.length, on = p.map((x, i) => { const j = at.get(x), k = at.get(p[(i + 1) % n]); return j !== undefined && k !== undefined && (k + 1) % q.length === j; }), shared = on.filter(Boolean).length;
  if (!shared || shared === n || p.filter(x => at.has(x)).length !== shared + 1) return null; const s = on.findIndex((x, i) => x && !on[(i + n - 1) % n]); for (let i = 0; i < shared; i++) if (!on[(s + i) % n]) return null;
  const o = []; for (let i = shared; i <= n; i++) o.push(p[(s + i) % n]); let j = at.get(p[s]); for (let i = 1; i < q.length - shared; i++) o.push(q[(j + i) % q.length]); return o.length > 2 ? o : null;
}
function fuseAll(list) {
  const out = []; let rest = list.slice(); while (rest.length) { let c = rest.shift(), go = true; while (go) { go = false; rest = rest.filter(q => { const r = fuse(c, q); if (r) { c = r; go = true; } return !r; }); } out.push(c); }
  return out.length > 1 && out.length < list.length ? fuseAll(out) : out;
}
// op: 'diff' | 'union' | 'inter'. Both meshes in the same space; A should be closed for a solid result.
export function boolean(ma, mb, op) {
  if (!mb?.f.length || !ma.f.length) return op === 'inter' ? { v: [], f: [], e: [] } : op === 'union' && mb?.f.length ? mb : ma;
  const all = boxOf([...ma.v, ...mb.v]), size = Math.max(all[3] - all[0], all[4] - all[1], all[5] - all[2], 1e-6), e = size * 2e-7, A = solidOf(ma), B = solidOf(mb), v = [], cell = new Map(), g = size * 4e-6;
  const id = p => { const k = p.map(x => Math.floor(x / g)); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const i of cell.get((k[0] + a) + ',' + (k[1] + b) + ',' + (k[2] + c)) || []) if (len(sub(v[i], p)) < g) return i; const s = k.join(); (cell.get(s) || cell.set(s, []).get(s)).push(v.length); return v.push(p) - 1; };
  const origin = new Set(), groups = [];
  const side = (m, X, Y, isB) => {
    const parts = shatter(X, Y, e), keepIn = op === 'inter' || (op === 'diff' && isB), wantOn = op === 'diff' ? -1 : 1, flip = op === 'diff' && isB, ids = m.v.map(p => { const i = id(p); origin.add(i); return i; });
    // untouched faces that hang together are all inside or all outside, so one test each will do
    const em = edgeMap(m), zone = new Map(); const verdict = (c, n) => { const o = Y.on(c, n, e * 8); if (o) return !isB && o === wantOn; return Y.inside(c) === keepIn; };
    for (const [fi, w] of parts) {
      if (w.hit) {
        const keep = []; for (const { P, n } of w.parts) if (verdict(mean(P), n)) { const q = P.map(id).filter((x, i, l) => x !== l[(i + 1) % l.length]); if (q.length > 2 && new Set(q).size === q.length) keep.push(flip ? q.reverse() : q); } if (keep.length) groups.push(keep.length === w.parts.length && keep.length > 0 ? { list: keep, whole: true } : { list: keep }); continue;
      }
      if (!zone.has(fi)) { const c = mean(w.parts[0].P), ok = verdict(c, w.parts[0].n), st = [fi]; zone.set(fi, ok); while (st.length) { const f = m.f[st.pop()]; f.forEach((a, i) => { for (const x of em.get(ekey(a, f[(i + 1) % f.length]))) if (!zone.has(x) && parts.has(x) && !parts.get(x).hit) { zone.set(x, ok); st.push(x); } }); } }
      if (zone.get(fi)) { const q = m.f[fi].map(i => ids[i]); groups.push({ list: [flip ? q.reverse() : q] }); }
    }
  };
  side(ma, A, B, false); side(mb, B, A, true);
  // points that landed in the middle of a neighbour's open edge are added to that edge
  for (let pass = 0; pass < 3; pass++) {
    const r = g * [1, 4, 12][pass], dir = new Set(); for (const G of groups) for (const p of G.list) p.forEach((a, i) => dir.add(a + '_' + p[(i + 1) % p.length])); const open = []; for (const k of dir) { const [a, b] = k.split('_').map(Number); if (!dir.has(b + '_' + a)) open.push([a, b]); }
    if (!open.length) break; const pts = [...new Set(open.flat())], tree = boxTree(pts.map(i => [...v[i], ...v[i]])), put = new Map(), to = new Map();
    if (pass) for (const i of pts) if (!to.has(i)) tree.box([...v[i], ...v[i]], r, x => { const j = pts[x]; if (j !== i && !to.has(j) && len(sub(v[i], v[j])) < r) { to.set(j, i); to.set(i, i); } }); // slivers close up
    for (const [a, b] of open) { const A_ = v[a], D = sub(v[b], A_), l = len(D), u = mul(D, 1 / l), h = []; tree.box(boxOf([A_, v[b]]), r, x => { const i = pts[x]; if (i === a || i === b) return; const w = sub(v[i], A_), t = dot(w, u); if (t > g && t < l - g && len(mad(w, u, -t)) < r) h.push([t, i]); }); if (h.length) put.set(a + '_' + b, h.sort((x, y) => x[0] - y[0]).map(x => x[1])); }
    if (put.size || to.size) for (const G of groups) G.list = G.list.flatMap(p => { let o = p.flatMap((a, i) => [a, ...(put.get(a + '_' + p[(i + 1) % p.length]) || [])]); if (new Set(o).size !== o.length) o = p; if (to.size) { o = o.map(i => to.get(i) ?? i).filter((x, i, l) => x !== l[(i + 1) % l.length]); if (o.length < 3 || new Set(o).size !== o.length) return []; } return [o]; });
  }
  let f = groups.flatMap(G => G.list.length > 1 ? fuseAll(G.list) : G.list);
  // drop leftover points in the middle of straight edges
  const use = new Map(); f.forEach(p => p.forEach((a, i) => { if (origin.has(a)) return; const x = p[(i + p.length - 1) % p.length], y = p[(i + 1) % p.length]; (use.get(a) || use.set(a, []).get(a)).push([x, y]); }));
  const idle = new Set(); for (const [a, l] of use) { if (l.length > 2) continue; const [x, y] = l[0]; if (l[1] && !(l[1][0] === y && l[1][1] === x)) continue; const p = norm(sub(v[a], v[x])), q = norm(sub(v[y], v[a])); if (len(cross(p, q)) < 1e-5 && dot(p, q) > 0) idle.add(a); }
  if (idle.size) f = f.map(p => { const o = p.filter(i => !idle.has(i)); return o.length > 2 ? o : p; });
  return compact({ v, f, e: [] }).mesh;
}

/* ---------- voxel remesh ---------- */
// Even quads over any closed shape. Corner signs come from crossings along each
// grid line, and every cell on the surface gets one vertex at the mean crossing.
export function remesh(m, cells) {
  const b = boxOf(m.v), size = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]); if (!m.f.length || !(size > 0)) return m; const h = size / cells, o = [0, 1, 2].map(i => b[i] - h * [1.50013, 1.50037, 1.50021][i]), N = [0, 1, 2].map(i => Math.ceil((b[i + 3] - b[i]) / h) + 4), [nx, ny, nz] = N, st = [1, nx, nx * ny], total = nx * ny * nz;
  const T = m.f.flatMap(f => triangulate(m, f)).map(t => t.map(i => m.v[i].map((x, k) => (x - o[k]) / h))), hits = [0, 1, 2].map(() => new Map());
  for (let ax = 0; ax < 3; ax++) { const p = (ax + 1) % 3, q = (ax + 2) % 3, H = hits[ax]; for (const [A, B, C] of T) {
    const D = (B[p] - A[p]) * (C[q] - A[q]) - (B[q] - A[q]) * (C[p] - A[p]); if (Math.abs(D) < 1e-12) continue; const x0 = Math.ceil(Math.min(A[p], B[p], C[p])), x1 = Math.floor(Math.max(A[p], B[p], C[p])), y0 = Math.ceil(Math.min(A[q], B[q], C[q])), y1 = Math.floor(Math.max(A[q], B[q], C[q]));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const u = ((x - A[p]) * (C[q] - A[q]) - (y - A[q]) * (C[p] - A[p])) / D, w = ((B[p] - A[p]) * (y - A[q]) - (B[q] - A[q]) * (x - A[p])) / D; if (u < 0 || w < 0 || u + w > 1) continue; const k = y * N[p] + x; (H.get(k) || H.set(k, []).get(k)).push(A[ax] + u * (B[ax] - A[ax]) + w * (C[ax] - A[ax])); } } }
  const inn = new Uint8Array(total); for (const [k, l] of hits[2]) { l.sort((x, y) => x - y); const base = (k % nx) + Math.floor(k / nx) * nx; for (let i = 0; i + 1 < l.length; i += 2) for (let z = Math.ceil(l[i]); z <= l[i + 1]; z++) inn[base + z * st[2]] = 1; }
  const vert = new Int32Array(total).fill(-1), v = [], f = [], sum = [], cnt = [], edges = [];
  const cellV = c => { if (vert[c] < 0) { vert[c] = v.length; v.push(null); sum.push([0, 0, 0]); cnt.push(0); } return vert[c]; };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const c = x + y * nx + z * st[2], P = [x, y, z]; for (let ax = 0; ax < 3; ax++) {
    const d = c + st[ax]; if (inn[c] === inn[d]) continue; const p = (ax + 1) % 3, q = (ax + 2) % 3, l = hits[ax].get(P[q] * N[p] + P[p]) || []; let t = .5; for (const s of l) if (s >= P[ax] && s <= P[ax] + 1) { t = s - P[ax]; break; }
    const at = P.slice(); at[ax] += t; const Q = [c - st[p] - st[q], c - st[q], c, c - st[p]].map(cellV); for (const i of Q) { sum[i] = add(sum[i], at); cnt[i]++; } f.push(inn[c] ? Q : Q.reverse());
  } }
  for (let i = 0; i < v.length; i++) v[i] = sum[i].map((s, k) => s / cnt[i] * h + o[k]); return { v, f, e: [] };
}

/* ---------- decimate ---------- */
// Quadric edge collapse down to a share of the triangles.
export function decimate(m, ratio) {
  const v = m.v.map(p => p.slice()), T = m.f.flatMap(f => triangulate(m, f)).map(t => t.slice()), want = Math.max(4, Math.round(T.length * ratio)); if (want >= T.length) return { v, f: T, e: m.e };
  const Q = v.map(() => new Float64Array(10)), at = v.map(() => new Set()), plane = (q, n, d, w) => { const [a, b, c] = n; [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].forEach((x, i) => { q[i] += x * w; }); };
  const nrm = t => cross(sub(v[t[1]], v[t[0]]), sub(v[t[2]], v[t[0]]));
  T.forEach((t, i) => { const c = nrm(t), w = len(c) / 2, n = norm(c), d = -dot(n, v[t[0]]); for (const a of t) { at[a].add(i); plane(Q[a], n, d, w); } });
  for (const [k, fs] of edgeMap({ v, f: T, e: [] })) if (fs.length === 1) { const [a, b] = everts(k), d = sub(v[b], v[a]), n = norm(cross(d, norm(nrm(T[fs[0]])))), w = dot(d, d) * 20; for (const i of [a, b]) plane(Q[i], n, -dot(n, v[a]), w); }
  const err = (q, [x, y, z]) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const heap = [], ver = new Uint32Array(v.length), up = i => { const x = heap[i]; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= x[0]) break; heap[i] = heap[p]; i = p; } heap[i] = x; }, pop = () => { const r = heap[0], x = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= x[0]) break; heap[i] = heap[c]; i = c; } heap[i] = x; } return r; };
  const offer = (a, b) => {
    const q = Q[a].map((x, i) => x + Q[b][i]), c = [mix(v[a], v[b], .5), v[a], v[b]], A = [[q[0], q[1], q[2]], [q[1], q[4], q[5]], [q[2], q[5], q[7]]], D = dot(A[0], cross(A[1], A[2])), s = Math.abs(q[0] + q[4] + q[7]) / 3; if (Math.abs(D) > 1e-3 * s * s * s) { const r = [-q[3], -q[6], -q[8]], c0 = cross(A[1], A[2]), c1 = cross(A[2], A[0]), c2 = cross(A[0], A[1]); c.unshift(mul(add(add(mul(c0, r[0]), mul(c1, r[1])), mul(c2, r[2])), 1 / D)); }
    let best = c[0], be = Infinity; for (const p of c) { const x = err(q, p); if (x < be) { be = x; best = p; } } const l = sub(v[a], v[b]); heap.push([be + dot(l, l) * 1e-9, a, b, ver[a], ver[b], best]); up(heap.length - 1);
  };
  const near = a => { const o = new Set(); for (const t of at[a]) for (const i of T[t]) if (i !== a) o.add(i); return o; }; for (const k of edgeMap({ v, f: T, e: [] }).keys()) offer(...everts(k)); let left = T.length;
  while (left > want && heap.length) {
    const [, a, b, va, vb, p] = pop(); if (ver[a] !== va || ver[b] !== vb || !at[a].size || !at[b].size) continue; const both = [...at[a]].filter(t => at[b].has(t)), na = near(a), shared = [...near(b)].filter(i => na.has(i)); if (shared.length !== both.length) continue; let ok = true;
    for (const [s, o] of [[a, b], [b, a]]) for (const t of at[s]) { if (at[o].has(t)) continue; const n0 = nrm(T[t]), P = T[t].map(i => i === s ? p : v[i]), n1 = cross(sub(P[1], P[0]), sub(P[2], P[0])); if (dot(norm(n0), norm(n1)) < .2) { ok = false; break; } } if (!ok) continue;
    for (const t of both) { for (const i of T[t]) at[i].delete(t); T[t] = null; left--; } for (const t of at[b]) { T[t] = T[t].map(i => i === b ? a : i); at[a].add(t); } at[b].clear(); v[a] = p; for (let i = 0; i < 10; i++) Q[a][i] += Q[b][i]; ver[a]++; ver[b]++; for (const i of near(a)) offer(a, i);
  }
  return compact({ v, f: T.filter(Boolean), e: [] }).mesh;
}
