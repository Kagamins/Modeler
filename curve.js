// Curves: the maths. A curve object keeps `curve`, and its mesh is worked out from it.
//   { sp: [{ k: 'bez' | 'poly' | 'spline', c: closed, p: [{ p, a, b, h, r, t }...] }...], ...settings }
// p is the point, a and b its handles (all in object space), h the handle type,
// r the radius and t the tilt in degrees.
import * as K from './mesh.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix } = K;
export const SET = { res: 12, depth: 0, sides: 8, ext: 0, fill: false, caps: true, from: 0, to: 1, taper: 1, prof: 'round' };
export const KINDS = { bez: 'Bezier', poly: 'Straight', spline: 'Smooth' }, HANDLES = { auto: 'Automatic', vec: 'Vector', align: 'Aligned', free: 'Free' };
export const point = (p, x = {}) => ({ p, a: p, b: p, h: 'auto', r: 1, t: 0, ...x });

/* ---------- handles ---------- */
// Automatic and vector handles follow their neighbours.
export function settle(s) {
  if (s.k !== 'bez') return s; const n = s.p.length; return { ...s, p: s.p.map((q, i) => {
    if (q.h !== 'auto' && q.h !== 'vec') return q; const prev = s.p[i - 1] || (s.c && n > 1 ? s.p[n - 1] : null), next = s.p[i + 1] || (s.c && n > 1 ? s.p[0] : null); if (!prev && !next) return { ...q, a: mad(q.p, [1, 0, 0], -.3), b: mad(q.p, [1, 0, 0], .3) };
    const A = prev ? prev.p : sub(mul(q.p, 2), next.p), B = next ? next.p : sub(mul(q.p, 2), prev.p), da = sub(q.p, A), db = sub(B, q.p), la = len(da), lb = len(db); if (q.h === 'vec') return { ...q, a: mad(q.p, da, -1 / 3), b: mad(q.p, db, 1 / 3) };
    const t = add(la > 1e-12 ? mul(da, 1 / la) : [0, 0, 0], lb > 1e-12 ? mul(db, 1 / lb) : [0, 0, 0]), l = len(t) * 2.5614; if (l < 1e-9) { const u = norm(cross(da, Math.abs(da[2]) < Math.abs(da[0]) ? [0, 0, 1] : [1, 0, 0])); return { ...q, a: mad(q.p, u, -la * .39), b: mad(q.p, u, lb * .39) }; } return { ...q, a: mad(q.p, t, -la / l), b: mad(q.p, t, lb / l) };
  }) };
}
export const settled = c => ({ ...c, sp: c.sp.map(settle) });
// The other handle of an aligned point stays in line with the one that moved.
export const align = (q, moved) => { const m = q[moved], o = moved === 'a' ? 'b' : 'a', d = norm(sub(q.p, m)); return len(d) ? { ...q, [o]: mad(q.p, d, len(sub(q[o], q.p))) } : q; };
export function setHandles(c, keys, h) { return settled({ ...c, sp: c.sp.map((s, i) => ({ ...s, p: s.p.map((q, j) => { if (!touched(keys, i, j)) return q; q = { ...q, h }; return h === 'align' ? align(q, 'b') : q; }) })) }); }
export const touched = (keys, i, j) => ['p', 'a', 'b'].some(k => keys.has(`${i}:${j}${k}`));

/* ---------- walking along ---------- */
const bz = (a, b, c, d, t) => { const u = 1 - t, x = u * u * u, y = 3 * u * u * t, z = 3 * u * t * t, w = t * t * t; return [0, 1, 2].map(i => a[i] * x + b[i] * y + c[i] * z + d[i] * w); };
// Points along one spline: [{ p, r, t, i }], where i is the control point it started from.
export function walk(s, res) {
  const n = s.p.length, o = [], put = (p, q, w, t, i) => { const l = o.at(-1); if (l && len(sub(l.p, p)) < 1e-7) return; o.push({ p, r: q.r + (w.r - q.r) * t, t: q.t + (w.t - q.t) * t, i }); }; if (!n) return o; if (n === 1) return [{ p: s.p[0].p, r: s.p[0].r, t: s.p[0].t, i: 0 }]; const seg = s.c && n > 1 ? n : n - 1;
  if (s.k === 'poly') for (let i = 0; i < n; i++) put(s.p[i].p, s.p[i], s.p[i], 0, i);
  else if (s.k === 'spline') { const at = i => s.c ? s.p[(i + n) % n] : s.p[Math.max(0, Math.min(n - 1, i))], lo = s.c ? 0 : -1, hi = s.c ? n : n; for (let i = lo; i < hi; i++) for (let k = 0; k < res; k++) { const t = k / res, u = 1 - t, w = [u * u * u / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, t * t * t / 6], P = [i - 1, i, i + 1, i + 2].map(at), g = f => P.reduce((x, q, j) => x + f(q) * w[j], 0); put([0, 1, 2].map(a => g(q => q.p[a])), { r: g(q => q.r), t: g(q => q.t) }, { r: g(q => q.r), t: g(q => q.t) }, 0, Math.max(0, i)); } if (!s.c) put(s.p[n - 1].p, s.p[n - 1], s.p[n - 1], 0, n - 1); }
  else { for (let i = 0; i < seg; i++) { const a = s.p[i], b = s.p[(i + 1) % n], flat = straight(a, b), m = flat ? 1 : res; for (let k = 0; k < m; k++) { const t = k / m, e = t * t * (3 - 2 * t); put(bz(a.p, a.b, b.a, b.p, t), a, b, e, i); } } if (!s.c) put(s.p[n - 1].p, s.p[n - 1], s.p[n - 1], 0, n - 1); }
  if (s.c && o.length > 2 && len(sub(o[0].p, o.at(-1).p)) < 1e-7) o.pop(); return o;
}
function straight(a, b) { const d = sub(b.p, a.p), l = len(d); if (l < 1e-12) return true; const off = q => { const v = sub(q, a.p), t = dot(v, d) / l; return t < -1e-6 * l || t > l * 1.000001 || len(cross(v, d)) / l > l * 1e-5; }; return !off(a.b) && !off(b.a); }
export const lengthOf = (c, i) => c.sp.reduce((t, s, j) => { if (i !== undefined && i !== j) return t; const l = walk(s, 24); for (let k = 1; k < l.length; k++) t += len(sub(l[k].p, l[k - 1].p)); if (s.c && l.length > 2) t += len(sub(l[0].p, l.at(-1).p)); return t; }, 0);

/* ---------- frames ---------- */
// A frame at every step that turns as little as possible. Flat curves keep their second axis upright.
function frames(l, closed) {
  const n = l.length, T = l.map((q, i) => { const a = i ? l[i - 1] : closed ? l[n - 1] : null, b = i < n - 1 ? l[i + 1] : closed ? l[0] : null, x = a ? norm(sub(q.p, a.p)) : null, y = b ? norm(sub(b.p, q.p)) : null; let t = norm(add(x || y, y || x)); if (!len(t)) t = y || x; return { t, bend: x && y ? Math.max(.35, Math.sqrt((1 + dot(x, y)) / 2)) : 1 }; });
  const t0 = T[0].t; let B = norm(sub([0, 0, 1], mul(t0, t0[2]))); if (Math.abs(t0[2]) > .999) B = norm(sub([0, 1, 0], mul(t0, t0[1]))); const F = [B]; for (let i = 1; i < n; i++) { const a = T[i - 1].t, b = T[i].t, x = cross(a, b), s = len(x); let v = F[i - 1]; if (s > 1e-9) { const k = mul(x, 1 / s), g = Math.atan2(s, dot(a, b)), co = Math.cos(g), si = Math.sin(g); v = add(add(mul(v, co), mul(cross(k, v), si)), mul(k, dot(k, v) * (1 - co))); } F.push(norm(sub(v, mul(b, dot(v, b))))); }
  if (closed && n > 2) { const a = T[n - 1].t, b = t0, x = cross(a, b), s = len(x); let v = F[n - 1]; if (s > 1e-9) { const k = mul(x, 1 / s), g = Math.atan2(s, dot(a, b)); v = add(add(mul(v, Math.cos(g)), mul(cross(k, v), Math.sin(g))), mul(k, dot(k, v) * (1 - Math.cos(g)))); } const w = Math.atan2(dot(cross(v, F[0]), b), dot(v, F[0])); if (Math.abs(w) > 1e-6) for (let i = 1; i < n; i++) F[i] = turn(F[i], T[i].t, w * i / n); }
  return l.map((q, i) => { const v = q.t ? turn(F[i], T[i].t, q.t * Math.PI / 180) : F[i]; return { t: T[i].t, b: v, n: cross(v, T[i].t), bend: T[i].bend }; });
}
const turn = (v, k, g) => add(add(mul(v, Math.cos(g)), mul(cross(k, v), Math.sin(g))), mul(k, dot(k, v) * (1 - Math.cos(g))));
// Keeps the part between two shares of the length.
function cutOut(l, closed, a, b) {
  if (a <= 0 && b >= 1) return [l, closed]; if (b <= a) return [[], false]; const q = closed ? [...l, { ...l[0], i: l.at(-1).i }] : l, at = [0]; for (let i = 1; i < q.length; i++) at.push(at[i - 1] + len(sub(q[i].p, q[i - 1].p))); const L = at.at(-1), x = a * L, y = b * L, o = [], pick = d => { let i = 1; while (i < q.length - 1 && at[i] < d) i++; const t = (d - at[i - 1]) / (at[i] - at[i - 1] || 1); return { p: mix(q[i - 1].p, q[i].p, t), r: q[i - 1].r + (q[i].r - q[i - 1].r) * t, t: q[i - 1].t + (q[i].t - q[i - 1].t) * t, i: q[i - 1].i }; };
  o.push(pick(x)); q.forEach((k, i) => { if (at[i] > x + 1e-7 && at[i] < y - 1e-7) o.push(k); }); o.push(pick(y)); return [o, false];
}

/* ---------- the mesh ---------- */
let fillWith = null; export const useFill = fn => { fillWith = fn; }; // (outline, holes) -> triangles, both as [x, y] lists
const made = new WeakMap(); export function meshOf(c) { let m = made.get(c); if (!m) made.set(c, m = build(c)); return m; }
function build(c0) {
  const c = { ...SET, ...c0 }, v = [], f = [], e = []; const lines = c.sp.map(s => { const [l, closed] = cutOut(walk(s, Math.max(1, c.res)), s.c && s.p.length > 2, c.from, c.to); return { l, closed }; }).filter(q => q.l.length > 1); const flat = [];
  for (const { l, closed } of lines) {
    if (c.fill && closed) { flat.push(l); continue; } const n = l.length;
    if (!(c.depth > 0) && !(c.ext > 0)) { const s = v.length; for (const q of l) v.push(q.p); for (let i = 0; i + 1 < n; i++) e.push([s + i, s + i + 1]); if (closed) e.push([s + n - 1, s]); continue; }
    const P = profile(c), m = P.p.length, F = frames(l, closed), s = v.length, at = [0]; for (let i = 1; i < n; i++) at.push(at[i - 1] + len(sub(l[i].p, l[i - 1].p))); const L = closed ? at[n - 1] + len(sub(l[0].p, l[n - 1].p)) : at[n - 1], U = [0]; for (let j = 1; j <= m; j++) { const a = P.p[j - 1], b = P.p[j % m]; U.push(U[j - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const W = (P.open ? U[m - 1] : U[m]) || 1;
    for (let i = 0; i < n; i++) { const k = l[i].r * (1 + (c.taper - 1) * (at[i] / (L || 1))), g = F[i]; for (const [x, y] of P.p) v.push(mad(mad(l[i].p, g.n, x * k / g.bend), g.b, y * k)); }
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let j = 0; j < (P.open ? m - 1 : m); j++) { const a = s + i * m + j, b = s + i * m + (j + 1) % m, i2 = (i + 1) % n, q = [a, b, s + i2 * m + (j + 1) % m, s + i2 * m + j], u0 = U[j] / W, u1 = U[j + 1] / W, w0 = at[i] / L, w1 = i + 1 < n ? at[i + 1] / L : 1; q.uv = [u0, w0, u1, w0, u1, w1, u0, w1]; f.push(q); }
    if (!closed && c.caps && !P.open) { const R = Math.max(...P.p.flat().map(Math.abs)) * 2 || 1, cap = (i, back) => { const q = P.p.map((_, j) => s + i * m + j), u = P.p.map(([x, y]) => [.5 + x / R, .5 + y / R]); if (back) { q.reverse(); u.reverse(); } q.uv = u.flat(); f.push(q); }; cap(0, true); cap(n - 1, false); }
  }
  if (flat.length) solidFill(c, flat, v, f); return { v, f, e };
}
// Cross-section, counter-clockwise seen from the end: x to the side, y along the upright axis.
function profile(c) {
  const d = c.depth, h = c.ext; if (!(d > 0)) return { p: [[0, -h], [0, h]], open: true }; if (c.prof === 'square') return { p: [[d, -d - h], [d, d + h], [-d, d + h], [-d, -d - h]] };
  const n = Math.max(3, Math.round(c.sides)), o = []; if (!(h > 0)) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; o.push([Math.cos(a) * d, Math.sin(a) * d]); } return { p: o }; }
  const k = Math.max(2, Math.round(n / 2)); for (let i = 0; i <= k; i++) { const a = i / k * Math.PI; o.push([Math.cos(a) * d, Math.sin(a) * d + h]); } for (let i = 0; i <= k; i++) { const a = Math.PI + i / k * Math.PI; o.push([Math.cos(a) * d, Math.sin(a) * d - h]); } return { p: o };
}
const areaOf = l => { let s = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) s += l[j][0] * l[i][1] - l[i][0] * l[j][1]; return s / 2; }, holds = (l, p) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; };
function solidFill(c, loops, v, f) { // closed loops become plates; a loop inside another is a hole
  let L = loops.map(l => l.map(q => q.p.slice())).filter(l => l.length > 2 && Math.abs(areaOf(l)) > 1e-12); const deep = L.map((l, i) => L.reduce((n, o, j) => n + (j !== i && holds(o, l[0]) ? 1 : 0), 0)); L.forEach((l, i) => { if ((areaOf(l) > 0) === (deep[i] % 2 === 1)) l.reverse(); }); const h = c.ext, d = c.depth, steps = d > 0 ? Math.max(1, Math.round(c.sides / 4)) : 0, thick = h > 0 || d > 0;
  const out = l => l.map((p, i) => { const a = l[(i + l.length - 1) % l.length], b = l[(i + 1) % l.length], x = norm([p[0] - a[0], p[1] - a[1], 0]), y = norm([b[0] - p[0], b[1] - p[1], 0]), n1 = [x[1], -x[0]], n2 = [y[1], -y[0]], s = Math.max(.4, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [(n1[0] + n2[0]) / s, (n1[1] + n2[1]) / s]; }); // outwards, with mitred corners
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]; for (const l of L) for (const p of l) for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } const span = Math.max(hi[0] - lo[0], hi[1] - lo[1]) || 1, uv = p => [(p[0] - lo[0]) / span, (p[1] - lo[1]) / span];
  const rings = L.map(l => { const n = l.length, o = out(l), R = []; const ring = (grow, z) => { const s = v.length; l.forEach((p, i) => v.push([p[0] + o[i][0] * grow, p[1] + o[i][1] * grow, p[2] + z])); R.push(s); }; if (!thick) ring(0, 0); else { for (let k = 0; k <= steps; k++) { const a = (steps ? k / steps : 0) * Math.PI / 2; ring(d * Math.sin(a), h + d * Math.cos(a)); } if (h > 0 || !steps) for (let k = steps; k >= 0; k--) { const a = (steps ? k / steps : 0) * Math.PI / 2; ring(d * Math.sin(a), -h - d * Math.cos(a)); } else for (let k = steps - 1; k >= 0; k--) { const a = k / steps * Math.PI / 2; ring(d * Math.sin(a), -d * Math.cos(a)); } } let run = 0; const at = l.map((p, i) => { const t = run, q = l[(i + 1) % n]; run += Math.hypot(q[0] - p[0], q[1] - p[1]); return t; }); at.push(run); for (let r = 0; r + 1 < R.length; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = [R[r] + j, R[r] + i, R[r + 1] + i, R[r + 1] + j], y0 = v[R[r]][2] / span, y1 = v[R[r + 1]][2] / span; q.uv = [at[i + 1] / span, y0, at[i] / span, y0, at[i] / span, y1, at[i + 1] / span, y1]; f.push(q); } return { n, top: R[0], end: R.at(-1) }; });
  L.forEach((l, i) => { if (deep[i] % 2) return; const holes = L.map((_, j) => j).filter(j => deep[j] === deep[i] + 1 && holds(l, L[j][0])), ids = [i, ...holes].flatMap(j => Array.from({ length: L[j].length }, (_, k) => [j, k])); for (const t of fillWith(l.map(p => [p[0], p[1]]), holes.map(j => L[j].map(p => [p[0], p[1]])))) { const face = (which, back) => { const q = t.map(x => rings[ids[x][0]][which] + ids[x][1]); if (back) q.reverse(); q.uv = q.flatMap(x => uv(v[x])); f.push(q); }; const [a, b, g] = t.map(x => L[ids[x][0]][ids[x][1]]), up = (b[0] - a[0]) * (g[1] - a[1]) - (b[1] - a[1]) * (g[0] - a[0]) > 0; face('top', !up); if (thick) face('end', up); } });
}

/* ---------- changing the points ---------- */
const eachSp = (c, fn) => settled({ ...c, sp: c.sp.flatMap(fn) });
export const mapPoints = (c, fn) => ({ ...c, sp: c.sp.map(s => ({ ...s, p: s.p.map(q => ({ ...q, p: fn(q.p), a: fn(q.a), b: fn(q.b) })) })) });
// Splits every stretch whose two ends are picked, without changing the shape.
export function subdivide(c, keys) {
  const set = new Set(); const o = eachSp(c, (s, i) => { const n = s.p.length, p = []; for (let j = 0; j < n; j++) { const a = s.p[j], k = (j + 1) % n, b = s.p[k]; let q = p[j ? p.length - 1 : 0]; if (j === 0) p.push(q = { ...a }); else if (p.at(-1).src !== j) p.push(q = { ...a, src: j }); const on = touched(keys, i, j); if (on) set.add(`${i}:${p.length - 1}p`); if ((j === n - 1 && !s.c) || !on || !touched(keys, i, k)) continue; const both = { r: (a.r + b.r) / 2, t: (a.t + b.t) / 2 }; if (s.k !== 'bez') { p.push({ ...point(mix(a.p, b.p, .5)), ...both }); set.add(`${i}:${p.length - 1}p`); continue; } const x = mix(a.p, a.b, .5), y = mix(a.b, b.a, .5), z = mix(b.a, b.p, .5), u = mix(x, y, .5), w = mix(y, z, .5), soft = h => h === 'auto' ? 'align' : h === 'vec' ? 'free' : h, line = straight(a, b), last = p.length - 1; p[last] = { ...p[last], b: x, h: line ? p[last].h : soft(p[last].h) }; p.push({ p: mix(u, w, .5), a: u, b: w, h: line ? 'vec' : 'align', ...both }); set.add(`${i}:${p.length - 1}p`); if (k) p.push({ ...b, a: z, h: line ? b.h : soft(b.h), src: k }); else p[0] = { ...p[0], a: z, h: line ? p[0].h : soft(p[0].h) }; }
    return [{ ...s, p: p.map(({ src, ...q }) => q) }]; }); return { c: o, set };
}
export function removePoints(c, keys) { return eachSp(c, (s, i) => { const p = s.p.filter((_, j) => !touched(keys, i, j)); return p.length ? [{ ...s, p, c: s.c && p.length > 2 }] : []; }); }
// Cuts a spline at the picked stretch between two points, or opens a closed one there.
export function splitAt(c, keys) { return eachSp(c, (s, i) => { const n = s.p.length, on = j => touched(keys, i, j), cut = []; for (let j = 0; j < (s.c ? n : n - 1); j++) if (on(j) && on((j + 1) % n)) cut.push(j); if (!cut.length) return [s]; if (s.c) { const k = (cut[0] + 1) % n, p = [...s.p.slice(k), ...s.p.slice(0, k)], rest = cut.slice(1).map(j => (j - k + n) % n); return pieces(s, p, rest); } return pieces(s, s.p, cut); }); }
const pieces = (s, p, cut) => { const o = []; let a = 0; for (const j of [...cut.sort((x, y) => x - y), p.length - 1]) { o.push({ ...s, c: false, p: p.slice(a, j + 1) }); a = j + 1; } return o.filter(q => q.p.length); };
export const reversed = s => ({ ...s, p: s.p.slice().reverse().map(q => ({ ...q, a: q.b, b: q.a, t: -q.t })) });
// Joins two loose ends with a new stretch. ends: [[spline, point], [spline, point]].
export function joinEnds(c, [[i, a], [j, b]]) { if (i === j) return eachSp(c, (s, k) => [k === i ? { ...s, c: true } : s]); let A = c.sp[i], B = c.sp[j]; if (a === 0) A = reversed(A); if (b !== 0) B = reversed(B); return eachSp(c, (s, k) => k === i ? [{ ...A, p: [...A.p, ...B.p] }] : k === j ? [] : [s]); }
export const toKind = (c, i, k) => settled({ ...c, sp: c.sp.map((s, j) => i.has(j) ? { ...s, k } : s) });

/* ---------- starting shapes ---------- */
const spl = (P, c, h = 'auto', k = 'bez') => settle({ k, c, p: P.map(p => point(p, { h })) });
export const STARTS = {
  bezier: { name: 'Bezier curve', make: r => ({ ...SET, depth: r * .04, sp: [{ k: 'bez', c: false, p: [point([-r, 0, 0], { h: 'align', a: [-r * 1.5, -r * .5, 0], b: [-r * .5, r * .5, 0] }), point([r, 0, 0], { h: 'align', a: [0, 0, 0], b: [r * 2, 0, 0] })] }] }) },
  circle: { name: 'Circle', make: r => { const k = r * .5522848, P = [[-r, 0], [0, r], [r, 0], [0, -r]]; return { ...SET, depth: r * .04, sp: [{ k: 'bez', c: true, p: P.map(([x, y]) => { const d = [y / r * k, -x / r * k]; return point([x, y, 0], { h: 'align', a: [x - d[0], y - d[1], 0], b: [x + d[0], y + d[1], 0] }); }) }] }; } },
  path: { name: 'Path', make: r => ({ ...SET, sp: [spl([-2, -1, 0, 1, 2].map(x => [x * r, 0, 0]), false, 'auto', 'spline')] }) },
  line: { name: 'Straight line', make: r => ({ ...SET, depth: r * .04, sp: [spl([[-r, 0, 0], [r, 0, 0]], false, 'vec', 'poly')] }) },
  spiral: { name: 'Spiral', make: r => ({ ...SET, depth: r * .04, sp: [spl(Array.from({ length: 25 }, (_, i) => { const a = i / 8 * Math.PI * 2; return [Math.cos(a) * r * .6, Math.sin(a) * r * .6, (i / 24 - .5) * r * 2]; }), false)] }) },
  star: { name: 'Star plate', make: r => ({ ...SET, fill: true, ext: r * .12, depth: r * .02, sp: [spl(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2 + Math.PI / 2, q = i % 2 ? r * .45 : r; return [Math.cos(a) * q, Math.sin(a) * q, 0]; }), true, 'vec')] }) },
  plate: { name: 'Rounded plate', make: r => { const q = r * .3, k = q * .5522848, P = []; for (const [x, y, u, w] of [[1, 1, 1, 0], [-1, 1, 0, 1], [-1, -1, -1, 0], [1, -1, 0, -1]]) { void u; void w; const A = x * y > 0 ? [[x * r, y * (r - q)], [x * (r - q), y * r]] : [[x * (r - q), y * r], [x * r, y * (r - q)]]; P.push([A[0], A[1], [x * r, y * r]]); } void k; const p = []; for (const [a, b, c] of P) { const t = (s, e) => [s[0] + (e[0] - s[0]) * .5522848, s[1] + (e[1] - s[1]) * .5522848, 0]; p.push(point([...a, 0], { h: 'free', a: [...a, 0], b: t(a, c) }), point([...b, 0], { h: 'free', a: t(b, c), b: [...b, 0] })); } return { ...SET, fill: true, ext: r * .1, sp: [{ k: 'bez', c: true, p }] }; } }
};
// A drawn line, thinned to the points that matter. P: positions, S: the same on screen.
export function fromStroke(P, S, tol, R) {
  const n = P.length; if (n < 2) return null; const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const near = Math.hypot(S[0][0] - S[n - 1][0], S[0][1] - S[n - 1][1]) < 16 && n > 12, stack = [[0, n - 1]]; if (near) { let far = 0, d = 0; for (let i = 1; i < n; i++) { const q = Math.hypot(S[i][0] - S[0][0], S[i][1] - S[0][1]); if (q > d) { d = q; far = i; } } keep[far] = 1; stack.length = 0; stack.push([0, far], [far, n - 1]); }
  while (stack.length) { const [a, b] = stack.pop(); let far = -1, d = tol; const dx = S[b][0] - S[a][0], dy = S[b][1] - S[a][1], l = dx * dx + dy * dy || 1; for (let i = a + 1; i < b; i++) { const t = Math.max(0, Math.min(1, ((S[i][0] - S[a][0]) * dx + (S[i][1] - S[a][1]) * dy) / l)), q = Math.hypot(S[i][0] - S[a][0] - dx * t, S[i][1] - S[a][1] - dy * t); if (q > d) { d = q; far = i; } } if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); } }
  const ids = []; for (let i = 0; i < n; i++) if (keep[i]) ids.push(i); if (near && ids.length > 3) ids.pop(); return settle({ k: 'bez', c: near && ids.length > 2, p: ids.map(i => point(P[i], { r: R?.[i] ?? 1 })) });
}
// Something read from a file is a curve only if every number is one.
export function valid(c) { const v = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite); return !!c && Array.isArray(c.sp) && c.sp.every(s => KINDS[s.k] && Array.isArray(s.p) && s.p.length && s.p.every(q => v(q.p) && v(q.a) && v(q.b) && HANDLES[q.h] && Number.isFinite(q.r) && Number.isFinite(q.t))) && Object.entries(SET).every(([k, d]) => c[k] === undefined || typeof c[k] === typeof d) && (c.res ?? 1) <= 64 && (c.sides ?? 3) <= 64; }

/* ---------- text ---------- */
export const TEXT = { s: 'Text', font: 'sans', bold: true, italic: false, align: 'center', size: 1, track: 0, lead: 1.1 };
export const FONTS = { sans: ['Sans', 'Inter,Roboto,system-ui,sans-serif'], serif: ['Serif', 'Georgia,"Noto Serif",serif'], mono: ['Mono', '"Roboto Mono","Noto Sans Mono",monospace'], round: ['Hand', 'cursive'] };
// Letters are drawn once, large, and their outlines are followed. Works with any font of the device.
const glyphs = new Map();
function glyph(ch, t) {
  const key = [ch, t.font, t.bold, t.italic].join('|'); let g = glyphs.get(key); if (g) return g; const E = 220, font = `${t.italic ? 'italic ' : ''}${t.bold ? 700 : 400} ${E}px ${(FONTS[t.font] || FONTS.sans)[1]}`, cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently: true }); x.font = font; const m = x.measureText(ch), adv = m.width / E, l = Math.ceil(m.actualBoundingBoxLeft) + 4, w = Math.ceil(m.actualBoundingBoxRight) + l + 4, up = Math.ceil(m.actualBoundingBoxAscent) + 4, h = Math.ceil(m.actualBoundingBoxDescent) + up + 4;
  if (!(w > 9 && h > 9) || !ch.trim()) { glyphs.set(key, g = { adv, loops: [] }); return g; } cv.width = Math.min(1400, w); cv.height = Math.min(1400, h); x.font = font; x.fillStyle = '#fff'; x.fillText(ch, l, up); const W = cv.width, H = cv.height, d = x.getImageData(0, 0, W, H).data, A = (i, j) => i < 0 || j < 0 || i >= W || j >= H ? 0 : d[(j * W + i) * 4 + 3] / 255 - .5 || 1e-6;
  // marching squares: every crossing is joined to the next one, inside kept on the left
  const next = new Map(), pos = new Map(), ed = (i, j, v) => (j * W + i) * 2 + v; const pt = (i, j, v) => { const k = ed(i, j, v); if (!pos.has(k)) { const a = A(i, j), b = v ? A(i, j + 1) : A(i + 1, j), s = a / (a - b); pos.set(k, v ? [i, j + s] : [i + s, j]); } return k; };
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const a = A(i, j) > 0, b = A(i + 1, j) > 0, c = A(i + 1, j + 1) > 0, e = A(i, j + 1) > 0, k = a | b << 1 | c << 2 | e << 3; if (!k || k === 15) continue; const N = () => pt(i, j, 0), Ea = () => pt(i + 1, j, 1), So = () => pt(i, j + 1, 0), We = () => pt(i, j, 1), go = (p, q) => next.set(p, q); switch (k) { case 1: go(We(), N()); break; case 2: go(N(), Ea()); break; case 3: go(We(), Ea()); break; case 4: go(Ea(), So()); break; case 5: go(We(), N()); go(Ea(), So()); break; case 6: go(N(), So()); break; case 7: go(We(), So()); break; case 8: go(So(), We()); break; case 9: go(So(), N()); break; case 10: go(N(), Ea()); go(So(), We()); break; case 11: go(So(), Ea()); break; case 12: go(Ea(), We()); break; case 13: go(Ea(), N()); break; case 14: go(N(), We()); break; } }
  const loops = []; while (next.size) { const s = next.keys().next().value, o = []; let k = s; do { o.push(pos.get(k)); const n = next.get(k); next.delete(k); k = n; } while (k !== s && k !== undefined); if (o.length > 5) { const q = thin(o, .32); if (q.length > 2) loops.push(q.map(([a, b]) => [(a + .5 - l) / E, (up - b - .5) / E])); } } glyphs.set(key, g = { adv, loops }); return g;
}
function thin(l, tol) { // Douglas and Peucker on a closed loop
  const n = l.length, keep = new Uint8Array(n + 1), P = [...l, l[0]]; let far = 0, d = 0; for (let i = 1; i < n; i++) { const q = Math.hypot(l[i][0] - l[0][0], l[i][1] - l[0][1]); if (q > d) { d = q; far = i; } } keep[0] = keep[far] = keep[n] = 1; const st = [[0, far], [far, n]]; while (st.length) { const [a, b] = st.pop(); let f = -1, m = tol; const dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], L = Math.hypot(dx, dy) || 1; for (let i = a + 1; i < b; i++) { const q = Math.abs((P[i][0] - P[a][0]) * dy - (P[i][1] - P[a][1]) * dx) / L; if (q > m) { m = q; f = i; } } if (f > 0) { keep[f] = 1; st.push([a, f], [f, b]); } } return l.filter((_, i) => keep[i]);
}
export function textCurve(c, t) {
  t = { ...TEXT, ...t }; const sp = [], lines = t.s.slice(0, 400).split('\n'); lines.forEach((s, row) => { const gs = [...s].map(ch => glyph(ch, t)), w = gs.reduce((a, g) => a + g.adv + t.track, 0) - t.track; let x = t.align === 'center' ? -w / 2 : t.align === 'right' ? -w : 0; const y = -row * t.lead; for (const g of gs) { for (const l of g.loops) sp.push({ k: 'poly', c: true, p: l.map(([a, b]) => point([(a + x) * t.size, (b + y) * t.size, 0], { h: 'vec' })) }); x += g.adv + t.track; } }); return { ...c, text: t, sp };
}
