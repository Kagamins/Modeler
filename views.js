// Several views of the same scene. `view` always holds the one being worked in; the
// others wait in S.v and are swapped in while they are drawn or touched.
export const KINDS = { 1: ['One view', 1], h: ['Side by side', 2], v: ['One above the other', 2], 3: ['One large, two small', 3], 4: ['Four views', 4] };
const P2 = Math.PI / 2, NAMED = { Front: [0, 0], Back: [Math.PI, 0], Right: [P2, 0], Left: [-P2, 0], Top: [0, P2], Bottom: [0, -P2], User: [.62, .48] };
const named = n => ({ yaw: NAMED[n][0], pitch: NAMED[n][1], label: n, ortho: n !== 'User', auto: n !== 'User' });
const START = { h: ['Front', 'Right'], v: ['Front', 'Right'], 3: ['User', 'Front', 'Right'], 4: ['Top', 'User', 'Front', 'Right'] };
export const twoViews = () => ({ k: 'h', x: .5, y: .5, on: 0, v: START.h.map(named) });
const KEYS = ['yaw', 'pitch', 'dist', 'ortho', 'auto', 'label'], good = q => q && Object.values(NAMED) && Number.isFinite(q.yaw) && Number.isFinite(q.pitch);

export function makeViews(c) {
  const { $, el, btn, icon, clamp, view, pane: free, free: area } = c, copy = v => { const o = { t: v.t.slice() }; for (const k of KEYS) o[k] = v[k]; return o; };
  let S = { k: '1' }, act = 0, solo = copy(view), ui = [], timer = 0, last = ''; const line = [el('div', 'vdiv x'), el('div', 'vdiv y')], rim = el('div', 'vrim'); for (const e of [...line, rim]) { e.hidden = true; document.body.append(e); }
  const many = () => S.k !== '1', put = v => { for (const k of KEYS) if (v[k] !== undefined) view[k] = v[k]; if (v.t) view.t = v.t.slice(); }, sync = () => { if (many()) S.v[act] = copy(view); else if (S.big) S.v = [copy(view)]; };
  const fill = (v, from) => ({ ...v, t: v.t?.length === 3 && v.t.every(Number.isFinite) ? v.t : from.t.slice(), dist: v.dist > 0 ? v.dist : from.dist });
  // Where each view sits, as [x, y, w, h].
  function rects() {
    const { x, w, t, b } = area, h = Math.max(60, c.H - t - b), k = S.k === 'h' && w < 560 && h > w ? 'v' : S.k, a = Math.round(w * (S.x || .5)), d = Math.round(h * (S.y || .5));
    return k === 'h' ? [[x, t, a, h], [x + a, t, w - a, h]] : k === 'v' ? [[x, t, w, d], [x, t + d, w, h - d]] : k === '3' ? [[x, t, a, h], [x + a, t, w - a, d], [x + a, t + d, w - a, h - d]] : k === '4' ? [[x, t, a, d], [x + a, t, w - a, d], [x, t + d, a, h - d], [x + a, t + d, w - a, h - d]] : [[x, t, w, h]];
  }
  const aim = r => { free.x = r[0]; free.w = Math.max(1, r[2]); free.t = r[1]; free.b = c.H - r[1] - r[3]; };
  const at = (x, y) => { const l = rects(); for (let i = 0; i < l.length; i++) { const [a, b, w, h] = l[i]; if (x >= a && x < a + w && y >= b && y < b + h) return i; } return act; };
  function use(i) { if (i === act || !many() || i < 0 || i >= S.v.length) return false; c.land(); sync(); act = S.on = i; put(S.v[i]); fit(); c.syncCam(); c.syncView(); c.syncStats(); c.draw(); return true; }
  // Calls back for every view with the shared state set to it. The active one comes last and stays.
  function each(fn) {
    if (!many()) { fn(0, true, null); return; } sync(); const l = rects(); for (let i = 0; i < l.length; i++) if (i !== act) { put(S.v[i]); aim(l[i]); fn(i, false, l[i]); } put(S.v[act]); aim(l[act]); fn(act, true, l[act]);
    clearTimeout(timer); timer = setTimeout(keep, 900);
  }
  function keep() { const s = JSON.stringify(state()); if (s !== last) { last = s; c.noteViews(); } }
  function state() { sync(); return JSON.parse(JSON.stringify(S)); }
  function set(k, from) { // changes the arrangement and keeps what is on screen where it can
    c.land(); if (k === S.k) return; const now = copy(view), was = S; let v = from; if (!v && k !== '1') { v = START[k].map(n => fill(named(n), now)); if (k === 'h' || k === 'v') v = [now, fill(named(now.label === 'Right' ? 'Front' : 'Right'), now)]; else if (now.label === 'User') v[START[k].indexOf('User')] = now; }
    S = k === '1' ? { k } : { k, x: was.x || .5, y: was.y || .5, on: 0, v }; act = 0; if (v && !from) { const i = v.indexOf(now); act = S.on = Math.max(0, i); } if (v) put(S.v[act]); done();
  }
  function big() { c.land(); sync(); if (many()) { S = { k: '1', big: { ...S, on: act }, v: [copy(view)] }; act = 0; } else if (S.big) { const b = S.big, now = copy(view); S = b; act = b.on || 0; S.v[act] = now; } done(); }
  function done() { build(); fit(); c.syncCam(); c.syncView(); c.syncStats(); c.refit(); keep(); c.draw(); }
  // A workspace brings its own arrangement. The single view is remembered for those that have one.
  function load(s) {
    if (!many() && !S.big) solo = copy(view); s = s && KINDS[s.k] ? JSON.parse(JSON.stringify(s)) : { k: '1' }; if (s.k !== '1') { if (!Array.isArray(s.v) || s.v.length !== KINDS[s.k][1] || !s.v.every(good)) s.v = START[s.k].map(named); s.v = s.v.map(v => fill(v, solo)); s.x = clamp(s.x || .5, .2, .8); s.y = clamp(s.y || .5, .2, .8); } else if (s.big && !(s.v?.length === 1 && good(s.v[0]) && Array.isArray(s.big.v))) s = { k: '1' };
    S = s; act = many() ? clamp(S.on | 0, 0, S.v.length - 1) : 0; put(many() ? S.v[act] : S.big ? fill(S.v[0], solo) : solo); last = JSON.stringify(S); build(); c.syncView(); }
  const named_ = n => { if (n === 'User') { view.ortho = view.auto = false; view.label = 'User'; c.syncView(); c.fly({ yaw: .62, pitch: .48, done: c.syncStats }); return; } const k = { Front: ['y', -1], Back: ['y', 1], Right: ['x', 1], Left: ['x', -1], Top: ['z', 1], Bottom: ['z', -1] }[n]; c.axisView(...k); };
  const looks = () => ['View', ...['Front', 'Right', 'Top', 'Back', 'Left', 'Bottom'].map(n => ['cube', n, () => named_(n)]), ['persp', 'Perspective', () => named_('User')], ...c.eyes().map(([n, go]) => ['cam', n, go])];
  const kinds = () => ['Viewport', ...(S.big ? [['views', 'Back to the split views', big]] : []), ...Object.entries(KINDS).sort((a, b) => '1hv34'.indexOf(a[0]) - '1hv34'.indexOf(b[0])).map(([k, [n]]) => [k === S.k ? 'ok' : 'views', n, () => set(k)])];
  function build() {
    for (const u of ui) u.box.remove(); ui = []; document.body.classList.toggle('split', many()); if (!many()) return;
    S.v.forEach((_, i) => { const box = el('div', 'pv'), cv = el('canvas'), row = el('div', 'pvr'), on = fn => () => { use(i); fn(); }, name = btn('name', '', on(() => c.openMenu(looks(), name)), 'Choose what this view shows'), per = btn('', icon('persp'), on(c.turnPersp), 'Perspective or orthographic'); cv.setAttribute('aria-label', 'View orientation. Tap an axis to look along it, drag to orbit.'); row.append(name, per, btn('', icon('frame'), on(() => c.frame()), 'Frame selected'), btn('', icon('big'), on(big), 'Only this view')); box.append(cv, row); $('navbox').before(box); c.ball(cv, () => use(i)); ui.push({ box, cv, name, per }); });
  }
  const px = v => Math.round(v) + 'px', place = (e, r) => { e.style.left = px(r[0]); e.style.top = px(r[1]); e.style.width = px(r[2]); e.style.height = px(r[3]); };
  function fit() {
    const l = rects(); aim(l[Math.min(act, l.length - 1)]); const m = many(); rim.hidden = !m; for (const d of line) d.hidden = !m; if (!m) return; place(rim, l[act]); const { x, w, t, b } = area, h = c.H - t - b, pad = c.railPad, small = c.W < 760;
    const tall = l.some(r => r[0] > x + 1), flat = l.some(r => r[1] > t + 1), right = S.k === '3'; line[0].hidden = !tall; line[1].hidden = !flat; const a = l.find(r => r[0] > x + 1)?.[0], d = l.find(r => r[1] > t + 1)?.[1]; if (tall) place(line[0], [a - 9, t, 18, h]); if (flat) place(line[1], [right ? a : x, d - 9, right ? x + w - a : w, 18]);
    l.forEach((r, i) => { const u = ui[i], top = r[1] <= t + 1, edge = r[0] + r[2] >= x + w - 1, mini = r[3] < 560 || r[2] < 330; u.box.classList.toggle('mini', mini); u.box.classList.toggle('tiny', r[2] - (edge ? pad.r : 0) - (r[0] <= x + 1 ? pad.l : 0) < 230); u.box.classList.toggle('low', r[3] < 200); u.box.style.right = px(c.W - r[0] - r[2] + 10 + (edge ? pad.r : 0) + (top && edge && c.W < 500 ? 52 : 0)); u.box.style.top = px(r[1] + (top ? small ? 116 : 62 : 10)); });
  }
  function paint(i, main) { const u = ui[i]; if (!u) return; c.drawBall(u.cv); const n = view.label === 'User' ? view.ortho ? 'Ortho' : 'Persp' : view.label; if (u.name.textContent !== n) u.name.textContent = n; if (u.o !== view.ortho) { u.o = view.ortho; u.per.innerHTML = icon(u.o ? 'ortho' : 'persp'); } u.box.classList.toggle('cur', main); }
  line.forEach((e, i) => { let on = false; e.addEventListener('pointerdown', v => { v.preventDefault(); on = true; try { e.setPointerCapture(v.pointerId); } catch { /* synthetic */ } e.classList.add('hot'); }); e.addEventListener('pointermove', v => { if (!on) return; if (i) S.y = clamp((v.clientY - area.t) / (c.H - area.t - area.b), .2, .8); else S.x = clamp((v.clientX - area.x) / area.w, .2, .8); fit(); c.draw(); }); for (const k of ['pointerup', 'pointercancel']) e.addEventListener(k, () => { on = false; e.classList.remove('hot'); c.draw(); }); });
  return { load, state, set, big, use, at, each, fit, paint, kinds, looks, rects, get many() { return many(); }, get k() { return S.k; }, get act() { return act; }, get list() { sync(); return many() ? S.v : [copy(view)]; },
    all(p) { if (many()) { sync(); S.v.forEach((v, i) => { if (i !== act) Object.assign(v, p, p.t ? { t: p.t.slice() } : {}); }); } else if (S.big) S.big.v.forEach(v => Object.assign(v, p)); solo = { ...solo, ...p }; } };
}
