// Workspaces: named screens, each with its own panels, tools and mode. Whatever the
// person changes while a workspace is open stays with it.
import { twoViews } from './views.js';
const S = {
  layout: { name: 'Layout', icon: 'cube', mode: 'object', set: { tab: 'object' } },
  model: { name: 'Modeling', icon: 'edit', mode: 'edit', set: { tab: 'mods', views: twoViews() } },
  sculpt: { name: 'Sculpting', icon: 'sculpt', mode: 'sculpt', set: { prop: false } },
  uv: { name: 'UV', icon: 'uv', mode: 'edit', sel: 'e', set: { tab: 'surface', uv: true, on: { edit: ['move', 'seam', 'unseam', 'path', 'unwrap', 'uvArrange', 'uvPack', 'uv', 'edges', 'faces'] } } },
  paint: { name: 'Painting', icon: 'paint', mode: 'paint', set: { tab: 'layers', out: false, uv: true, uvw: .3 } },
  vcol: { name: 'Vertex paint', icon: 'vcol', mode: 'vcol', extra: true, set: { tab: 'surface' } },
  weight: { name: 'Weights', icon: 'weight', mode: 'weight', extra: true, set: { tab: 'object' } },
  rig: { name: 'Rigging', icon: 'bones', mode: 'bones', set: { tab: 'object' } },
  anim: { name: 'Animation', icon: 'pose', mode: 'pose', set: { tab: 'object', time: true } },
  render: { name: 'Rendering', icon: 'render', mode: 'object', look: true, set: { tab: 'scene' } }
};
export const MODES = { keep: 'Any', object: 'Object', edit: 'Edit', sculpt: 'Sculpt', paint: 'Paint', bones: 'Bones', pose: 'Pose', weight: 'Weights', vcol: 'Vertex paint', curve: 'Curve' };
export function makeSpaces(c, layout) {
  const { $, el, btn, icon } = c, bar = $('spaces'), clone = x => JSON.parse(JSON.stringify(x)), base = layout.state(); let list = [], cur = null, n = 1;
  const make = (k, from) => { const q = S[k], b = clone(from || layout.fresh()); return { id: 's' + n++, k, name: q.name, mode: q.mode, look: !!q.look, wires: 0, L: { ...b, uv: false, time: false, prop: true, out: true, views: undefined, ...clone(q.set), on: { ...b.on, ...clone(q.set.on || {}) } } }; };
  const free = name => { const u = new Set(list.map(s => s.name)); let t = name, i = 1; while (u.has(t)) t = name + ' ' + ++i; return t; };
  const save = () => c.store.set('spaces', JSON.stringify({ v: 1, n, cur: cur.id, list }));
  try { const s = JSON.parse(c.store.get('spaces')); if (s?.v === 1 && Array.isArray(s.list) && s.list.length && s.list.every(q => q.L?.rails && typeof q.name === 'string')) { list = s.list; n = s.n; cur = list.find(q => q.id === s.cur) || list[0]; } } catch { /* first visit */ }
  for (const s of list) if (s.k === 'model' && !s.L.views) s.L.views = twoViews(); // came with two views later
  if (!c.store.get('layers13')) { c.store.set('layers13', '1'); for (const s of list) if (s.k === 'paint' && s.L.tab === 'surface') { s.L.tab = 'layers'; s.L.out = false; } } // came with layers later
  if (!cur) { list = Object.keys(S).filter(k => !S[k].extra).map(k => make(k, base)); cur = list.find(s => s.k === { edit: 'model', sculpt: 'sculpt', paint: 'paint' }[c.mode]) || list[0]; }
  function go(s, quiet) {
    if (layout.arranging) layout.arrange(false); c.settle(); c.closePops(); if (cur && cur !== s && cur.L) cur.L.views = c.viewState(); cur = s; layout.load(clone(s.L)); $('toast').classList.remove('show'); if (!quiet) { c.setLook(!!s.look); c.setWires(s.wires || 0); if (s.mode !== 'keep') c.enter(s.mode, S[s.k]?.sel, s.k === 'anim'); } save(); draw(); bar.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const move = (s, d) => { const i = list.indexOf(s), j = i + d; if (j < 0 || j >= list.length) return; list.splice(i, 1); list.splice(j, 0, s); save(); draw(); };
  const add = s => { list.splice(list.indexOf(cur) + 1, 0, s); go(s); };
  function rename(s) { const b = bar.querySelector(`[data-s="${s.id}"]`), i = el('input'); i.type = 'text'; i.id = 'space-name'; i.maxLength = 24; i.value = s.name; i.setAttribute('aria-label', 'Workspace name'); b.replaceWith(i); i.focus(); i.select(); let done = false; const end = ok => { if (done) return; done = true; if (ok && i.value.trim()) s.name = i.value.trim(); save(); draw(); }; i.addEventListener('blur', () => end(true)); i.addEventListener('keydown', e => { if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); }); }
  const own = () => { const s = { ...clone(cur), id: 's' + n++, k: null, name: free('My workspace'), L: layout.state(), mode: S[cur.k]?.mode === cur.mode || !cur.k ? cur.mode : 'keep' }; add(s); rename(s); c.toast('Saved as a workspace. Arrange it as you like'); };
  function menu(s, b) {
    const i = list.indexOf(s); c.openMenu([['pencil', 'Rename', () => rename(s)], ['layout', 'Arrange its layout', () => { if (s !== cur) go(s); layout.arrange(true); }], ['dup', 'Duplicate', () => { const q = { ...clone(s), id: 's' + n++, name: free(s.name) }; if (s === cur) q.L = layout.state(); add(q); }], ...(i ? [['left', 'Move left', () => move(s, -1)]] : []), ...(i < list.length - 1 ? [['right', 'Move right', () => move(s, 1)]] : []), ...(s.k ? [['reset', 'Reset to how it came', () => { const q = make(s.k); Object.assign(s, { L: q.L, mode: q.mode, look: q.look, wires: 0 }); go(s); c.toast(s.name + ' reset'); }]] : []), ...(list.length > 1 ? [0, ['del', 'Remove', () => { list = list.filter(q => q !== s); const back = JSON.stringify(s); s === cur ? go(list[Math.min(i, list.length - 1)]) : (save(), draw()); c.toast('Removed. The + button brings built-in ones back'); void back; }]] : [])], b);
  }
  const addMenu = b => { const gone = Object.entries(S).filter(([k]) => !list.some(s => s.k === k)); c.openMenu([['layout', 'New from this layout', own], ['add', 'New empty layout', () => { const s = { ...make('layout'), k: null, name: free('My workspace'), mode: 'keep' }; Object.assign(s.L, { open: false }); add(s); rename(s); }], ...(gone.length ? ['Built-in', ...gone.map(([k, q]) => [q.icon, q.name, () => add(make(k, layout.fresh()))])] : [])], b); };
  function draw() {
    const x = bar.scrollLeft; bar.textContent = ''; for (const s of list) { const b = el('button', s === cur ? 'on' : ''); b.type = 'button'; b.textContent = s.name; b.dataset.s = s.id; b.setAttribute('aria-current', s === cur); let t = 0, held = false, at = 0; b.addEventListener('pointerdown', e => { held = false; at = e.clientX; clearTimeout(t); t = setTimeout(() => { held = true; navigator.vibrate?.(12); menu(s, b); }, 460); }); b.addEventListener('pointermove', e => { if (Math.abs(e.clientX - at) > 8) clearTimeout(t); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(k, () => clearTimeout(t)); b.addEventListener('click', () => { if (held) return; s === cur ? menu(s, b) : go(s); }); bar.append(b); }
    const p = btn('plus', icon('add'), () => addMenu(p), 'New workspace'); bar.append(p); bar.scrollLeft = x;
  }
  layout.saved = l => { cur.L = l; save(); }; layout.load(clone(cur.L)); draw();
  return { go: k => { const s = list.find(q => q.k === k || q.id === k || q.name === k); if (s) go(s); }, get cur() { return cur; }, get list() { return list; }, own, note(p) { Object.assign(cur, p); save(); }, step: d => go(list[(list.indexOf(cur) + d + list.length) % list.length]) };
}
