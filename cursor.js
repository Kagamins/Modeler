// What the pointer is about to do, and the few tools that fit what is selected.
// `c` is the interface app.js hands to every panel.
export function makeCursor(c) {
  const { $, el, btn, icon, clamp, free } = c, tag = el('div'), strip = el('div', 'float'); tag.id = 'cur'; strip.id = 'quick'; tag.hidden = strip.hidden = true; strip.setAttribute('role', 'toolbar'); strip.setAttribute('aria-label', 'Tools for the selection'); document.body.append(tag, strip);
  let sig = '', said = '', on = c.store.get('quick') !== '0', size = [0, 0], place = '', rest = 0;
  /* the tag beside a mouse or a hovering pen */
  function say(x, y, h) {
    if (!h) { tag.hidden = true; return; } const s = h.icon + '|' + (h.text || ''); if (s !== said) { said = s; tag.innerHTML = icon(h.icon); if (h.text) { const t = el('span'); t.textContent = h.text; tag.append(t); } }
    tag.hidden = false; const w = tag.offsetWidth, right = x + 18 + w < c.W - 6; tag.style.transform = `translate(${Math.round(right ? x + 18 : x - 14 - w)}px,${Math.round(Math.min(y + 16, c.H - 44))}px)`;
  }
  /* which tools */
  function keys() {
    const d = c.doc, o = c.active(); if (!o) return []; const n = d.sel?.set.size || 0;
    if (d.mode === 'edit') { if (!n) return [];
      if (d.sel.mode === 'v') return n === 1 ? ['extrude', ['vslide', 'Slide'], ['vbevel', 'Bevel'], ['rip', 'Rip'], 'vdis', 'verts'] : n === 2 ? ['connect', ['fill', 'Fill'], 'vmerge', ['vslide', 'Slide'], ['vbevel', 'Bevel'], 'verts'] : [['fill', 'Fill'], 'vmerge', 'connect', 'extrude', ['vbevel', 'Bevel'], 'verts'];
      if (d.sel.mode === 'e') return n === 1 ? ['extrude', 'bevel', 'loopcut', ['slide', 'Slide'], 'crease', ['esplit', 'Split'], 'edges'] : ['bevel', 'extrude', 'crease', 'bridge', ['fill', 'Fill'], ['esplit', 'Split'], 'edges'];
      return n === 2 ? ['extrude', 'inset', 'bridge', 'sub', ['bevel', 'Bevel'], 'faces'] : ['extrude', 'inset', 'bevel', 'sub', ['fatten', 'Fatten'], 'faces']; }
    if (d.mode === 'curve') return d.bsel?.size ? ['curveExtrude', 'curveSub', 'curveHandle', 'curveShut', 'delPoint'] : [];
    if (d.mode === 'bones') return d.bsel?.size ? ['boneExtrude', 'boneSplit', 'boneMirror', 'delBone'] : []; if (d.mode === 'pose') return d.bsel?.size ? ['key', 'poseReset', 'poseCopy', 'poseFlip'] : [];
    if (d.mode !== 'object' || !d.osel.size) return []; const l = c.picked().filter(q => !c.bare(q)); if (l.length > 1) return ['join', 'bool', 'align', 'autoMirror', 'dup', 'more']; if (!l.length) return o.rig ? ['posing', 'boning', 'dup', 'more'] : ['dup', 'delObj', 'more'];
    if (l[0].curve) return ['editing', 'dup', 'mod', 'delObj', 'more'];
    return ['editing', 'dup', ['autoMirror', 'Mirror'], 'mod', 'sculpting', 'more'];
  }
  function build() {
    const l = on && !c.arranging ? keys() : [], s = JSON.stringify(l); if (s === sig) return l.length; sig = s; strip.textContent = ''; for (const k of l) strip.append(Array.isArray(k) ? c.toolBtn(...k) : c.toolBtn(k)); strip.hidden = !l.length; strip.scrollLeft = 0; size = [strip.offsetWidth, strip.offsetHeight]; return l.length;
  }
  // How far down the screen the selected objects reach, so the strip can sit below them and not on them.
  const boxes = new WeakMap();
  function floorOf() {
    let low = -Infinity; for (const o of c.doc.mode === 'object' ? c.picked() : [c.active()]) {
      if (!o || c.bare(o)) return null; const m = c.evalObj(o); if (!m.v.length) return null; let b = boxes.get(m); if (!b) { b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const q of m.v) for (let i = 0; i < 3; i++) { if (q[i] < b[i]) b[i] = q[i]; if (q[i] > b[i + 3]) b[i + 3] = q[i]; } boxes.set(m, b); }
      const M = c.matrixOf(o); for (let i = 0; i < 8; i++) { const s = c.proj(new c.T.Vector3(b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]).applyMatrix4(M).toArray()); if (!(s[2] > 0)) return null; low = Math.max(low, s[1]); }
    }
    return low;
  }
  // p is the screen place of the selection, or null while something else needs the space.
  function at(p, busy) {
    if (!p || busy || !build() || p[0] < c.pane.x || p[0] > c.pane.x + c.pane.w || p[1] < c.pane.t || p[1] > c.H - c.pane.b || free.w < 220) { strip.classList.add('away'); place = ''; return; }
    const pad = Math.max($('tools').offsetWidth, $('mods').offsetWidth) + 16, room = free.w - pad * 2; strip.style.maxWidth = Math.round(Math.max(170, room)) + 'px'; const w = Math.min(size[0], Math.max(170, room)), h = size[1], q = $('op'), foot = c.H - Math.max(c.H - c.pane.t - c.pane.b < 220 ? 0 : c.pane.b, free.b + (q.hidden ? 0 : q.offsetHeight + 8)) - 10 - h;
    const low = floorOf(); let y = p[1] + 122; if (low !== null && low + 14 > y && low - p[1] < 420) y = Math.min(low + 14, Math.max(foot, y)); if (y > foot) { const up = p[1] - 176 - h; y = up > c.pane.t + (c.pane.t > free.t ? 4 : 66) ? up : foot; } const mid = clamp(p[0], free.x + pad + w / 2, Math.max(free.x + pad + w / 2, free.x + free.w - pad - w / 2)); const t = `translate(${Math.round(mid - w / 2)}px,${Math.round(y)}px)`;
    // For a moment after it lands, taps go through to the model, so the second tap of a double tap never presses a button.
    if (t !== place) { place = strip.style.transform = t; strip.style.pointerEvents = 'none'; clearTimeout(rest); rest = setTimeout(() => { strip.style.pointerEvents = ''; }, 380); }
    strip.classList.remove('away');
  }
  return { say, at, get on() { return on; }, set on(v) { on = v; c.store.set('quick', v ? '1' : '0'); sig = '?'; if (!v) strip.hidden = true; c.draw(); } };
}
