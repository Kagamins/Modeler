// More edge and face tools. Same rules as mesh.js: nothing is changed in place, and
// new faces take over texture corners and seams from the faces they came out of.
import * as K from './mesh.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix, ekey, everts, edgeMap, within, like } = K;

/* ---------- edges ---------- */
// Opens the mesh along edges. The points on them are doubled where the sides come apart.
export function splitEdges(m, edges) {
  const em = edgeMap(m), v = m.v.slice(), fan = new Map(), hot = new Set(); for (const k of edges) if (em.get(k)?.length > 1) for (const i of everts(k)) hot.add(i); if (!hot.size) return null;
  m.f.forEach((p, fi) => { for (const i of p) if (hot.has(i)) (fan.get(i) || fan.set(i, []).get(i)).push(fi); }); const to = new Map(), born = new Set();
  for (const [i, fs] of fan) { const left = new Set(fs); let first = true; while (left.size) { const q = [left.values().next().value]; left.delete(q[0]); for (let x = 0; x < q.length; x++) { const p = m.f[q[x]], j = p.indexOf(i); for (const n of [p[(j + 1) % p.length], p[(j + p.length - 1) % p.length]]) { const k = ekey(i, n); if (edges.has(k)) continue; for (const g of em.get(k)) if (left.has(g)) { left.delete(g); q.push(g); } } } if (first) { first = false; continue; } const c = v.push(m.v[i]) - 1; born.add(c); for (const g of q) (to.get(g) || to.set(g, new Map()).get(g)).set(i, c); } }
  if (!born.size) return null; const f = m.f.map((p, fi) => { const t = to.get(fi); return t ? like(p.map(i => t.get(i) ?? i), p) : p; }), mesh = { v, f, e: m.e }, keep = new Set([...edges].flatMap(everts).concat([...born])); return { mesh, sel: K.convertSel(mesh, { mode: 'v', set: keep }, 'e') };
}
// Turns the edge between two faces to the next pair of corners.
export function rotateEdges(m, edges, back) {
  let o = m; const set = new Set(); let hit = false;
  for (const k of edges) {
    const fs = edgeMap(o).get(k); if (fs?.length !== 2) continue; const [a, b] = everts(k); let [A, B] = fs.map(i => o.f[i]), ia = A.indexOf(a); if (A[(ia + 1) % A.length] !== b) { [A, B] = [B, A]; ia = A.indexOf(a); if (A[(ia + 1) % A.length] !== b) continue; } const ib = B.indexOf(b); if (B[(ib + 1) % B.length] !== a) continue;
    const r1 = Array.from({ length: A.length - 1 }, (_, i) => A[(ia + 1 + i) % A.length]), r2 = Array.from({ length: B.length - 1 }, (_, i) => B[(ib + 1 + i) % B.length]), ring = [...r1, ...r2], n = ring.length, s = back ? n - 1 : 1, x = ring[s], y = ring[(r1.length + s) % n]; if (x === y || edgeMap(o).has(ekey(x, y))) continue;
    if (A.uv && B.uv) { const at = (p, i) => { const j = p.indexOf(i) * 2; return [p.uv[j], p.uv[j + 1]]; }, d = [a, b].map(i => { const u = at(A, i), w = at(B, i); return Math.abs(u[0] - w[0]) + Math.abs(u[1] - w[1]); }); if (d[0] + d[1] < 1e-5) ring.uv = [...r1.flatMap(i => at(A, i)), ...r2.flatMap(i => at(B, i))]; }
    const cut = (i, j) => { const q = []; for (let t = i; ; t = (t + 1) % n) { q.push(ring[t]); if (t === j) break; } return within(q, ring); }, p = ring.indexOf(x), q = ring.indexOf(y), F1 = cut(p, q), F2 = cut(q, p); o = { ...o, f: o.f.map(z => z === A ? F1 : z === B ? F2 : z) }; set.add(ekey(x, y)); hit = true;
  }
  return hit ? { mesh: o, sel: { mode: 'e', set } } : null;
}
// Every connected run of picked edges shrinks to one point.
export function collapse(m, edges) {
  const to = new Map(), f = x => { while (to.has(x)) x = to.get(x); return x; }; for (const k of edges) { const [a, b] = everts(k).map(f); if (a !== b) to.set(Math.max(a, b), Math.min(a, b)); } if (!to.size) return null; const g = new Map(); for (const k of edges) for (const i of everts(k)) { const r = f(i); (g.get(r) || g.set(r, new Set()).get(r)).add(i); }
  const v = m.v.slice(); for (const [r, s] of g) v[r] = K.mean([...s].map(i => m.v[i])); const c = K.compact(K.remap({ ...m, v }, f), i => g.has(i)); return { mesh: c.mesh, sel: { mode: 'v', set: new Set([...g.keys()].map(i => c.map.get(i))) } };
}
// A new edge beside each picked edge, a share t of the way across the faces around it.
export function offsetLoop(m, edges, t) {
  const v = m.v.slice(), pts = new Map(), mixOf = new Map(), at = i => mixOf.get(i), plan = new Map(), point = (a, b) => { const k = a + '_' + b; if (!pts.has(k)) { const u = Math.min(t, pts.has(b + '_' + a) || edges.size && both(a, b) ? .499 : .98), i = v.push(mix(m.v[a], m.v[b], u)) - 1; mixOf.set(i, [[a, 1 - u], [b, u]]); pts.set(k, i); } return pts.get(k); }, hot = new Set([...edges].flatMap(everts)), both = (a, b) => hot.has(a) && hot.has(b);
  m.f.forEach((p, fi) => { const n = p.length, l = p.map((a, i) => i).filter(i => edges.has(ekey(p[i], p[(i + 1) % n]))); if (!l.length || n < 3 || l.some(i => l.includes((i + 1) % n))) return; plan.set(fi, l.map(i => { const a = p[i], b = p[(i + 1) % n], c = p[(i + 2) % n], d = p[(i + n - 1) % n]; return n === 3 ? [a, b, point(b, c), point(a, c)] : [a, b, point(b, c), point(a, d)]; })); });
  if (!plan.size) return null; const f = [], set = new Set();
  m.f.forEach((p, fi) => {
    const n = p.length, full = []; p.forEach((a, i) => { const b = p[(i + 1) % n], x = pts.get(a + '_' + b), y = pts.get(b + '_' + a); full.push(a); if (x !== undefined) full.push(x); if (y !== undefined) full.push(y); }); const l = plan.get(fi); if (!l) return f.push(full.length === n ? p : within(full, p, at)); let rest = full;
    for (const q of l) { f.push(within(q, p, at)); set.add(ekey(q[2], q[3])); rest = rest.filter(i => i !== q[0] && i !== q[1]); } if (rest.length > 2) f.push(within(rest, p, at));
  }); const e = m.e; return { mesh: { v, f, e }, sel: { mode: 'e', set } };
}

/* ---------- faces ---------- */
// The picked edges or points as one closed ring, in order.
export function ringOf(m, sel) {
  const near = new Map(), es = sel.mode === 'f' ? null : K.selEdges(m, sel); if (sel.mode === 'f') { const fs = sel.set, s = new Set(); for (const [k, l] of edgeMap(m)) if (l.filter(i => fs.has(i)).length === 1) s.add(k); return ringOf(m, { mode: 'e', set: s }); }
  for (const k of es) { const [a, b] = everts(k); (near.get(a) || near.set(a, []).get(a)).push(b); (near.get(b) || near.set(b, []).get(b)).push(a); } if (near.size < 3 || [...near.values()].some(l => l.length !== 2)) return null; const s = near.keys().next().value, r = [s]; let p = -1, c = s; for (;;) { const n = near.get(c).find(x => x !== p); p = c; c = n; if (c === s || r.length > near.size) break; r.push(c); } return r.length === near.size ? r : null;
}
// Fills an even ring with quads. span is the number of quads one way, turn moves the corners along.
export function gridFill(m, ring, span, turn = 0) {
  const n = ring.length; if (n < 4 || n % 2) return null; const a = Math.max(1, Math.min(n / 2 - 1, span)), b = n / 2 - a; let r = ring; { let best = 0, w = -2; for (let i = 0; i < n; i++) { const p = m.v[ring[i]], u = norm(sub(p, m.v[ring[(i + n - 1) % n]])), q = norm(sub(m.v[ring[(i + 1) % n]], p)), c = -dot(u, q); if (c > w + 1e-4) { w = c; best = i; } } const s = ((best + turn) % n + n) % n; r = ring.map((_, i) => ring[(i + s) % n]); }
  { const f = edgeMap(m).get(ekey(r[0], r[1]))?.map(i => m.f[i])[0]; if (f && f[(f.indexOf(r[0]) + 1) % f.length] === r[1]) r = [r[0], ...r.slice(1).reverse()]; } // against the neighbours, so the new faces point the same way
  const v = m.v.slice(), id = Array.from({ length: b + 1 }, () => new Array(a + 1)); for (let i = 0; i <= a; i++) { id[0][i] = r[i]; id[b][a - i] = r[(a + b + i) % n]; } for (let j = 0; j <= b; j++) { id[j][a] = r[a + j]; id[b - j][0] = r[(2 * a + b + j) % n]; }
  const P = (j, i) => m.v[id[j][i]]; for (let j = 1; j < b; j++) for (let i = 1; i < a; i++) { const s = i / a, t = j / b, c = add(mul(P(0, 0), (1 - s) * (1 - t)), add(mul(P(0, a), s * (1 - t)), add(mul(P(b, 0), (1 - s) * t), mul(P(b, a), s * t)))), p = sub(add(mix(P(0, i), P(b, i), t), mix(P(j, 0), P(j, a), s)), c); id[j][i] = v.push(p) - 1; }
  const f = m.f.slice(), set = new Set(); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { set.add(f.length); f.push([id[j][i], id[j][i + 1], id[j + 1][i + 1], id[j + 1][i]]); } const made = new Set(); for (const i of set) f[i].forEach((x, k, p) => made.add(ekey(x, p[(k + 1) % 4]))); return { mesh: { v, f, e: m.e.filter(([x, y]) => !made.has(ekey(x, y))) }, sel: { mode: 'f', set } };
}
const plane = pts => { const c = K.mean(pts); let n = [0, 0, 0]; const r = pts.map(p => sub(p, c)); for (let i = 0; i < r.length; i++) for (let j = i + 1; j < Math.min(r.length, i + 40); j++) { let x = cross(r[i], r[j]); if (dot(x, n) < 0) x = mul(x, -1); n = add(n, x); } return { c, n: norm(n), r }; };
export function flatten(m, sel) { const s = [...K.selVerts(m, sel)]; if (s.length < 4) return null; const fs = K.selFaces(m, sel); let { c, n } = plane(s.slice(0, 400).map(i => m.v[i])); if (fs.size) { let k = [0, 0, 0]; for (const i of fs) k = add(k, K.faceNormal(m, m.f[i])); if (len(k) > 1e-6) n = norm(k); } if (!len(n)) return null; c = K.mean(s.map(i => m.v[i])); const v = m.v.slice(); for (const i of s) v[i] = mad(v[i], n, -dot(sub(v[i], c), n)); return { mesh: { ...m, v }, sel }; }
// Points of a ring, spread evenly on a circle around their middle.
export function circle(m, sel) {
  const r = ringOf(m, sel); if (!r) return null; const { c, n, r: d } = plane(r.map(i => m.v[i])); if (!len(n)) return null; const R = d.reduce((a, q) => a + len(sub(q, mul(n, dot(q, n)))), 0) / d.length, u = norm(sub(d[0], mul(n, dot(d[0], n)))), w = cross(n, u), v = m.v.slice(), N = r.length, dir = Math.sign(dot(cross(d[0], d[1]), n)) || 1; let off = 0; { let x = 0, y = 0; d.forEach((q, i) => { const a = Math.atan2(dot(q, w), dot(q, u)) - dir * i / N * 2 * Math.PI; x += Math.cos(a); y += Math.sin(a); }); off = Math.atan2(y, x); }
  r.forEach((i, k) => { const a = off + dir * k / N * 2 * Math.PI; v[i] = add(c, add(mul(u, Math.cos(a) * R), mul(w, Math.sin(a) * R))); }); return { mesh: { ...m, v }, sel };
}

/* ---------- picking ---------- */
export function rings(m, edges) { const s = new Set(); for (const k of edges) if (!s.has(k)) for (const [a, b] of K.edgeRing(m, k).ring) s.add(ekey(a, b)); return s; }
export function loops(m, edges) { const s = new Set(); for (const k of edges) if (!s.has(k)) for (const e of K.edgeLoop(m, k)) s.add(e); return s; }
// The shortest way between two points, edges or faces, as things of the same kind.
export function path(m, mode, a, b) {
  const em = edgeMap(m), dist = new Map(), from = new Map(), heap = [], push = (d, i) => { heap.push([d, i]); let c = heap.length - 1; while (c) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let c = 0; for (;;) { let q = c * 2 + 1; if (q >= heap.length) break; if (q + 1 < heap.length && heap[q + 1][0] < heap[q][0]) q++; if (heap[c][0] <= heap[q][0]) break; [heap[c], heap[q]] = [heap[q], heap[c]]; c = q; } } return t; };
  const V = mode !== 'f', start = V ? mode === 'v' ? [a] : everts(a) : [a], goal = new Set(V ? mode === 'v' ? [b] : everts(b) : [b]), C = V ? null : new Map(), mid = i => { if (!C.has(i)) C.set(i, K.faceCenter(m, m.f[i])); return C.get(i); }; for (const i of start) { dist.set(i, 0); push(0, i); } let end = null;
  while (heap.length) { const [d, i] = pop(); if (d > dist.get(i)) continue; if (goal.has(i)) { end = i; break; } const near = V ? em.near.of(i) : m.f[i].flatMap((x, k, p) => em.get(ekey(x, p[(k + 1) % p.length])).filter(g => g !== i)); for (const j of near) { const n = d + (V ? len(sub(m.v[i], m.v[j])) : len(sub(mid(i), mid(j)))); if (n < (dist.get(j) ?? Infinity)) { dist.set(j, n); from.set(j, i); push(n, j); } } }
  if (end === null) return null; const l = [end]; while (from.has(l.at(-1))) l.push(from.get(l.at(-1))); if (mode !== 'e') return new Set(l); const s = new Set([a, b]); for (let i = 1; i < l.length; i++) s.add(ekey(l[i], l[i - 1])); return s;
}
