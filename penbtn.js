// Shortcuts for the buttons on a pen. A pen reports its button in different ways:
// computers send a press of button 2, 1 or 5; Chrome on Android only shows a hovering
// pen that says it is pressed (buttons 1, pressure 0), and may keep the touch itself to
// itself while the button is held. All of these end up as a click, a double click or a drag.
export const PARTS = { side: 'Side button', two: 'Second button', rub: 'Eraser end' };
const START = {
  model: { side: { tap: 'pie', twice: 'undo', drag: 'orbit' }, two: { tap: 'mode', twice: 'none', drag: 'add' }, rub: { tap: 'select', twice: 'none', drag: 'less' } },
  brush: { side: { tap: 'pie', twice: 'undo', drag: 'orbit' }, two: { tap: 'mode', twice: 'none', drag: 'smooth' }, rub: { tap: 'none', twice: 'none', drag: 'erase' } }
};
export function makePenButtons(c) {
  const { gl, store } = c, cfg = JSON.parse(JSON.stringify(START)); try { const s = JSON.parse(store.get('penbtn')); for (const g in cfg) for (const p in cfg[g]) for (const k in cfg[g][p]) { const v = s?.[g]?.[p]?.[k]; if (typeof v === 'string' && (k !== 'drag' || DRAGS[v])) cfg[g][p][k] = v; } } catch { /* defaults */ }
  const group = () => c.brushy() ? 'brush' : 'model', get = (part, k, g = group()) => cfg[g][part][k], put = (g, part, k, v) => { cfg[g][part][k] = v; store.set('penbtn', JSON.stringify(cfg)); };
  const partOf = e => e.button === 5 || e.buttons & 32 ? 'rub' : e.button === 2 || e.buttons & 2 ? 'side' : e.button === 1 || e.buttons & 4 ? 'two' : null;
  let last = null; const seen = { t: 0, n: '' }, watch = [], tell = n => { seen.t = performance.now(); seen.n = n; for (const f of watch) f(n); };
  // The second of two quick clicks runs its own shortcut; a single one waits only if there is a second to wait for.
  function click(part, x, y) {
    const twice = get(part, 'twice'), go = k => { if (!c.quiet()) c.run(k, x, y); }; if (last && last.part === part && twice !== 'none') { clearTimeout(last.timer); last = null; tell(PARTS[part] + ', double click'); return go(twice); }
    tell(PARTS[part] + ', click'); if (twice === 'none') return go(get(part, 'tap')); last = { part, timer: setTimeout(() => { last = null; go(get(part, 'tap')); }, 270) };
  }
  /* the pen in the air */
  let air = null, spent = 0, penT = -1e9, otherT = -1e9, liftT = -1e9, ask = 0, down = false; const ID = 7001;
  const fire = (type, e, x, y) => { const v = new PointerEvent(type, { pointerId: ID, pointerType: 'pen', clientX: x, clientY: y, width: 1, height: 1, pressure: type === 'pointerup' ? 0 : .5, button: type === 'pointermove' ? -1 : 2, buttons: type === 'pointerup' ? 0 : 2, shiftKey: !!e?.shiftKey, bubbles: true, cancelable: true }); v.part = air?.part || 'side'; gl.dispatchEvent(v); };
  const eat = e => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
  function end(e, x = air.x, y = air.y) { const a = air; if (a.drag) fire('pointerup', e, x, y); clearTimeout(a.timer); air = null; if (!a.drag) click(a.part, a.x0, a.y0); }
  function hover(e) {
    const held = e.buttons & 4 ? 'two' : e.buttons & 3 ? 'side' : null; if (!held) { spent = 0; if (air) { if (air.drag) eat(e); end(e, e.clientX, e.clientY); } return; } if (spent) return;
    if (!air) { air = { part: held, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, on: e.target === gl, drag: false }; clearTimeout(ask); ask = 0; return; }
    clearTimeout(air.timer); const x = air.x = e.clientX, y = air.y = e.clientY; if (!air.drag && air.on && Math.hypot(x - air.x0, y - air.y0) > 12) { air.drag = true; tell(PARTS[air.part] + ', held and dragged'); fire('pointerdown', e, air.x0, air.y0); } if (air.drag) { eat(e); fire('pointermove', e, x, y); }
  }
  addEventListener('pointermove', e => { if (e.pointerId === ID) return; if (e.pointerType !== 'pen') { if (e.pointerType === 'mouse') otherT = performance.now(); return; } penT = performance.now(); if (down) { if (air?.drag) { eat(e); fire('pointermove', e, air.x = e.clientX, air.y = e.clientY); } return; } hover(e); }, true);
  // Landing with the button held: the touch belongs to the button. A drag that began in the air simply goes on.
  addEventListener('pointerdown', e => {
    if (e.pointerId === ID) return; if (e.pointerType !== 'pen') { otherT = performance.now(); return; } penT = performance.now(); down = true; clearTimeout(ask); ask = 0; if (!air) return; clearTimeout(air.timer); if (air.drag) return eat(e); e.part = air.part; air = null; spent = 1;
  }, true);
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (e.pointerId === ID || e.pointerType !== 'pen') return; down = false; penT = liftT = performance.now(); if (air?.drag) { eat(e); end(e, e.clientX || air.x, e.clientY || air.y); spent = 1; } else if (t === 'pointerup' && e.button !== 0) spent = 1; }, true);
  document.addEventListener('pointerleave', e => { if (e.pointerType !== 'pen' || e.target !== document && e.target !== document.documentElement || !air) return; const a = air; a.timer = setTimeout(() => { if (air === a) end(null); }, 350); }, true);
  // Some versions only send a context menu request for the button.
  addEventListener('contextmenu', e => { const t = performance.now(); if (down || air || spent || ask || t - penT > 1500 || otherT > penT || t - liftT < 700 || e.target !== gl) return; const x = e.clientX, y = e.clientY; ask = setTimeout(() => { ask = 0; if (!air && !down) click('side', x, y); }, 140); }, true);
  return { partOf: e => e.part || partOf(e), click, get, put, cfg, seen, watch, tell, reset() { Object.assign(cfg, JSON.parse(JSON.stringify(START))); store.set('penbtn', JSON.stringify(cfg)); } };
}
export const DRAGS = { orbit: 'Orbit', pan: 'Pan', zoom: 'Zoom', box: 'Box select', add: 'Box select, adding', less: 'Box deselect', lasso: 'Lasso', grab: 'Grab', smooth: 'Smooth', erase: 'Erase or carve in', none: 'Nothing' };
