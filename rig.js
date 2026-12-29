// Skeletons: bones, poses, inverse kinematics, skin weights and mesh deformation.
// Pure data in, pure data out. Matrices are column-major arrays of 16 numbers.
// A bone lies along its own +Y axis, as in Blender, so poses and exports line up.
import { edgeMap, faceNormal, everts } from './mesh.js';
import { blocksOf } from './fast.js';

/* ---------- small maths ---------- */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
export const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mm(a, b) { const o = new Array(16); for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++) o[c + r] = a[r] * b[c] + a[r + 4] * b[c + 1] + a[r + 8] * b[c + 2] + a[r + 12] * b[c + 3]; return o; }
export const at = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
export const dirOf = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
export const posOf = m => [m[12], m[13], m[14]];
export function inv(m) { // affine
  const a = [m[0], m[1], m[2]], b = [m[4], m[5], m[6]], c = [m[8], m[9], m[10]], bc = cross(b, c), d = 1 / (dot(a, bc) || 1e-30), r0 = mul(bc, d), r1 = mul(cross(c, a), d), r2 = mul(cross(a, b), d), t = posOf(m);
  return [r0[0], r1[0], r2[0], 0, r0[1], r1[1], r2[1], 0, r0[2], r1[2], r2[2], 0, -dot(r0, t), -dot(r1, t), -dot(r2, t), 1];
}
export const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qnorm = q => { const l = Math.hypot(...q) || 1; return q.map(x => x / l); };
export const qaxis = (v, a) => { const s = Math.sin(a / 2), n = norm(v); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(a / 2)]; };
export function slerp(a, b, t) { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (d < 0) { d = -d; s = -1; } let x = 1 - t, y = t * s; if (d < .9995) { const w = Math.acos(d), n = Math.sin(w); x = Math.sin((1 - t) * w) / n; y = Math.sin(t * w) / n * s; } return qnorm([0, 1, 2, 3].map(i => a[i] * x + b[i] * y)); }
// The shortest turn that takes direction a to direction b.
export function between(a, b) { const u = norm(a), v = norm(b), d = dot(u, v); if (d < -.999999) { const k = Math.abs(u[0]) < .9 ? [1, 0, 0] : [0, 1, 0]; return qaxis(cross(u, k), Math.PI); } const c = cross(u, v); return qnorm([c[0], c[1], c[2], 1 + d]); }
export function trs(p, q, s) {
  const [x, y, z, w] = q, xx = x * 2 * x, yy = y * 2 * y, zz = z * 2 * z, xy = x * 2 * y, xz = x * 2 * z, yz = y * 2 * z, wx = w * 2 * x, wy = w * 2 * y, wz = w * 2 * z;
  return [(1 - yy - zz) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0, (xy - wz) * s[1], (1 - xx - zz) * s[1], (yz + wx) * s[1], 0, (xz + wy) * s[2], (yz - wx) * s[2], (1 - xx - yy) * s[2], 0, p[0], p[1], p[2], 1];
}
export function split(m) { // back to place, turn and size
  let a = [m[0], m[1], m[2]], b = [m[4], m[5], m[6]], c = [m[8], m[9], m[10]], s = [len(a), len(b), len(c)]; if (dot(cross(a, b), c) < 0) s[0] = -s[0]; a = mul(a, 1 / (s[0] || 1)); b = mul(b, 1 / (s[1] || 1)); c = mul(c, 1 / (s[2] || 1)); b = norm(sub(b, mul(a, dot(a, b)))); c = cross(a, b);
  const t = a[0] + b[1] + c[2]; let q; if (t > 0) { const k = Math.sqrt(t + 1) * 2; q = [(b[2] - c[1]) / k, (c[0] - a[2]) / k, (a[1] - b[0]) / k, k / 4]; } else if (a[0] > b[1] && a[0] > c[2]) { const k = Math.sqrt(1 + a[0] - b[1] - c[2]) * 2; q = [k / 4, (b[0] + a[1]) / k, (c[0] + a[2]) / k, (b[2] - c[1]) / k]; } else if (b[1] > c[2]) { const k = Math.sqrt(1 + b[1] - a[0] - c[2]) * 2; q = [(b[0] + a[1]) / k, k / 4, (c[1] + b[2]) / k, (c[0] - a[2]) / k]; } else { const k = Math.sqrt(1 + c[2] - a[0] - b[1]) * 2; q = [(c[0] + a[2]) / k, (c[1] + b[2]) / k, k / 4, (a[1] - b[0]) / k]; }
  return { pos: posOf(m), quat: qnorm(q), scl: s };
}
const turnAbout = (q, p) => { const m = trs([0, 0, 0], q, [1, 1, 1]), r = dirOf(m, p); m[12] = p[0] - r[0]; m[13] = p[1] - r[1]; m[14] = p[2] - r[2]; return m; };

/* ---------- bones ---------- */
export const REST = { pos: [0, 0, 0], quat: [0, 0, 0, 1], scl: [1, 1, 1] };
export const still = p => !p || (Math.abs(p.pos[0]) + Math.abs(p.pos[1]) + Math.abs(p.pos[2]) < 1e-9 && Math.abs(Math.abs(p.quat[3]) - 1) < 1e-12 && Math.abs(p.scl[0] - 1) + Math.abs(p.scl[1] - 1) + Math.abs(p.scl[2] - 1) < 1e-9);
export const bone = (rig, id) => rig.bones.find(b => b.id === id);
export const nextId = rig => rig.bones.reduce((a, b) => Math.max(a, b.id), 0) + 1;
export const freeBone = (rig, name) => { const used = new Set(rig.bones.map(b => b.name)), m = name.match(/^(.*?)(?:\.(\d{3}))?((?:\.[LR])?)$/); let n = name, i = 1; while (used.has(n)) n = m[1] + '.' + String(i++).padStart(3, '0') + m[3]; return n; };
export const otherSide = n => n.replace(/([._-])([LRlr])$|(Left|Right|left|right)/, (x, a, b, c) => b ? a + { L: 'R', R: 'L', l: 'r', r: 'l' }[b] : { Left: 'Right', Right: 'Left', left: 'right', right: 'left' }[c]);
// Bone axes at rest: Y along the bone, Z leaning as far as it can to the front or up.
const frames = new WeakMap();
export function restOf(b) {
  let m = frames.get(b); if (m) return m; const y = norm(sub(b.tail, b.head)), up = Math.abs(y[2]) > .8 ? [0, -1, 0] : [0, 0, 1]; let x = norm(cross(y, up)); if (!len(x)) x = [1, 0, 0]; let z = cross(x, y); if (b.roll) { const c = Math.cos(b.roll), s = Math.sin(b.roll), x2 = add(mul(x, c), mul(z, -s)); z = add(mul(z, c), mul(x, s)); x = x2; }
  frames.set(b, m = [...x, 0, ...y, 0, ...z, 0, ...b.head, 1]); return m;
}
// Parents before children.
const orders = new WeakMap();
export function order(rig) { let l = orders.get(rig.bones); if (l) return l; const by = new Map(rig.bones.map(b => [b.id, b])), done = new Set(); l = []; const go = (b, seen) => { if (done.has(b.id) || seen.has(b.id)) return; seen.add(b.id); const p = by.get(b.parent); if (p) go(p, seen); done.add(b.id); l.push(b); }; for (const b of rig.bones) go(b, new Set()); orders.set(rig.bones, l); return l; }
export const kids = (rig, id) => rig.bones.filter(b => b.parent === id);
export function family(rig, ids) { const s = new Set(ids); for (const b of order(rig)) if (s.has(b.parent)) s.add(b.id); return s; }

const localOf = (b, p, by) => { const P = by.get(b.parent), r = restOf(b); return mm(P ? mm(inv(restOf(P)), r) : r, p ? trs(p.pos, p.quat, p.scl) : ID); };
// Where every bone stands: Map of id -> matrix in the rig's space.
const posed = new WeakMap();
export function pose(rig) {
  let c = posed.get(rig); if (c) return c; const by = new Map(rig.bones.map(b => [b.id, b])), M = new Map(), loc = new Map(), l = order(rig);
  for (const b of l) { const q = localOf(b, rig.pose?.[b.id], by), P = M.get(b.parent); loc.set(b.id, q); M.set(b.id, P ? mm(P, q) : q); }
  for (const b of l) if (b.ik && M.has(b.ik.to) && !(b.ik.off)) { const g = posOf(M.get(b.ik.to)); reach(rig, by, M, loc, b, g, b.ik.n || 2, b.ik.pole != null && M.has(b.ik.pole) ? posOf(M.get(b.ik.pole)) : null); }
  posed.set(rig, M); return M;
}
export const tip = (M, b) => at(M.get(b.id), [0, len(sub(b.tail, b.head)), 0]);
// Turns a chain of bones ending at b so that its tip touches goal. Changes M in place.
export function reach(rig, by, M, loc, b, goal, n, pole) {
  const chain = [b]; while (chain.length < n) { const p = by.get(chain[0].parent); if (!p) break; chain.unshift(p); }
  const P = [...chain.map(q => posOf(M.get(q.id))), tip(M, b)], L = chain.map((_, i) => len(sub(P[i + 1], P[i]))), root = P[0], total = L.reduce((a, x) => a + x, 0), Q = P.map(p => p.slice()); let d = len(sub(goal, root)); if (total < 1e-9) return;
  if (chain.length > 1) {
    const ax = norm(sub(goal, root)), way = norm(sub(P.at(-1), root)); let bend = [0, 0, 0]; for (let i = 1; i < P.length - 1; i++) { const v = sub(P[i], root), s = sub(v, mul(way, dot(v, way))); bend = add(bend, s); }
    if (len(bend) < total * 1e-4) { const r = restOf(chain[1]); bend = dirOf(M.get(chain[1].id), [0, 0, 1]); if (!len(bend)) bend = [r[8], r[9], r[10]]; } // a straight limb bends to its front
    if (pole) { bend = sub(pole, root); } else if (len(ax) && len(way)) bend = dirOf(trs([0, 0, 0], between(way, ax), [1, 1, 1]), bend); bend = norm(sub(bend, mul(ax, dot(bend, ax)))); if (!len(bend)) bend = norm(cross(ax, Math.abs(ax[0]) < .9 ? [1, 0, 0] : [0, 1, 0]));
    if (d >= total * .99999) { let s = 0; for (let i = 1; i < Q.length; i++) { s += L[i - 1]; Q[i] = add(root, mul(ax, s)); } }
    else if (chain.length === 2) { d = Math.max(d, Math.abs(L[0] - L[1]) + 1e-7, 1e-7); const a = (L[0] ** 2 - L[1] ** 2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L[0] ** 2 - a * a)); Q[1] = add(root, add(mul(ax, a), mul(bend, h))); Q[2] = add(root, mul(ax, d)); }
    else { // start from the present shape, laid towards the goal, then pull from both ends in turn
      const t = trs([0, 0, 0], between(way, ax), [1, 1, 1]); for (let i = 1; i < Q.length; i++) Q[i] = add(root, dirOf(t, sub(P[i], root))); for (let i = 1; i < Q.length - 1; i++) Q[i] = add(Q[i], mul(bend, total * .01));
      for (let k = 0; k < 40; k++) { if (len(sub(Q.at(-1), goal)) < total * 1e-6) break; Q[Q.length - 1] = goal.slice(); for (let i = Q.length - 2; i > 0; i--) Q[i] = add(Q[i + 1], mul(norm(sub(Q[i], Q[i + 1])), L[i])); for (let i = 1; i < Q.length; i++) Q[i] = add(Q[i - 1], mul(norm(sub(Q[i], Q[i - 1])), L[i - 1])); }
    }
  } else Q[1] = add(root, mul(norm(sub(goal, root)), L[0]));
  chain.forEach((q, i) => { // follow the parent, then turn the rest of the way
    let m = i ? mm(M.get(chain[i - 1].id), loc.get(q.id)) : M.get(q.id); const h = posOf(m), y = sub(at(m, [0, len(sub(q.tail, q.head)), 0]), h), k = turnAbout(between(y, sub(Q[i + 1], Q[i])), h); m = mm(k, m); const s = sub(Q[i], posOf(m)); m[12] += s[0]; m[13] += s[1]; m[14] += s[2]; M.set(q.id, m);
  });
  const inChain = new Set(chain.map(q => q.id)), dirty = new Set(inChain); for (const q of order(rig)) if (!inChain.has(q.id) && dirty.has(q.parent)) { dirty.add(q.id); M.set(q.id, mm(M.get(q.parent), loc.get(q.id))); }
}
// Writes matrices back as a pose for the bones in ids; the others keep theirs.
export function bake(rig, M, ids) { const by = new Map(rig.bones.map(b => [b.id, b])), out = { ...rig.pose }; for (const id of ids) { const b = by.get(id), P = by.get(b.parent), rest = P ? mm(M.get(P.id), mm(inv(restOf(P)), restOf(b))) : restOf(b), q = split(mm(inv(rest), M.get(id))); if (b.con && P) q.pos = [0, 0, 0]; out[id] = q; } return { ...rig, pose: out }; }
// Moves bones by a matrix function given in the rig's space, taking children along.
export function movePose(rig, ids, fn) { const M = new Map(pose(rig)), s = new Set(ids), all = family(rig, ids), by = new Map(rig.bones.map(b => [b.id, b])); for (const b of order(rig)) { if (!all.has(b.id)) continue; let m = M.get(b.id); if (by.has(b.parent) && all.has(b.parent)) m = mm(M.get(b.parent), mm(inv(pose(rig).get(b.parent)), m)); M.set(b.id, s.has(b.id) ? fn(b, m) : m); } return bake(rig, M, s); }
// Drags the tip of a bone to a point, turning up to n bones.
export function dragTip(rig, id, goal, n) { const M = new Map(pose(rig)), by = new Map(rig.bones.map(b => [b.id, b])), loc = new Map(), b = by.get(id); for (const q of rig.bones) { const P = M.get(q.parent); loc.set(q.id, P ? mm(inv(P), M.get(q.id)) : M.get(q.id)); } reach(rig, by, M, loc, b, goal, n); const ids = [b.id]; let q = b; while (ids.length < n && by.has(q.parent)) { q = by.get(q.parent); ids.push(q.id); } return bake(rig, M, ids); }
export const lineage = (rig, id) => { let n = 1, b = bone(rig, id); while (b && bone(rig, b.parent) && n < 64) { b = bone(rig, b.parent); n++; } return n; };
// The mirror image of a pose across X, by bone names ending in .L and .R.
export function flipPose(rig, src) { const by = new Map(rig.bones.map(b => [b.name, b.id])), out = {}; for (const b of rig.bones) { const p = src[b.id]; if (!p) continue; const to = by.get(otherSide(b.name)) ?? b.id; const t = bone(rig, to), F = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], strip = m => { const c = m.slice(); c[12] = c[13] = c[14] = 0; return c; }, a = strip(restOf(b)), z = strip(restOf(t)), g = mm(mm(inv(z), F), a); out[to] = (q => ({ pos: q.pos, quat: q.quat, scl: q.scl.map(Math.abs) }))(split(mm(mm(g, trs(p.pos, p.quat, p.scl)), inv(g)))); } return out; }

/* ---------- editing bones ---------- */
export const joint = (b, e) => e === 'h' ? b.head : b.tail;
// Moves joints; a connected child keeps its head on its parent's tail. sym also moves the other side.
export function moveJoints(rig, keys, fn, sym) {
  const to = new Map(), put = (id, e, p) => to.set(id + e, p), byName = new Map(rig.bones.map(b => [b.name, b])); const spread = (id, e, p) => { put(id, e, p); const b = bone(rig, id); if (e === 't') for (const k of kids(rig, id)) if (k.con) put(k.id, 'h', p); if (e === 'h' && b.con && b.parent != null) { put(b.parent, 't', p); for (const k of kids(rig, b.parent)) if (k.con) put(k.id, 'h', p); } };
  for (const k of keys) { const id = parseInt(k), e = k.at(-1), b = bone(rig, id); if (!b || to.has(k)) continue; const p = fn(joint(b, e)); spread(id, e, p); if (sym) { const o = byName.get(otherSide(b.name)); if (o && o !== b && !keys.has(o.id + e)) spread(o.id, e, [-p[0], p[1], p[2]]); } }
  return { ...rig, bones: rig.bones.map(b => { const h = to.get(b.id + 'h'), t = to.get(b.id + 't'); return h || t ? { ...b, head: h || b.head, tail: t || b.tail } : b; }) };
}
export function extrude(rig, keys, d, sym) { // new bones out of the picked joints
  const bones = rig.bones.slice(), set = new Set(), seen = new Set(); let id = nextId(rig), act = null; const byName = new Map(rig.bones.map(b => [b.name, b])), one = (b, e, v, want) => { const at_ = joint(b, e), k = at_.map(x => x.toFixed(6)).join(); if (seen.has(k)) return null; seen.add(k); const n = { id: id++, name: freeBone({ bones }, want || (/^(.*?)(\.\d{3})?([._-][LR])?$/.exec(b.name)).slice(1).filter((x, i) => i !== 1 && x).join('')), parent: e === 't' ? b.id : b.parent, con: e === 't', head: at_, tail: add(at_, v), roll: 0 }; bones.push(n); return n; };
  for (const k of [...keys].sort((a, b) => a.at(-1) < b.at(-1) ? 1 : -1)) { const b = bone(rig, parseInt(k)), e = k.at(-1); if (!b) continue; if (e === 'h' && b.con && b.parent != null) continue; const n = one(b, e, d); if (!n) continue; set.add(n.id + 't'); act = n.id; if (sym) { const o = byName.get(otherSide(b.name)); if (o && o !== b && !keys.has(o.id + e)) one(o, e, [-d[0], d[1], d[2]], otherSide(n.name)); } }
  return set.size ? { rig: { ...rig, bones }, set, act } : null;
}
export function removeBones(rig, ids) { const gone = new Set(ids), up = id => { while (gone.has(id)) id = bone(rig, id)?.parent ?? null; return id; }, bones = rig.bones.filter(b => !gone.has(b.id)).map(b => { const o = gone.has(b.parent) ? { ...b, parent: up(b.parent), con: false } : b; return o.ik && (gone.has(o.ik.to) || gone.has(o.ik.pole)) ? { ...o, ik: gone.has(o.ik.to) ? undefined : { ...o.ik, pole: undefined } } : o; }), p = { ...rig.pose }; for (const i of gone) delete p[i]; return { ...rig, bones, pose: p }; }
export function splitBones(rig, ids) { let r = rig, out = new Set(); for (const id of ids) { const b = bone(r, id); if (!b) continue; const mid = mul(add(b.head, b.tail), .5), n = { ...b, id: nextId(r), name: freeBone(r, b.name), parent: b.id, con: true, head: mid, ik: undefined }; r = { ...r, bones: [...r.bones.map(q => q.id === id ? { ...q, tail: mid } : q.parent === id ? { ...q, parent: n.id } : q), n] }; out.add(id).add(n.id); } return { rig: r, ids: out }; }
export function mirrorBones(rig, ids) { // .L becomes .R and the other way round
  let bones = rig.bones.slice(); const map = new Map(), made = new Set(), name = b => /[._-][LRlr]$|Left|Right|left|right/.test(b.name) ? b.name : b.name + (b.head[0] + b.tail[0] >= 0 ? '.L' : '.R'); bones = bones.map(b => ids.has(b.id) && Math.abs(b.head[0]) + Math.abs(b.tail[0]) > 1e-6 ? { ...b, name: name(b) } : b); let id = nextId(rig); const src = bones.filter(b => ids.has(b.id) && Math.abs(b.head[0]) + Math.abs(b.tail[0]) > 1e-6);
  for (const b of src) { const n = otherSide(b.name), o = bones.find(q => q.name === n); map.set(b.id, o ? o.id : id++); } const f = p => [-p[0], p[1], p[2]];
  for (const b of src) { const n = { ...b, id: map.get(b.id), name: otherSide(b.name), parent: map.get(b.parent) ?? b.parent, head: f(b.head), tail: f(b.tail), roll: -(b.roll || 0), ...(b.ik ? { ik: { ...b.ik, to: map.get(b.ik.to) ?? b.ik.to } } : {}) }, i = bones.findIndex(q => q.id === n.id); if (i < 0) bones.push(n); else bones[i] = n; made.add(n.id); } return { rig: { ...rig, bones }, ids: made };
}
export function addIK(rig, id, n = 2) { const b = bone(rig, id), t = nextId(rig), l = len(sub(b.tail, b.head)) * .5, c = { id: t, name: freeBone(rig, 'IK ' + b.name), parent: null, con: false, head: b.tail, tail: add(b.tail, [0, l, 0]), roll: 0, off: true }; return { rig: { ...rig, bones: [...rig.bones.map(q => q.id === id ? { ...q, ik: { to: t, n: Math.min(n, lineage(rig, id)) } } : q), c] }, id: t }; }

/* ---------- ready-made skeletons ---------- */
// x to the left hand, y backwards, z up, in units of the body's height, feet at 0.
const HUMAN = [['Hips', null, [0, 0, .53], [0, 0, .6]], ['Spine', 'Hips', [0, 0, .6], [0, -.005, .69], 1], ['Chest', 'Spine', [0, -.005, .69], [0, .005, .82], 1], ['Neck', 'Chest', [0, .005, .82], [0, -.005, .87], 1], ['Head', 'Neck', [0, -.005, .87], [0, -.005, 1], 1],
  ['Shoulder.L', 'Chest', [.02, 0, .8], [.1, .005, .81]], ['UpperArm.L', 'Shoulder.L', [.1, .005, .81], [.265, .012, .81], 1], ['LowerArm.L', 'UpperArm.L', [.265, .012, .81], [.415, 0, .81], 1], ['Hand.L', 'LowerArm.L', [.415, 0, .81], [.5, -.002, .81], 1],
  ['UpperLeg.L', 'Hips', [.055, 0, .52], [.055, -.008, .285]], ['LowerLeg.L', 'UpperLeg.L', [.055, -.008, .285], [.055, .012, .05], 1], ['Foot.L', 'LowerLeg.L', [.055, .012, .05], [.055, -.07, .015], 1], ['Toes.L', 'Foot.L', [.055, -.07, .015], [.055, -.11, .015], 1]];
const ANIMAL = [['Hips', null, [0, .32, .62], [0, .18, .64]], ['Spine', 'Hips', [0, .18, .64], [0, -.06, .64], 1], ['Chest', 'Spine', [0, -.06, .64], [0, -.28, .66], 1], ['Neck', 'Chest', [0, -.28, .66], [0, -.42, .84], 1], ['Head', 'Neck', [0, -.42, .84], [0, -.62, .84], 1], ['Tail1', 'Hips', [0, .34, .64], [0, .48, .6]], ['Tail2', 'Tail1', [0, .48, .6], [0, .62, .5], 1],
  ['FrontUpper.L', 'Chest', [.09, -.26, .58], [.09, -.23, .34]], ['FrontLower.L', 'FrontUpper.L', [.09, -.23, .34], [.09, -.26, .08], 1], ['FrontFoot.L', 'FrontLower.L', [.09, -.26, .08], [.09, -.33, .01], 1], ['BackUpper.L', 'Hips', [.09, .3, .56], [.09, .25, .34]], ['BackLower.L', 'BackUpper.L', [.09, .25, .34], [.09, .34, .08], 1], ['BackFoot.L', 'BackLower.L', [.09, .34, .08], [.09, .27, .01], 1]];
export function template(kind, size = 2, base = [0, 0, 0]) {
  const put = p => add(base, mul(p, size)); if (kind === 'one') return { bones: [{ id: 1, name: 'Bone', parent: null, con: false, head: base, tail: put([0, 0, .5]), roll: 0 }], pose: {} };
  if (kind === 'chain') return { bones: Array.from({ length: 4 }, (_, i) => ({ id: i + 1, name: 'Chain' + (i + 1), parent: i || null, con: i > 0, head: put([0, 0, i / 4]), tail: put([0, 0, (i + 1) / 4]), roll: 0 })), pose: {} };
  const src = kind === 'human' ? HUMAN : ANIMAL, bones = [], ids = new Map(); for (const [n, p, h, t, con] of src) { ids.set(n, bones.length + 1); bones.push({ id: bones.length + 1, name: n, parent: ids.get(p) ?? null, con: !!con, head: put(h), tail: put(t), roll: 0 }); } const flip = q => [2 * base[0] - q[0], q[1], q[2]]; for (const [n, p, h, t, con] of src) if (/\.L$/.test(n)) { const m = n.replace('.L', '.R'); ids.set(m, bones.length + 1); bones.push({ id: bones.length + 1, name: m, parent: ids.get(p.replace('.L', '.R')), con: !!con, head: flip(put(h)), tail: flip(put(t)), roll: 0 }); } return { bones, pose: {} };
}

/* ---------- weights ---------- */
// Up to four bones for each vertex: I holds bone ids (0 for none), W their shares.
export const blankSkin = n => ({ I: new Uint16Array(n * 4), W: new Float32Array(n * 4) });
function nearestOn(p, a, b) { const d = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1))); return add(a, mul(d, t)); }
// Heat spreads over the surface from the nearest bone each vertex can see (after Baran and Popović).
export function autoWeights(m, bones, toRig = ID) {
  const n = m.v.length, B = bones.filter(b => !b.off), out = blankSkin(n); if (!B.length || !n) return out; const V = m.v.map(p => at(toRig, p)), same = toRig === ID, near = new Int32Array(n), H = new Float64Array(n), k = B.length, big = n * k > 6e6, blocks = big || !m.f.length ? null : blocksOf(same ? m : { v: V, f: m.f, e: m.e });
  const nv = new Float64Array(n * 3); const mv = { v: V, f: m.f }; for (const f of m.f) { const q = faceNormal(mv, f); for (const i of f) { nv[i * 3] += q[0]; nv[i * 3 + 1] += q[1]; nv[i * 3 + 2] += q[2]; } }
  const ties = new Array(n); for (let i = 0; i < n; i++) { const p = V[i], l = B.map((b, j) => { const q = nearestOn(p, b.head, b.tail); return [len(sub(p, q)), j, q]; }).sort((x, y) => x[0] - y[0]); let hit = null; if (blocks) for (const c of l.slice(0, 6)) { const d = sub(c[2], p), D = c[0]; if (D < 1e-9) { hit = c; break; } const u = mul(d, 1 / D); if (dot(u, [nv[i * 3], nv[i * 3 + 1], nv[i * 3 + 2]]) > 0 && !m.open) { continue; } const s = Math.max(D * 1e-3, 1e-6); if (!blocks.ray(add(p, mul(u, s)), u, D - s * 2, true)) { hit = c; break; } } hit ||= l[0]; near[i] = hit[1]; const eq = l.filter(c => c[0] <= hit[0] * 1.0001 + 1e-9 && (c === hit || Math.abs(c[0] - hit[0]) < 1e-6 * (1 + hit[0]))).map(c => c[1]); ties[i] = eq.length > 1 ? eq : null; H[i] = 1 / Math.max(hit[0] ** 2, 1e-8); }
  const { A, B: E, n: ne } = edgeMap(m).pairs, wt = new Float64Array(ne), D = new Float64Array(n), area = new Float64Array(n), em = edgeMap(m); // cotangents, kept positive
  { const cot = new Map(), put = (a, b, c) => { const u = sub(V[a], V[c]), v = sub(V[b], V[c]), t = dot(u, v) / (len(cross(u, v)) || 1e-12), key = a < b ? a * n + b : b * n + a; cot.set(key, (cot.get(key) || 0) + t / 2); }; for (const f of m.f) for (let j = 1; j + 1 < f.length; j++) { const [a, b, c] = [f[0], f[j], f[j + 1]]; put(a, b, c); put(b, c, a); put(c, a, b); const s = len(cross(sub(V[b], V[a]), sub(V[c], V[a]))) / 6; area[a] += s; area[b] += s; area[c] += s; } for (let e = 0; e < ne; e++) { const a = A[e], b = E[e], key = a < b ? a * n + b : b * n + a; wt[e] = Math.max(.05, Math.min(10, cot.get(key) ?? .5)); D[a] += wt[e]; D[b] += wt[e]; } }
  const diag = new Float64Array(n); for (let i = 0; i < n; i++) { H[i] *= Math.max(area[i], 1e-12); diag[i] = D[i] + H[i] || 1; } const best = Array.from({ length: n }, () => []); // four best per vertex
  const x = new Float64Array(n), r = new Float64Array(n), z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n), mulA = (s, o) => { for (let i = 0; i < n; i++) o[i] = diag[i] * s[i]; for (let e = 0; e < ne; e++) { const a = A[e], b = E[e], w = wt[e]; o[a] -= w * s[b]; o[b] -= w * s[a]; } };
  for (let b = 0; b < k; b++) { let any = false; for (let i = 0; i < n; i++) { const s = ties[i] ? ties[i].includes(b) ? 1 / ties[i].length : 0 : near[i] === b ? 1 : 0; x[i] = s; if (s) any = true; } if (!any) continue; const rhs = x.slice(); for (let i = 0; i < n; i++) rhs[i] *= H[i]; mulA(x, q); let rz = 0, r0 = 0; for (let i = 0; i < n; i++) { r[i] = rhs[i] - q[i]; z[i] = r[i] / diag[i]; p[i] = z[i]; rz += r[i] * z[i]; } r0 = rz; for (let it = 0; it < 120 && rz > r0 * 1e-9 && rz > 1e-20; it++) { mulA(p, q); let pq = 0; for (let i = 0; i < n; i++) pq += p[i] * q[i]; const al = rz / (pq || 1); let z2 = 0; for (let i = 0; i < n; i++) { x[i] += al * p[i]; r[i] -= al * q[i]; z[i] = r[i] / diag[i]; z2 += r[i] * z[i]; } const be = z2 / rz; rz = z2; for (let i = 0; i < n; i++) p[i] = z[i] + be * p[i]; } for (let i = 0; i < n; i++) if (x[i] > .01) { const l = best[i]; l.push([x[i], B[b].id]); if (l.length > 4) { l.sort((c, d) => d[0] - c[0]); l.length = 4; } } }
  for (let i = 0; i < n; i++) { const l = best[i].length ? best[i] : [[1, B[near[i]].id]], s = l.reduce((a, c) => a + c[0], 0); l.sort((c, d) => d[0] - c[0]).forEach((c, j) => { out.I[i * 4 + j] = c[1]; out.W[i * 4 + j] = c[0] / s; }); } return out;
}
// Weights for a changed mesh: unchanged points keep theirs, new ones blend their old neighbours.
export function transfer(from, sk, to) {
  const n = to.length, o = blankSkin(n), N = from.length; if (!N) return o; let lo = [1e99, 1e99, 1e99], hi = [-1e99, -1e99, -1e99]; for (const p of from) for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } const cell = Math.max(...hi.map((h, k) => h - lo[k]), 1e-9) / Math.max(1, Math.min(64, Math.cbrt(N) * 1.5)), g = new Map(), key = (x, y, z) => (x * 1009 + y) * 1009 + z, c = p => p.map((v, k) => Math.floor((v - lo[k]) / cell)); from.forEach((p, i) => { const q = key(...c(p)), l = g.get(q); if (l) l.push(i); else g.set(q, [i]); }); const same = N === n;
  for (let i = 0; i < n; i++) { const p = to[i]; if (same && from[i] === p) { for (let j = 0; j < 4; j++) { o.I[i * 4 + j] = sk.I[i * 4 + j]; o.W[i * 4 + j] = sk.W[i * 4 + j]; } continue; } const [x, y, z] = c(p); let l = []; for (let r = 0; r < 70; r++) { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let d = -r; d <= r; d++) { if (Math.max(Math.abs(a), Math.abs(b), Math.abs(d)) !== r) continue; const q = g.get(key(x + a, y + b, z + d)); if (q) for (const j of q) l.push([len(sub(from[j], p)), j]); } if (l.length && Math.min(...l.map(q => q[0])) <= r * cell) break; if (r > 8 && l.length) break; } l.sort((a, b) => a[0] - b[0]); if (l[0][0] < cell * 1e-4) l.length = 1; else l.length = Math.min(l.length, 3); const s = new Map(); for (const [d, j] of l) { const w = 1 / (d * d + 1e-12); for (let q = 0; q < 4; q++) if (sk.W[j * 4 + q]) s.set(sk.I[j * 4 + q], (s.get(sk.I[j * 4 + q]) || 0) + w * sk.W[j * 4 + q]); } const e = [...s].sort((a, b) => b[1] - a[1]).slice(0, 4), t = e.reduce((a, q) => a + q[1], 0) || 1; e.forEach(([b, w], q) => { o.I[i * 4 + q] = b; o.W[i * 4 + q] = w / t; }); }
  return o;
}
export const weightOf = (sk, i, b) => { for (let j = i * 4; j < i * 4 + 4; j++) if (sk.I[j] === b && sk.W[j]) return sk.W[j]; return 0; };
// Gives bone b the share w at vertex i; the other bones there share what is left.
export function setWeight(sk, i, b, w, other) {
  const { I, W } = sk, k = i * 4; let at_ = -1, low = k, rest = 0; for (let j = k; j < k + 4; j++) { if (W[j] && I[j] === b) at_ = j; else rest += W[j]; } if (at_ < 0) { if (w <= 0) return; for (let j = k; j < k + 4; j++) if (W[j] < W[low]) low = j; rest -= W[low]; at_ = low; I[at_] = b; } if (rest < 1e-6) { W[at_] = 1; if (w < 1 && other && other !== b) { const j = at_ === k ? k + 1 : k; W[at_] = w; I[j] = other; W[j] = 1 - w; for (let q = k; q < k + 4; q++) if (q !== at_ && q !== j) W[q] = 0; return; } for (let j = k; j < k + 4; j++) if (j !== at_) W[j] = 0; return; } W[at_] = w; const s = (1 - w) / rest; for (let j = k; j < k + 4; j++) if (j !== at_) W[j] *= s;
}

/* ---------- bending the mesh ---------- */
// toRig takes the mesh into the rig's space. Returns null when nothing moves.
export function deform(m, sk, rig, toRig) {
  const M = pose(rig), max = rig.bones.reduce((a, b) => Math.max(a, b.id), 0), D = new Array(max + 1), back = inv(toRig); let any = false;
  for (const b of rig.bones) { const d = mm(M.get(b.id), inv(restOf(b))); if (d.some((x, i) => Math.abs(x - ID[i]) > 1e-9)) any = true; D[b.id] = mm(back, mm(d, toRig)); } if (!any) return null;
  const { I, W } = sk, v = new Array(m.v.length); for (let i = 0; i < v.length; i++) { const p = m.v[i], a = p[0], b = p[1], c = p[2]; let x = 0, y = 0, z = 0, s = 0; for (let j = i * 4; j < i * 4 + 4; j++) { const w = W[j], d = w && D[I[j]]; if (!d) continue; s += w; x += w * (d[0] * a + d[4] * b + d[8] * c + d[12]); y += w * (d[1] * a + d[5] * b + d[9] * c + d[13]); z += w * (d[2] * a + d[6] * b + d[10] * c + d[14]); } if (s < .999) { const r = 1 - s; x += a * r; y += b * r; z += c * r; } v[i] = [x, y, z]; } return { v, f: m.f, e: m.e };
}
export const deltaOf = (rig, id) => { const b = bone(rig, id), M = b && pose(rig).get(id); return M || null; };
// The roll that turns a bone's Z axis as near as it goes to z.
export const rollTo = (head, tail, z) => { const m = restOf({ head, tail, roll: 0 }); return Math.atan2(dot(z, [m[0], m[1], m[2]]), dot(z, [m[8], m[9], m[10]])); };
// Bakes a matrix into the bones, as Apply transform does for a mesh.
export function transformRig(rig, m) { const s = Math.cbrt(Math.abs(dot(cross([m[0], m[1], m[2]], [m[4], m[5], m[6]]), [m[8], m[9], m[10]]))) || 1, bones = rig.bones.map(b => { const head = at(m, b.head), tail = at(m, b.tail), r = restOf(b); return { ...b, head, tail, roll: rollTo(head, tail, norm(dirOf(m, [r[8], r[9], r[10]]))) }; }), pose = {}; for (const k in rig.pose) pose[k] = { ...rig.pose[k], pos: mul(rig.pose[k].pos, s) }; return { ...rig, bones, pose }; }
