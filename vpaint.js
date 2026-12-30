// Vertex paint: colours kept on the points of the mesh, so no UVs or texture are needed.
// An object holds them as `vc`, four bytes per point. The brush works on the shape that is
// shown, and each touch goes back to the real points through the modifier maps.
import * as K from './mesh.js';
import { flatOf, blocksOf } from './fast.js';
import { rgb, hexOf } from './paint.js';
import { linkedVerts } from './mesh.js';
export const VPAINTS = { draw: { name: 'Draw', icon: 'pDraw' }, soft: { name: 'Blur', icon: 'relax' }, smear: { name: 'Smear', icon: 'smear' }, light: { name: 'Lighten', icon: 'lighter' }, dark: { name: 'Darken', icon: 'darker' }, erase: { name: 'Erase', icon: 'pErase' }, fill: { name: 'Fill part', icon: 'pFill' }, pick: { name: 'Pick', icon: 'pPick' } };
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
export const solid = (n, color) => { const o = new Uint8Array(n * 4), c = rgb(color); for (let i = 0; i < n * 4; i += 4) { o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2]; o[i + 3] = 255; } return o; };

/* ---------- whole-mesh colours ---------- */
export function gradient(m, a, b, up) { let lo = Infinity, hi = -Infinity; const h = m.v.map(p => { const z = K.dot(p, up); if (z < lo) lo = z; if (z > hi) hi = z; return z; }), A = rgb(a), B = rgb(b), o = solid(m.v.length, a), d = hi - lo || 1; h.forEach((z, i) => { const t = (z - lo) / d; for (let k = 0; k < 3; k++) o[i * 4 + k] = B[k] + (A[k] - B[k]) * t + .5; }); return o; }
// Darkens dents and lightens ridges, as Dirty Vertex Colors does.
export function dirt(m, C) { const N = K.vertNormals(m), { at, to } = K.edgeMap(m).near, n = m.v.length; let c = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, k = 0; for (let j = at[i]; j < at[i + 1]; j++) { const d = K.sub(m.v[to[j]], m.v[i]), l = K.len(d); if (l) { s += K.dot(d, N[i]) / l; k++; } } c[i] = k ? s / k : 0; } for (let t = 0; t < 2; t++) { const q = c.slice(); for (let i = 0; i < n; i++) { let s = c[i], k = 1; for (let j = at[i]; j < at[i + 1]; j++) { s += c[to[j]]; k++; } q[i] = s / k; } c = q; } const o = C.slice(); for (let i = 0; i < n; i++) { const f = c[i] > 0 ? 1 - Math.min(.75, c[i] * 1.6) : 1 + Math.min(.35, -c[i] * .5); for (let k = 0; k < 3; k++) o[i * 4 + k] = Math.max(0, Math.min(255, C[i * 4 + k] * f)); } return o; }
export function partsOf(m) { const id = new Int32Array(m.v.length).fill(-1); let n = 0; for (let i = 0; i < id.length; i++) if (id[i] < 0) { for (const j of linkedVerts(m, [i])) id[j] = n; n++; } return { id, n }; }
export function randomParts(m) { const { id, n } = partsOf(m), o = solid(m.v.length, '#ffffff'), c = Array.from({ length: n }, (_, i) => { const h = (i * .61803 + .07) % 1 * 6, s = .55, v = .86, f = k => { const x = (k + h) % 6; return (v - v * s * Math.max(0, Math.min(1, x, 4 - x))) * 255; }; return [f(5), f(3), f(1)]; }); for (let i = 0; i < id.length; i++) for (let k = 0; k < 3; k++) o[i * 4 + k] = c[id[i]][k]; return o; }

export function makeVPaint(c) {
  const { $, el, btn, clamp } = c, VC = { brush: 'draw', r: 45, s: 1, hard: .4, two: '#2c3e63', sym: false }; try { Object.assign(VC, JSON.parse(c.store.get('vpaint'))); } catch { /* defaults */ } if (!VPAINTS[VC.brush] || VC.brush === 'pick') VC.brush = 'draw'; if (!/^#[0-9a-f]{6}$/i.test(VC.two)) VC.two = '#2c3e63';
  const keep = () => c.store.set('vpaint', JSON.stringify(VC)); let was = 'draw';
  const act = () => c.active(), base = o => c.fitVC(o) || solid(o.mesh.v.length, o.color);
  const setBrush = k => { if (k === 'pick' && VC.brush !== 'pick') was = VC.brush; VC.brush = k; if (k !== 'pick') keep(); c.syncTools(); c.opKey = ''; panel(); c.draw(); };

  /* ---------- showing ---------- */
  const has = new WeakMap(); // geometry -> what its colours were made from
  function tint(s, o, m) { const g = s.mesh.geometry, C = c.paletteOf(o, m), V = s.skin?.V, n = g.attributes.position.count, h = has.get(g); if (h && h.C === C && h.n === n) { if (g.attributes.color !== h.a) g.setAttribute('color', h.a); return; } const a = h?.n === n ? h.a : new c.T.BufferAttribute(new Float32Array(n * 3), 3), A = a.array; for (let i = 0; i < n; i++) { const k = (V ? V[i] : i) * 4; A[i * 3] = LIN[C[k]]; A[i * 3 + 1] = LIN[C[k + 1]]; A[i * 3 + 2] = LIN[C[k + 2]]; } a.needsUpdate = true; if (g.attributes.color !== a) g.setAttribute('color', a); has.set(g, { C, n, a }); }

  /* ---------- strokes ---------- */
  function hit(st, x, y) { const r = c.rayAt(x, y), at = (M, p) => c.apply(M, p), o = at(st.Mi, r.o), d = K.sub(at(st.Mi, K.add(r.o, r.d)), o), h = blocksOf(st.m).ray(o, d); return h && { tri: h.tri, p: K.mad(o, d, h.t), d: K.norm(d) }; }
  function start(x, y, pr, e) {
    const o = act(); if (!o || c.op) return null; const M = c.matrixOf(o), kind = e.altKey ? 'pick' : e.shiftKey || c.mods.shift ? 'soft' : (e.buttons & 32) > 0 ? 'erase' : VC.brush, m = c.shownMesh(o), st = { vpaint: true, M, Mi: M.clone().invert(), k: Math.cbrt(Math.abs(M.determinant())) || 1, m, kind, base: c.doc, id: o.id, last: [x, y, pr], dabs: 0 }; const h = hit(st, x, y); if (!h) return null;
    st.map = c.mapOf(o); st.old = base(o); st.cur = st.old.slice(); st.n = o.mesh.v.length; st.mesh = o.mesh; st.near = K.edgeMap(o.mesh).near; st.N = K.vertNormals(m); st.mask = new Float32Array(st.n); st.D = new Float32Array(st.n); st.ink = kind === 'light' ? [255, 255, 255] : kind === 'dark' ? [0, 0, 0] : rgb(kind === 'erase' ? o.color : c.ink); if (kind === 'pick') pick(st, h); st.hit = h; return st;
  }
  function pick(st, h) { const { I } = flatOf(st.m), C = c.paletteOf(act()), l = [0, 1, 2].map(j => I[h.tri * 3 + j]), w = l.map(i => 1 / (K.len(K.sub(st.m.v[i], h.p)) + 1e-9)), s = w[0] + w[1] + w[2], base_ = C || solid(st.m.v.length, act().color); c.setInk(hexOf([0, 1, 2].map(k => l.reduce((a, i, j) => a + base_[i * 4 + k] * w[j] / s, 0)))); }
  function dab(st, x, y, pr) {
    const h = hit(st, x, y); if (!h) { st.p = null; return; } const px = c.perPx(c.apply(st.M, h.p)) / st.k, R = c.reach(VC.r, pr) * px, s = VC.s * c.force(pr) * (/soft|smear/.test(st.kind) ? 1 : 1), dir = st.p ? K.sub(h.p, st.p) : null; for (const f of VC.sym ? [1, -1] : [1]) one(st, [h.p[0] * f, h.p[1], h.p[2]], [h.d[0] * f, h.d[1], h.d[2]], R, s, dir && [dir[0] * f, dir[1], dir[2]], f > 0 ? h.tri : -1); st.p = h.p; st.dabs++;
  }
  function one(st, p, eye, R, s, dir, tri) {
    const { m, map, D, N, cur, old, mask, ink, kind } = st, V = m.v, list = [], put = (i, f) => { if (!map) { if (!D[i]) list.push(i); if (f > D[i]) D[i] = f; return; } for (let q = i * 4; q < i * 4 + 4; q++) { const w = map.W[q]; if (!w) continue; const j = map.I[q], g = f * w; if (!D[j]) list.push(j); if (g > D[j]) D[j] = g; } }, inner = VC.hard * .98;
    for (let i = 0; i < V.length; i++) { const q = V[i], a = q[0] - p[0], b = q[1] - p[1], d = q[2] - p[2], l = a * a + b * b + d * d; if (l >= R * R) continue; const n = N[i]; if (n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2] > .35) continue; let t = Math.sqrt(l) / R; t = t <= inner ? 1 : (1 - t) / (1 - inner); put(i, t * t * (3 - 2 * t) * s); }
    if (!list.length && tri >= 0) { const { I } = flatOf(m); let b = -1, bd = Infinity; for (let j = 0; j < 3; j++) { const i = I[tri * 3 + j], d = K.len(K.sub(V[i], p)); if (d < bd) { bd = d; b = i; } } put(b, s); } // a brush smaller than the gaps still reaches the nearest point
    const { at, to } = st.near, src = kind === 'soft' || kind === 'smear' ? cur.slice() : null, B = st.mesh.v; if (kind === 'smear' && !(dir && K.len(dir) > 1e-12)) { for (const j of list) D[j] = 0; return; } const u = dir && K.norm(dir);
    for (const j of list) { const f = D[j]; D[j] = 0; const o = j * 4; if (src) { let r = 0, g = 0, b = 0, w = 0; for (let k = at[j]; k < at[j + 1]; k++) { const i = to[k]; let x = 1; if (kind === 'smear') { const v = K.sub(B[j], B[i]), l = K.len(v) || 1; x = K.dot(v, u) / l; if (x <= 0) continue; x *= x; } r += src[i * 4] * x; g += src[i * 4 + 1] * x; b += src[i * 4 + 2] * x; w += x; } if (!w) continue; const t = Math.min(1, f * (kind === 'smear' ? .8 : .6)); cur[o] = src[o] + (r / w - src[o]) * t + .5; cur[o + 1] = src[o + 1] + (g / w - src[o + 1]) * t + .5; cur[o + 2] = src[o + 2] + (b / w - src[o + 2]) * t + .5; continue; }
      if (f <= mask[j]) continue; mask[j] = f; const t = kind === 'light' || kind === 'dark' ? f * .5 : f; for (let k = 0; k < 3; k++) cur[o + k] = old[o + k] + (ink[k] - old[o + k]) * t + .5; }
  }
  const show = st => { st.cur = st.cur.slice(); c.quick(c.withObj(st.base, st.id, { vc: st.cur })); };
  function to(st, x, y, pr) { if (st.kind === 'fill') return; if (st.kind === 'pick') { const h = hit(st, x, y); if (h) pick(st, h); return; } const l = st.last, gap = Math.max(2, c.reach(VC.r, pr) * .18); if (!st.dabs) dab(st, ...l); let d = Math.hypot(x - l[0], y - l[1]), a = l; while (d >= gap) { const t = gap / d; a = [a[0] + (x - a[0]) * t, a[1] + (y - a[1]) * t, a[2] + (pr - a[2]) * t]; dab(st, ...a); d -= gap; } st.last = a; show(st); }
  function end(st, off) {
    if (st.kind === 'pick') { if (VC.brush === 'pick') setBrush(was); return; } if (st.kind === 'fill') { if (off) return; const { I } = flatOf(st.m), v = I[st.hit.tri * 3], seed = st.map ? st.map.I[v * 4] : v; for (const i of linkedVerts(st.mesh, [seed])) st.cur.set(st.ink, i * 4); st.dabs = 1; } else if (!off && !st.dabs) dab(st, ...st.last);
    c.quick(st.base); if (off || !st.dabs) return; if (/draw|fill/.test(st.kind)) c.usedInk(); c.commit(c.withObj(st.base, st.id, { vc: st.cur.slice() }));
  }

  /* ---------- menus ---------- */
  const whole = (fn, label) => { c.settle(); const o = act(); if (!o || c.bare(o)) return c.toast('Select a mesh object first'); c.commit(c.withObj(c.doc, o.id, { vc: fn(o, base(o)) }), label); };
  const level = f => (o, C) => C.map((x, i) => i % 4 === 3 ? x : clamp(x * f + (f > 1 ? 8 : 0), 0, 255));
  const more = () => { const o = act(); return ['Whole object', ['pFill', 'Fill with the colour', () => whole(q => solid(q.mesh.v.length, c.ink), 'Filled')], ['taper', 'Blend, first colour on top', () => whole(q => { const M = c.matrixOf(q).elements; return gradient(q.mesh, c.ink, VC.two, K.norm([M[2], M[6], M[10]])); }, 'Blended from top to bottom')], ['bCrease', 'Darken the dents', () => whole((q, C) => dirt(q.mesh, C), 'Dents darkened')], ['ball', 'A colour for every part', () => whole(q => randomParts(q.mesh), 'Parts coloured')], ['lighter', 'Lighter', () => whole(level(1.12), 'Lighter')], ['darker', 'Darker', () => whole(level(.88), 'Darker')], ['invert', 'Invert', () => whole((q, C) => C.map((x, i) => i % 4 === 3 ? x : 255 - x), 'Inverted')], ['relax', 'Blur everything', () => whole((q, C) => { const { at, to } = K.edgeMap(q.mesh).near; for (let t = 0; t < 3; t++) { const o = C.slice(); for (let i = 0; i < at.length - 1; i++) { const n = at[i + 1] - at[i]; if (n) for (let k = 0; k < 3; k++) { let s = 0; for (let j = at[i]; j < at[i + 1]; j++) s += C[to[j] * 4 + k]; o[i * 4 + k] = (C[i * 4 + k] + s / n) / 2 + .5; } } C = o; } return C; }, 'Blurred')], 0,
    ...(o?.tex ? [['image', 'Take colours from the texture', c.texToVC]] : []), ...(o?.vc ? [['uv', 'Copy into the texture', c.vcToTex]] : []), ['sub', 'Add points', () => c.openMenu(c.density(), $('tools'))], ...(o?.vc ? [0, ['del', 'Remove vertex colours', () => { c.settle(); c.commit(c.withObj(c.doc, o.id, { vc: undefined }), 'Vertex colours removed'); }]] : [])]; };
  const pie = () => Object.entries(VPAINTS).map(([k, b]) => [b.icon, b.name, () => setBrush(k)]);
  function panel() {
    const p = $('op'), name = VPAINTS[VC.brush].name; if (c.opKey === 'vpaint') { p.querySelector('b').textContent = name; const l = p.querySelectorAll('.ink'); l[0].style.background = c.ink; l[1].style.background = VC.two; return; } c.opKey = 'vpaint'; p.op = null; p.hidden = false; p.textContent = ''; const t = el('b'); t.textContent = name;
    const a = btn('ink', '', () => c.picker.open(c.ink, a, c.setInk), 'Colour'), b = btn('ink two', '', () => { const x = c.ink; c.setInk(VC.two); VC.two = x; keep(); panel(); }, 'Swap with the second colour'); a.style.background = c.ink; b.style.background = VC.two; const sw = el('span', 'inks'); sw.append(a, b); p.append(t, sw);
    const num = (n, k, step, x) => c.numField(c.F('', n, step, x), () => VC[k], v => { VC[k] = v; keep(); if (k === 'r') c.showBrush(); }); p.append(num('Size', 'r', .4, { min: 3, max: 400, int: true }), num('Strength', 's', .004, { min: .02, max: 1 }), num('Hardness', 'hard', .004, { min: 0, max: 1 }));
    const x = btn('tog' + (VC.sym ? ' on' : ''), 'Mirror X', () => { VC.sym = !VC.sym; keep(); x.classList.toggle('on', VC.sym); x.setAttribute('aria-pressed', VC.sym); }); x.setAttribute('aria-pressed', VC.sym); const f = btn('tog', 'Fills', () => c.openMenu(more(), f)); p.append(x, f);
  }
  return { LIN, VC, keep, tint, start, to, end, panel, more, pie, setBrush, solid };
}
