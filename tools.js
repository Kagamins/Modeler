// Shapes with settings, edge slide, face clean-up and ways to select.
// Same rules as mesh.js: nothing is changed in place.
import * as K from './mesh.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix, ekey, everts, edgeMap } = K;

/* ---------- shapes ---------- */
export const SHAPES = {
  cube: { name: 'Cube', p: { size: 2 } }, plane: { name: 'Plane', p: { size: 2 } }, grid: { name: 'Grid', p: { size: 2, seg: 10 } }, circle: { name: 'Circle', p: { r: 1, seg: 24 } },
  sphere: { name: 'Sphere', p: { r: 1, seg: 24, rings: 12 }, auto: true }, ico: { name: 'Ico sphere', p: { r: 1, div: 2 }, auto: true }, cylinder: { name: 'Cylinder', p: { r: 1, h: 2, seg: 24 }, auto: true },
  cone: { name: 'Cone', p: { r: 1, r2: 0, h: 2, seg: 24 }, auto: true }, tube: { name: 'Tube', p: { r: 1, r2: .7, h: 2, seg: 24 }, auto: true }, torus: { name: 'Torus', p: { r: 1, r2: .3, seg: 32, rings: 12 }, auto: true }
};
export function shape(kind, p) {
  const v = [], f = [], T = Math.PI * 2, n = Math.max(3, p.seg || 24);
  const ring = (r, z) => { const s = v.length; for (let i = 0; i < n; i++) v.push([Math.cos(i / n * T) * r, Math.sin(i / n * T) * r, z]); return s; };
  const wall = (a, b) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([a + i, a + j, b + j, b + i]); } }, cap = (a, up) => f.push(Array.from({ length: n }, (_, i) => up ? a + i : a + n - 1 - i));
  const sized = m => ({ ...m, v: m.v.map(q => [q[0] * (p.r || p.size / 2), q[1] * (p.r || p.size / 2), q[2] * (p.h ? p.h / 2 : p.r || p.size / 2)]) });
  if (kind === 'cone' && p.r2 > 0) { const a = ring(p.r, -p.h / 2), b = ring(p.r2, p.h / 2); wall(a, b); cap(b, true); cap(a); return { v, f, e: [] }; }
  if (kind === 'tube') { const q = Math.min(p.r2, p.r * .999), a = ring(p.r, -p.h / 2), b = ring(p.r, p.h / 2), c = ring(q, p.h / 2), d = ring(q, -p.h / 2); wall(a, b); wall(b, c); wall(c, d); wall(d, a); return { v, f, e: [] }; }
  if (kind === 'torus') {
    const k = Math.max(3, p.rings); for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = i / n * T, b = j / k * T, r = p.r + p.r2 * Math.cos(b); v.push([Math.cos(a) * r, Math.sin(a) * r, p.r2 * Math.sin(b)]); }
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const i2 = (i + 1) % n, j2 = (j + 1) % k; f.push([i * k + j, i2 * k + j, i2 * k + j2, i * k + j2]); } return { v, f, e: [] };
  }
  if (kind === 'ico') {
    const g = (1 + Math.sqrt(5)) / 2; for (const [a, b] of [[-1, g], [1, g], [-1, -g], [1, -g]]) v.push([a, b, 0]); for (const [a, b] of [[-1, g], [1, g], [-1, -g], [1, -g]]) v.push([0, a, b]); for (const [a, b] of [[g, -1], [g, 1], [-g, -1], [-g, 1]]) v.push([a, 0, b]);
    let t = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let d = 1; d < p.div; d++) { const mid = new Map(), m = (a, b) => { const k = ekey(a, b); if (!mid.has(k)) mid.set(k, v.push(norm(add(v[a], v[b]))) - 1); return mid.get(k); }; if (d === 1) v.forEach((q, i) => { v[i] = norm(q); }); t = t.flatMap(([a, b, c]) => { const x = m(a, b), y = m(b, c), z = m(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
    return { v: v.map(q => mul(norm(q), p.r)), f: t, e: [] };
  }
  return sized(K.primitive(kind, { segments: p.seg, rings: p.rings }));
}

/* ---------- edge slide ---------- */
// For every vertex on the selected edges: the way to one side and the way to the other.
export function slideRails(m, edges) {
  const em = edgeMap(m), at = new Map(), out = new Map(), todo = new Set(edges), side = new Map();
  for (const k of edges) for (const i of everts(k)) (at.get(i) || at.set(i, []).get(i)).push(k);
  const face = (a, b) => em.get(ekey(a, b)).map(i => m.f[i]).find(f => f[(f.indexOf(a) + 1) % f.length] === b);
  const note = (v, s, to) => { if (to === undefined || edges.has(ekey(v, to))) return; const q = side.get(v) || side.set(v, [[], []]).get(v); if (!q[s].includes(to)) q[s].push(to); };
  const walk = (a, b) => { // a -> b, the first side on its left
    todo.delete(ekey(a, b)); const l = face(a, b), r = face(b, a);
    if (l) { const i = l.indexOf(a), n = l.length; note(a, 0, l[(i + n - 1) % n]); note(b, 0, l[(i + 2) % n]); } if (r) { const i = r.indexOf(b), n = r.length; note(b, 1, r[(i + n - 1) % n]); note(a, 1, r[(i + 2) % n]); }
  };
  while (todo.size) {
    const [a, b] = everts(todo.values().next().value), q = [[a, b]];
    while (q.length) { const [x, y] = q.pop(); if (!todo.has(ekey(x, y))) continue; walk(x, y); if (at.get(y).length === 2) for (const k of at.get(y)) if (todo.has(k)) { const [i, j] = everts(k); q.push([y, i === y ? j : i]); } if (at.get(x).length === 2) for (const k of at.get(x)) if (todo.has(k)) { const [i, j] = everts(k); q.push([i === x ? j : i, x]); } }
  }
  for (const [v, s] of side) out.set(v, s.map(l => l.length ? sub(K.mean(l.map(i => m.v[i])), m.v[v]) : null));
  return out;
}
export function slide(m, rails, t, even, clip) {
  const v = m.v.slice(), s = t < 0 ? 1 : 0, u = Math.abs(t); let short = Infinity; if (even) for (const r of rails.values()) if (r[s]) short = Math.min(short, len(r[s]));
  for (const [i, r] of rails) { const d = r[s]; if (!d) continue; const q = mad(m.v[i], d, even ? u * short / (len(d) || 1) : u); if (clip) for (let a = 0; a < 3; a++) if (clip & (1 << a) && (Math.abs(m.v[i][a]) < 1e-3 || q[a] * m.v[i][a] <= 0)) q[a] = 0; v[i] = q; }
  return { ...m, v };
}

/* ---------- faces ---------- */
export function poke(m, sel) {
  const fs = K.selFaces(m, sel); if (!fs.size) return null; const v = m.v.slice(), f = [], set = new Set();
  m.f.forEach((p, i) => { if (!fs.has(i)) return f.push(p); const c = v.push(K.faceCenter(m, p)) - 1; p.forEach((a, k) => { set.add(f.length); f.push(K.within([a, p[(k + 1) % p.length], c], p, () => p.map(i => [i, 1 / p.length]))); }); }); return { mesh: { v, f, e: m.e }, sel: { mode: 'f', set } };
}
export function toTris(m, sel) {
  const fs = K.selFaces(m, sel); if (![...fs].some(i => m.f[i].length > 3)) return null; const f = [], set = new Set();
  m.f.forEach((p, i) => { if (!fs.has(i)) return f.push(p); for (const t of K.triangulate(m, p)) { set.add(f.length); f.push(p.length < 4 ? p : K.within(t, p)); } }); return { mesh: { v: m.v, f, e: m.e }, sel: { mode: 'f', set } };
}
export function toQuads(m, sel) {
  const fs = K.selFaces(m, sel), some = [...fs]; if (!some.length) return null; const r = K.trisToQuads({ v: m.v, f: some.map(i => m.f[i]), e: [] }); if (r.f.length === some.length) return null;
  const f = m.f.filter((_, i) => !fs.has(i)), n = f.length; for (const q of r.f) f.push(q); return { mesh: { v: m.v, f, e: m.e }, sel: { mode: 'f', set: new Set(r.f.map((_, i) => n + i)) } };
}

/* ---------- selecting ---------- */
const E = set => ({ mode: 'e', set }), W = set => ({ mode: 'f', set });
export function sharpEdges(m, deg = 30) { const lim = Math.cos(deg * Math.PI / 180), N = m.f.map(f => K.faceNormal(m, f)), s = new Set(); for (const [k, fs] of edgeMap(m)) if (fs.length === 2 && dot(N[fs[0]], N[fs[1]]) < lim) s.add(k); return E(s); }
export function openEdges(m) { const s = new Set(); for (const [k, fs] of edgeMap(m)) if (fs.length !== 2) s.add(k); return E(s); } // borders, loose edges and edges shared by three or more
export function regionBorder(m, sel) { const f = K.selFaces(m, sel), s = new Set(); for (const [k, fs] of edgeMap(m)) if (fs.some(i => f.has(i)) && (fs.length < 2 || fs.some(i => !f.has(i)))) s.add(k); return E(s); }
export function linked(m, sel) { return K.convertSel(m, { mode: 'v', set: K.linkedVerts(m, [...K.selVerts(m, sel)]) }, sel.mode); }
export function random(m, sel, share = .5, rnd = Math.random) { const all = sel.set.size ? sel.set : sel.mode === 'v' ? m.v.keys() : sel.mode === 'f' ? m.f.keys() : edgeMap(m).keys(), s = new Set(); for (const i of all) if (rnd() < share) s.add(i); return { mode: sel.mode, set: s }; }
// Every other face, walking outwards across edges.
export function checker(m, sel) { const fs = K.selFaces(m, sel), from = fs.size ? fs : new Set(m.f.keys()), em = edgeMap(m), tone = new Map(); for (const a of from) { if (tone.has(a)) continue; tone.set(a, 0); const q = [a]; for (let i = 0; i < q.length; i++) { const p = m.f[q[i]]; p.forEach((x, k) => { for (const n of em.get(ekey(x, p[(k + 1) % p.length]))) if (from.has(n) && !tone.has(n)) { tone.set(n, 1 - tone.get(q[i])); q.push(n); } }); } } return W(new Set([...tone].filter(([, t]) => !t).map(([i]) => i))); }
// Faces reached from the selection without turning more than `deg` between neighbours.
export function flatLinked(m, sel, deg = 5) { const lim = Math.cos(deg * Math.PI / 180), em = edgeMap(m), s = new Set(K.selFaces(m, sel)), q = [...s], N = new Map(), nn = i => { if (!N.has(i)) N.set(i, K.faceNormal(m, m.f[i])); return N.get(i); }; while (q.length) { const i = q.pop(), p = m.f[i]; p.forEach((x, k) => { for (const n of em.get(ekey(x, p[(k + 1) % p.length]))) if (!s.has(n) && dot(nn(i), nn(n)) > lim) { s.add(n); q.push(n); } }); } return W(s); }
const area = (m, f) => { let s = [0, 0, 0]; for (let i = 1; i + 1 < f.length; i++) s = add(s, cross(sub(m.v[f[i]], m.v[f[0]]), sub(m.v[f[i + 1]], m.v[f[0]]))); return len(s) / 2; };
export const LIKE = {
  sides: ['f', 'Same number of sides', (m, i) => m.f[i].length, 0], area: ['f', 'Same area', (m, i) => area(m, m.f[i]), .03], facing: ['f', 'Facing the same way', (m, i) => K.faceNormal(m, m.f[i]), .02],
  length: ['e', 'Same length', (m, k) => { const [a, b] = everts(k); return len(sub(m.v[a], m.v[b])); }, .02], along: ['e', 'Same direction', (m, k) => { const [a, b] = everts(k); return norm(sub(m.v[a], m.v[b])); }, .01], edges: ['v', 'Same number of edges', (m, i) => edgeMap(m).near.of(i).length, 0]
};
export function similar(m, sel, how) {
  const [mode, , val, tol] = LIKE[how]; if (sel.mode !== mode || !sel.set.size) return null; const want = [...sel.set].slice(0, 200).map(i => val(m, i)), s = new Set(), all = mode === 'v' ? m.v.keys() : mode === 'f' ? m.f.keys() : edgeMap(m).keys();
  const same = (a, b) => Array.isArray(a) ? (how === 'along' ? Math.abs(dot(a, b)) : dot(a, b)) > 1 - tol : Math.abs(a - b) <= tol * Math.max(a, b); for (const i of all) { const x = val(m, i); if (want.some(w => same(x, w))) s.add(i); } return { mode, set: s };
}
