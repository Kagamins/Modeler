// Outliner, adjustable layout and the import sheet. Each maker gets `c`, the
// small interface app.js exposes (document access, commit, widgets, icons).

const hold = 460; // ms for a long press

/* ================= outliner ================= */
export function makeOutliner(c) {
  const { $, el, btn, icon } = c, tree = $('tree'), find = $('find'); let sig = '', editing = null, last = null, drag = null;
  $('ol-add').addEventListener('click', () => newCollection()); $('ol-find').addEventListener('click', () => { find.hidden = !find.hidden; $('ol-find').classList.toggle('on', !find.hidden); if (find.hidden) find.value = ''; else find.focus(); sync(true); }); find.addEventListener('input', () => sync(true));
  const obj = id => c.doc.objs.find(o => o.id === id), col = id => c.doc.cols.find(x => x.id === id), inCol = id => c.doc.objs.filter(o => o.col === id);
  const put = (patch, label) => { c.settle(); c.commit({ ...c.doc, ...patch }, label); }, setObj = (id, p, label) => put({ objs: c.doc.objs.map(o => o.id === id ? { ...o, ...p } : o) }, label), setCol = (id, p, label) => put({ cols: c.doc.cols.map(x => x.id === id ? { ...x, ...p } : x) }, label);
  function newCollection(ids) {
    const id = c.newId(), names = new Set(c.doc.cols.map(x => x.name)); let n = 'Collection', i = 1; while (names.has(n)) n = 'Collection ' + ++i; ids = ids || (c.doc.mode === 'object' ? [...c.doc.osel] : []);
    put({ cols: [...c.doc.cols, { id, name: n, hidden: false }], objs: c.doc.objs.map(o => ids.includes(o.id) ? { ...o, col: id } : o) }, ids.length ? `Moved ${ids.length} into ${n}` : 'Added ' + n); editing = 'c' + id; sync(true);
  }
  function choose(o) {
    if (c.hid(o)) return c.toast('Hidden. Tap the eye to show it'); if (c.doc.mode !== 'object') { if (o.id !== c.doc.active) c.setMode(c.doc.mode, o.id); return; }
    c.settle(); const s = new Set(c.mods.shift ? c.doc.osel : []); if (c.mods.shift && s.has(o.id) && o.id === c.doc.active) s.delete(o.id); else s.add(o.id); c.commit({ ...c.doc, active: o.id, osel: s });
  }
  const chooseCol = id => { if (c.doc.mode !== 'object') return c.toast('Switch to Object mode to select a collection'); const l = inCol(id).filter(o => !c.hid(o)); if (l.length) put({ osel: new Set(l.map(o => o.id)), active: l.at(-1).id }); };
  function objMenu(o, at) {
    if (!c.doc.osel.has(o.id) && c.doc.mode === 'object' && !c.hid(o)) choose(o); const ids = c.doc.osel.has(o.id) && c.doc.mode === 'object' ? [...c.doc.osel] : [o.id], only = new Set(ids), items = [['pencil', 'Rename', () => { editing = 'o' + o.id; sync(true); }]];
    if (c.doc.mode === 'object') items.push(['dup', 'Duplicate', c.duplicate], ['frame', 'Frame', c.frame]); items.push(['eye', 'Show only this', () => put({ objs: c.doc.objs.map(q => ({ ...q, hidden: !only.has(q.id) })) }, 'Others hidden')], ['eye', 'Show everything', () => put({ objs: c.doc.objs.map(q => ({ ...q, hidden: false })), cols: c.doc.cols.map(q => ({ ...q, hidden: false })) })], 0);
    const move = id => put({ objs: c.doc.objs.map(q => only.has(q.id) ? { ...q, col: id } : q) }, 'Moved'); for (const q of c.doc.cols) if (q.id !== o.col) items.push(['folder', 'Move to ' + q.name, () => move(q.id)]); if (o.col != null) items.push(['folder', 'Move out of collection', () => move(null)]); items.push(['addfolder', 'New collection', () => newCollection(ids)]);
    if (c.doc.mode === 'object') items.push(0, ['del', 'Delete', c.removeObjs]); c.openMenu(items, at);
  }
  const colMenu = (q, at) => c.openMenu([['pencil', 'Rename', () => { editing = 'c' + q.id; sync(true); }], ['box', 'Select objects', () => chooseCol(q.id)], ['folder', 'Dissolve collection', () => put({ cols: c.doc.cols.filter(x => x !== q), objs: c.doc.objs.map(o => o.col === q.id ? { ...o, col: null } : o) }, 'Collection dissolved')], 0,
    ['del', 'Delete with contents', () => { if (c.doc.mode !== 'object') return c.toast('Switch to Object mode first'); const objs = c.doc.objs.filter(o => o.col !== q.id), left = new Set(objs.map(o => o.id)); put({ cols: c.doc.cols.filter(x => x !== q), objs, osel: new Set([...c.doc.osel].filter(i => left.has(i))), active: left.has(c.doc.active) ? c.doc.active : objs.at(-1)?.id ?? null }, 'Deleted ' + q.name); }]], at);

  function row(kind, q, depth) {
    const key = kind + q.id, isO = kind === 'o', off = isO ? c.hid(q) : q.hidden, r = el('div', 'tr' + (isO && c.doc.osel.has(q.id) ? ' pick' : '') + (isO && q.id === c.doc.active ? ' act' : '') + (off ? ' off' : '')); r.dataset.k = key; r.style.paddingLeft = depth * 20 + 'px';
    if (!isO) r.append(btn('tw', icon(q.shut ? 'right' : 'down'), () => { c.settle(); c.quiet({ ...c.doc, cols: c.doc.cols.map(x => x.id === q.id ? { ...x, shut: !x.shut } : x) }); }, q.shut ? 'Expand' : 'Collapse'));
    const grip = el('span', 'grip', icon(!isO ? 'folder' : q.img ? 'image' : q.lamp ? 'lamp' : q.eye ? 'cam' : q.rig ? 'bones' : q.empty ? 'empty' : c.doc.mode !== 'object' && q.id === c.doc.active ? c.doc.mode : q.curve ? (q.curve.text ? 'text' : 'curve') : q.wire ? 'wireobj' : 'cube')); if (isO) grip.style.setProperty('--tint', q.img ? 'currentColor' : q.color); r.append(grip); grip.addEventListener('pointerdown', e => startDrag(e, kind, q, r));
    if (editing === key) {
      const i = el('input'); i.type = 'text'; i.value = q.name; i.maxLength = 60; i.id = 'rename'; let done = false; const end = ok => { if (done) return; done = true; editing = null; const n = i.value.trim(); if (ok && n && n !== q.name) (isO ? setObj : setCol)(q.id, { name: n }); sync(true); }; i.addEventListener('keydown', e => { if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); }); i.addEventListener('blur', () => end(true)); r.append(i); setTimeout(() => { i.focus(); i.select(); });
    } else {
      const b = el('button', 'nm'); b.type = 'button'; b.textContent = q.name; let t = 0, at = null, held = false;
      b.addEventListener('pointerdown', e => { at = [e.clientX, e.clientY]; held = false; clearTimeout(t); t = setTimeout(() => { held = true; navigator.vibrate?.(12); const z = r.getBoundingClientRect(); (isO ? objMenu : colMenu)(q, { left: z.left, right: z.right, top: Math.max(121, z.top), height: z.height, bottom: z.bottom }); }, hold); });
      b.addEventListener('pointermove', e => { if (at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 8) clearTimeout(t); }); for (const x of ['pointerup', 'pointercancel']) b.addEventListener(x, () => clearTimeout(t));
      b.addEventListener('click', e => { if (held) { held = false; return; } const now = e.timeStamp; if (last && last.key === key && now - last.t < 380) { last = null; editing = key; return sync(true); } last = { key, t: now }; isO ? choose(q) : chooseCol(q.id); }); r.append(b);
      if (!isO) { const n = el('small'); n.textContent = inCol(q.id).length; r.append(n); }
      if (isO) r.append(btn('ic' + (q.locked ? '' : ' dim'), icon(q.locked ? 'lock' : 'unlock'), () => setObj(q.id, { locked: !q.locked }, q.locked ? 'Unlocked' : 'Locked. Taps in the viewport pass it by'), (q.locked ? 'Unlock ' : 'Lock ') + q.name));
      r.append(btn('ic', icon(q.hidden ? 'noeye' : 'eye'), () => { if (c.doc.mode !== 'object' && (isO ? q.id === c.doc.active : obj(c.doc.active)?.col === q.id)) return c.toast('Go back to Object mode to hide this'); (isO ? setObj : setCol)(q.id, { hidden: !q.hidden }); }, (q.hidden ? 'Show ' : 'Hide ') + q.name));
    }
    tree.append(r);
  }
  /* drag to reorder, or to file under a collection */
  function startDrag(e, kind, q, r) {
    e.preventDefault(); const g = e.currentTarget; try { g.setPointerCapture(e.pointerId); } catch { /* synthetic */ } drag = { kind, q, y: e.clientY, on: false, ghost: null, to: null };
    const move = v => {
      if (!drag) return; if (!drag.on) { if (Math.abs(v.clientY - drag.y) < 6) return; drag.on = true; const n = kind === 'o' && c.doc.osel.has(q.id) ? c.doc.osel.size : 1; drag.ghost = el('div', 'ghost'); drag.ghost.textContent = n > 1 ? n + ' objects' : q.name; document.body.append(drag.ghost); }
      drag.ghost.style.transform = `translate(${v.clientX + 14}px,${v.clientY - 20}px)`; const b = tree.getBoundingClientRect(); if (v.clientY < b.top + 24) tree.scrollTop -= 8; else if (v.clientY > b.bottom - 24) tree.scrollTop += 8;
      tree.querySelectorAll('.into,.above,.below').forEach(x => x.classList.remove('into', 'above', 'below')); drag.to = null;
      for (const x of tree.children) { const z = x.getBoundingClientRect(); if (v.clientY < z.top || v.clientY >= z.bottom || !x.dataset.k) continue; const k = x.dataset.k, half = v.clientY < z.top + z.height / 2; if (kind === 'c' && k[0] === 'o') break; const how = k[0] === 'c' && kind === 'o' ? 'into' : half ? 'above' : 'below'; x.classList.add(how); drag.to = { k: k[0], id: +k.slice(1), how }; break; }
      if (!drag.to && kind === 'o' && v.clientY > b.top) drag.to = { k: 'end' };
    };
    const up = ev => {
      g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); const d = drag; drag = null; d?.ghost?.remove(); if (!d?.on) { if (ev.type === 'pointerup') kind === 'o' ? choose(q) : chooseCol(q.id); return; } if (!d.to || ev.type === 'pointercancel') return sync(true);
      if (kind === 'c') { if (d.to.id === q.id) return sync(true); const l = c.doc.cols.filter(x => x.id !== q.id), i = l.findIndex(x => x.id === d.to.id) + (d.to.how === 'below'); l.splice(i, 0, col(q.id)); return put({ cols: l }); }
      const ids = c.doc.osel.has(q.id) ? c.doc.osel : new Set([q.id]); if (d.to.k === 'o' && ids.has(d.to.id)) return sync(true); const rest = c.doc.objs.filter(o => !ids.has(o.id)), t = d.to.k === 'o' ? obj(d.to.id) : null, home = d.to.k === 'c' ? d.to.id : t ? t.col ?? null : null, mv = c.doc.objs.filter(o => ids.has(o.id)).map(o => ({ ...o, col: home })); const i = t ? rest.indexOf(t) + (d.to.how === 'below') : rest.length; rest.splice(i, 0, ...mv); put({ objs: rest }, d.to.k === 'c' ? 'Moved into ' + col(home).name : undefined);
    };
    g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
  }
  function sync(force) {
    if (drag?.on || !$('tree').offsetParent) return; const d = c.doc, s = JSON.stringify([d.mode, d.active, [...d.osel], d.cols, d.objs.map(o => [o.id, o.name, o.hidden, o.locked, o.col, o.color, o.wire, o.par?.id])]); if (s === sig && !force) return; if (editing && !force) return; sig = s;
    const top = tree.scrollTop, f = find.value.trim().toLowerCase(), hit = o => o.name.toLowerCase().includes(f); tree.textContent = '';
    if (f) { d.objs.filter(hit).forEach(o => row('o', o, 0)); if (!tree.children.length) { const p = el('p', 'none'); p.textContent = 'No object has that name'; tree.append(p); } }
    else { const list = (l, depth) => { const here = new Set(l.map(o => o.id)), done = new Set(), go = (o, n) => { if (done.has(o.id)) return; done.add(o.id); row('o', o, Math.min(n, 5)); for (const k of l) if (k.par?.id === o.id) go(k, n + 1); }; for (const o of l) if (!o.par || !here.has(o.par.id)) go(o, depth); l.forEach(o => go(o, depth)); }; for (const q of d.cols) { row('c', q, 0); if (!q.shut) list(inCol(q.id), 1); } list(d.objs.filter(o => o.col == null || !col(o.col)), 0); if (!tree.children.length) { const p = el('p', 'none'); p.textContent = 'The scene is empty. Add a shape or import a model'; tree.append(p); } }
    tree.scrollTop = top;
  }
  return { sync };
}

/* ================= modifiers tab ================= */
export function makeModifiers(c) {
  const { $, el, btn, icon, X } = c, T = X.TYPES, cur = id => c.active()?.mods.find(m => m.id === id); let drag = null;
  const quiet = (id, patch) => { const o = c.active(); c.quiet({ ...c.doc, objs: c.doc.objs.map(q => q === o ? { ...o, mods: o.mods.map(m => m.id === id ? { ...m, ...patch } : m) } : q) }); };
  const nameOf = id => c.doc.objs.find(o => o.id === id)?.name;
  function pick(at) { const l = []; for (const g of ['Generate', 'Deform']) { l.push(g); for (const [k, t] of Object.entries(T)) if (t.group === g) l.push([t.icon, t.name, () => c.addMod(k)]); } c.openMenu(l, at); }
  // Everything that changes the look of the cards except the numbers, which refresh in place.
  const sig = o => JSON.stringify([c.doc.objs.length, o.mods.map(m => [m.id, m.on, m.open, m.target && nameOf(m.target), ...T[m.type].fields.filter(f => f.kind === 'choice' || f.kind === 'bool').map(f => m[f.k])])]);
  function notes(o) { const n = c.notesOf(o); for (const e of $('props').querySelectorAll('.mod')) { const t = n[e.dataset.id] || '', p = e.querySelector('.note'); if (p.textContent !== t) p.textContent = t; p.hidden = !t; } }
  function field(o, m, f) {
    const get = () => cur(m.id)?.[f.k] ?? m[f.k] ?? f.def;
    if (f.kind === 'num') return c.numField(f, get, v => quiet(m.id, { [f.k]: v }), c.beginScrub);
    if (f.kind === 'vec') { const r = el('div', 'row span'); for (let i = 0; i < 3; i++) r.append(c.numField({ name: 'XYZ'[i], step: f.step }, () => get()[i], v => { const a = get().slice(); a[i] = v; quiet(m.id, { [f.k]: a }); }, c.beginScrub)); return r; }
    if (f.kind === 'bool') { const b = btn('tog' + (m[f.k] ? ' on' : ''), f.name, () => c.setMod(m.id, { [f.k]: !m[f.k] })); b.setAttribute('aria-pressed', !!m[f.k]); return b; }
    const r = el('div', 'row span'), l = el('label'); l.textContent = f.name; if (f.name) r.append(l);
    if (f.kind === 'object') { const b = btn('tog', '', () => { const list = c.doc.objs.filter(q => q.id !== o.id && !c.bare(q) && !c.leansOn(q, o.id)); list.length ? c.openMenu(list.map(q => ['cube', q.name, () => c.setMod(m.id, { [f.k]: q.id })]), b) : c.toast('Add another mesh object first'); }); b.textContent = nameOf(m[f.k]) || 'Choose object'; r.append(b); return r; }
    const q = el('div', 'chips'); for (const [v, n] of f.opts) q.append(btn(v === m[f.k] ? 'on' : '', n, () => { if (v !== get()) c.setMod(m.id, { [f.k]: v }); })); r.append(q); return r;
  }
  function draw(s, o) {
    if (c.bare(o)) { const p = el('p', 'none'); p.textContent = 'Only mesh objects take modifiers'; s.append(p); return; }
    const addB = btn('wide lead', icon('add') + 'Add modifier', () => pick(addB)); s.append(addB); if (c.doc.mode === 'sculpt' && o.mods.length) { const p = el('p', 'none'); p.textContent = 'Modifiers are paused while you sculpt'; s.append(p); }
    o.mods.forEach((m, i) => {
      const t = T[m.type], d = el('div', 'mod' + (m.on ? '' : ' off')), h = el('div', 'mh'), g = el('span', 'grip', icon(t.icon)); d.dataset.id = m.id; g.addEventListener('pointerdown', e => start(e, o, m, d)); g.setAttribute('aria-label', 'Drag to reorder');
      const nm = btn('nm', icon(m.open ? 'down' : 'right'), () => { c.settle(); quiet(m.id, { open: !m.open }); }); const w = el('span'); w.textContent = t.name; nm.prepend(w); nm.setAttribute('aria-expanded', m.open);
      const more = btn('ic', icon('more'), () => { const mv = d => { const l = o.mods.slice(); l.splice(i, 1); l.splice(i + d, 0, m); c.setMods(o, l); }; c.openMenu([['ok', i ? 'Apply with the ones above' : 'Apply', () => c.applyMod(i)], ['dup', 'Duplicate', () => c.setMods(o, [...o.mods.slice(0, i + 1), { ...m, id: c.newId() }, ...o.mods.slice(i + 1)])], ...(i ? [['open', 'Move up', () => mv(-1)]] : []), ...(i < o.mods.length - 1 ? [['save', 'Move down', () => mv(1)]] : []), 0, ['del', 'Remove', () => c.setMods(o, o.mods.filter(q => q.id !== m.id), t.name + ' removed')]], more); }, t.name + ' options');
      h.append(g, nm, btn('ic', icon(m.on ? 'eye' : 'noeye'), () => c.setMod(m.id, { on: !m.on }), (m.on ? 'Turn off ' : 'Turn on ') + t.name), more); d.append(h); const n = el('p', 'note'); d.append(n);
      if (m.open && t.fields.length) { const b = el('div', 'fields'); for (const f of t.fields) b.append(field(o, m, f)); d.append(b); } s.append(d);
    });
    if (o.mods.length > 1) s.append(btn('wide', 'Apply all', () => c.applyMod(o.mods.length - 1))); if (!o.mods.length) { const p = el('p', 'none'); p.textContent = 'Modifiers stack from top to bottom and never change the mesh until you apply them.'; s.append(p); } notes(o);
  }
  function start(e, o, m, d) {
    e.preventDefault(); const g = e.currentTarget; try { g.setPointerCapture(e.pointerId); } catch { /* synthetic */ } drag = { y: e.clientY, on: false, to: null }; const cards = [...$('props').querySelectorAll('.mod')], from = cards.indexOf(d);
    const move = v => { const dy = v.clientY - drag.y; if (!drag.on && Math.abs(dy) < 6) return; drag.on = true; d.classList.add('lift'); d.style.transform = `translateY(${dy}px)`; let to = 0; cards.forEach((x, i) => { x.classList.remove('above', 'below'); if (i === from) return; const z = x.getBoundingClientRect(); if (v.clientY > z.top + z.height / 2) to++; }); drag.to = to; const l = cards.filter(x => x !== d); if (to !== from) (l[to] || l.at(-1)).classList.add(l[to] ? 'above' : 'below'); };
    const up = v => { for (const [t, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) g.removeEventListener(t, f); const q = drag; drag = null; d.classList.remove('lift'); d.style.transform = ''; cards.forEach(x => x.classList.remove('above', 'below')); if (v.type !== 'pointerup' || !q.on || q.to === from) return; const l = o.mods.filter(x => x.id !== m.id); l.splice(q.to, 0, m); c.setMods(o, l, 'Order changed'); };
    for (const [t, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) g.addEventListener(t, f);
  }
  return { draw, sig, notes, pick };
}

/* ================= layout ================= */
const ALL = { edit: ['move', 'rotate', 'scale', 0, 'extrude', 'inset', 'bevel', 'loopcut', 'slide', 'crease', 'offset', 'esplit', 'knife', 'bridge', 'fatten', 'relax', 'sub', 0, 'vbevel', 'vslide', 'rip', 'connect', 'vmerge', 'vdis', 0, 'seam', 'unseam', 'path', 'unwrap', 'uvArrange', 'uvPack', 'uv', 0, 'verts', 'edges', 'faces', 'autoMirror', 'cursor3', 'fill', 'merge', 'parts', 'veil', 'split', 'dup', 'del'], curve: ['move', 'rotate', 'scale', 0, 'curveExtrude', 'curveDraw', 'curveSub', 'curveHandle', 'curveSmooth', 'curveShut', 0, 'delPoint'], object: ['move', 'rotate', 'scale', 0, 'add', 'curve', 'dup', 'autoMirror', 'mod', 'bool', 'join', 'align', 'skel', 'key', 'cursor3', 'parts', 0, 'frame', 'hide', 'delObj'], sculpt: ['~draw', '~clay', '~inflate', '~crease', 0, '~grab', '~pinch', '~flatten', '~relax', 0, '~mask', 'masks', 'veil'], paint: ['^draw', '^air', '^soft', '^erase', 0, '^fill', '^stamp', '^pick', 0, 'uv'],
  bones: ['move', 'rotate', 'scale', 0, 'boneExtrude', 'boneAdd', 'boneSplit', 'boneMirror', 'ik', 0, 'bind', 'weights', 'delBone'], pose: ['move', 'rotate', 'scale', 0, 'key', 'ik', 'poseReset', 'poseCopy', 'posePaste', 'poseFlip', 0, 'bind', 'weights'], weight: ['%add', '%sub', '%set', '%blur', '%grad', '%pick', 0, 'bind'], vcol: ['@draw', '@soft', '@smear', '@light', '@dark', '@erase', 0, '@fill', '@pick', 0, 'vpFill'] };
const MODE_NAMES = { edit: 'Edit mode', object: 'Object mode', sculpt: 'Sculpt mode', paint: 'Paint mode', bones: 'Bones', pose: 'Pose', weight: 'Weights', vcol: 'Vertex paint', curve: 'Curve' }, STRIP = 42;
const fresh = left => ({ dock: left ? 'left' : 'right', w: 300, split: .42, open: null, out: true, prop: true, uv: false, uvs: 'l', uvw: .5, time: false, th: 200, rails: { mods: { s: left ? 'r' : 'l', y: .5, n: 0 }, tools: { s: left ? 'l' : 'r', y: .5, n: 0 } }, nav: left ? 'tl' : 'tr', op: 'bottom', size: 'm', on: { n9: [], n10: [], n11: [], edit: ['move', 'rotate', 'scale', 'extrude', 'inset', 'bevel', 'loopcut', 'crease', 'knife', 'verts', 'edges', 'faces', 'parts', 'veil', 'uv', 'del'], object: ['move', 'rotate', 'scale', 'add', 'curve', 'dup', 'autoMirror', 'mod', 'bool', 'skel', 'cursor3', 'parts', 'delObj'], ...Object.fromEntries(['sculpt', 'paint', 'curve', 'bones', 'pose', 'weight', 'vcol'].map(k => [k, ALL[k].filter(Boolean)])) }, tab: 'object' });
export function makeLayout(c) {
  const { $, el, btn, icon, clamp, free } = c, SZ = { s: [56, 46], m: [64, 54], l: [78, 66] }; let L = fresh(!!c.store.get('flip')), arranging = false, picking = false;
  try { const s = JSON.parse(c.store.get('layout')); if (s?.rails) L = { ...L, ...s, on: { ...L.on, ...grown(s.on) } }; if (s?.rails && !s.v2 && !L.on.edit.includes('uv')) L.on.edit = [...L.on.edit, 'uv']; if (s?.rails && !s.v3) { L.on.edit = [...L.on.edit, 'edges', 'faces']; L.on.object = [...L.on.object, 'skel']; } } catch { /* first visit */ }
  const api = {}, state = () => { const v = c.viewState(); if (v) L.views = v; return JSON.parse(JSON.stringify(L)); }, save = () => { c.store.set('layout', JSON.stringify({ ...L, v2: 1, v3: 1 })); api.saved?.(state()); }, narrow = () => c.W < 760, isOpen = () => L.open ?? c.W >= 900, px = v => Math.round(v) + 'px';
  const css = (e, o) => { for (const k of ['left', 'right', 'top', 'bottom']) e.style[k] = o[k] === undefined ? 'auto' : px(o[k]); };
  function place() {
    const p = getComputedStyle($('probe')), t0 = parseFloat(p.paddingTop) || 0, t = t0 + STRIP, b = parseFloat(p.paddingBottom) || 0, small = narrow(), open = isOpen(), left = L.dock === 'left', dock = $('dock'), dw = Math.min(L.w, small ? c.W - 56 : c.W * .5), took = open && !small ? dw : 0, W = c.W, H = c.H;
    css($('spaces'), { left: 0, right: 0, top: 0 }); $('spaces').style.height = px(t); document.body.style.setProperty('--st', px(t)); free.x = left ? took : 0; free.w = W - took; free.t = t; const bx = free.x, uv = $('uv'), time = $('time'), th = time.hidden ? 0 : clamp(L.th, 110, Math.max(120, (H - t) * .6)) + b; if (th) { css(time, { left: bx, bottom: 0 }); time.style.width = px(free.w); time.style.height = px(th); } free.b = th;
    let tx = bx; if (!uv.hidden) { const split = free.w >= 640, uw = split ? free.w * clamp(L.uvw, .2, .8) : free.w, rt = split && L.uvs === 'r'; css(uv, { left: rt ? bx + free.w - uw : bx, top: split ? 62 + t : t + 16 + Math.max(46, $('top').offsetHeight) + ($('smode').hidden || !matchMedia('(max-width:439px)').matches ? 0 : 50), bottom: th }); uv.style.width = px(uw); uv.classList.toggle('full', !split); uv.classList.toggle('rt', rt); if (split) { if (!rt) free.x += uw; free.w -= uw; } } const R = W - free.x - free.w; document.body.classList.toggle('dock-left', left); dock.hidden = !open; dock.style.width = px(dw); css(dock, left ? { left: 0, top: t, bottom: 0 } : { right: 0, top: t, bottom: 0 }); $('side-btn').classList.toggle('on', open);
    $('outliner').style.flex = L.out ? (L.prop ? `0 0 ${L.split * 100}%` : '1 1 0') : '0 0 auto'; $('propsec').style.flex = L.prop ? '1 1 0' : '0 0 auto'; $('outliner').classList.toggle('shut', !L.out); $('propsec').classList.toggle('shut', !L.prop); $('dock-split').hidden = !(L.out && L.prop); for (const b of $('tabs').children) { const on = L.prop && b.dataset.t === L.tab; b.classList.toggle('cur', on); b.setAttribute('aria-selected', on); } $('pr-fold').innerHTML = icon(L.prop ? 'down' : 'right');
    const [rw, rh] = SZ[L.size]; document.body.style.setProperty('--rw', px(rw)); document.body.style.setProperty('--rh', px(rh)); css($('top'), { left: tx + 8, top: 8 + t }); $('top').style.maxWidth = px(W - took - 70); css($('side-btn'), { right: (left ? 0 : took) + 8, top: 8 + t });
    const off = { l: 0, r: 0 }, foot = (small ? 132 : 10) + th; for (const [k, r] of Object.entries(L.rails).sort((x, y) => x[1].n - y[1].n)) { const e = $(k), top = 62 + t, h = H - top - foot - b, box = e.firstElementChild; css(e, { [r.s === 'l' ? 'left' : 'right']: (r.s === 'l' ? free.x : R) + 8 + off[r.s], top }); e.style.height = px(h); e.classList.remove('long'); box.style.marginTop = 0; e.classList.toggle('long', box.scrollHeight > h + 1); box.style.marginTop = px(Math.max(0, h - box.offsetHeight) * r.y); off[r.s] += rw + 8; }
    const nb = $('navbox'), up = L.nav[0] === 't', nl = L.nav[1] === 'l'; nb.classList.toggle('up', !up); css(nb, { [nl ? 'left' : 'right']: (nl ? free.x : R) + 10 + (nl ? off.l : Math.max(off.r, up && !small ? 54 : 0)), [up ? 'top' : 'bottom']: up ? (nl || small ? 62 : 8) + t : foot + b });
    css($('stats'), L.op === 'top' ? { left: free.x + off.l + 14, bottom: foot + b + (nl && !up ? nb.offsetHeight + 8 : 0) } : { left: free.x + off.l + 14, top: (up && nl ? 74 + nb.offsetHeight : 64) + t }); const op = $('op'), mid = small ? W / 2 : free.x + off.l + (free.w - off.l - off.r) / 2, atTop = L.op === 'top'; css(op, { left: mid, [atTop ? 'top' : 'bottom']: atTop ? 62 + t : 10 + (th || b) }); op.style.maxWidth = px(small ? W - 16 : free.w - off.l - off.r - (atTop && up ? 270 : 30));
    $('stats').hidden = c.tightViews?.() || up && !nl && !small && free.w < 500; document.body.style.setProperty('--cx', px(free.x + free.w / 2)); if (arranging) { op.hidden = false; if (!op.children.length || op.op) { op.op = null; op.innerHTML = '<b>Tool settings</b><p>appear here</p>'; } css($('arrange'), { left: free.x + free.w / 2, top: (H + t) / 2 }); } c.uvResize?.(); c.timeResize?.(); c.railPad.l = off.l; c.railPad.r = off.r; c.viewFit();
  }
  const redo = () => { save(); place(); c.sync(); c.draw(); };
  const toggleDock = v => { L.open = v ?? !isOpen(); redo(); };
  $('ol-head').addEventListener('click', e => { if (!e.target.closest('button') && !arranging) { L.out = !L.out; redo(); } }); $('pr-fold').addEventListener('click', () => { if (!arranging) { L.prop = !L.prop; redo(); } });
  for (const b of $('tabs').children) b.addEventListener('click', () => { if (!arranging) tab(b.dataset.t); });
  function tab(n, show) { L.tab = n; L.prop = true; if (show) L.open = true; redo(); } $('dock-x').innerHTML = icon('x'); $('dock-x').addEventListener('click', () => toggleDock(false));
  const slider = (h, fn) => { let on = false; h.addEventListener('pointerdown', e => { e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch { /* synthetic */ } on = true; h.classList.add('hot'); $('dock').classList.add('busy'); }); h.addEventListener('pointermove', e => { if (on) { fn(e); place(); c.draw(); } }); for (const t of ['pointerup', 'pointercancel']) h.addEventListener(t, () => { if (on) { on = false; h.classList.remove('hot'); $('dock').classList.remove('busy'); redo(); } }); };
  slider($('dock-edge'), e => { L.w = clamp(L.dock === 'left' ? e.clientX : c.W - e.clientX, 232, Math.min(560, c.W * (narrow() ? .9 : .5))); }); slider($('dock-split'), e => { const r = $('dock').getBoundingClientRect(); L.split = clamp((e.clientY - r.top) / r.height, .14, .84); });
  api.grips = (edge, uvEdge) => { slider(edge, e => { L.th = clamp(c.H - e.clientY, 110, c.H * .6); }); slider(uvEdge, e => { const all = c.W - (isOpen() && !narrow() ? Math.min(L.w, c.W * .5) : 0), x = e.clientX - (L.dock === 'left' ? c.W - all : 0); L.uvw = clamp(L.uvs === 'r' ? 1 - x / all : x / all, .2, .8); }); };

  /* arrange mode: everything on screen can be picked up */
  function card() {
    const a = $('arrange'); a.textContent = ''; const h = el('h2'); h.textContent = picking ? 'Tools on the rail' : 'Arrange ' + c.space().name; a.append(h); const p = el('p'); a.append(p);
    if (picking) {
      p.textContent = 'Tools you leave out stay in the More menu or the pie menu.'; for (const [m, n] of Object.entries(MODE_NAMES)) { const t = el('h3'); t.textContent = n; const g = el('div', 'pickers'); for (const k of ALL[m]) if (k) { const [i, name] = c.label(k), b = btn(L.on[m].includes(k) ? 'on' : '', icon(i) + name, () => { L.on[m] = L.on[m].includes(k) ? L.on[m].filter(x => x !== k) : [...L.on[m], k]; b.classList.toggle('on'); b.setAttribute('aria-pressed', L.on[m].includes(k)); save(); c.rebuild(); }); b.setAttribute('aria-pressed', L.on[m].includes(k)); g.append(b); } a.append(t, g); }
      a.append(btn('wide', 'Back', () => { picking = false; card(); })); return;
    }
    p.textContent = 'Drag the rails, view ball, tool settings or side panel to a new place.'; const row = (n, opts, val, fn) => { const r = el('div', 'row'), l = el('label'), q = el('div', 'chips'); l.textContent = n; for (const [v, t] of opts) q.append(btn(v === val ? 'on' : '', t, () => { fn(v); redo(); card(); })); r.append(l, q); a.append(r); };
    row('Side panel', [['no', 'Hidden'], ['left', 'Left'], ['right', 'Right']], isOpen() ? L.dock : 'no', v => { L.open = v !== 'no'; if (v !== 'no') L.dock = v; }); row('UV editor', [['no', 'Hidden'], ['l', 'Left'], ['r', 'Right']], L.uv ? L.uvs : 'no', v => { if (v !== 'no') L.uvs = v; panel('uv', v !== 'no'); }); row('Timeline', [[false, 'Hidden'], [true, 'Bottom']], !!L.time, v => panel('time', v)); { const s = c.space(), r = el('div', 'row'), l = el('label'), b = btn('tog', '', () => c.openMenu(Object.entries(c.modeNames).map(([k, n]) => [k === 'keep' ? 'layout' : k === 'object' ? 'cube' : k, n, () => { c.noteSpace({ mode: k }); card(); }]), b)); l.textContent = 'Opens in'; b.textContent = c.modeNames[s.mode] || 'Any'; r.append(l, b); a.append(r); } row('Buttons', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']], L.size, v => { L.size = v; }); const keep = left => { const n = fresh(left); L = { ...L, dock: n.dock, rails: n.rails, nav: n.nav }; }; row('Hands', [[false, 'Right'], [true, 'Left']], L.rails.tools.s === 'l', keep);
    const r = el('div', 'row'); r.append(btn('wide', 'Choose tools', () => { picking = true; card(); }), btn('wide', 'Reset', () => { load({ ...fresh(false), on: L.on }); redo(); card(); })); a.append(r, btn('wide', 'Save as a new workspace', () => { arrange(false); c.ownSpace(); }), btn('wide on', 'Done', () => arrange(false)));
  }
  function arrange(v) { c.closePops(); c.settle(); arranging = v; picking = false; document.body.classList.toggle('arrange', v); $('arrange').hidden = !v; if (v) card(); else { $('op').textContent = ''; $('op').hidden = true; } place(); c.draw(); }
  let d = null; const part = t => t.closest?.('#arrange') ? null : t.closest?.('#mods>div,#tools>div,#navbox,#op,#dock');
  addEventListener('pointerdown', e => { if (!arranging) return; if (e.target.closest('#dock-edge,#dock-split,#arrange,#menu,.tedge,.uedge')) return; e.stopPropagation(); e.preventDefault(); const p = part(e.target); if (!p) return; const r = p.getBoundingClientRect(); d = { p, id: e.pointerId, x: e.clientX, y: e.clientY, r, base: p.id === 'op' ? 'translateX(-50%) ' : '' }; p.classList.add('lift'); }, true);
  addEventListener('pointermove', e => { if (!d || e.pointerId !== d.id) return; e.stopPropagation(); d.dx = e.clientX - d.x; d.dy = e.clientY - d.y; d.p.style.transform = d.base + `translate(${d.dx}px,${d.dy}px)`; }, true);
  const drop = e => {
    if (!d || e.pointerId !== d.id) return; e.stopPropagation(); const { p, r, dx = 0, dy = 0 } = d, x = r.left + r.width / 2 + dx, y = r.top + r.height / 2 + dy, mid = free.x + free.w / 2; d = null; p.classList.remove('lift'); p.style.transform = ''; if (e.type === 'pointercancel' || Math.hypot(dx, dy) < 8) return;
    if (p.id === 'dock') L.dock = e.clientX < c.W / 2 ? 'left' : 'right'; else if (p.id === 'op') L.op = y < c.H / 2 ? 'top' : 'bottom'; else if (p.id === 'navbox') L.nav = (y < c.H / 2 ? 't' : 'b') + (x < mid ? 'l' : 'r');
    else { const k = p.parentElement.id, o = k === 'mods' ? 'tools' : 'mods', s = x < mid ? 'l' : 'r', h = p.parentElement.clientHeight - p.offsetHeight, top = p.parentElement.getBoundingClientRect().top; L.rails[k] = { s, y: h > 4 ? clamp((r.top + dy - top) / h, 0, 1) : .5, n: 0 }; if (L.rails[o].s === s) { const z = $(o).getBoundingClientRect(), oc = z.left + z.width / 2, inner = s === 'l' ? x < oc : x > oc; L.rails[k].n = inner ? 0 : 1; L.rails[o].n = inner ? 1 : 0; } }
    redo(); card();
  };
  addEventListener('pointerup', drop, true); addEventListener('pointercancel', drop, true); addEventListener('click', e => { if (arranging && !e.target.closest('#arrange,#menu')) { e.stopPropagation(); e.preventDefault(); } }, true);
  // Panels that can be shown or hidden: the UV editor and the timeline.
  function panel(k, v) { L[k] = v; c.showPanel(k, v); redo(); }
  // Layouts saved before a tool existed get it once.
  function grown(on) { if (on && !on.n11) on = { ...on, n11: [], ...Object.fromEntries([['edit', ['parts', 'veil']], ['object', ['parts']], ['sculpt', ['~mask', 'masks', 'veil']]].filter(([k]) => on[k]).map(([k, l]) => [k, [...on[k], ...l.filter(x => !on[k].includes(x))]])) }; if (on && !on.n10) on = { ...on, n10: [], ...(on.edit && !on.edit.includes('crease') ? { edit: [...on.edit, 'crease'] } : {}) }; if (on && !on.n9) on = { ...on, n9: [], ...(on.edit ? { edit: [...on.edit, 'verts'] } : {}), ...(on.object ? { object: [...on.object, 'autoMirror', 'cursor3'] } : {}) }; if (on?.object && !on.curve) { const l = on.object.slice(), i = l.indexOf('add'); if (!l.includes('curve')) l.splice(i < 0 ? l.length : i + 1, 0, 'curve'); on = { ...on, object: l, curve: fresh(false).on.curve }; } if (!on || on.vcol) return on; const o = { ...on, weight: fresh(false).on.weight }; for (const k of ['bones', 'pose']) if (o[k] && !o[k].includes('weights')) { const l = o[k].slice(), i = l.indexOf('bind'); l.splice(i < 0 ? l.length : i + 1, 0, 'weights'); o[k] = l; } return o; };
  function load(l) { l = { ...l, on: grown(l.on) }; L = { ...fresh(false), ...l, on: { ...fresh(false).on, ...l.on } }; c.viewLoad(L.views); for (const k of ['uv', 'time']) c.showPanel(k, !!L[k]); place(); c.rebuild(); c.sync(); c.draw(); }
  return Object.assign(api, { place, toggleDock, arrange, state, load, panel, fresh: () => fresh(false), strip: STRIP, note(k, v) { if (k === 'views' || L[k] !== v) { L[k] = v; save(); } } }), Object.defineProperties(api, Object.getOwnPropertyDescriptors({ tab, get tabNow() { return L.tab; }, get arranging() { return arranging; }, visible: n => isOpen() && (n === 'props' ? L.prop : L.out), tools(m) { const o = []; for (const k of ALL[m]) { if (!k) { if (o.length && o.at(-1)) o.push(0); } else if (L.on[m].includes(k)) o.push(k); } if (o.length && o.at(-1)) o.push(0); o.push('more'); return o; } })), api;
}

/* ================= import sheet ================= */
export function makeImport(c) {
  const { $, el, btn } = c, s = $('sheet'); let R = [], o = {};
  const close = () => { s.hidden = true; s.textContent = ''; R = []; }; s.addEventListener('pointerdown', e => { if (e.target === s) close(); });
  const good = () => R.filter(r => !r.error), build = (r, k = o.scale) => c.finish(r, { up: o.up, scale: k, weld: o.weld, quads: o.quads, center: o.center });
  function span() { let lo = [1e99, 1e99, 1e99], hi = [-1e99, -1e99, -1e99]; for (const r of good()) for (const p of r.parts) for (const v of p.mesh.v) for (let i = 0; i < 3; i++) { const x = v[i] * r.scale; if (x < lo[i]) lo[i] = x; if (x > hi[i]) hi[i] = x; } return Math.max(...hi.map((h, i) => h - lo[i]), 1e-9); }
  function run() {
    const l = []; for (const r of good()) { let p = build(r); if (o.join && p.length > 1) { const v = [], f = [], e = []; for (const q of p) { const n = v.length; for (const x of q.mesh.v) v.push(x.map((y, i) => y + q.pos[i])); for (const x of q.mesh.f) f.push(c.like(x.map(i => i + n), x)); for (const x of q.mesh.e) e.push(x.map(i => i + n)); } p = [{ name: r.file.replace(/\.[^.]+$/, ''), pos: [0, 0, 0], color: p[0].color, pic: p.every(q => q.pic === p[0].pic) ? p[0].pic : null, mesh: { v, f, e } }]; } l.push(...p); }
    const name = good().length === 1 ? good()[0].file.replace(/\.[^.]+$/, '') : 'Import'; close(); c.addParts(l, o.group ? name : null);
  }
  function draw() {
    s.textContent = ''; const d = el('div'); s.append(d); const h = el('h1'); h.textContent = good().length ? 'Import' : 'Nothing to import'; d.append(h);
    for (const r of R) { const q = el('div', 'file' + (r.error ? ' err' : '')), b = el('b'), t = el('span'); b.textContent = r.file; const n = r.error ? 0 : r.parts.reduce((a, p) => a + p.mesh.f.length, 0); t.textContent = r.error || `${r.parts.length} object${r.parts.length === 1 ? '' : 's'}, ${n.toLocaleString()} faces` + (n > 400000 ? '. This is very heavy and editing may lag' : ''); q.append(b, t); if (r.note) { const m = el('span'); m.textContent = r.note; q.append(m); } d.append(q); }
    if (!R.length) { const p = el('p'); p.textContent = 'Pick a .blend, .fbx, .glb, .gltf, .obj, .stl, .ply, .3mf, .dae or .zip file.'; d.append(p); }
    if (good().length) {
      const row = (n, ...k) => { const r = el('div', 'row'), l = el('label'); l.textContent = n; r.append(l, ...k); d.append(r); }, chips = (opts, get, set) => { const q = el('div', 'chips'); for (const [v, t] of opts) q.append(btn(v === get() ? 'on' : '', t, () => { set(v); draw(); })); return q; };
      row('Up axis', chips([[null, 'From file'], ['y', 'Y up'], ['z', 'Z up']], () => o.up, v => { o.up = v; })); const w = span(), size = () => +(w * o.scale).toPrecision(3); const f = c.numField(c.F('', 'Scale', .01, { min: .000001 }), () => o.scale, v => { o.scale = v; label.textContent = size() + ' m across'; }), label = el('span', 'hint'); label.textContent = size() + ' m across'; row('Scale', f, label); f.querySelector('output').textContent = String(+o.scale.toPrecision(4));
      const q = el('div', 'chips'); for (const [t, k] of [['× 0.001', .001], ['× 0.01', .01], ['× 1', 1], ['Fit 2 m', 2 / w]]) q.append(btn(Math.abs(o.scale / k - 1) < 1e-6 ? 'on' : '', t, () => { o.scale = k; draw(); })); row('', q);
      const g = el('div', 'pickers'); for (const [k, t] of [['weld', 'Merge doubles'], ['quads', 'Triangles to quads'], ['center', 'Centre on the grid'], ['group', 'New collection'], ['join', 'Join into one']]) { const b = btn(o[k] ? 'on' : '', t, () => { o[k] = !o[k]; draw(); }); b.setAttribute('aria-pressed', !!o[k]); g.append(b); } d.append(g);
    }
    const r = el('div', 'row end'); r.append(btn('wide', good().length ? 'Cancel' : 'Close', close)); if (good().length) r.append(btn('wide on', 'Import', () => { c.toast('Importing'); setTimeout(run, 30); })); d.append(r);
  }
  return { open(list) { R = list; const g = good(), n = g.reduce((a, r) => a + r.parts.length, 0); o = { up: null, scale: 1, weld: g.some(r => r.tri), quads: g.length > 0 && g.every(r => r.quads), center: false, group: n > 1, join: false }; s.hidden = false; draw(); } };
}
