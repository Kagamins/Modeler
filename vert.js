// Vertex tools and tearing edges apart. Same rules as mesh.js: nothing is changed in
// place, and faces that are cut hand their texture corners on.
import * as K from './mesh.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix, mean, ekey, everts, edgeMap, within, like } = K;
const tint = (q, p) => { if (p.mt) q.mt = p.mt; if (p.hd) q.hd = 1; return q; };
const facesAt = (m, i, em = edgeMap(m)) => { const s = new Set(); for (const j of em.near.of(i)) for (const f of em.get(ekey(i, j)) || []) s.add(f); return [...s]; };
const local = (m, i) => { let n = [0, 0, 0]; for (const f of facesAt(m, i)) n = add(n, K.faceNormal(m, m.f[f])); return norm(n); };

/* ---------- tearing ---------- */
// Opens the mesh along edges and selects one side only, so that it can be pulled away.
// pick(a, b) gets the middles of the faces on either side and says whether to take b.
export function tear(m, edges, pick = () => false, ends_ = true) {
  const em = edgeMap(m), cut = [...edges].filter(k => em.get(k)?.length === 2); if (!cut.length) return null; const set = new Set(cut), v = m.v.slice(), ends = new Map(); for (const k of cut) for (const i of everts(k)) (ends.get(i) || ends.set(i, []).get(i)).push(k);
  const group = new Map(); // point -> face -> which part of the fan around it
  for (const [i] of ends) { const left = new Set(facesAt(m, i, em)), g = new Map(); let n = 0; while (left.size) { const q = [left.values().next().value]; left.delete(q[0]); for (let x = 0; x < q.length; x++) { g.set(q[x], n); const p = m.f[q[x]], j = p.indexOf(i); for (const o of [p[(j + 1) % p.length], p[(j + p.length - 1) % p.length]]) { const k = ekey(i, o); if (!set.has(k)) for (const f of em.get(k)) if (left.delete(f)) q.push(f); } } n++; } g.n = n; group.set(i, g); }
  // Walk each run of edges keeping to the same side.
  const side = new Map(), runs = []; for (const s of cut) { if (side.has(s)) continue; const run = [s]; side.set(s, em.get(s)[0]); for (let x = 0; x < run.length; x++) { const k = run[x], f = side.get(k); for (const i of everts(k)) { const g = group.get(i); if (g.n < 2) continue; for (const o of ends.get(i)) if (!side.has(o)) { const h = em.get(o).find(q => g.get(q) === g.get(f)); if (h !== undefined) { side.set(o, h); run.push(o); } } } } runs.push(run); }
  const to = new Map(), put = (f, i, c) => (to.get(f) || to.set(f, new Map()).get(f)).set(i, c), sel = new Set(), moved = new Set(), gaps = [];
  for (const run of runs) {
    const mid = l => mean(l.map(f => K.faceCenter(m, m.f[f]))), A = run.map(k => side.get(k)), B = run.map(k => em.get(k).find(f => f !== side.get(k))), take = pick(mid(A), mid(B), mean(run.flatMap(everts).map(i => m.v[i]))) ? B : A, fresh = new Map(), spikes = [];
    // A run that never comes loose at a point (one edge in the middle of a surface) tears just its own faces free.
    run.forEach((k, x) => { for (const i of everts(k)) { const key = i; if (fresh.has(key)) continue; const g = group.get(i), rim = Array.from(em.near.of(i)).some(j => em.get(ekey(i, j)).length === 1); let l; if (g.n > 1 && (ends.get(i).length > 1 || rim)) l = [...g.keys()].filter(f => g.get(f) === g.get(take[x])); else if (!ends_ && run.length > 1) continue; else { l = [take[x]]; const p = m.f[l[0]], j = p.indexOf(i), a = p[(j + p.length - 1) % p.length], b = p[(j + 1) % p.length]; spikes.push(ekey(a, i) === k ? [i, b, i, null, l[0]] : [a, i, i, null, l[0]]); } const c = v.push(m.v[i]) - 1; fresh.set(key, c); moved.add(c); for (const f of l) put(f, i, c); } });
    run.forEach((k, x) => { const [a, b] = everts(k), c = fresh.get(a) ?? a, d = fresh.get(b) ?? b; if (c === a && d === b) return; sel.add(ekey(c, d)); gaps.push([a, b, d, c, take[x]]); }); for (const q of spikes) { q[2] = fresh.get(q[2]); gaps.push(q); }
  }
  if (!moved.size) return null; const f = m.f.map((p, i) => { const t = to.get(i); return t ? like(p.map(j => t.get(j) ?? j), p) : p; }); return { mesh: { v, f, e: m.e }, sel: { mode: 'e', set: sel }, moved, gaps };
}
// Pulls points away from the faces on the side they are dragged to.
export function rip(m, sel, aim, fillIt) {
  const edges = K.selEdges(m, sel), em = edgeMap(m), open = [...edges].filter(k => em.get(k)?.length === 2); let r = null;
  if (open.length) r = tear(m, new Set(open), (a, b, c) => aim(b, c) > aim(a, c), false);
  else { const v = m.v.slice(), to = new Map(), moved = new Set(), gaps = []; for (const i of K.selVerts(m, sel)) { const fs = facesAt(m, i, em); if (fs.length < 2) continue; const f = fs.reduce((a, b) => aim(K.faceCenter(m, m.f[b]), m.v[i]) > aim(K.faceCenter(m, m.f[a]), m.v[i]) ? b : a), c = v.push(m.v[i]) - 1, p = m.f[f], j = p.indexOf(i), n = p.length; moved.add(c); (to.get(f) || to.set(f, new Map()).get(f)).set(i, c); gaps.push([p[(j + n - 1) % n], i, c, null, f], [i, p[(j + 1) % n], c, null, f]); }
    if (moved.size) r = { mesh: { v, f: m.f.map((p, x) => { const t = to.get(x); return t ? like(p.map(i => t.get(i) ?? i), p) : p; }), e: m.e }, moved, gaps }; }
  if (!r) return null; let mesh = r.mesh;
  if (fillIt) { const old = m.f, f = mesh.f.slice(); for (const [a, b, d, c, fi] of r.gaps) { let q; if (c === null) q = [a, b, d]; else { const p = old[fi], fwd = p[(p.indexOf(a) + 1) % p.length] === b; q = fwd ? [a, b, d, c] : [b, a, c, d]; q = q.filter((x, i) => q.indexOf(x) === i); } if (q.length > 2) f.push(tint(q, old[fi])); } mesh = { ...mesh, f }; }
  return { mesh, moved: r.moved, sel: sel.mode === 'v' ? { mode: 'v', set: new Set(r.moved) } : r.sel || { mode: sel.mode, set: new Set() } };
}

/* ---------- connecting ---------- */
function splitFace(m, a, b) { // one new edge inside a face that has both corners
  for (const fi of facesAt(m, a)) { const p = m.f[fi], n = p.length, i = p.indexOf(a), j = p.indexOf(b); if (j < 0) continue; if ((i + 1) % n === j || (j + 1) % n === i) return m; const lo = Math.min(i, j), hi = Math.max(i, j), f = m.f.slice(); f[fi] = within(p.slice(lo, hi + 1), p); f.push(within([...p.slice(hi), ...p.slice(0, lo + 1)], p)); return { v: m.v, f, e: m.e.filter(([x, y]) => ekey(x, y) !== ekey(a, b)) }; } return null;
}
function across(m, a, b) { // a straight cut over the faces between two points
  const A = m.v[a], B = m.v[b], ab = sub(B, A), n1 = local(m, a), n2 = local(m, b); let N = norm(cross(norm(ab), add(n1, n2))); if (!len(N)) N = norm(cross(norm(ab), n1)); if (!len(N)) N = norm(cross(norm(ab), Math.abs(ab[2]) < Math.abs(ab[0]) ? [0, 0, 1] : [1, 0, 0])); if (!len(N)) return null; const d = dot(N, A), s = i => { const x = dot(N, m.v[i]) - d; return i === a || i === b || Math.abs(x) < 1e-6 ? 0 : x; }, em = edgeMap(m); let best = null;
  const hits = (fi, from) => { const p = m.f[fi], o = []; p.forEach((x, i) => { const y = p[(i + 1) % p.length], sx = s(x), sy = s(y); if (!sx) o.push({ v: x, k: 'v' + x, p: m.v[x] }); if (sx * sy < 0) o.push({ e: ekey(x, y), k: 'e' + ekey(x, y), p: mix(m.v[x], m.v[y], sx / (sx - sy)) }); }); return o.length === 2 ? o.find(h => h.k !== from) : null; };
  for (const f0 of facesAt(m, a, em)) { const used = new Set(); let f = f0, from = 'v' + a, at = A, l = 0; for (let n = 0; n < 4000 && f !== undefined && !used.has(f); n++) { used.add(f); const h = hits(f, from); if (!h) break; l += len(sub(h.p, at)); at = h.p; from = h.k; if (h.v === b) { if (!best || l < best.l) best = { l, faces: used }; break; } const next = h.v !== undefined ? facesAt(m, h.v, em) : em.get(h.e); f = next.find(q => !used.has(q) && hits(q, from) && (h.v === undefined || next.length)); } }
  if (!best) return null; const v = m.v.map((p, i) => i === a || i === b ? p : p), r = K.slice({ ...m, v }, N, d, best.faces); return r.cuts ? r : null;
}
export function connect(m, sel) {
  const l = [...K.selVerts(m, sel)]; if (l.length < 2) return null; let o = m, hit = false; const set = new Set(l);
  for (let i = 0; i + 1 < l.length; i++) { const [a, b] = [l[i], l[i + 1]]; if (edgeMap(o).has(ekey(a, b)) && edgeMap(o).get(ekey(a, b)).length) continue; const s = splitFace(o, a, b); if (s) { if (s !== o) { o = s; hit = true; } continue; } const r = across(o, a, b); if (r) { o = r.mesh; hit = true; for (const k of r.sel.set) for (const x of everts(k)) set.add(x); } }
  return hit ? { mesh: o, sel: { mode: 'v', set } } : null;
}

/* ---------- bevel ---------- */
// Cuts the corner off each point. n rounds the cap with that many steps.
export function bevelVerts(m, verts, w, n = 1) {
  const em = edgeMap(m), v = m.v.slice(), pts = new Map(), mixOf = new Map(), at = i => mixOf.get(i), f = m.f.slice(), S = new Set([...verts].filter(i => em.near.of(i).length)), extra = [], rep = new Map(); if (!S.size || !(w > 0)) return null;
  const point = (i, j) => { const k = i + '_' + j; if (!pts.has(k)) { const l = len(sub(m.v[j], m.v[i])) || 1, u = Math.min(w / l, S.has(j) ? .499 : .98), c = v.push(mix(m.v[i], m.v[j], u)) - 1; mixOf.set(c, [[i, 1 - u], [j, u]]); pts.set(k, c); } return pts.get(k); }, wire = [];
  for (const i of S) {
    const fs = facesAt(m, i, em), next = new Map(), into = new Set();
    for (const fi of fs) { const p = m.f[fi], j = p.indexOf(i), a = p[(j + p.length - 1) % p.length], b = p[(j + 1) % p.length], A = point(i, a), B = point(i, b), arc = []; for (let t = 1; t < n; t++) { const x = t / n, g = [(1 - x) ** 2, 2 * x * (1 - x), x * x], q = add(add(mul(v[A], g[0]), mul(m.v[i], g[1])), mul(v[B], g[2])), c = v.push(q) - 1, u = mixOf.get(A)[1][1], z = mixOf.get(B)[1][1]; mixOf.set(c, [[a, g[0] * u], [i, g[0] * (1 - u) + g[1] + g[2] * (1 - z)], [b, g[2] * z]]); arc.push(c); } (rep.get(fi) || rep.set(fi, new Map()).get(fi)).set(i, [A, ...arc, B]); next.set(B, [arc.slice().reverse(), A, fi]); into.add(A); }
    if (!fs.length) { for (const j of em.near.of(i)) { const c = point(i, j); wire.push([i, c, j]); } const l = Array.from(em.near.of(i)); if (l.length === 2) { const [A, B] = l.map(j => point(i, j)); let q = A; for (let t = 1; t < n; t++) { const x = t / n, c = v.push(add(add(mul(v[A], (1 - x) ** 2), mul(m.v[i], 2 * x * (1 - x))), mul(v[B], x * x))) - 1; extra.push([q, c]); q = c; } extra.push([q, B]); } continue; }
    let s = [...next.keys()].find(k => !into.has(k)); const shut = s === undefined; if (shut) s = next.keys().next().value; const ring = [], src = m.f[next.get(s)[2]]; let c = s, k = 0; for (; next.has(c) && k <= fs.length; k++) { const [arc, e] = next.get(c); ring.push(c, ...arc); next.delete(c); c = e; } if (!shut) ring.push(c); if (ring.length < 3 || (!shut && k < 2)) continue;
    if (n === 1 || !shut) { f.push(tint(ring, src)); continue; }
    const mid = mean(ring.map(q => v[q])), H = sub(mix(mid, m.v[i], .5), mid), R = Math.max(1, Math.floor(n / 2)); let out = ring; for (let r = R - 1; r >= 0; r--) { const x = r / R, lift = mul(H, 1 - x * x); if (!r) { const o = v.push(add(mid, lift)) - 1; out.forEach((q, y) => f.push(tint([q, out[(y + 1) % out.length], o], src))); } else { const inn = ring.map(q => v.push(add(add(mid, mul(sub(v[q], mid), x)), lift)) - 1); out.forEach((q, y) => { const z = (y + 1) % out.length; f.push(tint([q, out[z], inn[z], inn[y]], src)); }); out = inn; } }
  }
  for (const [fi, t] of rep) { const p = m.f[fi]; f[fi] = within(p.flatMap(i => t.get(i) || [i]), p, at); }
  const e = m.e.map(([a, b]) => [S.has(a) ? point(a, b) : a, S.has(b) ? point(b, a) : b]).concat(extra), c = K.compact({ v, f, e }), fresh = new Set(); for (let i = m.v.length; i < v.length; i++) { const x = c.map.get(i); if (x >= 0) fresh.add(x); } return { mesh: c.mesh, sel: { mode: 'v', set: fresh } };
}

/* ---------- slide ---------- */
// to: Map point -> the neighbour it slides towards.
export function slideVerts(m, to, t) { const v = m.v.slice(); for (const [i, j] of to) v[i] = mix(m.v[i], m.v[j], t); return { ...m, v }; }

/* ---------- lining up ---------- */
// The selected points in the order they are joined, or null if they are not one chain.
export function chain(m, sel) { const near = new Map(); for (const k of K.selEdges(m, sel)) { const [a, b] = everts(k); (near.get(a) || near.set(a, []).get(a)).push(b); (near.get(b) || near.set(b, []).get(b)).push(a); } const ends = [...near].filter(q => q[1].length === 1); if (ends.length !== 2 || [...near.values()].some(l => l.length > 2)) return null; const l = [ends[0][0]]; let p = -1; for (;;) { const n = near.get(l.at(-1)).find(x => x !== p); if (n === undefined) break; p = l.at(-1); l.push(n); } return l.length === K.selVerts(m, sel).size ? l : null; }
export function straighten(m, sel, even) {
  const c = chain(m, sel), l = c || [...K.selVerts(m, sel)]; if (l.length < 3) return null; const v = m.v.slice(); let a = l[0], b = l.at(-1);
  if (!c) { const far = i => l.reduce((x, y) => len(sub(m.v[y], m.v[i])) > len(sub(m.v[x], m.v[i])) ? y : x); a = far(l[0]); b = far(a); } const A = m.v[a], d = sub(m.v[b], A), L = dot(d, d); if (!(L > 1e-18)) return null;
  const o = even ? c || l.slice().sort((x, y) => dot(sub(m.v[x], A), d) - dot(sub(m.v[y], A), d)) : l; o.forEach((i, k) => { if (i !== a && i !== b) v[i] = mad(A, d, even ? k / (o.length - 1) : dot(sub(m.v[i], A), d) / L); }); return { mesh: { ...m, v }, sel };
}
// Spreads a chain out evenly without changing the line it follows.
export function space(m, sel) { const l = chain(m, sel); if (!l || l.length < 3) return null; const at = [0]; for (let i = 1; i < l.length; i++) at.push(at[i - 1] + len(sub(m.v[l[i]], m.v[l[i - 1]]))); const v = m.v.slice(), all = at.at(-1); let k = 1; for (let i = 1; i < l.length - 1; i++) { const d = all * i / (l.length - 1); while (at[k] < d) k++; v[l[i]] = mix(m.v[l[k - 1]], m.v[l[k]], (d - at[k - 1]) / (at[k] - at[k - 1] || 1)); } return { mesh: { ...m, v }, sel }; }

/* ---------- merging ---------- */
// where: 'first' | 'last' | a place in the mesh's own space.
export function mergeAt(m, sel, where) { const l = [...K.selVerts(m, sel)]; if (l.length < 2) return null; const p = where === 'first' ? m.v[l[0]] : where === 'last' ? m.v[l.at(-1)] : where, v = m.v.slice(); for (const i of l) v[i] = p; const r = K.mergeVerts({ ...m, v }, sel); return r; }
// Selected points closer together than d become one.
export function mergeNear(m, sel, d) { const s = K.selVerts(m, sel); if (s.size < 2) return null; const l = [...s], to = new Map(); l.forEach((i, x) => { for (let y = 0; y < x; y++) if (!to.has(l[y]) && len(sub(m.v[i], m.v[l[y]])) <= d) { to.set(i, l[y]); break; } }); if (!to.size) return null; const c = K.compact(K.remap(m, i => to.get(i) ?? i), i => s.has(i) && !to.has(i)); return { mesh: c.mesh, merged: to.size, sel: K.convertSel(c.mesh, { mode: 'v', set: new Set(l.filter(i => !to.has(i)).map(i => c.map.get(i))) }, sel.mode) }; }
// Groups of selected points that hang together: point -> the middle of its group.
export function islands(m, verts) { const out = new Map(), left = new Set(verts), near = edgeMap(m).near; while (left.size) { const q = [left.values().next().value]; left.delete(q[0]); for (let x = 0; x < q.length; x++) for (const j of near.of(q[x])) if (left.delete(j)) q.push(j); const c = mean(q.map(i => m.v[i])); for (const i of q) out.set(i, c); } return out; }

/* ---------- auto mirror ---------- */
// Half of the mesh on one side of a plane across an axis. at: where the plane is.
export function half(m, ax, at = 0, other = false) {
  const turn = q => ({ ...q, v: q.v.map(p => { const o = p.slice(); o[ax] = -o[ax]; return o; }), f: q.f.map(K.flipped) }), s = at ? { ...m, v: m.v.map(p => { const o = p.slice(); o[ax] -= at; return o; }) } : m; const h = other ? turn(K.bisect(turn(s), ax)) : K.bisect(s, ax); return h.f.length || h.e.length ? h : null;
}
