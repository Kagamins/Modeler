// Find a tool by name (F3 in Blender), and favourites (Q). `c.groups()` lists
// [place, [[icon, name, action], ...]] for everything that can be done right now.
export function makeFind(c) {
  const { $, el, btn, icon, store } = c, s = $('sheet'); let fav = [], used = [], all = [], words = '', at = 0, box = null;
  try { fav = JSON.parse(store.get('favs')) || []; } catch { /* none */ } try { used = JSON.parse(store.get('recent')) || []; } catch { /* none */ } if (!Array.isArray(fav)) fav = []; if (!Array.isArray(used)) used = [];
  const plain = t => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, ''), idOf = (w, n) => w + '|' + n;
  function gather() { const o = new Map(); for (const [where, l] of c.groups()) for (const q of l || []) { if (!Array.isArray(q) || typeof q[2] !== 'function') continue; const k = idOf(where, q[1]); if (!o.has(k)) o.set(k, { k, icon: q[0], name: q[1], where, run: q[2], t: plain(q[1]), w: plain(where) }); } return [...o.values()]; }
  // Every word must be found; names that start with it come first, then shorter names.
  function match() {
    const l = plain(words).split(' ').filter(Boolean); if (!l.length) return null; const o = [];
    for (const q of all) { let n = 0; for (const x of l) { const i = q.t.indexOf(x); if (i === 0) n += 0; else if (i > 0) n += q.t[i - 1] === ' ' ? 1 : 3; else if (q.w.includes(x)) n += 4; else { n = -1; break; } } if (n >= 0) o.push([n + q.t.length / 100 - (fav.includes(q.k) ? .5 : 0), q]); } return o.sort((a, b) => a[0] - b[0]).slice(0, 40).map(x => x[1]);
  }
  const close = () => { if (!box) return; box = null; s.hidden = true; s.textContent = ''; s.classList.remove('high'); };
  function go(q) { close(); used = [q.k, ...used.filter(k => k !== q.k)].slice(0, 8); store.set('recent', JSON.stringify(used)); q.run(); }
  function star(q) { const on = fav.includes(q.k); fav = on ? fav.filter(k => k !== q.k) : [...fav, q.k]; store.set('favs', JSON.stringify(fav)); c.toast(on ? q.name + ' is no longer a favorite' : q.name + ' added to your favorites'); list(); }
  function list() {
    if (!box) return; box.textContent = ''; const hit = match(), by = new Map(all.map(q => [q.k, q])), put = (t, l) => { if (!l.length) return; if (t) { const b = el('b'); b.textContent = t; box.append(b); } for (const q of l) row(q); }; let n = 0;
    function row(q) { const r = el('div', 'hit' + (hit && n === at ? ' on' : '')), b = btn('', icon(q.icon), () => go(q)), t = el('span'), w = el('small'); n++; t.textContent = q.name; w.textContent = q.where; b.append(t, w); const on = fav.includes(q.k), f = btn('ic' + (on ? ' on' : ''), icon('star'), () => star(q), (on ? 'Remove from' : 'Add to') + ' favorites: ' + q.name); f.setAttribute('aria-pressed', on); f.addEventListener('pointerdown', e => e.preventDefault()); f.addEventListener('mousedown', e => e.preventDefault()); r.append(b, f); box.append(r); }
    if (hit) { put('', hit); if (!hit.length) { const p = el('p'); p.textContent = 'Nothing is called that'; box.append(p); } }
    else { const pick = l => l.map(k => by.get(k)).filter(Boolean), f = pick(fav), u = pick(used).filter(q => !fav.includes(q.k)); put('Favorites', f); put('Used lately', u); if (!f.length) { const p = el('p'); p.textContent = 'Tap the star beside a tool to keep it here. Q on a keyboard opens your favorites.'; box.append(p); } const ids = new Set([...f, ...u].map(q => q.k)); let w = null; for (const q of all) { if (ids.has(q.k)) continue; if (q.where !== w) { w = q.where; const b = el('b'); b.textContent = w; box.append(b); } row(q); } }
  }
  function open() {
    c.settle(); c.closePops(); all = gather(); words = ''; at = 0; s.textContent = ''; const d = el('div', 'finder'), i = el('input'), h = el('div', 'bar'); i.type = 'search'; i.id = 'tool-find'; i.placeholder = 'Find a tool'; i.setAttribute('aria-label', 'Find a tool'); i.autocomplete = 'off'; box = el('div', 'hits'); h.append(i, btn('ic', icon('x'), close, 'Close')); d.append(h, box); s.append(d); s.classList.add('high'); s.hidden = false; list(); i.focus();
    i.addEventListener('input', () => { words = i.value; at = 0; list(); box.scrollTop = 0; }); i.addEventListener('keydown', e => { const l = match() || []; if (e.key === 'Enter' && l[at]) { e.preventDefault(); go(l[at]); } else if (/^Arrow(Up|Down)$/.test(e.key) && l.length) { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length; list(); box.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); } });
  }
  addEventListener('keydown', e => { if (box && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }, true);
  s.addEventListener('pointerdown', e => { if (box && e.target === s) close(); });
  const menu = () => { const by = new Map(gather().map(q => [q.k, q])), l = fav.map(k => by.get(k)).filter(Boolean); return ['Favorites', ...l.map(q => [q.icon, q.name, () => go(q)]), ...(l.length ? [0] : []), ['star', l.length ? 'Find a tool to add' : 'None yet. Find a tool and tap its star', open]]; };
  return { open, close, menu, get isOpen() { return !!box; }, get all() { return gather(); } };
}
