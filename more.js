// More of Blender's mesh tools: spin, bisect, symmetrize, clean-up, wire and wall
// from faces, whole-mesh sculpt filters, and a few ways to select.
import * as K from './mesh.js';
import * as MT from './tools.js';
import * as VT from './vert.js';
import { TYPES } from './modifiers.js';
import { closeHoles } from './modmore.js';
import { buried } from './fast.js';

const sel = (mode, it) => ({ mode, set: new Set(it) });
const only = (m, faces) => K.compact({ v: m.v, f: m.f.filter((_, i) => faces.has(i)), e: [] }).mesh;
const without = (m, faces) => K.compact({ v: m.v, f: m.f.filter((_, i) => !faces.has(i)), e: m.e }).mesh;

/* ---------- spin ---------- */
// `turn(p, t)` gives a point after share t of the whole move. Copies, or one skin that follows the turn.
export function spin(m, s, { steps, copies, full, turn }) {
  const old = K.selVerts(m, s); if (!old.size) return null; const faces = K.selFaces(m, s), asFaces = s.mode === 'f' && faces.size > 0, n0 = m.f.length, hadFaces = n0 > 0, rest = new Map([...old].map(i => [i, m.v[i]]));
  if (copies) { let a = m, cur = s; const all = new Set(); for (let t = 1; t <= steps - (full ? 1 : 0); t++) { const r = K.duplicate(a, s); a = r.mesh; const v = a.v.slice(); for (const i of K.selVerts(a, r.sel)) v[i] = turn(v[i], t / steps); a = { ...a, v }; for (const k of r.sel.set) all.add(k); cur = r.sel; } return { mesh: a, sel: all.size ? { mode: s.mode, set: all } : cur }; }
  const edges = asFaces ? null : K.selEdges(m, s); let a = m, cur = s, from = rest; const mid = K.mean([...rest.values()]), go = K.sub(turn(mid, 1 / steps), mid), up = asFaces ? K.norm([...faces].reduce((q, i) => K.add(q, K.faceNormal(m, m.f[i])), [0, 0, 0])) : null, sign = up && K.dot(up, go) < 0 ? -1 : 1;
  for (let t = 1; t <= steps; t++) {
    const r = asFaces ? K.extrudeFaces(a, cur.set, sign * 1e-7, { dir: up && K.len(up) ? up : [0, 0, 1] }) : edges.size ? K.extrudeEdges(a, K.selEdges(a, cur), [0, 0, 0]) : K.extrudeVerts(a, cur.set, [0, 0, 0]);
    // New points sit where the last ring was: find what each one came from, and turn that.
    const v = r.mesh.v.slice(), was = new Map([...from].map(([i, p]) => [K.add(a.v[i], [0, 0, 0]).map(x => x.toFixed(6)).join(), p])), next = new Map(); for (const i of K.selVerts(r.mesh, r.sel)) { const p = was.get(v[i].map(x => x.toFixed(6)).join()) || near(from, a.v, v[i]); v[i] = turn(p, t / steps); next.set(i, p); } from = next; a = { ...r.mesh, v }; cur = r.sel;
  }
  if (full) {
    const last = K.selVerts(a, cur), ends = new Set([...last, ...rest.keys()]); let drop = new Set(); if (asFaces) { drop = new Set(cur.set); a.f.forEach((p, i) => { if (i >= n0 && p.every(k => rest.has(k))) drop.add(i); }); }
    const q = drop.size ? { v: a.v, f: a.f.filter((_, i) => !drop.has(i)), e: a.e } : a, j = VT.mergeNear(q, { mode: 'v', set: ends }, 1e-4); a = K.compact((j || { mesh: q }).mesh).mesh; cur = sel(s.mode);
  }
  if (!hadFaces && a.f.length) a = K.recalcNormals(a); return { mesh: a, sel: cur };
}
const near = (from, v, p) => { let best = null, d = Infinity; for (const [i, q] of from) { const x = K.len(K.sub(v[i], p)); if (x < d) { d = x; best = q; } } return best; };

/* ---------- bisect ---------- */
// Cuts along the plane dot(n, p) = d. `clear` is 0, or the side to throw away (1 in front, -1 behind).
export function bisect(m, faces, n, d, { clear = 0, fill = false } = {}) {
  const r = K.slice(m, n, d, faces); let a = r.mesh; const eps = 1e-5 * Math.max(1, ...m.v.slice(0, 200).map(K.len)), at = p => K.dot(n, p) - d, n0 = m.f.length; if (!r.cuts && !clear) return null;
  if (clear) {
    const gone = new Set(); a.f.forEach((f, i) => { if ((i >= n0 || faces.has(i)) && at(K.faceCenter(a, f)) * clear > eps) gone.add(i); }); if (!gone.size || gone.size === a.f.length) return null;
    a = K.compact({ v: a.v, f: a.f.filter((_, i) => !gone.has(i)), e: a.e.filter(([x, y]) => (at(a.v[x]) + at(a.v[y])) * clear <= eps) }).mesh; if (fill) a = closeHoles(a, Infinity, q => Math.abs(at(q)) < eps);
  }
  const s = new Set(); for (const k of K.edgeMap(a).keys()) { const [x, y] = K.everts(k); if (Math.abs(at(a.v[x])) < eps && Math.abs(at(a.v[y])) < eps) s.add(k); } return { mesh: a, sel: { mode: 'e', set: s } };
}

/* ---------- symmetry ---------- */
const turned = (m, ax) => ({ ...m, v: m.v.map(p => { const q = p.slice(); q[ax] = -q[ax]; return q; }), f: m.f.map(K.flipped) });
// Keeps one half and mirrors it over. side 1 keeps plus, -1 keeps minus.
export function symmetrize(m, ax, side) { const a = side < 0 ? turned(m, ax) : m, h = K.bisect(a, ax); if (!h.f.length) return null; const r = K.mirror(h, ax); return side < 0 ? turned(r, ax) : r; }
// Evens out points that should mirror each other but have drifted a little.
export function snapSym(m, ax, tol) {
  const size = Math.max(tol, 1e-6), cell = p => p.map(x => Math.round(x / size)), grid = new Map(), v = m.v.slice(); m.v.forEach((p, i) => { const k = cell(p).join(); (grid.get(k) || grid.set(k, []).get(k)).push(i); }); let n = 0; const done = new Set();
  m.v.forEach((p, i) => { if (done.has(i)) return; if (Math.abs(p[ax]) <= tol / 2) { if (p[ax]) { const q = p.slice(); q[ax] = 0; v[i] = q; n++; } done.add(i); return; } const w = p.slice(); w[ax] = -w[ax]; const c = cell(w); let b = -1, d = tol; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const j of grid.get([c[0] + x, c[1] + y, c[2] + z].join()) || []) { const l = K.len(K.sub(m.v[j], w)); if (j !== i && !done.has(j) && l <= d) { d = l; b = j; } } if (b < 0) return; done.add(i); done.add(b); if (d < 1e-9) return; const q = K.mix(w, m.v[b], .5), r = q.slice(); r[ax] = -r[ax]; v[b] = q; v[i] = r; n++; }); return n ? { mesh: { ...m, v }, n } : null;
}
// Turns the chosen points over on an axis. `flip(p)` mirrors a point.
export function mirrorSel(m, s, flip) { const vs = K.selVerts(m, s), v = m.v.slice(); if (!vs.size) return null; for (const i of vs) v[i] = flip(v[i]); const torn = m.f.some(p => { const n = p.filter(i => vs.has(i)).length; return n && n < p.length; }); return { mesh: { ...m, v, f: torn ? m.f : m.f.map(p => vs.has(p[0]) ? K.flipped(p) : p) }, sel: s }; }

/* ---------- clean up ---------- */
const area = (m, f) => { let a = [0, 0, 0]; for (let i = 1; i + 1 < f.length; i++) a = K.add(a, K.cross(K.sub(m.v[f[i]], m.v[f[0]]), K.sub(m.v[f[i + 1]], m.v[f[0]]))); return K.len(a) / 2; };
export const loose = m => { const used = new Uint8Array(m.v.length); for (const f of m.f) for (const i of f) used[i] = 1; let n = 0; for (const u of used) if (!u) n++; return n || m.e.length ? { mesh: K.compact({ v: m.v, f: m.f, e: [] }).mesh, n: n || m.e.length } : null; };
export const thin = (m, eps = 1e-9) => { const f = m.f.filter(p => p.length > 2 && new Set(p).size === p.length && area(m, p) > eps); return f.length < m.f.length ? { mesh: K.compact({ v: m.v, f, e: m.e }).mesh, n: m.f.length - f.length } : null; };
const twins = m => { const seen = new Set(), f = m.f.filter(p => { const k = [...p].sort((a, b) => a - b).join(); if (seen.has(k)) return false; seen.add(k); return true; }); return f.length < m.f.length ? { mesh: { ...m, f }, n: m.f.length - f.length } : null; };
const many = (n, t) => n.toLocaleString('en') + ' ' + t + (n === 1 ? '' : 's');
export function cleanAll(m) { const say = [], d = K.mergeByDistance(m, 1e-4); let a = m; if (d.merged) { a = d.mesh; say.push(many(d.merged, 'point') + ' merged'); } for (const [fn, t] of [[thin, 'empty face'], [twins, 'double face'], [loose, 'loose point']]) { const r = fn(a); if (r) { a = r.mesh; say.push(many(r.n, t) + ' deleted'); } } const q = K.recalcNormals(a), turned = q.f.reduce((n, p, i) => n + (p[0] !== a.f[i][0] || p[1] !== a.f[i][1] ? 1 : 0), 0); if (turned) { a = q; say.push(many(turned, 'face') + ' turned outward'); } return say.length ? { mesh: a, say: say.join(', ') } : null; }
const bent = (m, deg) => { const s = new Set(), lim = Math.sin(deg * Math.PI / 180); m.f.forEach((f, i) => { if (f.length < 4) return; const n = K.faceNormal(m, f), c = K.faceCenter(m, f); if (f.some(k => { const d = K.sub(m.v[k], c), l = K.len(d); return l && Math.abs(K.dot(d, n)) / l > lim; })) s.add(i); }); return s; };
export const splitBent = (m, s, deg = 3) => { const b = bent(m, deg), f = K.selFaces(m, s), go = f.size ? new Set([...b].filter(i => f.has(i))) : b; return go.size ? MT.toTris(m, { mode: 'f', set: go }) : null; };
// Pulls every chosen face towards its own plane, a bit at a time.
export function planar(m, s, times = 30) { const f = K.selFaces(m, s), go = [...(f.size ? f : m.f.keys())].filter(i => m.f[i].length > 3); if (!go.length) return null; let v = m.v; for (let t = 0; t < times; t++) { const a = { v, f: m.f }, move = new Map(); for (const i of go) { const p = m.f[i], n = K.faceNormal(a, p), c = K.faceCenter(a, p); for (const k of p) { const q = move.get(k) || move.set(k, [0, 0, 0, 0]).get(k), d = -K.dot(K.sub(v[k], c), n); for (let j = 0; j < 3; j++) q[j] += n[j] * d; q[3]++; } } v = v.slice(); for (const [k, q] of move) v[k] = K.add(v[k], K.mul(q, .8 / q[3])); } return { mesh: { ...m, v }, sel: s }; }
export const limited = m => { const r = TYPES.planar.run(m, { a: 5 }, {}); return r.f.length < m.f.length ? { mesh: r } : null; };
export const fillHoles = m => { const r = closeHoles(m, Infinity); return r.f.length > m.f.length ? { mesh: r, sel: sel('f', [...r.f.keys()].slice(m.f.length)), n: r.f.length - m.f.length } : null; };

/* ---------- from faces ---------- */
const swap = (m, s, fn) => { const f = K.selFaces(m, s); if (!f.size) return null; const r = fn(only(m, f)), rest = without(m, f), a = K.concat(rest, r); return { mesh: a, sel: sel('f', [...a.f.keys()].slice(rest.f.length)) }; };
export const wire = (m, s, t) => swap(m, s, q => TYPES.wireframe.run(q, { t }, {})), wall = (m, s, t, off) => swap(m, s, q => TYPES.solidify.run(q, { t, off }, {}));

/* ---------- select ---------- */
const allF = (m, fn) => { const s = new Set(); m.f.forEach((f, i) => { if (!f.hd && fn(f, i)) s.add(i); }); return { mode: 'f', set: s }; };
export const bySides = (m, test) => allF(m, f => test(f.length));
export const poles = m => { const n = new Uint16Array(m.v.length); for (const k of K.edgeMap(m).keys()) for (const i of K.everts(k)) n[i]++; return sel('v', [...n.keys()].filter(i => n[i] && n[i] !== 4)); };
export const looseV = m => { const used = new Uint8Array(m.v.length); for (const f of m.f) for (const i of f) used[i] = 1; return sel('v', [...used.keys()].filter(i => !used[i])); };
// Faces buried inside: every edge is shared with two or more others.
export const inner = m => { const em = K.edgeMap(m); return allF(m, f => f.every((a, i) => (em.get(K.ekey(a, f[(i + 1) % f.length])) || []).length > 2)); };
export const side = (m, mode, ax, sign) => mode === 'f' ? allF(m, f => K.faceCenter(m, f)[ax] * sign > 1e-5) : mode === 'v' ? sel('v', [...m.v.keys()].filter(i => m.v[i][ax] * sign > -1e-5)) : sel('e', [...K.edgeMap(m).keys()].filter(k => K.everts(k).every(i => m.v[i][ax] * sign > -1e-5)));
export const facing = (m, ax, sign) => allF(m, f => K.faceNormal(m, f)[ax] * sign > .5);
// Keeps every other one of a row of edges or faces, going round from the first.
export const nth = (m, s) => { const l = [...s.set]; if (l.length < 2) return null; const near = new Map(), key = s.mode === 'v' ? i => [i] : s.mode === 'e' ? k => K.everts(k) : i => m.f[i]; const by = new Map(); for (const x of l) for (const v of key(x)) (by.get(v) || by.set(v, []).get(v)).push(x); if (s.mode === 'v') for (const k of K.edgeMap(m).keys()) { const [a, b] = K.everts(k); if (s.set.has(a) && s.set.has(b)) { (near.get(a) || near.set(a, []).get(a)).push(b); (near.get(b) || near.set(b, []).get(b)).push(a); } } else for (const x of l) { const c = new Map(); for (const v of key(x)) for (const y of by.get(v)) if (y !== x) c.set(y, (c.get(y) || 0) + 1); near.set(x, [...c].filter(([, n]) => n >= (s.mode === 'f' ? 2 : 1)).map(q => q[0])); } const tone = new Map(); for (const x of l) { if (tone.has(x)) continue; tone.set(x, 0); const q = [x]; while (q.length) { const a = q.shift(); for (const b of near.get(a) || []) if (!tone.has(b)) { tone.set(b, 1 - tone.get(a)); q.push(b); } } } return sel(s.mode, l.filter(x => !tone.get(x))); };

/* ---------- filters for the whole sculpt ---------- */
export const FILTERS = { smooth: ['Smooth', 'relax', .5], sharpen: ['Sharpen', 'bSharp', .4], slip: ['Relax the grid', 'bSlip', .6], inflate: ['Inflate', 'fatten', .1], random: ['Roughen', 'prop', .1], sphere: ['Towards a sphere', 'ball', .3], detail: ['Boost details', 'bCrease', .5] };
// `mk` is the mask (255 stays put). Hidden parts stay as they are.
export function filter(m, kind, a, times, mk) {
  const n = m.v.length, { at, to } = K.edgeMap(m).near, shut = buried(m), P = new Float64Array(n * 3); m.v.forEach((p, i) => { P[i * 3] = p[0]; P[i * 3 + 1] = p[1]; P[i * 3 + 2] = p[2]; }); const free = i => shut?.[i] ? 0 : mk ? 1 - mk[i * 4] / 255 : 1;
  const avg = (Q, O) => { for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0; const c = at[i + 1] - at[i]; if (!c) { O[i * 3] = Q[i * 3]; O[i * 3 + 1] = Q[i * 3 + 1]; O[i * 3 + 2] = Q[i * 3 + 2]; continue; } for (let k = at[i]; k < at[i + 1]; k++) { const j = to[k] * 3; x += Q[j]; y += Q[j + 1]; z += Q[j + 2]; } O[i * 3] = x / c; O[i * 3 + 1] = y / c; O[i * 3 + 2] = z / c; } return O; };
  const put = T => { for (let i = 0; i < n; i++) { const f = free(i) * a; if (f) for (let k = i * 3; k < i * 3 + 3; k++) P[k] += (T[k] - P[k]) * f; } };
  if (kind === 'smooth' || kind === 'slip') { const T = new Float64Array(n * 3); for (let t = 0; t < times; t++) { avg(P, T); if (kind === 'slip') { const N = K.vertNormals(mesh()); for (let i = 0; i < n; i++) { const q = N[i], k = i * 3, u = (T[k] - P[k]) * q[0] + (T[k + 1] - P[k + 1]) * q[1] + (T[k + 2] - P[k + 2]) * q[2]; T[k] -= q[0] * u; T[k + 1] -= q[1] * u; T[k + 2] -= q[2] * u; } } put(T); } }
  else if (kind === 'sharpen' || kind === 'detail') { const T = new Float64Array(n * 3), B = P.slice(); let Q = B; for (let t = 0; t < (kind === 'detail' ? times * 3 : times); t++) Q = avg(Q, new Float64Array(n * 3)); for (let k = 0; k < n * 3; k++) T[k] = 2 * B[k] - Q[k]; put(T); }
  else { let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of m.v) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } const c = K.mix(lo, hi, .5), size = K.len(K.sub(hi, lo)) / 2, N = kind === 'sphere' ? null : K.vertNormals(m); let R = 0; if (kind === 'sphere') { for (const p of m.v) R += K.len(K.sub(p, c)); R /= n; } let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const r = kind === 'random' ? rnd() * 2 - 1 : 1, f = free(i) * a; if (!f) continue; const k = i * 3; if (kind === 'sphere') { const d = K.sub(m.v[i], c), l = K.len(d) || 1; for (let j = 0; j < 3; j++) P[k + j] += (c[j] + d[j] / l * R - P[k + j]) * f; } else for (let j = 0; j < 3; j++) P[k + j] += N[i][j] * f * r * size * (kind === 'random' ? .2 : .5); } }
  function mesh() { return { ...m, v: Array.from({ length: n }, (_, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]) }; } return mesh();
}
