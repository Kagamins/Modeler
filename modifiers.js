// The modifier stack. An object holds `mods`, an ordered list of
//   { id, type, on, open, ...settings }
// and evalStack runs the base mesh through every entry that is switched on.
import * as K from './mesh.js';
import { boolean, remesh, decimate } from './solid.js';
import { inherit, project } from './uv.js';
import { via, viaOf } from './vmap.js';
import { MORE, lineOf, need } from './modmore.js';
import { NEW } from './modnew.js';

export const LIMIT = 1200000; // faces a stack may produce before it is cut short
const N = (k, name, step, x = {}) => ({ k, name, step, kind: 'num', ...x }), C = (k, name, opts, x = {}) => ({ k, name, opts, kind: 'choice', ...x }), B = (k, name, x = {}) => ({ k, name, kind: 'bool', ...x });
const AXIS = [[0, 'X'], [1, 'Y'], [2, 'Z']], int = (min, max) => ({ min, max, int: true });
const spanOf = m => { const lo = [1e99, 1e99, 1e99], hi = [-1e99, -1e99, -1e99]; for (const p of m.v) for (let i = 0; i < 3; i++) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; } return { lo, hi, d: hi.map((h, i) => Math.max(0, h - lo[i])) }; };
const move = (m, fn) => ({ ...m, v: m.v.map(fn) }), all = m => m.v.keys(), rnd = x => +x.toPrecision(2);
const tooBig = n => { if (n > LIMIT) throw new Error('Skipped: it would make ' + Math.round(n / 1000) + 'k faces'); };

/* smooth value noise for Displace */
const hash = (x, y, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
function noise([x, y, z], s) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = t => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - i), v = f(y - j), w = f(z - k), l = (a, b, t) => a + (b - a) * t, h = (a, b, c) => hash(i + a, j + b, k + c, s); return l(l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v), l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w); }
const turn = (p, ax, t) => { const a = (ax + 1) % 3, b = (ax + 2) % 3, c = Math.cos(t), s = Math.sin(t), q = p.slice(); q[a] = p[a] * c - p[b] * s; q[b] = p[a] * s + p[b] * c; return q; };
function copies(m, n, at, merge) { tooBig(m.f.length * n); const v = [], f = [], e = [], k = m.v.length; for (let i = 0; i < n; i++) { for (const p of m.v) v.push(at(p, i)); for (const q of m.f) f.push(K.like(q.map(x => x + k * i), q)); for (const q of m.e) e.push(q.map(x => x + k * i)); } const o = via({ v, f, e }, { h: { mod: k } }); if (!(merge > 0)) return o; const r = K.mergeByDistance(o, merge).mesh; return via(r, { m: o, h: { mod: k } }, { m: r }); }

export const TYPES = {
  mirror: { name: 'Mirror', icon: 'mirror', group: 'Generate', init: () => ({ axis: 0, clip: true, cut: false, merge: .001 }), fields: [C('axis', 'Axis', AXIS), B('clip', 'Clipping'), B('cut', 'Bisect'), N('merge', 'Merge', .0005, { min: 0, def: .001 })],
    run(m, p) { const b = p.cut ? K.bisect(m, p.axis) : m, tol = p.merge ?? .001, r = K.mirror(b, p.axis, tol), l = []; b.v.forEach((q, i) => { if (Math.abs(q[p.axis]) > tol) l.push(i); }); const n = b.v.length; return via(r, { m: b }, { m: r, h: { of: j => j < n ? j : l[j - n] } }); } },
  subsurf: { name: 'Subdivision', icon: 'sub', group: 'Generate', init: () => ({ n: 1, simple: false }), fields: [N('n', 'Levels', .02, int(1, 5)), C('simple', 'Type', [[false, 'Smooth'], [true, 'Simple']])],
    run(m, p) { tooBig(m.f.reduce((a, f) => a + f.length, 0) * 4 ** (p.n - 1)); const l = []; for (let i = 0; i < p.n; i++) { const c = K.catmullClark(m); l.push({ m: c, h: { head: m.v.length } }); if (p.simple) { const n = m.v.length, old = m; c.v = c.v.slice(); for (let j = 0; j < n; j++) c.v[j] = old.v[j]; let x = n + m.f.length; for (const k of K.edgeMap({ ...m, e: [] }).keys()) { const [a, b] = K.everts(k); c.v[x++] = K.mix(old.v[a], old.v[b], .5); } } m = c; } return via(m, ...l); } },
  solidify: { name: 'Solidify', icon: 'fatten', group: 'Generate', init: s => ({ t: rnd(s * .05), off: -1 }), fields: [N('t', 'Thickness', .005), N('off', 'Offset', .01, { min: -1, max: 1 })], run(m, p) { if (!p.t) return m; const r = K.solidify(m, p.t, p.off), n = m.v.length; return r.v.length === n * 2 ? via(r, { m: r, h: { mod: n } }) : r; } },
  bevel: { name: 'Bevel', icon: 'bevel', group: 'Generate', init: s => ({ w: rnd(s * .03), n: 2, a: 30 }), fields: [N('w', 'Width', .002, { min: 0 }), N('n', 'Segments', .03, int(1, 8)), N('a', 'Angle', .4, { min: 0, max: 180, unit: '°' })],
    run(m, p) { const n = m.f.map(f => K.faceNormal(m, f)), lim = Math.cos(p.a * Math.PI / 180), s = new Set(); for (const [k, fs] of K.edgeMap(m)) if (fs.length === 2 && K.dot(n[fs[0]], n[fs[1]]) < lim - 1e-6) s.add(k); return K.bevelEdges(m, s, p.w, p.n).mesh; } },
  boolean: { name: 'Boolean', icon: 'bool', group: 'Generate', init: () => ({ op: 'diff', target: null }), fields: [C('op', '', [['diff', 'Difference'], ['union', 'Union'], ['inter', 'Intersect']]), { k: 'target', name: 'Object', kind: 'object' }],
    run(m, p, env) { if (p.target == null) throw new Error('Pick the object to cut with'); const t = env.target(p.target); if (!t) throw new Error('That object is missing or points back here'); if (m.f.length + t.f.length > 60000) throw new Error('Skipped: over 60k faces between the two objects'); return boolean(m, t, p.op); } },
  array: { name: 'Array', icon: 'array', group: 'Generate', init: () => ({ n: 3, rel: true, d: [1.1, 0, 0], merge: 0 }), fields: [N('n', 'Count', .05, int(1, 200)), C('rel', 'Offset', [[true, 'Size'], [false, 'Distance']]), { k: 'd', name: 'Offset', kind: 'vec', step: .01 }, N('merge', 'Merge', .001, { min: 0 })],
    run(m, p) { const s = p.rel ? spanOf(m).d : [1, 1, 1], d = p.d.map((x, i) => x * s[i]); return copies(m, p.n, (q, i) => K.mad(q, d, i), p.merge); } },
  radial: { name: 'Radial array', icon: 'radial', group: 'Generate', init: () => ({ n: 6, axis: 2, a: 360, r: 0, merge: 0 }), fields: [N('n', 'Count', .05, int(1, 200)), C('axis', 'Around', AXIS), N('a', 'Angle', .5, { min: -360, max: 360, unit: '°' }), N('r', 'Radius', .01), N('merge', 'Merge', .001, { min: 0 })],
    run(m, p) { const full = Math.abs(p.a) >= 359.99, k = p.a * Math.PI / 180 / (full ? p.n : Math.max(1, p.n - 1)), x = (p.axis + 1) % 3; return copies(m, p.n, (q, i) => { const w = q.slice(); w[x] += p.r; return turn(w, p.axis, k * i); }, p.merge); } },
  screw: { name: 'Screw', icon: 'screw', group: 'Generate', init: () => ({ n: 24, axis: 2, a: 360, h: 0, flip: false }), fields: [N('n', 'Steps', .05, int(2, 200)), C('axis', 'Around', AXIS), N('a', 'Angle', 1, { unit: '°' }), N('h', 'Rise', .01), B('flip', 'Flip')],
    run(m, p) { // spins loose edges, or the open border of a sheet
      let es = m.e; if (!es.length) { const border = new Set([...K.edgeMap(m)].filter(x => x[1].length === 1).map(x => x[0])); es = []; for (const f of m.f) f.forEach((a, i) => { const b = f[(i + 1) % f.length]; if (border.has(K.ekey(a, b))) es.push([a, b]); }); } if (!es.length) throw new Error('Needs loose edges or an open border to spin'); tooBig(es.length * p.n);
      const closed = Math.abs(Math.abs(p.a) - 360) < .01 && !p.h, k = p.a * Math.PI / 180 / p.n, rows = closed ? p.n : p.n + 1, v = [], f = [], c = m.v.length; for (let i = 0; i < rows; i++) for (const q of m.v) { const w = turn(q, p.axis, k * i); w[p.axis] += p.h * i / p.n; v.push(w); }
      for (let i = 0; i < p.n; i++) { const x = i * c, y = (i + 1) % rows * c; for (const [a, b] of es) f.push(p.flip ? [a + x, b + x, b + y, a + y] : [a + y, b + y, b + x, a + x]); } const o = { v, f, e: [] }, r = K.recalcNormals(K.mergeByDistance(o, 1e-4).mesh); return via(r, { m: o, h: { mod: c } }, { m: r }); } },
  wireframe: { name: 'Wireframe', icon: 'wire', group: 'Generate', init: s => ({ t: rnd(s * .03) }), fields: [N('t', 'Thickness', .002, { min: 0 })],
    run(m, p) { // each edge becomes a strut that shares its corners with its neighbours
      if (!m.f.length || !p.t) return m; tooBig(m.f.reduce((a, f) => a + f.length * 2, 0)); const n = K.vertNormals(m), c = m.v.length, v = [...m.v.map((q, i) => K.mad(q, n[i], p.t / 2)), ...m.v.map((q, i) => K.mad(q, n[i], -p.t / 2))], f = [], dir = new Set(); for (const q of m.f) q.forEach((a, i) => dir.add(a + '_' + q[(i + 1) % q.length]));
      for (const q of m.f) { const fn = K.faceNormal(m, q), l = q.length, at = q.map((a, i) => { const P = m.v[a], x = K.norm(K.sub(m.v[q[(i + l - 1) % l]], P)), y = K.norm(K.sub(m.v[q[(i + 1) % l]], P)), s = Math.max(.2, K.len(K.cross(x, y))), r = Math.min(K.len(K.sub(m.v[q[(i + l - 1) % l]], P)), K.len(K.sub(m.v[q[(i + 1) % l]], P))) * .45, b = K.dot(K.cross(y, x), fn) < 0 ? -1 : 1; return v.push(K.mad(P, K.add(x, y), b * Math.min(r, p.t / 2 / s))) - 1; }); q.forEach((a, i) => { const j = (i + 1) % l, b = q[j]; f.push([a, b, at[j], at[i]], [a + c, at[i], at[j], b + c]); if (!dir.has(b + '_' + a)) f.push([b, a, a + c, b + c]); }); }
      const r = { v, f, e: [] }; return via(r, { m: r, h: { mod: c, to: c * 2 } }); } },
  remesh: { name: 'Remesh', icon: 'grid', group: 'Generate', init: () => ({ n: 32 }), fields: [N('n', 'Detail', .2, int(6, 140))], run: (m, p) => remesh(m, p.n) },
  decimate: { name: 'Decimate', icon: 'decimate', group: 'Generate', init: () => ({ r: .5 }), fields: [N('r', 'Ratio', .003, { min: .01, max: 1 })], run: (m, p) => decimate(m, p.r) },
  triangulate: { name: 'Triangulate', icon: 'tri', group: 'Generate', init: () => ({}), fields: [], run: m => ({ ...m, f: m.f.flatMap(f => f.length < 4 ? [f] : K.triangulate(m, f).map(t => K.within(t, f))) }) },
  weld: { name: 'Weld', icon: 'merge', group: 'Generate', init: s => ({ d: rnd(s * .001) }), fields: [N('d', 'Distance', .001, { min: 0 })], run: (m, p) => p.d ? K.mergeByDistance(m, p.d).mesh : m },
  twist: { name: 'Twist', icon: 'twist', group: 'Deform', init: () => ({ a: 45, axis: 2 }), fields: [N('a', 'Angle', .5, { unit: '°' }), C('axis', 'Along', AXIS)],
    run(m, p) { const { lo, d } = spanOf(m), l = d[p.axis] || 1; return move(m, q => turn(q, p.axis, p.a * Math.PI / 180 * ((q[p.axis] - lo[p.axis]) / l - .5))); } },
  bend: { name: 'Bend', icon: 'bend', group: 'Deform', init: () => ({ a: 45, axis: 2 }), fields: [N('a', 'Angle', .5, { unit: '°' }), C('axis', 'Along', AXIS)],
    run(m, p) { const t = p.a * Math.PI / 180; if (Math.abs(t) < 1e-4) return m; const { lo, hi } = spanOf(m), x = p.axis, u = x === 2 ? 0 : 2, mid = (lo[x] + hi[x]) / 2, R = Math.max(hi[x] - lo[x], 1e-6) / t; return move(m, q => { const w = q.slice(), a = (q[x] - mid) / R; w[x] = mid + (R - q[u]) * Math.sin(a); w[u] = R - (R - q[u]) * Math.cos(a); return w; }); } },
  taper: { name: 'Taper', icon: 'taper', group: 'Deform', init: () => ({ f: .5, axis: 2 }), fields: [N('f', 'Amount', .005, { max: 1 }), C('axis', 'Along', AXIS)],
    run(m, p) { const { lo, d } = spanOf(m), l = d[p.axis] || 1; return move(m, q => { const k = 1 - p.f * (q[p.axis] - lo[p.axis]) / l; return q.map((c, i) => i === p.axis ? c : c * k); }); } },
  displace: { name: 'Displace', icon: 'relax', group: 'Deform', init: s => ({ h: rnd(s * .08), s: rnd(s * .3), o: 2, seed: 1 }), fields: [N('h', 'Strength', .005), N('s', 'Size', .01, { min: .001 }), N('o', 'Detail', .03, int(1, 6)), N('seed', 'Seed', .05, int(1, 999))],
    run(m, p) { const n = K.vertNormals(m); return move(m, (q, i) => { let a = 0, k = 1, w = 0, s = 1 / p.s; for (let o = 0; o < p.o; o++) { a += noise(K.mul(q, s), p.seed + o * 17) * k; w += k; k *= .5; s *= 2; } return K.mad(q, n[i], a / w * p.h); }); } },
  cast: { name: 'Cast', icon: 'smooth', group: 'Deform', init: () => ({ to: 's', f: 1 }), fields: [C('to', 'Shape', [['s', 'Sphere'], ['c', 'Cylinder'], ['b', 'Cube']]), N('f', 'Factor', .005)],
    run(m, p) { const c = K.mean(m.v), d = q => { const w = K.sub(q, c); if (p.to === 'c') w[2] = 0; return p.to === 'b' ? Math.max(...w.map(Math.abs)) : K.len(w); }, r = m.v.reduce((a, q) => a + d(q), 0) / (m.v.length || 1); return move(m, q => { const l = d(q); if (l < 1e-9) return q; const w = K.sub(q, c), t = w.map((x, i) => p.to === 'c' && i === 2 ? x : x * r / l); return K.mix(q, K.add(c, t), p.f); }); } },
  smooth: { name: 'Smooth', icon: 'relax', group: 'Deform', init: () => ({ f: .5, n: 5, keep: false }), fields: [N('f', 'Factor', .005, { min: 0, max: 1 }), N('n', 'Repeat', .05, int(1, 50)), B('keep', 'Keep volume')], run(m, p) { const s = new Set(all(m)); if (!p.keep) return K.smoothVerts(m, s, p.f, p.n); for (let i = 0; i < p.n; i++) m = K.smoothVerts(K.smoothVerts(m, s, p.f, 1), s, -p.f / (1 - .1 * p.f), 1); return m; } }
};
Object.assign(TYPES, MORE({ N, C, B, AXIS, int, spanOf, move, rnd, tooBig, noise, hash, project, via }), NEW({ N, C, B, AXIS, int, spanOf, move, rnd, tooBig, via, lineOf, need }));
export const makeMod = (type, id, mesh) => { const d = spanOf(mesh).d; return { id, type, on: true, open: true, ...TYPES[type].init(Math.max(...d.filter(Number.isFinite), 0) || 2) }; };
// Mirror planes the edit tools should respect, as bits.
export const clipOf = o => (o.mods || []).reduce((b, m) => m.type === 'mirror' && m.on && m.clip ? b | 1 << m.axis : b, 0);

let ids = 0; const names = new WeakMap(), nameOf = m => { let n = names.get(m); if (!n) names.set(m, n = ++ids); return n; };
// Steps whose settings did not change since last time are taken from `memo`.
export function evalStack(mesh, mods, env, memo = {}) {
  const old = memo.base === mesh ? memo.steps || [] : [], steps = [], notes = {}; let m = mesh, same = true;
  for (const q of mods) {
    if (!q.on) continue; const { id, on, open, ...p } = q, t = p.target != null ? env.target(p.target) : null, key = JSON.stringify(p) + (t ? nameOf(t) : '') + (p.play ? '@' + (env.frame ?? 1) : ''), c = old[steps.length];
    if (same && c && c.key === key) { steps.push(c); m = c.mesh; if (c.note) notes[id] = c.note; continue; } same = false; let note = '', way = null;
    try { const r = TYPES[q.type].run(m, p, env); tooBig(r.f.length); if (r.v.some(x => !(Number.isFinite(x[0]) && Number.isFinite(x[1]) && Number.isFinite(x[2])))) throw new Error('No usable result with these settings'); way = r.v === m.v ? [] : viaOf(r); if (way.length && !way.at(-1).m) way.at(-1).m = r; m = inherit(m, r); } catch (e) { note = e instanceof RangeError ? 'Too complex to calculate' : e.message; }
    if (note) notes[id] = note; steps.push({ key, mesh: m, note, way });
  }
  memo.base = mesh; memo.steps = steps; memo.notes = notes; return m;
}
// Scenes saved before the stack existed carried four fixed settings.
export function migrate(o, newId) {
  if (o.mods) return o; const { mirror, subsurf, solid, array, ...r } = o, l = [], put = (type, p) => l.push({ id: newId(), type, on: true, open: false, ...p });
  if (mirror) put('mirror', { axis: 0, clip: true, cut: false }); if (solid) put('solidify', { t: solid, off: -1 }); if (subsurf) put('subsurf', { n: subsurf, simple: false }); if (array) put('array', { n: array.n, rel: false, d: array.d, merge: 0 }); return { ...r, mods: l };
}
