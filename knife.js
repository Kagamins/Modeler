// The knife: any number of cuts, laid point to point or drawn as lines, that become
// real edges together. `trace` finds what one line crosses, `cutMesh` builds the result,
// `makeKnife` is the tool. Cuts are kept in the mesh's own space, so the view may turn in between.
import * as K from './mesh.js';

const { sub, mul, mix, dot, cross, len, norm, ekey, everts } = K;
const flat = (m, f) => { // a face's own plane, with its corners running anticlockwise
  const n = K.faceNormal(m, f), c = K.faceCenter(m, f), u = norm(Math.abs(n[2]) < .9 ? cross(n, [0, 0, 1]) : cross(n, [1, 0, 0])), w = cross(n, u);
  return { n, c, at: p => { const d = sub(p, c); return [dot(d, u), dot(d, w)]; } };
};
const holds = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const areaOf = w => { let s = 0; for (let i = 0, j = w.length - 1; i < w.length; j = i++) s += w[j][0] * w[i][1] - w[i][0] * w[j][1]; return s / 2; };
const corners = (P, q) => { // mean value weights of q in polygon P
  const r = P.map(p => gap(p, q)), n = P.length, tan = P.map((p, i) => { const o = P[(i + 1) % n], a = [p[0] - q[0], p[1] - q[1]], b = [o[0] - q[0], o[1] - q[1]], s = a[0] * b[1] - a[1] * b[0], c = a[0] * b[0] + a[1] * b[1]; return Math.tan(Math.atan2(s, c) / 2); });
  const w = P.map((_, i) => (tan[(i + n - 1) % n] + tan[i]) / Math.max(r[i], 1e-12)), t = w.reduce((a, b) => a + b, 0); return w.map(x => x / t);
};

/* A line on the screen from A to B crosses faces. For every visible one: { f, a, b }, where an end is
   { p, v } on a corner, { p, k, t } on an edge (t runs from the lower to the higher corner) or { p } inside.
   c: s(i) signed distance of point i from the cutting plane, px(i) the same in pixels, along(p) place on the line, 0 to 1 (null behind the eye),
   ray(end) the ray { o, d } through that end, shown(face, p) whether p can be seen. */
export function trace(m, A, B, c) {
  const n = m.v.length, S = new Float64Array(n), out = []; for (let i = 0; i < n; i++) S[i] = Math.abs(c.px(i)) < .5 ? 0 : c.s(i); for (const q of [A, B]) if (q.v !== undefined) S[q.v] = 0;
  const pin = q => q.k !== undefined ? q.k : -1, ka = pin(A), kb = pin(B);
  m.f.forEach((f, fi) => {
    if (f.hd) return; let lo = false, hi = false, on = 0; for (const i of f) { if (S[i] < 0) lo = true; else if (S[i] > 0) hi = true; else on++; } const held = ka >= 0 || kb >= 0 ? f.some((a, i) => { const k = ekey(a, f[(i + 1) % f.length]); return k === ka || k === kb; }) : false; if (!(lo && hi) && on < 2 && !held) return;
    const hit = []; for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length], k = ekey(a, b); if (!S[a]) { const t = A.v === a ? 0 : B.v === a ? 1 : c.along(m.v[a]); if (t === null) return; hit.push({ u: t, p: m.v[a], v: a }); }
      const g = k === ka ? A : k === kb ? B : null; if (g) hit.push({ u: g === A ? 0 : 1, p: g.p, k, t: g.t }); if (k === ka && k === kb) hit.push({ u: 1, p: B.p, k, t: B.t }); if (g || !(S[a] * S[b] < 0)) continue;
      const [x, y] = everts(k), t = S[x] / (S[x] - S[y]), p = mix(m.v[x], m.v[y], t), u = c.along(p); if (u === null) return; hit.push({ u, p, k, t });
    }
    let F = null, P = null; const plane = () => { if (!F) { F = flat(m, f); P = f.map(i => F.at(m.v[i])); } return F; };
    const own = q => q.f === fi && q.v === undefined && q.k === undefined, end = q => { if (own(q)) return q.p; const r = c.ray(q), w = plane(), d = dot(r.d, w.n); return Math.abs(d) < 1e-9 ? null : K.mad(r.o, r.d, dot(sub(w.c, r.o), w.n) / d); };
    // An end inside this face counts as a stop on the way.
    hit.sort((a, b) => a.u - b.u); for (let i = 0; i + 1 < hit.length; i++) {
      let a = hit[i], b = hit[i + 1]; if (b.u - a.u < 1e-6 || b.u < 1e-6 || a.u > 1 - 1e-6) continue; const sides = q => q.v !== undefined ? [q.v] : everts(q.k), sa = sides(a), sb = sides(b);
      if (sa.length + sb.length < 4 || a.k === b.k) { const all = [...new Set([...sa, ...sb])]; if (all.length <= 2 && f.some((x, j) => all.includes(x) && all.includes(f[(j + 1) % f.length]))) continue; } // along an edge that is there already
      plane(); const ma = F.at(a.p), mb = F.at(b.p); if (!holds(P, (ma[0] + mb[0]) / 2, (ma[1] + mb[1]) / 2)) continue;
      if (a.u < -1e-6) { const p = end(A); if (!p) continue; a = { u: 0, p }; } if (b.u > 1 + 1e-6) { const p = end(B); if (!p) continue; b = { u: 1, p }; }
      if (![.5, .12, .88].some(t => c.shown(fi, mix(a.p, b.p, t)))) continue; out.push({ f: fi, a, b });
    }
  });
  return out;
}

/* Makes the cuts real. Ends that stop inside a face are dropped, closed shapes inside a face are joined to its rim. */
export function cutMesh(m, pieces) {
  const by = new Map(); for (const q of pieces) (by.get(q.f) || by.set(q.f, []).get(q.f)).push(q); const rim = new Map(), jobs = new Map(); let lost = 0;
  const onEdge = (k, t) => { const [a, b] = everts(k); if (t < 1e-5) return { v: a }; if (t > 1 - 1e-5) return { v: b }; const l = rim.get(k) || rim.set(k, []).get(k); let r = l.find(q => Math.abs(q.t - t) < 1e-5); if (!r) l.push(r = { k, t, p: mix(m.v[a], m.v[b], t), id: -1 }); return r; };
  for (const [fi, list] of by) {
    const f = m.f[fi], F = flat(m, f), P = f.map(i => F.at(m.v[i])), size = P.reduce((s, p, i) => s + gap(p, P[(i + 1) % P.length]), 0), tol = size * 1e-5, nodes = [], rims = new Map();
    const onRim = (ref, p) => { const key = ref.v !== undefined ? 'v' + ref.v : ref; let q = rims.get(key); if (!q) { rims.set(key, q = { ref, p, xy: F.at(p), rim: true, near: new Set() }); nodes.push(q); } return q; };
    f.forEach(i => onRim({ v: i }, m.v[i]));
    const node = e => {
      if (e.v !== undefined) return onRim({ v: e.v }, m.v[e.v]); if (e.k !== undefined) { const r = onEdge(e.k, e.t); return onRim(r, r.v !== undefined ? m.v[r.v] : r.p); }
      const xy = F.at(e.p); let q = nodes.find(q => gap(q.xy, xy) < tol); if (q) return q;
      for (let i = 0; i < f.length; i++) { const a = P[i], b = P[(i + 1) % f.length], l = gap(a, b); if (l && Math.abs(cr(a, b, xy)) / l < tol) { const t = ((xy[0] - a[0]) * (b[0] - a[0]) + (xy[1] - a[1]) * (b[1] - a[1])) / l / l; if (t > 0 && t < 1) { const k = ekey(f[i], f[(i + 1) % f.length]), r = onEdge(k, everts(k)[0] === f[i] ? t : 1 - t); return onRim(r, r.v !== undefined ? m.v[r.v] : r.p); } } }
      nodes.push(q = { p: e.p, xy, near: new Set() }); return q;
    };
    const segs = list.map(q => [node(q.a), node(q.b)]).filter(([a, b]) => a !== b), stops = segs.map(([a, b]) => [[0, a], [1, b]]);
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const [a, b] = segs[i], [c, d] = segs[j], A = a.xy, B = b.xy, C = c.xy, D = d.xy, z = (B[0] - A[0]) * (D[1] - C[1]) - (B[1] - A[1]) * (D[0] - C[0]), la = gap(A, B), lc = gap(C, D); if (Math.abs(z) < 1e-9 * la * lc) continue;
      const t = ((C[0] - A[0]) * (D[1] - C[1]) - (C[1] - A[1]) * (D[0] - C[0])) / z, u = ((C[0] - A[0]) * (B[1] - A[1]) - (C[1] - A[1]) * (B[0] - A[0])) / z, ea = tol / la, ec = tol / lc; if (t < -ea || t > 1 + ea || u < -ec || u > 1 + ec) continue;
      const q = node({ p: mix(a.p, b.p, Math.min(1, Math.max(0, t))) }); stops[i].push([t, q]); stops[j].push([u, q]);
    }
    segs.forEach(([a, b], i) => { const l = gap(a.xy, b.xy); for (const q of nodes) { if (q === a || q === b || Math.abs(cr(a.xy, b.xy, q.xy)) / l > tol) continue; const t = ((q.xy[0] - a.xy[0]) * (b.xy[0] - a.xy[0]) + (q.xy[1] - a.xy[1]) * (b.xy[1] - a.xy[1])) / l / l; if (t > 0 && t < 1) stops[i].push([t, q]); } });
    const ends = q => q.rim ? q.ref.v !== undefined ? [q.ref.v] : everts(q.ref.k) : null, along = (a, b) => { const x = ends(a), y = ends(b); if (!x || !y) return false; const all = [...new Set([...x, ...y])]; return all.length <= 2 && f.some((v, j) => all.includes(v) && all.includes(f[(j + 1) % f.length])); };
    const link = (a, b) => { if (a !== b && !along(a, b)) { a.near.add(b); b.near.add(a); } }; for (const l of stops) { l.sort((a, b) => a[0] - b[0]); for (let i = 0; i + 1 < l.length; i++) link(l[i][1], l[i + 1][1]); }
    const loose = nodes.filter(q => !q.rim && q.near.size === 1); while (loose.length) { const q = loose.pop(); if (q.near.size !== 1) continue; const [w] = q.near; q.near.clear(); w.near.delete(q); lost++; if (!w.rim && w.near.size === 1) loose.push(w); }
    if (nodes.some(q => q.near.size)) jobs.set(fi, { f, P, nodes, F });
  }
  // Points on edges are shared by the faces on both sides, so they are numbered once, here.
  const v = m.v.slice(), mixOf = new Map(), at = i => mixOf.get(i), used = new Map(); for (const { nodes } of jobs.values()) for (const q of nodes) if (q.near.size && q.rim && q.ref.k !== undefined && q.ref.id < 0) { const r = q.ref, [a, b] = everts(r.k); r.id = v.push(r.p) - 1; mixOf.set(r.id, [[a, 1 - r.t], [b, r.t]]); (used.get(r.k) || used.set(r.k, []).get(r.k)).push(r); }
  for (const l of used.values()) l.sort((a, b) => a.t - b.t); const f = m.f.slice(), born = [], set = new Set(), touched = new Set(jobs.keys()), em = K.edgeMap(m); for (const k of used.keys()) for (const fi of em.get(k) || []) touched.add(fi);
  for (const fi of touched) {
    const p = m.f[fi], ring = []; p.forEach((a, i) => { ring.push(a); const k = ekey(a, p[(i + 1) % p.length]), l = used.get(k); if (l) for (const r of everts(k)[0] === a ? l : l.slice().reverse()) ring.push(r.id); });
    const whole = () => { f[fi] = ring.length === p.length ? p : K.within(ring, p, at); }, job = jobs.get(fi); if (!job) { whole(); continue; }
    const G = new Map(), put = (i, xy) => G.get(i) || G.set(i, { i, xy, near: new Set() }).get(i), idOf = new Map(), n0 = v.length, mine = new Set(); for (const i of ring) put(i, job.F.at(v[i])); const join = (a, b) => { G.get(a).near.add(b); G.get(b).near.add(a); }; ring.forEach((a, i) => join(a, ring[(i + 1) % ring.length]));
    for (const q of job.nodes) if (q.near.size) { const i = q.rim ? q.ref.v ?? q.ref.id : v.push(q.p) - 1; if (!q.rim) mixOf.set(i, corners(job.P, q.xy).map((w, j) => [p[j], w])); idOf.set(q, i); put(i, q.xy); }
    for (const q of job.nodes) for (const w of q.near) { const a = idOf.get(q), b = idOf.get(w); join(a, b); mine.add(ekey(a, b)); }
    const walks = split(G, ring); if (!walks) { v.length = n0; whole(); lost++; continue; } for (const k of mine) set.add(k); walks.forEach((w, i) => { const q = K.within(w, p, at); if (i) born.push(q); else f[fi] = q; });
  }
  if (!set.size) return null; const e = m.e.flatMap(([a, b]) => { const k = ekey(a, b), l = used.get(k); if (!l) return [[a, b]]; const s = [a, ...(everts(k)[0] === a ? l : l.slice().reverse()).map(r => r.id), b]; return s.slice(1).map((x, i) => [s[i], x]); });
  return { mesh: { v, f: [...f, ...born], e }, sel: { mode: 'e', set }, lost };
}
// Walks round every region of a flat drawing. Regions with a hole, or with a line that only leads
// to an island, get one more line until each of them is a plain ring of points.
function split(G, ring) {
  const xy = i => G.get(i).xy, segs = () => { const o = []; for (const q of G.values()) for (const j of q.near) if (q.i < j) o.push([q.i, j]); return o; };
  const walk = () => { const next = new Map(); for (const q of G.values()) { const l = [...q.near].sort((a, b) => Math.atan2(xy(a)[1] - q.xy[1], xy(a)[0] - q.xy[0]) - Math.atan2(xy(b)[1] - q.xy[1], xy(b)[0] - q.xy[0])); l.forEach((a, i) => next.set(a + '_' + q.i, l[(i + l.length - 1) % l.length])); } const done = new Set(), out = []; for (const s of next.keys()) { if (done.has(s)) continue; const w = []; let [a, b] = s.split('_').map(Number); while (!done.has(a + '_' + b)) { done.add(a + '_' + b); w.push(a); const c = next.get(a + '_' + b); a = b; b = c; } out.push(w); } return out; };
  const clear = (a, b, l) => { const A = xy(a), B = xy(b), d = gap(A, B); if (d < 1e-12) return false; for (const [p, q] of l) { if ((p === a && q === b) || (p === b && q === a)) return false; const C = xy(p), D = xy(q); if (p === a || p === b || q === a || q === b) continue; if (cr(A, B, C) * cr(A, B, D) <= 0 && cr(C, D, A) * cr(C, D, B) <= 0) return false; } for (const q of G.values()) if (q.i !== a && q.i !== b && Math.abs(cr(A, B, q.xy)) / d < d * 1e-6) { const t = ((q.xy[0] - A[0]) * (B[0] - A[0]) + (q.xy[1] - A[1]) * (B[1] - A[1])) / d / d; if (t > 0 && t < 1) return false; } return true; };
  const best = (U, W, ok) => { const l = segs(), c = []; for (const a of new Set(U)) for (const b of new Set(W)) if (a !== b) c.push([gap(xy(a), xy(b)), a, b]); c.sort((a, b) => a[0] - b[0]); for (const [, a, b] of c) if (clear(a, b, l) && ok((xy(a)[0] + xy(b)[0]) / 2, (xy(a)[1] + xy(b)[1]) / 2)) { G.get(a).near.add(b); G.get(b).near.add(a); return true; } return false; };
  const whole = areaOf(ring.map(xy)), key = l => l.map((a, i) => a + '_' + l[(i + 1) % l.length]), back = new Set(key(ring.slice().reverse()));
  for (let turn = 0; turn < 400; turn++) {
    const all = walk(), inn = [], holes = []; for (const w of all) { if (w.length === ring.length && key(w).every(k => back.has(k))) continue; const s = areaOf(w.map(xy)); (s > whole * 1e-12 ? inn : holes).push(w); }
    if (holes.length) { const h = holes[0], H = h.map(xy), q = H[0], home = inn.filter(w => !w.some(i => h.includes(i)) && holds(w.map(xy), q[0], q[1])).sort((a, b) => areaOf(a.map(xy)) - areaOf(b.map(xy)))[0]; if (!home) return null; const O = home.map(xy); if (!best(h, [...home, ...holes.slice(1).flat()], (x, y) => holds(O, x, y) && !holds(H, x, y))) return null; continue; }
    const bad = inn.find(w => new Set(w).size < w.length); if (!bad) return Math.abs(inn.reduce((s, w) => s + areaOf(w.map(xy)), 0) - whole) < whole * 1e-6 ? inn.sort((a, b) => b.length - a.length) : null;
    const seen = new Map(); let i = 0, j = 0; for (let x = 0; x < bad.length; x++) if (seen.has(bad[x])) { i = seen.get(bad[x]); j = x; break; } else seen.set(bad[x], x); const O = bad.map(xy), A = bad.slice(i + 1, j), B = [...bad.slice(j + 1), ...bad.slice(0, i)], sb = new Set(B); if (!best(A.filter(x => !sb.has(x)).length ? A.filter(x => !sb.has(x)) : A, B, (x, y) => holds(O, x, y))) return null;
  }
  return null;
}

/* ---------- the tool ---------- */
const NAME = { v: 'Vertex', e: 'Edge', m: 'Edge middle', f: 'Face', k: 'On a cut', q: 'Cut point', o: 'Off the mesh' };
export function makeKnife(c) {
  let S = null, opt = { through: false, mid: false }; const blank = () => ({ cuts: [], gone: [], last: null, first: null, live: null, tip: null, from: null, press: null }), W = p => c.apply(S.M, p);
  const enter = () => { S = blank(); S.M = c.matrixOf(c.active()); S.mesh = c.active().mesh; S.id = c.active().id; }, all = () => S.cuts.flatMap(q => q.pieces), px = p => c.proj(W(p)), busy = () => !!S && (S.cuts.length > 0 || !!S.last), depth = p => { const e = c.PV.elements, w = W(p); return e[3] * w[0] + e[7] * w[1] + e[11] * w[2] + e[15]; };
  const midway = () => opt.mid || c.shift(), under = () => opt.through || c.through();
  // What the tip would hold on to: a corner, a point or line cut before, an edge, else the face below it.
  function grip(x, y, touch, from) {
    const E = c.editSpace(), R = touch === 'pen' ? 15 : touch ? 22 : 11, m = S.mesh, near = [], lines = []; let A = null;
    if (from && c.angle()) { A = px(from.p); const l = Math.hypot(x - A[0], y - A[1]), t = Math.round(Math.atan2(y - A[1], x - A[0]) / (Math.PI / 12)) * Math.PI / 12; x = A[0] + Math.cos(t) * l; y = A[1] + Math.sin(t) * l; }
    const d2 = p => Math.hypot(p[0] - x, p[1] - y), point = (p, q) => { const s = px(p), d = d2(s); if (s[2] > 0 && d < R) near.push([d, { p, ...q }]); };
    if (!A) { const s = E.sp; for (let i = 0, k = 0; k < s.length; i++, k += 3) { const a = s[k] - x, b = s[k + 1] - y; if (a < R && a > -R && b < R && b > -R && s[k + 2] > 0 && !E.shut?.[i]) { const d = Math.hypot(a, b); if (d < R) near.push([d, { p: m.v[i], v: i, kind: 'v' }]); } }
      const held = (p, f) => p.v !== undefined ? { v: p.v, kind: 'v' } : p.k !== undefined ? { k: p.k, t: p.t, kind: 'q' } : { f, kind: 'q' }; for (const q of all()) { point(q.a.p, held(q.a, q.f)); point(q.b.p, held(q.b, q.f)); } if (S.last) point(S.last.p, { ...S.last, kind: S.last.kind === 'v' ? 'v' : 'q' }); if (S.first) point(S.first.p, { ...S.first, kind: S.first.kind === 'v' ? 'v' : 'q' }); }
    near.sort((a, b) => a[0] - b[0]); const ok = q => q.kind === 'o' || c.seen(E, q.p); for (const [, q] of near.slice(0, 12)) if (ok(q)) return q;
    const onLine = (a, b, sa, sb) => { const dx = sb[0] - sa[0], dy = sb[1] - sa[1], l = dx * dx + dy * dy || 1; let s = ((x - sa[0]) * dx + (y - sa[1]) * dy) / l; if (A) { const vx = x - A[0], vy = y - A[1], z = vx * dy - vy * dx; if (Math.abs(z) > 1e-6) { const u = ((sa[0] - A[0]) * vy - (sa[1] - A[1]) * vx) / z; if (Math.hypot(sa[0] + dx * u - x, sa[1] + dy * u - y) < R * 1.5) s = u; } } if (s < 0 || s > 1) s = Math.min(1, Math.max(0, s)); const d = Math.hypot(sa[0] + dx * s - x, sa[1] + dy * s - y), wa = depth(a), wb = depth(b); return [d, s * wa / (s * wa + (1 - s) * wb)]; }, Q = R * .8;
    { const { A: I, B: J, n } = K.edgeMap(E.seen).pairs, s = E.sp; for (let q = 0; q < n; q++) { const i = I[q], j = J[q], u = i * 3, w = j * 3; if (s[u + 2] < 0 || s[w + 2] < 0 || (s[u] < x - R && s[w] < x - R) || (s[u] > x + R && s[w] > x + R) || (s[u + 1] < y - R && s[w + 1] < y - R) || (s[u + 1] > y + R && s[w + 1] > y + R)) continue; const k = ekey(i, j), [a, b] = everts(k), [d, t0] = onLine(m.v[a], m.v[b], E.at(a), E.at(b)); if (d > Q) continue; const t = midway() ? .5 : t0; lines.push([d, t < 1e-4 ? { p: m.v[a], v: a, kind: 'v' } : t > 1 - 1e-4 ? { p: m.v[b], v: b, kind: 'v' } : { p: mix(m.v[a], m.v[b], t), k, t, kind: midway() ? 'm' : 'e', see: mix(m.v[a], m.v[b], t0) }]); } }
    for (const q of all()) { const a = px(q.a.p), b = px(q.b.p); if (a[2] < 0 || b[2] < 0) continue; const [d, t] = onLine(q.a.p, q.b.p, a, b); if (d < Q) lines.push([d + .5, { p: mix(q.a.p, q.b.p, midway() ? .5 : t), f: q.f, kind: 'k' }]); }
    lines.sort((a, b) => a[0] - b[0]); for (const [, q] of lines.slice(0, 16)) if (c.seen(E, q.see || q.p)) return q;
    const r = c.rayAt(x, y), o = c.apply(E.Mi, r.o), d = norm(c.applyDir(E.Mi, r.d)), h = c.rayMesh(E.seen, o, d); if (h) return { p: K.mad(o, d, h.t), f: c.faceOf(m, h.face), kind: 'f' };
    const far = dot(sub(c.view.t, r.o), c.basis().back) / dot(r.d, c.basis().back); return { p: c.apply(E.Mi, K.mad(r.o, r.d, far)), kind: 'o' };
  }
  function run(A, B) {
    const a = px(A.p), b = px(B.p), dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; if (l < 4 || a[2] < 0 || b[2] < 0) return []; const E = c.editSpace(), m = S.mesh, L = Math.sqrt(l), ra = c.rayAt(a[0], a[1]), rb = c.rayAt(b[0], b[1]), n = norm(cross(ra.d, sub(K.mad(rb.o, rb.d, c.view.dist), ra.o))), e = S.M.elements, ln = [0, 1, 2].map(i => n[0] * e[i * 4] + n[1] * e[i * 4 + 1] + n[2] * e[i * 4 + 2]), d = dot(n, ra.o) - (n[0] * e[12] + n[1] * e[13] + n[2] * e[14]), sp = E.sp, open = under(), local = r => ({ o: c.apply(E.Mi, r.o), d: norm(c.applyDir(E.Mi, r.d)) });
    return trace(m, A, B, { s: i => dot(ln, m.v[i]) - d, px: i => ((sp[i * 3] - a[0]) * dy - (sp[i * 3 + 1] - a[1]) * dx) / L, along: p => { const s = px(p); return s[2] < 0 ? null : ((s[0] - a[0]) * dx + (s[1] - a[1]) * dy) / l; }, ray: q => local(q === A ? ra : rb),
      shown: (fi, p) => { if (open) return true; const s = px(p), r = local(c.rayAt(s[0], s[1])), far = len(sub(p, r.o)), h = c.rayMesh(E.seen, r.o, r.d); return !h || h.t > far * .9999 || c.faceOf(m, h.face) === fi; } });
  }
  const paint = () => { // cuts so far, and the one under the hand
    const a = [], b = [], k = [], add = (l, col) => { for (const q of l) { a.push(...q.a.p); b.push(...q.b.p); k.push(...col); } }; add(all(), [1, .56, .2]); if (S.live) add(S.live, [1, .9, .35]); c.preview.set(a, b, k, k); c.preview.visible = a.length > 0; c.draw();
  };
  const heavy = () => S.mesh.f.length > 150000, from = () => S.from || S.last;
  function show(x, y, touch) { const o = from(); S.tip = grip(x, y, touch, o); S.tip.at = [x, y]; S.tip.touch = touch; S.live = o && !heavy() ? run(o, S.tip) : null; paint(); return S.tip; }
  const at = q => q.v !== undefined ? [q.v] : q.k !== undefined ? everts(q.k) : null, follows = (A, B) => { const a = at(A), b = at(B); if (!a || !b) return false; const l = [...new Set([...a, ...b])]; return l.length === 2 && K.edgeMap(S.mesh).has(ekey(...l)); }; // along an edge that is there already
  function lay(A, B) { const pieces = run(A, B); if (!pieces.length && !follows(A, B)) { c.toast('That line does not cross the mesh'); return false; } S.cuts.push({ A, B, pieces, first: S.first, last: S.last }); S.gone = []; return true; }
  const same = (a, b) => a && b && (a.v !== undefined ? a.v === b.v : a.k !== undefined ? a.k === b.k && Math.abs(a.t - b.t) < 1e-6 : len(sub(a.p, b.p)) < 1e-9), rest = () => { S.live = null; S.from = null; paint(); c.sync(); };
  const tool = {
    enter, NAME, opt, get on() { return !!S; }, get busy() { return busy(); }, get count() { return S ? S.cuts.filter(q => q.pieces.length).length : 0; }, get chain() { return !!S?.last; }, get tip() { return S?.tip; }, get sig() { return S ? [S.cuts.length, !!S.last, S.gone.length].join() : ''; },
    leave() { S = null; c.preview.visible = false; },
    hover(x, y, touch) { const t = show(x, y, touch); return { icon: 'knife', text: NAME[t.kind], css: 'none' }; },
    down(x, y, touch) { S.press = { x, y, moved: false }; const t = show(x, y, touch); if (!S.last) { S.start = { ...t }; } c.hint(); },
    move(x, y, touch) { const p = S.press; if (!p) return; if (!p.moved && Math.hypot(x - p.x, y - p.y) > (touch === 'pen' ? 8 : touch ? 12 : 5)) { p.moved = true; if (!S.last) S.from = S.start; } if (p.moved || S.last) { show(x, y, touch); c.hint(); } },
    up(gone) {
      const p = S.press, t = S.tip; S.press = null; if (!p || !t) return; const o = S.from, touch = t.touch === true; if (touch) S.tip = null; if (gone) return rest();
      if (S.last) { // point to point
        if (same(S.last, t)) { S.last = S.first = null; return rest(); } const A = S.last; if (lay(A, t)) { if (same(S.first, t)) { S.last = S.first = null; } else S.last = t; }
      } else if (o) { if (!same(o, t)) lay(o, t); } else { S.last = S.first = t; }
      rest();
    },
    drop() { if (!S) return; S.press = null; S.tip = null; rest(); }, // a second finger landed: this was not a cut
    lift() { if (S) { S.tip = null; if (S.live) { S.live = null; paint(); } } },
    end() { if (S) { S.last = S.first = null; rest(); } },
    back() { if (!busy()) return false; const q = S.cuts.at(-1); if (S.last && (!q || S.last !== q.B)) { S.last = S.first = null; } else { S.cuts.pop(); S.gone.push(q); S.last = q.last; S.first = q.first; } S.tip = null; rest(); return true; },
    again() { const q = S?.gone.pop(); if (!q) return false; S.cuts.push(q); S.last = q.last ? q.B : null; S.first = q.last ? q.first : null; if (same(S.first, S.last)) S.last = S.first = null; rest(); return true; },
    result() { return S && S.cuts.length && c.active()?.id === S.id && c.active().mesh === S.mesh ? cutMesh(S.mesh, all()) : null; },
    overlay(g, main, line, disc, gl, dpr) {
      if (!S) return; const dots = new Set(), dot = (p, r, col) => { const s = px(p); if (s[2] > 0) { disc(g, s, r + 1.5, '#17181a'); disc(g, s, r, col); } }, pts = all(); if (pts.length < 1500) for (const q of pts) for (const e of [q.a, q.b]) { const k = e.p.map(x => x.toFixed(5)).join(); if (!dots.has(k)) { dots.add(k); dot(e.p, 3.5, '#ff9f45'); } } if (S.last) dot(S.last.p, 5, '#ffffff'); if (!main || !S.tip) return;
      const t = S.tip, s = px(t.p), o = from(), ring = p => { const col = t.kind === 'f' || t.kind === 'o' ? '#eeece7' : '#ffd447'; if (t.kind === 'v' || t.kind === 'q') { disc(g, p, 12, null, '#17181a'); disc(g, p, 10, null, col); disc(g, p, 4.5, col); } else if (t.kind === 'f' || t.kind === 'o') { disc(g, p, 4.5, '#17181a'); disc(g, p, 3, col); } else { g.fillStyle = '#17181a'; g.fillRect(p[0] - 7, p[1] - 7, 14, 14); g.fillStyle = col; g.fillRect(p[0] - 5, p[1] - 5, 10, 10); } };
      if (t.k !== undefined && t.kind !== 'q') { const [a, b] = everts(t.k).map(i => px(S.mesh.v[i])); line(g, a, b, '#17181a', 6); line(g, a, b, '#7fd6ff', 3.5); } if (o) { const a = px(o.p); if (a[2] > 0) { g.setLineDash([7, 5]); line(g, a, s, '#17181a99', 3.5); line(g, a, s, '#ffd447', 1.75); g.setLineDash([]); disc(g, a, 5, '#ffffff'); } } if (S.live && S.live.length < 400) for (const q of S.live) { dot(q.a.p, 3, '#ffe25a'); dot(q.b.p, 3, '#ffe25a'); }
      ring(s); if (t.touch !== true || !S.press) return; // a finger hides the spot, so show it enlarged beside the hand
      const R = 58, z = 2.2, f = c.free, x = Math.min(f.x + f.w - R - 8, Math.max(f.x + R + 8, t.at[0])); let y = t.at[1] - 118; if (y < f.t + R) y = t.at[1] + 118; g.save(); g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = '#303136'; g.fill(); g.clip(); const w = R / z; g.drawImage(gl, (s[0] - w) * dpr, (s[1] - w) * dpr, w * 2 * dpr, w * 2 * dpr, x - R, y - R, R * 2, R * 2); g.translate(x - s[0] * z, y - s[1] * z); g.scale(z, z); if (t.k !== undefined && t.kind !== 'q') { const [a, b] = everts(t.k).map(i => px(S.mesh.v[i])); line(g, a, b, '#7fd6ff', 1.75); } if (o) line(g, px(o.p), s, '#ffd447', 1); g.restore(); ring([x, y]); disc(g, [x, y], R, null, '#eeece7'); g.font = '600 14px "Barlow Semi Condensed",sans-serif'; g.textBaseline = 'middle'; const say = NAME[t.kind], tw = g.measureText(say).width + 16; g.fillStyle = '#1b1c1fee'; g.beginPath(); g.roundRect(x - tw / 2, y + R - 12, tw, 24, 7); g.fill(); g.fillStyle = '#eeece7'; g.fillText(say, x - tw / 2 + 8, y + R + 1);
    }
  };
  return tool;
}
