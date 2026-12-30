// Working on part of a mesh: sculpt masks, hiding and showing, and splitting.
import * as K from './mesh.js';
import * as VT from './vert.js';
import * as U from './uv.js';
import { TYPES } from './modifiers.js';
import { visible, buried, veiled } from './fast.js';

const setHidden = (m, fn) => { let any = false; const f = m.f.map((p, i) => { const h = !!fn(p, i); if (h === !!p.hd) return p; any = true; const q = K.like(p.slice(), p); if (h) q.hd = 1; else delete q.hd; return q; }); return any ? { ...m, f } : null; };
// Which part each face belongs to, going from face to face over shared points.
export function pieces(m) {
  const up = Int32Array.from(m.v, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (const f of m.f) { const a = root(f[0]); for (const i of f) up[root(i)] = a; } for (const [a, b] of m.e) up[root(a)] = root(b);
  const id = new Map(), of = m.f.map(f => { const r = root(f[0]); if (!id.has(r)) id.set(r, id.size); return id.get(r); }), loose = m.e.map(e => { const r = root(e[0]); if (!id.has(r)) id.set(r, id.size); return id.get(r); }); return { n: id.size, of, loose };
}
// Gives the chosen faces points of their own along their border, without moving anything.
export function detach(m, faces) {
  const out = new Set(); m.f.forEach((f, i) => { if (!faces.has(i)) for (const v of f) out.add(v); }); for (const e of m.e) for (const v of e) out.add(v); const v = m.v.slice(), to = new Map(); let any = false;
  const f = m.f.map((p, i) => { if (!faces.has(i) || !p.some(a => out.has(a))) return p; any = true; return K.like(p.map(a => { if (!out.has(a)) return a; if (!to.has(a)) to.set(a, v.push(m.v[a].slice()) - 1); return to.get(a); }), p); }); return any ? { v, f, e: m.e } : null;
}
export function makeParts(c) {
  const act = c.act, need = () => { c.settle(); const o = act(); if (!o || c.bare(o)) { c.toast('Select a mesh object first'); return null; } return o; };
  /* masks */
  const maskOf = o => { const a = o.mk && c.fitMask(o); return a ? Uint8Array.from({ length: o.mesh.v.length }, (_, i) => a[i * 4]) : new Uint8Array(o.mesh.v.length); };
  const wide = a => { if (!a.some(Boolean)) return undefined; const o = new Uint8Array(a.length * 4); for (let i = 0; i < a.length; i++) o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = o[i * 4 + 3] = a[i]; return o; };
  const keep = () => { const o = act(), mk = c.carve.taken() || undefined; if (mk || o.mk) c.commit(c.withObj(c.doc, o.id, { mk })); else c.draw(); };
  const change = (label, fn, need_ = false) => { const o = need(); if (!o) return; const a = maskOf(o); if (need_ && !a.some(Boolean)) return c.toast('Nothing is masked yet. Pick the Mask brush and paint'); const b = fn(a, o); if (b) c.commit(c.withObj(c.doc, o.id, { mk: wide(b) }), label); };
  const each = (a, o, fn) => { const shut = buried(o.mesh), b = a.slice(); for (let i = 0; i < a.length; i++) if (!shut?.[i]) b[i] = Math.max(0, Math.min(255, Math.round(fn(a[i], i)))); return b; };
  const round = (times, pick) => (a, o) => { const { at, to } = K.edgeMap(visible(o.mesh)).near; for (let t = 0; t < times; t++) { const s = a; a = each(s, o, (x, i) => { const l = []; for (let k = at[i]; k < at[i + 1]; k++) l.push(s[to[k]]); return l.length ? pick(x, l) : x; }); } return a; };
  const steps = o => Math.max(1, Math.round(Math.sqrt(o.mesh.v.length) / 60)), avg = l => l.reduce((p, q) => p + q, 0) / l.length, soft = (x, l) => (x + avg(l)) / 2;
  const cavity = (a, o) => { const m = visible(o.mesh), { at, to } = K.edgeMap(m).near, N = K.vertNormals(m), h = m.v.map((p, i) => { let s = [0, 0, 0], n = 0, l = 0; for (let k = at[i]; k < at[i + 1]; k++) { const d = K.sub(m.v[to[k]], p); s = K.add(s, d); l += K.len(d); n++; } return n && l ? K.dot(s, N[i]) / l : 0; }), top = Math.max(1e-6, [...h].map(Math.abs).sort((x, y) => x - y)[Math.floor(h.length * .97)] || 0); return each(a, o, (x, i) => 255 * Math.max(0, h[i]) / top); };
  const inMask = o => { const a = maskOf(o), s = new Set(); o.mesh.f.forEach((f, i) => { if (!f.hd && f.reduce((x, k) => x + a[k], 0) / f.length > 127) s.add(i); }); return s; };
  const masked = () => { const o = need(); if (!o) return null; const s = inMask(o); if (!s.size) { c.toast('Mask whole faces first'); return null; } return { o, s }; };
  const drag = (what, lasso) => () => { c.settle(); const n = { mask: 'mask', unmask: 'unmask', hide: 'hide', only: 'keep in view' }[what]; c.setRegion({ what, lasso, say: `Drag ${lasso ? 'around' : 'a box over'} what to ${n}` }); };
  function region(inn) {
    const o = act(), r = c.region; c.setRegion(null); if (!o) return; const M = c.matrixOf(o), at = p => inn(c.proj(c.apply(M, p))), m = o.mesh, shut = buried(m);
    if (/mask/.test(r.what)) { const off = r.what === 'unmask' !== !!c.mods.inv, a = maskOf(o); m.v.forEach((p, i) => { if (!shut?.[i] && at(p)) a[i] = off ? 0 : 255; }); return c.commit(c.withObj(c.doc, o.id, { mk: wide(a) }), off ? 'Unmasked' : 'Masked'); }
    veil(o, (f, i) => f.hd || at(K.faceCenter(m, f)) !== (r.what === 'only'), 'Hidden. Hide, then Show all brings it back');
  }
  const maskMenu = () => ['Drag over the model', ['box', 'Mask a box', drag('mask')], ['mask', 'Mask with a lasso', drag('mask', true)], ['box', 'Unmask a box', drag('unmask')], ['mask', 'Unmask with a lasso', drag('unmask', true)], 'Whole mask',
    ['mask', 'Mask everything', () => change('All masked', (a, o) => each(a, o, () => 255))], ['reset', 'Clear the mask', () => change('Mask cleared', a => new Uint8Array(a.length), true)], ['invert', 'Invert the mask', () => change('Mask inverted', (a, o) => each(a, o, x => 255 - x))],
    ['add', 'Grow', () => change('Mask grown', (a, o) => round(steps(o), (x, l) => Math.max(x, ...l))(a, o), true)], ['box', 'Shrink', () => change('Mask shrunk', (a, o) => round(steps(o), (x, l) => Math.min(x, ...l))(a, o), true)], ['relax', 'Soften', () => change('Mask softened', (a, o) => round(steps(o) * 2, soft)(a, o), true)], ['taper', 'Sharpen', () => change('Mask sharpened', (a, o) => each(a, o, x => (x - 127.5) * 2 + 127.5), true)], ['bCrease', 'Mask the dents', () => change('Dents masked', cavity)],
    'Use the masked part', ['noeye', 'Hide it', () => { const q = masked(); if (q) veil(q.o, (f, i) => f.hd || q.s.has(i), 'Masked part hidden'); }], ['eye', 'Hide the rest', () => { const q = masked(); if (q) veil(q.o, (f, i) => f.hd || !q.s.has(i), 'Only the masked part is shown'); }], ['dup', 'Copy it to a new object', extract], ['split', 'Split it off', () => { const q = masked(); if (q) cutOut(q.o, [q.s], 'Split off'); }], ['f', 'Select it in Edit mode', () => { const q = masked(); if (q) { c.setMode('edit'); c.commit({ ...c.doc, sel: { mode: 'f', set: q.s } }, 'Masked faces selected'); } }]];
  // A copy of the masked part with a wall, ready to become clothing or a plate.
  function extract() {
    const q = masked(); if (!q) return; const { o, s } = q, m = K.compact({ v: o.mesh.v, f: o.mesh.f.filter((_, i) => s.has(i)), e: [] }).mesh; let r = 0; for (const p of m.v) r = Math.max(r, K.len(p)); const made = { ...o, id: c.newId(), name: c.freeName(o.name), mesh: m, mk: undefined, mods: [{ id: c.newId(), type: 'solidify', on: true, open: true, ...TYPES.solidify.init(r) }] };
    if ('off' in made.mods[0]) made.mods[0].off = 1; c.commit({ ...c.doc, objs: [...c.doc.objs, made], mode: 'object', active: made.id, osel: new Set([made.id]) }, 'Copied to ' + made.name + '. Its thickness is under Modifiers');
  }
  /* hiding */
  function veil(o, fn, label) { const m = setHidden(o.mesh, fn); if (!m) return c.toast('Nothing changed'); if (m.f.every(f => f.hd)) return c.toast('That would hide everything'); c.commit(c.withObj(c.doc, o.id, { mesh: m }), label); }
  const touched = o => { const s = c.sel, m = o.mesh; if (s.mode === 'f') return new Set(s.set); const o_ = new Set(), hot = s.mode === 'v' ? s.set : null; m.f.forEach((f, i) => { if (f.hd) return; if (hot ? f.some(a => hot.has(a)) : f.some((a, k) => s.set.has(K.ekey(a, f[(k + 1) % f.length])))) o_.add(i); }); return o_; };
  function hide(rest) {
    const o = need(); if (!o) return; if (c.doc.mode === 'object') return c.patchPicked(() => ({ hidden: true }), 'Hidden'); if (c.doc.mode === 'sculpt') { const q = masked(); return q && veil(q.o, (f, i) => f.hd || q.s.has(i) !== rest, 'Hidden'); } if (c.doc.mode !== 'edit') return;
    if (!c.sel.set.size) return c.toast('Select what to ' + (rest ? 'keep in view' : 'hide') + ' first'); const s = rest ? K.selFaces(o.mesh, c.sel) : touched(o); if (!s.size) return c.toast('Select whole faces first'); veil(o, (f, i) => f.hd || s.has(i) !== rest, rest ? 'Only the selection is shown' : 'Hidden');
  }
  function reveal() {
    const o = need(); if (!o) return; if (!veiled(o.mesh)) return c.toast('Nothing is hidden in this mesh'); const was = new Set(); o.mesh.f.forEach((f, i) => { if (f.hd) was.add(i); }); const m = setHidden(o.mesh, () => false), next = c.withObj(c.doc, o.id, { mesh: m });
    c.commit(c.doc.mode === 'edit' ? { ...next, sel: K.convertSel(m, { mode: 'f', set: was }, c.sel.mode) } : next, 'All shown');
  }
  const swap = () => { const o = need(); if (o) veiled(o.mesh) ? veil(o, f => !f.hd, 'Swapped') : c.toast('Nothing is hidden in this mesh'); };
  const hideMenu = () => c.doc.mode === 'sculpt' ? ['Drag over the model', ['noeye', 'Hide a box', drag('hide')], ['noeye', 'Hide with a lasso', drag('hide', true)], ['eye', 'Show only a box', drag('only')], ['eye', 'Show only a lasso', drag('only', true)], 'Masks', ['noeye', 'Hide the masked part', () => hide(false)], ['eye', 'Hide the unmasked part', () => hide(true)], 0, ['invert', 'Swap hidden and shown', swap], ['eye', 'Show all', reveal]]
    : [['noeye', 'Hide selected', () => hide(false)], ['eye', 'Hide the rest', () => hide(true)], ['invert', 'Swap hidden and shown', swap], ['eye', 'Show all', reveal], ...(c.doc.mode === 'edit' ? [0, ['mask', 'Selection to sculpt mask', () => { const o = need(); if (!o || !c.sel.set.size) return c.toast('Select something first'); const v = K.selVerts(o.mesh, c.sel), a = new Uint8Array(o.mesh.v.length); for (const i of v) a[i] = 255; c.commit(c.withObj(c.doc, o.id, { mk: wide(a) }), 'Masked. Sculpt mode leaves this part alone'); }]] : [])];
  /* splitting */
  // Every set of faces becomes an object of its own; what is left stays.
  function cutOut(o, sets, label, first = false) {
    const used = new Set(c.doc.objs.map(q => q.name)), all = new Set(sets.flatMap(s => [...s])), rest = o.mesh.f.filter((_, i) => !all.has(i)), made = []; const take = s => K.compact({ v: o.mesh.v, f: o.mesh.f.filter((_, i) => s.has(i)), e: [] }).mesh; let base = o, l = sets; if (first || !rest.length) { base = { ...o, mesh: K.compact({ v: o.mesh.v, f: o.mesh.f.filter((_, i) => sets[0].has(i) || !all.has(i)), e: o.mesh.e }).mesh }; l = sets.slice(1); } else base = { ...o, mesh: K.compact({ v: o.mesh.v, f: rest, e: o.mesh.e }).mesh };
    if (!l.length) return c.toast('That is the whole mesh already'); for (const s of l) made.push({ ...o, id: c.newId(), name: c.freeName(o.name, used), mesh: take(s) }); const ids = [o.id, ...made.map(q => q.id)];
    c.commit({ ...c.doc, objs: c.doc.objs.flatMap(q => q === o ? [base, ...made] : [q]), ...(c.doc.mode === 'object' ? { osel: new Set([...c.doc.osel, ...ids]) } : {}), sel: c.S(c.sel.mode) }, label + (made.length === 1 ? ': ' + made[0].name : ': ' + ids.length + ' objects'));
  }
  const groups = (o, of) => { const g = new Map(); o.mesh.f.forEach((f, i) => { const k = of(f, i); (g.get(k) || g.set(k, new Set()).get(k)).add(i); }); return [...g.values()].sort((a, b) => b.size - a.size); };
  const byLoose = () => { const o = need(); if (!o) return; const p = pieces(o.mesh), g = groups(o, (_, i) => p.of[i]); if (g.length < 2) return c.toast('It is all one piece'); if (g.length > 300) return c.toast(g.length.toLocaleString('en') + ' loose parts are too many to split'); cutOut(o, g, 'Split by loose parts', true); };
  const byMat = () => { const o = need(); if (!o) return; const g = groups(o, f => f.mt || 0); if (g.length < 2) return c.toast('It uses one material only'); cutOut(o, g, 'Split by material', true); };
  const chosen = () => { const o = need(); if (!o) return null; const s = K.selFaces(o.mesh, c.sel); if (!s.size) { c.toast('Select faces first'); return null; } return { o, s }; };
  const splitSel = () => { const q = chosen(); if (!q) return; const m = detach(q.o.mesh, q.s); if (!m) return c.toast('That part is loose already'); c.commit({ ...c.withObj(c.doc, q.o.id, { mesh: m }), sel: c.sel.mode === 'f' ? c.sel : K.convertSel(m, { mode: 'f', set: q.s }, c.sel.mode) }, 'Split. The selected part is loose now'); };
  const sepSel = () => { const q = chosen(); if (!q) return; if (q.s.size === q.o.mesh.f.length) return c.toast('That is the whole mesh. Select part of it'); cutOut(q.o, [q.s], 'Separated'); };
  const loose = () => { const o = need(); if (!o) return; if (c.sel.set.size && K.selFaces(o.mesh, c.sel).size === 0) return c.toast('Select faces first'); const s = c.sel.set.size ? K.selFaces(o.mesh, c.sel) : new Set(o.mesh.f.keys()), v = o.mesh.v.slice(), used = new Set(); const f = o.mesh.f.map((p, i) => { if (!s.has(i)) { return p; } return K.like(p.map(a => { if (!used.has(a) && !o.mesh.e.some(e => e.includes(a))) { used.add(a); return a; } return v.push(o.mesh.v[a].slice()) - 1; }), p); }); if (s.size < o.mesh.f.length) { const keepers = new Set(o.mesh.f.flatMap((p, i) => s.has(i) ? [] : p)); f.forEach((p, i) => { if (s.has(i)) for (let k = 0; k < p.length; k++) if (keepers.has(p[k]) && p[k] < o.mesh.v.length) p[k] = v.push(o.mesh.v[p[k]].slice()) - 1; }); } c.commit({ ...c.withObj(c.doc, o.id, { mesh: { v, f, e: o.mesh.e } }), sel: { mode: 'f', set: s } }, 'Every face is loose'); };
  const bySeams = () => { const o = need(); if (!o) return; const r = VT.tear(o.mesh, U.seams(o.mesh)); if (!r) return c.toast('Mark seams first, under Edge or UVs'); c.commit({ ...c.withObj(c.doc, o.id, { mesh: r.mesh }), sel: c.S(c.sel.mode) }, 'Split along the seams'); };
  // Two closed halves, through the middle of the mesh.
  const halves = a => () => { const o = need(); if (!o) return; let lo = Infinity, hi = -Infinity; for (const p of o.mesh.v) { lo = Math.min(lo, p[a]); hi = Math.max(hi, p[a]); } const at = (lo + hi) / 2, cut = side => U.inherit(o.mesh, TYPES.slice.run(o.mesh, { axis: a, at, side, cap: true }, {})); let A, B; try { A = cut(1); B = cut(-1); } catch { return c.toast('It is flat on that axis'); } const made = { ...o, id: c.newId(), name: c.freeName(o.name), mesh: B }; c.commit({ ...c.doc, objs: c.doc.objs.flatMap(q => q === o ? [{ ...o, mesh: A }, made] : [q]), ...(c.doc.mode === 'object' ? { osel: new Set([o.id, made.id]) } : {}), sel: c.S(c.sel.mode) }, 'Cut in two: ' + made.name); };
  const splitMenu = () => [...(c.doc.mode === 'edit' ? ['In this mesh', ['split', 'Split the selection', splitSel], ['seam', 'Split along seams', bySeams], ['f', 'Split every face', loose]] : []), 'Into new objects', ...(c.doc.mode === 'edit' ? [['cube', 'Separate the selection', sepSel]] : []), ['cube', 'By loose parts', byLoose], ['cube', 'By material', byMat], ...(c.doc.mode === 'sculpt' ? [] : ['Cut in half', ...'XYZ'.split('').map((n, i) => ['slice', 'Across ' + n, halves(i)])])];
  /* keys, as in Blender */
  function key(k, e, ctrl) {
    const m = c.doc.mode; if (k === 'escape' && c.region) { c.setRegion(null); return true; }
    if (m === 'edit' || m === 'sculpt') { if (k === 'h' && !ctrl) { e.altKey ? reveal() : hide(e.shiftKey); return true; } }
    if (m === 'edit' && !ctrl && !e.altKey) { if (k === 'y') { splitSel(); return true; } if (k === 'p' && !e.shiftKey) { c.openMenu(splitMenu(), c.tools()); return true; } }
    if (m === 'sculpt') { if (k === 'm') { e.altKey ? maskMenu().find(q => q[1] === 'Clear the mask')[2]() : c.brush('mask'); return true; } if (k === 'i' && ctrl) { maskMenu().find(q => q[1] === 'Invert the mask')[2](); return true; } if (k === 'b' && !ctrl) { drag('mask')(); return true; } if (k === 'a' && !ctrl) { c.openMenu(maskMenu(), c.tools()); return true; } }
    return false;
  }
  return { keep, region, maskMenu, hideMenu, splitMenu, hide, reveal, key, maskOf, inMask };
}
