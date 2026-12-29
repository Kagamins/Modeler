// File import and export. Every reader returns
//   { up: 'y'|'z', scale, tri, parts: [{ name, origin, mesh, color }], note }
// with mesh vertices in the file's own world space. finish() then applies the
// choices from the import sheet and hands back Z-up meshes.
import * as K from './mesh.js';
import { carry, spread } from './vmap.js';

/* ---------- 4x4 matrices, column-major ---------- */
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mm = (a, b) => { const o = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o.push(a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]); return o; };
const mp = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const mt = ([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const ms = ([x, y, z]) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
const mq = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
const axisQ = (a, t) => { const l = Math.hypot(...a) || 1, s = Math.sin(t / 2) / l; return [a[0] * s, a[1] * s, a[2] * s, Math.cos(t / 2)]; };
// Euler angles in radians; order 'XYZ' turns about X first.
const me = (r, order = 'XYZ') => [...order].reduce((m, k) => { const i = 'XYZ'.indexOf(k), a = [0, 0, 0]; a[i] = 1; return mm(mq(axisQ(a, r[i])), m); }, ID);
const det3 = m => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
const bake = (m, mesh) => ({ v: mesh.v.map(p => mp(m, p)), f: det3(m) < 0 ? mesh.f.map(K.flipped) : mesh.f, e: mesh.e || [] });
// Colours per point, 0 to 255: one colour for the whole object, or a list to paint on.
const tones = (l, n) => { if (!l.length) return {}; const C = new Uint8Array(n * 4).fill(255); let same = true; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { C[i * 4 + k] = Math.round(Math.min(255, Math.max(0, l[i]?.[k] ?? 255))); if (C[i * 4 + k] !== C[k]) same = false; } return same ? { color: '#' + [0, 1, 2].map(k => C[k].toString(16).padStart(2, '0')).join('') } : { vc: C }; };
const srgb = x => 255 * (x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055);
const tr = m => [m[12], m[13], m[14]];

const hex = c => '#' + c.slice(0, 3).map(x => Math.round(255 * Math.min(1, Math.max(0, x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055))).toString(16).padStart(2, '0')).join('');
const clean = l => { const o = l.filter((x, i) => x !== l[(i + 1) % l.length]); return o.length > 2 && new Set(o).size === o.length ? (o.length === l.length ? K.like(o, l) : o) : null; };
const bad = msg => { throw Object.assign(new Error(msg), { friendly: true }); };
async function inflate(bytes, kind) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(kind))).arrayBuffer()); }
const text = b => new TextDecoder().decode(b);

// A picture that belongs to a model: same file name, whatever folder the model names.
const near = (side, path) => { const w = decodeURI(path.replace(/%(?![0-9a-f]{2})/gi, '%25')).split(/[\\/]/).pop().toLowerCase(); return side.find(([n]) => n.toLowerCase() === w)?.[1]; };

/* ---------- OBJ ---------- */
function readOBJ(b, name, side) {
  const s = text(b), cols = {}, pics = {}; let cur = null;
  for (const [n, d] of side) if (/\.mtl$/i.test(n)) for (const l of text(d).split(/\r?\n/)) { const t = l.trim().split(/\s+/); if (t[0] === 'newmtl') cur = t[1]; else if (t[0] === 'Kd' && cur) cols[cur] = hex([+t[1], +t[2], +t[3]]); else if (t[0] === 'map_Kd' && cur) pics[cur] = near(side, l.trim().slice(7)); }
  return { up: 'y', parts: K.parseOBJ(s).map(o => { const t = pics[o.mtl] ? {} : tones(o.tone || [], o.mesh.v.length); return { ...o, vc: t.vc, color: t.color || cols[o.mtl], pic: pics[o.mtl] }; }) };
}

/* ---------- STL ---------- */
function readSTL(b, name) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length >= 84 ? d.getUint32(80, true) : -1, parts = [];
  if (84 + n * 50 === b.length) {
    const v = [], f = []; for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { const o = 96 + i * 50 + k * 12; v.push([d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true)]); } f.push([i * 3, i * 3 + 1, i * 3 + 2]); }
    parts.push({ name, mesh: { v, f, e: [] } });
  } else {
    let cur = null; for (const l of text(b).split('\n')) { const t = l.trim().split(/\s+/); if (t[0] === 'solid') { cur = { name: t.slice(1).join(' ') || name, mesh: { v: [], f: [], e: [] } }; parts.push(cur); } else if (t[0] === 'vertex' && cur) { const v = cur.mesh.v; v.push([+t[1], +t[2], +t[3]]); if (v.length % 3 === 0) cur.mesh.f.push([v.length - 3, v.length - 2, v.length - 1]); } }
  }
  return { up: 'z', tri: true, parts };
}

/* ---------- PLY ---------- */
function readPLY(b, name) {
  let end = -1; for (let i = 0; i < b.length - 10; i++) if (b[i] === 101 && text(b.subarray(i, i + 10)) === 'end_header') { end = i + 10; break; }
  if (end < 0) bad('This PLY file has no header'); while (b[end++] !== 10); const els = []; let fmt = 'ascii';
  for (const l of text(b.subarray(0, end)).split(/\r?\n/)) { const t = l.trim().split(/\s+/); if (t[0] === 'format') fmt = t[1]; else if (t[0] === 'element') els.push({ n: t[1], c: +t[2], p: [] }); else if (t[0] === 'property') els.at(-1).p.push(t[1] === 'list' ? { list: t[2], t: t[3], n: t[4] } : { t: t[1], n: t[2] }); }
  const TY = { char: ['Int8', 1], uchar: ['Uint8', 1], short: ['Int16', 2], ushort: ['Uint16', 2], int: ['Int32', 4], uint: ['Uint32', 4], float: ['Float32', 4], double: ['Float64', 8] };
  for (const [a, c] of Object.entries({ int8: 'char', uint8: 'uchar', int16: 'short', uint16: 'ushort', int32: 'int', uint32: 'uint', float32: 'float', float64: 'double' })) TY[a] = TY[c];
  let get; if (fmt === 'ascii') { const tok = text(b.subarray(end)).split(/\s+/).filter(Boolean); let i = 0; get = () => +tok[i++]; } else { const d = new DataView(b.buffer, b.byteOffset), le = fmt.includes('little'); let o = end; get = t => { const [k, n] = TY[t], x = d['get' + k](o, le); o += n; return x; }; }
  const v = [], f = [], e = [], uv = [], ink = [];
  for (const el of els) for (let i = 0; i < el.c; i++) { const r = {}; for (const p of el.p) { if (p.list) { const n = get(p.list), l = []; for (let k = 0; k < n; k++) l.push(get(p.t)); r[p.n] = l; } else r[p.n] = get(p.t); } if (el.n === 'vertex') { v.push([r.x, r.y, r.z]); if (r.red !== undefined && r.blue !== undefined) { const s = /float|double/.test(el.p.find(p => p.n === 'red').t) ? 255 : 1; ink.push([r.red * s, r.green * s, r.blue * s]); } const a = r.s ?? r.u ?? r.texture_u, z = r.t ?? r.v ?? r.texture_v; if (a !== undefined && z !== undefined) uv[v.length - 1] = [a, z]; } else if (el.n === 'face') { const l = r.vertex_indices || r.vertex_index || []; if (uv.length) l.uv = l.flatMap(i => uv[i] || [0, 0]); const q = clean(l); if (q) f.push(q); } else if (el.n === 'edge') e.push([r.vertex1, r.vertex2]); }
  return { up: 'z', parts: [{ name, mesh: { v, f, e }, ...tones(ink, v.length) }] };
}

/* ---------- glTF ---------- */
function readGLTF(b, name, side) {
  let json, bin = null; const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (d.getUint32(0, true) === 0x46546C67) { let o = 12; while (o < b.length) { const n = d.getUint32(o, true), t = d.getUint32(o + 4, true), c = b.subarray(o + 8, o + 8 + n); if (t === 0x4E4F534A) json = JSON.parse(text(c)); else if (t === 0x004E4942) bin = c; o += 8 + n; } } else json = JSON.parse(text(b));
  const need = (json.extensionsRequired || []).filter(x => /draco|meshopt/i.test(x)); if (need.length) bad('This glTF uses compressed geometry (' + need.map(x => x.replace(/^\w+?_/, '')).join(', ') + '). Export it without mesh compression');
  const bufs = (json.buffers || []).map(q => { if (!q.uri) return bin; if (q.uri.startsWith('data:')) return Uint8Array.from(atob(q.uri.split(',')[1]), c => c.charCodeAt(0)); const w = decodeURIComponent(q.uri).split('/').pop(), hit = side.find(([n]) => n === w); if (!hit) bad('Pick ' + w + ' together with the .gltf file'); return hit[1]; });
  const C = { 5120: ['Int8', 1, 127], 5121: ['Uint8', 1, 255], 5122: ['Int16', 2, 32767], 5123: ['Uint16', 2, 65535], 5125: ['Uint32', 4, 1], 5126: ['Float32', 4, 1] }, W = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = i => { const a = json.accessors[i], w = W[a.type], [k, sz, mx] = C[a.componentType], out = []; if (a.bufferView === undefined) { for (let x = 0; x < a.count; x++) out.push(w === 1 ? 0 : new Array(w).fill(0)); return out; } const bv = json.bufferViews[a.bufferView], bb = bufs[bv.buffer], dv = new DataView(bb.buffer, bb.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0)), st = bv.byteStride || w * sz; for (let x = 0; x < a.count; x++) { const r = []; for (let y = 0; y < w; y++) { const q = dv['get' + k](x * st + y * sz, true); r.push(a.normalized ? q / mx : q); } out.push(w === 1 ? r[0] : r); } return out; };
  const picOf = p => { const t = json.materials?.[p.material]?.pbrMetallicRoughness?.baseColorTexture; if (!t) return null; const q = json.textures?.[t.index], im = json.images?.[q?.source ?? q?.extensions?.EXT_texture_webp?.source]; if (!im) return null; const got = pics.get(im); if (got) return got; let d = null; if (im.bufferView !== undefined) { const v = json.bufferViews[im.bufferView]; d = bufs[v.buffer].subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); } else if (im.uri?.startsWith('data:')) d = Uint8Array.from(atob(im.uri.split(',')[1]), c => c.charCodeAt(0)); else if (im.uri) d = near(side, im.uri); if (d) pics.set(im, d); return d || null; }, pics = new Map();
  const parts = [], seen = new Set(), visit = (i, M) => {
    if (seen.has(i)) return; seen.add(i); const n = json.nodes[i], L = n.matrix || mm(mm(mt(n.translation || [0, 0, 0]), mq(n.rotation || [0, 0, 0, 1])), ms(n.scale || [1, 1, 1])), X = mm(M, L);
    if (n.mesh !== undefined) {
      const src = json.meshes[n.mesh], sets = new Map(); for (const p of src.primitives) { const k = picOf(p); (sets.get(k) || sets.set(k, []).get(k)).push(p); }
      for (const [pic, prims] of sets) { const m = { v: [], f: [], e: [] }; let color, mat, ink = []; // one object per picture
      for (const p of prims) {
        const mode = p.mode ?? 4; if (p.attributes.POSITION === undefined || mode < 4) continue; const base = m.v.length, P = acc(p.attributes.POSITION); for (const q of P) m.v.push(q); if (p.attributes.COLOR_0 !== undefined) { const by = json.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1]; acc(p.attributes.COLOR_0).forEach((c, i) => { ink[base + i] = [0, 1, 2].map(k => srgb(c[k] * by[k])); }); } const ix = p.indices === undefined ? P.map((_, k) => k) : acc(p.indices);
        const uv = p.attributes.TEXCOORD_0 === undefined ? null : acc(p.attributes.TEXCOORD_0), put = (a, c, e) => { if (a !== c && c !== e && a !== e) { const f = [a + base, c + base, e + base]; if (uv) f.uv = [a, c, e].flatMap(i => [uv[i][0], 1 - uv[i][1]]); m.f.push(f); } };
        if (mode === 4) for (let k = 0; k + 2 < ix.length; k += 3) put(ix[k], ix[k + 1], ix[k + 2]); else for (let k = 0; k + 2 < ix.length; k++) mode === 6 ? put(ix[0], ix[k + 1], ix[k + 2]) : k % 2 ? put(ix[k + 1], ix[k], ix[k + 2]) : put(ix[k], ix[k + 1], ix[k + 2]);
        const bc = json.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor; if (bc && !color) color = hex(bc);
        const jm = json.materials?.[p.material]; if (jm && !mat) { const q = jm.pbrMetallicRoughness || {}, x = jm.extensions || {}, g = jm.emissiveFactor || [0, 0, 0]; mat = { rough: q.roughnessFactor ?? 1, metal: q.metallicRoughnessTexture ? 0 : q.metallicFactor ?? 1, glow: Math.max(...g) > .01 ? x.KHR_materials_emissive_strength?.emissiveStrength ?? 1 : 0, glass: x.KHR_materials_transmission?.transmissionFactor ?? 0, coat: x.KHR_materials_clearcoat?.clearcoatFactor ?? 0 }; }
      }
      if (m.v.length) parts.push({ name: n.name || src.name || name, origin: tr(X), mesh: bake(X, m), color, mat, pic, ...(ink.length ? tones(ink, m.v.length) : {}) }); }
    }
    for (const c of n.children || []) visit(c, X);
  };
  const child = new Set((json.nodes || []).flatMap(n => n.children || [])); for (const i of json.scenes?.[json.scene || 0]?.nodes || (json.nodes || []).map((_, i) => i).filter(i => !child.has(i))) visit(i, ID);
  return { up: 'y', tri: true, quads: true, parts };
}

/* ---------- FBX (binary) ---------- */
async function readFBX(b, name, side) {
  if (!text(b.subarray(0, 18)).startsWith('Kaydara FBX Binary')) bad('This is a text FBX. Save it as binary FBX and try again');
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), ver = d.getUint32(23, true), big = ver >= 7500; let o = 27;
  const u = () => { const x = big ? Number(d.getBigUint64(o, true)) : d.getUint32(o, true); o += big ? 8 : 4; return x; };
  const node = () => {
    const end = u(), np = u(); u(); const nl = b[o++], nm = text(b.subarray(o, o += nl)); if (!end) return null; const p = [], kids = [];
    for (let i = 0; i < np; i++) {
      const t = String.fromCharCode(b[o++]);
      if (t === 'S' || t === 'R') { const n = d.getUint32(o, true); o += 4; p.push(t === 'S' ? text(b.subarray(o, o + n)) : b.subarray(o, o + n)); o += n; }
      else if ('fdlib'.includes(t)) { const n = d.getUint32(o, true), enc = d.getUint32(o + 4, true), cl = d.getUint32(o + 8, true); o += 12; p.push({ t, n, enc, raw: b.subarray(o, o + cl) }); o += cl; }
      else { const [k, s] = { Y: ['Int16', 2], C: ['Uint8', 1], I: ['Int32', 4], F: ['Float32', 4], D: ['Float64', 8], L: ['BigInt64', 8] }[t] || bad('This FBX has data Modler cannot read'); const x = d['get' + k](o, true); p.push(t === 'L' ? String(x) : x); o += s; }
    }
    while (o < end) { const k = node(); if (!k) break; kids.push(k); } o = end; return { n: nm, p, kids };
  };
  const top = []; while (o < b.length - 13) { const n = node(); if (!n) break; top.push(n); }
  const kid = (n, k) => n?.kids.find(x => x.n === k), root = k => top.find(x => x.n === k), props = n => { const r = {}; for (const p of kid(n, 'Properties70')?.kids || []) r[p.p[0]] = p.p.slice(4); return r; };
  const arr = async a => { const raw = a.enc ? await inflate(a.raw, 'deflate') : a.raw, v = new DataView(raw.buffer, raw.byteOffset), out = new Array(a.n), [k, s] = { f: ['Float32', 4], d: ['Float64', 8], i: ['Int32', 4], l: ['BigInt64', 8], b: ['Uint8', 1] }[a.t]; for (let i = 0; i < a.n; i++) out[i] = Number(v['get' + k](i * s, true)); return out; };
  const gs = props(root('GlobalSettings')), up = gs.UpAxis?.[0] === 2 ? 'z' : 'y', geo = new Map(), model = new Map(), mat = new Map(), tex = new Map(), vid = new Map(), skin = new Map();
  for (const n of root('Objects')?.kids || []) { if (n.n === 'Geometry' && n.p[2] === 'Mesh') geo.set(n.p[0], n); else if (n.n === 'Model') model.set(n.p[0], { n, up: null, geo: [], pr: props(n) }); else if (n.n === 'Material') mat.set(n.p[0], props(n).DiffuseColor || [.8, .8, .8]); else if (n.n === 'Texture') tex.set(n.p[0], near(side, kid(n, 'RelativeFilename')?.p[0] || kid(n, 'FileName')?.p[0] || '')); else if (n.n === 'Video') { const c = kid(n, 'Content')?.p[0]; vid.set(n.p[0], c?.length ? c : near(side, kid(n, 'RelativeFilename')?.p[0] || kid(n, 'Filename')?.p[0] || '')); } }
  const wires = (root('Connections')?.kids || []).map(c => c.p); for (const [, a, z] of wires) if (vid.get(a) && tex.has(z)) tex.set(z, tex.get(z) || vid.get(a)); for (const [, a, z, k] of wires) if (tex.get(a) && mat.has(z) && /diffuse|basecolor|base_color/i.test(k || '')) skin.set(z, tex.get(a));
  for (const c of root('Connections')?.kids || []) { const [, a, z] = c.p, m = model.get(z); if (!m) continue; if (geo.has(a)) m.geo.push(a); else if (model.has(a)) model.get(a).up = z; else if (mat.get(a)) { m.color ??= hex(mat.get(a)); m.pic ??= skin.get(a); } }
  const R = Math.PI / 180, ORD = ['XYZ', 'XZY', 'YZX', 'YXZ', 'ZXY', 'ZYX'], inv = m => { const t = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1]; return t; }, neg = v => v.map(x => -x);
  const local = p => { const g = (k, z = [0, 0, 0]) => p[k] || z, e = k => me(g(k).map(x => x * R)), rp = g('RotationPivot'), sp = g('ScalingPivot'); return [mt(g('Lcl Translation')), mt(g('RotationOffset')), mt(rp), e('PreRotation'), me(g('Lcl Rotation').map(x => x * R), ORD[p.RotationOrder?.[0] || 0]), inv(e('PostRotation')), mt(neg(rp)), mt(g('ScalingOffset')), mt(sp), ms(g('Lcl Scaling', [1, 1, 1])), mt(neg(sp))].reduce(mm); };
  const world = (m, depth = 0) => { const L = local(m.pr); return m.up && depth < 100 ? mm(world(model.get(m.up), depth + 1), L) : L; };
  const parts = [];
  for (const m of model.values()) for (const g of m.geo) {
    const n = geo.get(g), va = kid(n, 'Vertices')?.p[0], ia = kid(n, 'PolygonVertexIndex')?.p[0]; if (!va || !ia) continue; const V = await arr(va), P = await arr(ia), v = [], f = []; for (let i = 0; i < V.length; i += 3) v.push([V[i], V[i + 1], V[i + 2]]);
    const ul = kid(n, 'LayerElementUV'), ua = kid(ul, 'UV')?.p[0], ux = kid(ul, 'UVIndex')?.p[0], per = kid(ul, 'MappingInformationType')?.p[0], UV = ua && /^ByPolygonVertex$/.test(per) ? await arr(ua) : null, UX = UV && ux ? await arr(ux) : null; let k0 = 0;
    let q = []; for (const i of P) { k0++; if (i < 0) { q.push(~i); if (UV) { const u = []; for (let k = k0 - q.length; k < k0; k++) { const j = (UX ? UX[k] : k) * 2; u.push(UV[j] ?? 0, UV[j + 1] ?? 0); } q.uv = u; } const c = clean(q); if (c) f.push(c); q = []; } else q.push(i); }
    const W = world(m), p = m.pr, G = mm(mm(mt(p.GeometricTranslation || [0, 0, 0]), me((p.GeometricRotation || [0, 0, 0]).map(x => x * R))), ms(p.GeometricScaling || [1, 1, 1])); parts.push({ name: m.n.p[1].split('\0')[0] || name, origin: tr(W), mesh: bake(mm(W, G), { v, f }), color: m.color, pic: m.pic });
  }
  return { up, scale: (gs.UnitScaleFactor?.[0] || 1) / 100, parts };
}

/* ---------- zip, 3MF ---------- */
async function unzip(b) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), out = []; let e = b.length - 22; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) bad('This archive is damaged');
  let o = d.getUint32(e + 16, true); for (let i = d.getUint16(e + 10, true); i > 0; i--) { const m = d.getUint16(o + 10, true), cs = d.getUint32(o + 20, true), nl = d.getUint16(o + 28, true), h = d.getUint32(o + 42, true), nm = text(b.subarray(o + 46, o + 46 + nl)), s = h + 30 + d.getUint16(h + 26, true) + d.getUint16(h + 28, true); out.push([nm, m, b.subarray(s, s + cs)]); o += 46 + nl + d.getUint16(o + 30, true) + d.getUint16(o + 32, true); }
  return { names: out.map(x => x[0]), async get(n) { const x = out.find(q => q[0] === n); return x && (x[1] ? inflate(x[2], 'deflate-raw') : x[2]); } };
}
const all = (n, t) => [...n.getElementsByTagNameNS('*', t)], kidsOf = (n, t) => [...n.children].filter(c => c.localName === t), nums = s => (s || '').trim().split(/\s+/).filter(Boolean).map(Number);
const xml = b => { const d = new DOMParser().parseFromString(text(b), 'text/xml'); if (d.getElementsByTagName('parsererror').length) bad('This file is not valid XML'); return d; };
async function read3MF(b, name) {
  const z = await unzip(b), docs = {}; for (const n of z.names) if (/\.model$/i.test(n)) docs['/' + n] = xml(await z.get(n)); const main = Object.keys(docs).find(n => /3dmodel\.model$/i.test(n)) || Object.keys(docs)[0]; if (!main) bad('No model found in this 3MF');
  const M = s => { const a = nums(s); return a.length === 12 ? [a[0], a[1], a[2], 0, a[3], a[4], a[5], 0, a[6], a[7], a[8], 0, a[9], a[10], a[11], 1] : ID; }, parts = [], path = (el, f) => [...el.attributes].find(a => a.localName === 'path')?.value || f;
  const put = (file, id, X, depth) => {
    const ob = all(docs[file] || docs[main], 'object').find(q => q.getAttribute('id') === id); if (!ob || depth > 20) return; const me_ = kidsOf(ob, 'mesh')[0];
    if (me_) { const at = (q, ...k) => k.map(x => +q.getAttribute(x)); parts.push({ name: ob.getAttribute('name') || name, origin: tr(X), mesh: bake(X, { v: all(me_, 'vertex').map(q => at(q, 'x', 'y', 'z')), f: all(me_, 'triangle').map(q => at(q, 'v1', 'v2', 'v3')) }) }); }
    for (const c of all(ob, 'component')) put(path(c, file), c.getAttribute('objectid'), mm(X, M(c.getAttribute('transform'))), depth + 1);
  };
  for (const it of all(docs[main], 'item')) put(path(it, main), it.getAttribute('objectid'), M(it.getAttribute('transform')), 0);
  return { up: 'z', tri: true, parts, note: '3MF is in millimetres. Set Scale to 0.001 for metres' };
}

/* ---------- Collada ---------- */
function readDAE(b, name, side) {
  const D = xml(b), id = new Map(); for (const e of D.querySelectorAll('[id]')) id.set(e.getAttribute('id'), e); const ref = s => id.get((s || '').replace(/^#/, '')), parts = [];
  const mesh = g => {
    const m = all(g, 'mesh')[0], out = { v: [], f: [], e: [] }; if (!m) return null; const ps = kidsOf(all(m, 'vertices')[0], 'input').find(i => i.getAttribute('semantic') === 'POSITION'), a = nums(all(ref(ps.getAttribute('source')), 'float_array')[0].textContent); for (let i = 0; i + 2 < a.length; i += 3) out.v.push([a[i], a[i + 1], a[i + 2]]);
    for (const el of [...m.children].filter(c => ['triangles', 'polylist', 'polygons'].includes(c.localName))) { const inp = kidsOf(el, 'input'), st = Math.max(...inp.map(i => +i.getAttribute('offset'))) + 1, off = +inp.find(i => i.getAttribute('semantic') === 'VERTEX').getAttribute('offset'), vc = kidsOf(el, 'vcount')[0], cnt = vc ? nums(vc.textContent) : null; const ti = inp.find(i => i.getAttribute('semantic') === 'TEXCOORD'), to = ti && +ti.getAttribute('offset'), tv = ti && nums(all(ref(ti.getAttribute('source')), 'float_array')[0]?.textContent), tw = ti ? +all(ref(ti.getAttribute('source')), 'accessor')[0]?.getAttribute('stride') || 2 : 2; for (const p of kidsOf(el, 'p')) { const x = nums(p.textContent), n = x.length / st; let o = 0; const cs = cnt || (el.localName === 'triangles' ? new Array(Math.floor(n / 3)).fill(3) : [n]); for (const c of cs) { const q = []; for (let k = 0; k < c; k++) q.push(x[(o + k) * st + off]); if (tv?.length) { q.uv = []; for (let k = 0; k < c; k++) { const j = x[(o + k) * st + to] * tw; q.uv.push(tv[j] ?? 0, tv[j + 1] ?? 0); } } o += c; const f = clean(q); if (f) out.f.push(f); } } }
    return out;
  };
  const coat = g => { const im = all(g, 'instance_material')[0], fx = im && ref(all(ref(im.getAttribute('target')) || im, 'instance_effect')[0]?.getAttribute('url')), df = fx && all(fx, 'diffuse')[0]; if (!df) return {}; const c = kidsOf(df, 'color')[0], t = kidsOf(df, 'texture')[0]; if (t) { const sid = s => [...fx.querySelectorAll('[sid]')].find(e => e.getAttribute('sid') === s); let k = t.getAttribute('texture'); for (let i = 0; i < 4 && !(ref(k)?.localName === 'image'); i++) { const e = sid(k); k = (e && (all(e, 'source')[0] || all(e, 'init_from')[0])?.textContent.trim()) || all(e || fx, 'instance_image')[0]?.getAttribute('url') || k; } const f = ref(k) && all(ref(k), 'init_from')[0]?.textContent.trim(); return f ? { pic: near(side, f) } : {}; } return c ? { color: hex(nums(c.textContent)) } : {}; };
  const visit = (n, M) => {
    let X = M; for (const c of n.children) { const a = () => nums(c.textContent), t = c.localName; if (t === 'matrix') { const r = a(); X = mm(X, [0, 1, 2, 3].flatMap(i => [r[i], r[i + 4], r[i + 8], r[i + 12]])); } else if (t === 'translate') X = mm(X, mt(a())); else if (t === 'scale') X = mm(X, ms(a())); else if (t === 'rotate') { const r = a(); X = mm(X, mq(axisQ(r, r[3] * Math.PI / 180))); } }
    for (const g of kidsOf(n, 'instance_geometry')) { const s = ref(g.getAttribute('url')), m = s && mesh(s); if (m?.v.length) parts.push({ name: n.getAttribute('name') || s.getAttribute('name') || name, origin: tr(X), mesh: bake(X, m), ...coat(g) }); } for (const c of kidsOf(n, 'node')) visit(c, X);
  };
  for (const s of all(D, 'visual_scene')) for (const n of kidsOf(s, 'node')) visit(n, ID); const unit = +all(D, 'unit')[0]?.getAttribute('meter') || 1;
  return { up: /z/i.test(all(D, 'up_axis')[0]?.textContent || 'Y') ? 'z' : 'y', scale: unit, parts };
}

/* ---------- .blend ---------- */
// Reads the file's own struct catalogue (DNA), so field offsets come from the file.
async function readBLEND(b, name) {
  if (b[0] === 0x1f && b[1] === 0x8b) b = await inflate(b, 'gzip');
  else if (b[0] === 0x28 && b[1] === 0xb5) { let z; try { z = await import('./fzstd.js'); } catch { bad('This .blend is compressed and the unpacker could not load. Turn off Compress when saving it'); } b = z.decompress(b); }
  if (text(b.subarray(0, 7)) !== 'BLENDER') bad('This is not a .blend file'); const d = new DataView(b.buffer, b.byteOffset, b.byteLength), neu = b[7] >= 48 && b[7] <= 57, ps = !neu && b[7] === 95 ? 4 : 8;
  if (!neu && b[8] === 86) bad('This .blend was saved on a big-endian computer'); let o = neu ? +text(b.subarray(7, 9)) : 12; const blocks = [], ids = new Map(), own = new Map(), ptrAt = q => ps === 8 ? d.getBigUint64(q, true) : BigInt(d.getUint32(q, true));
  let sect = new Map(); while (o + 16 < b.length) { const c = text(b.subarray(o, o + 4)).replace(/\0+$/, ''); let q; if (neu) { q = { c, s: d.getUint32(o + 4, true), p: ptrAt(o + 8), l: Number(d.getBigInt64(o + 16, true)), n: Number(d.getBigInt64(o + 24, true)), o: o + 32 }; } else q = { c, l: d.getUint32(o + 4, true), p: ptrAt(o + 8), s: d.getUint32(o + 8 + ps, true), n: d.getUint32(o + 12 + ps, true), o: o + 16 + ps }; if (c === 'ENDB') break; blocks.push(q); if (q.c !== 'DATA') { ids.set(q.p, q); sect = new Map(); own.set(q, sect); } else sect.set(q.p, q); o = q.o + q.l; }
  // Since Blender 5 an address is only unique inside one datablock, so look there first.
  let here = null; const by = { get: p => (here && own.get(here).get(p)) || ids.get(p) }, inside = (q, fn) => { const was = here; here = q; try { return fn(); } finally { here = was; } };
  const dna = blocks.find(q => q.c === 'DNA1'); if (!dna) bad('This .blend is damaged'); o = dna.o + 8; const align = () => { o = dna.o + Math.ceil((o - dna.o) / 4) * 4; }, i32 = () => { const x = d.getInt32(o, true); o += 4; return x; }, i16 = () => { const x = d.getInt16(o, true); o += 2; return x; };
  const strs = () => { const n = i32(), l = []; for (let i = 0; i < n; i++) { let e = o; while (b[e]) e++; l.push(text(b.subarray(o, e))); o = e + 1; } align(); o += 4; return l; }; const names = strs(), types = strs(), len = types.map(() => i16()); align(); o += 4; const structs = [], idx = {};
  for (let n = i32(); n > 0; n--) { const t = i16(), F = {}; let off = 0; for (let k = i16(); k > 0; k--) { const ft = i16(), nm = names[i16()], dim = [...nm.matchAll(/\[(\d+)\]/g)].reduce((a, x) => a * +x[1], 1), isP = nm[0] === '*' || nm[0] === '('; F[nm.replace(/^[*(]+/, '').replace(/[[)].*$/, '')] = { o: off, t: types[ft], n: dim, p: isP }; off += (isP ? ps : len[ft]) * dim; } idx[types[t]] = structs.length; structs.push({ t: types[t], F, size: len[t] }); }
  const G = { float: ['Float32', 4], int: ['Int32', 4], short: ['Int16', 2], char: ['Int8', 1], uchar: ['Uint8', 1], double: ['Float64', 8], int8_t: ['Int8', 1], int64_t: ['BigInt64', 8], uint64_t: ['BigUint64', 8] };
  const rec = (st, at) => { const S = structs[idx[st]]; return S && { has: k => k in S.F, get(k) { const f = S.F[k]; if (!f) return undefined; const q = at + f.o; if (f.p) return ptrAt(q); if (f.t === 'char' && f.n > 1) { let e = q; while (b[e] && e < q + f.n) e++; return text(b.subarray(q, e)); } if (G[f.t]) { const [g, s] = G[f.t], r = []; for (let i = 0; i < f.n; i++) r.push(Number(d['get' + g](q + i * s, true))); return f.n > 1 ? r : r[0]; } return rec(f.t, q); } }; };
  const at = (p, st, i = 0) => { const q = by.get(p); return q && rec(st, q.o + i * structs[idx[st]].size); }, cstr = p => { const q = by.get(p); if (!q) return ''; let e = q.o; while (b[e]) e++; return text(b.subarray(q.o, e)); };
  const ints = (p, n) => { const q = by.get(p), r = new Array(n); if (!q) return null; for (let i = 0; i < n; i++) r[i] = d.getInt32(q.o + i * 4, true); return r; }, vecs = (p, n, st = 12) => { const q = by.get(p), r = new Array(n); if (!q) return null; for (let i = 0; i < n; i++) { const x = q.o + i * st; r[i] = [d.getFloat32(x, true), d.getFloat32(x + 4, true), d.getFloat32(x + 8, true)]; } return r; };
  const readMesh = p => {
    const m = at(p, 'Mesh'); if (!m) return null; const first = (...k) => { for (const x of k) { const v = m.get(x); if (v !== undefined) return v; } }, nv = first('totvert', 'verts_num'), nf = first('totpoly', 'faces_num'), nl = first('totloop', 'corners_num'), L = {};
    const layers = (k, dom) => { const cd = m.get(k); if (!cd?.get) return; const n = cd.get('totlayer'), lp = cd.get('layers'); for (let i = 0; i < n; i++) { const l = at(lp, 'CustomDataLayer', i); if (l) { if (dom === 'l' && !L.uv && l.get('type') === 49) L.uv = [l.get('data'), 8]; if (dom === 'l' && !L.uv && l.get('type') === 16) L.uv = [l.get('data'), 12]; L[dom + (l.get('name') || '')] = l.get('data'); L[dom + '#' + l.get('type')] = l.get('data'); } } };
    layers('vdata', 'v'); layers('vert_data', 'v'); layers('ldata', 'l'); layers('corner_data', 'l'); layers('pdata', 'p'); layers('face_data', 'p');
    const st = m.get('attribute_storage') || m.get('attributes'); if (st?.get) { const n = st.get('dna_attributes_num'), ap = st.get('dna_attributes'); for (let i = 0; i < n; i++) { const a = at(ap, 'Attribute', i); if (!a) continue; const nm = cstr(a.get('name')), arr = at(a.get('data'), 'AttributeArray'); if (arr && !L.uv && a.get('data_type') === 6 && a.get('domain') === 3) L.uv = [arr.get('data'), 8]; if (arr) L[nm === 'position' ? 'vposition' : nm === '.corner_vert' ? 'l.corner_vert' : 'x' + nm] = arr.get('data'); } }
    let v = L.vposition && vecs(L.vposition, nv); const old = m.get('mvert') || L['v#0']; if (!v && old && idx.MVert !== undefined) v = vecs(old, nv, structs[idx.MVert].size); if (!v) return nv ? null : { v: [], f: [] };
    let cv = L['l.corner_vert'] && ints(L['l.corner_vert'], nl), off = null; const op = first('poly_offset_indices', 'face_offset_indices'); if (op) off = ints(op, nf + 1);
    const ml = m.get('mloop') || L['l#26'], mpl = m.get('mpoly') || L['p#25']; if (!cv && ml && idx.MLoop !== undefined && by.get(ml)) { const s = structs[idx.MLoop].size, q = by.get(ml).o; cv = []; for (let i = 0; i < nl; i++) cv.push(d.getInt32(q + i * s, true)); }
    const ub = L.uv && by.get(L.uv[0]), uvs = (s, e) => { const o = []; for (let i = s; i < e; i++) o.push(d.getFloat32(ub.o + i * L.uv[1], true), d.getFloat32(ub.o + i * L.uv[1] + 4, true)); return o; }; const f = []; if (cv) for (let i = 0; i < nf; i++) { let s, e; if (off) { s = off[i]; e = off[i + 1]; } else { const q = at(mpl, 'MPoly', i); if (!q) break; s = q.get('loopstart'); e = s + q.get('totloop'); } const l = cv.slice(s, e); if (ub && (e - 1) * L.uv[1] + 8 <= ub.l) l.uv = uvs(s, e); const c = clean(l); if (c) f.push(c); }
    let color; const mp_ = m.get('mat'), mb = mp_ && by.get(mp_); if (mb && m.get('totcol') > 0) { const q = at(ptrAt(mb.o), 'Material'); if (q) color = hex([q.get('r'), q.get('g'), q.get('b')]); }
    return { mesh: { v, f }, color };
  };
  const local = q => { const dl = q.get('dloc') || [0, 0, 0], l = q.get('loc').map((x, i) => x + dl[i]), s = q.get('size') || q.get('scale') || [1, 1, 1], ds = q.get('dscale') || [1, 1, 1], r = q.get('rotmode'), R = r === 0 ? (([w, x, y, z]) => { const n = Math.hypot(w, x, y, z) || 1; return mq([x / n, y / n, z / n, w / n]); })(q.get('quat')) : r === -1 ? mq(axisQ(q.get('rotAxis'), q.get('rotAngle'))) : me(q.get('rot'), ['', 'XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX'][r] || 'XYZ'); return mm(mm(mt(l), R), ms(s.map((x, i) => x * ds[i]))); };
  const world = (q, n = 0) => { const p = q.get('parent'), P = p && n < 100 && at(p, 'Object'); return P ? mm(mm(world(P, n + 1), q.get('parentinv')), local(q)) : local(q); };
  const parts = [], cache = new Map(); let lost = 0, mods = 0;
  for (const bl of blocks) { if (bl.c !== 'OB') continue; const q = rec('Object', bl.o); if (q.get('type') !== 1) continue; const p = q.get('data'); if (!cache.has(p)) cache.set(p, inside(ids.get(p), () => readMesh(p))); const r = cache.get(p); if (!r) { lost++; continue; } const W = world(q); if (q.get('modifiers')?.get('first')) mods++; if (r.mesh.v.length) parts.push({ name: q.get('id').get('name').slice(2), origin: tr(W), mesh: bake(W, r.mesh), color: r.color }); }
  if (!parts.length && lost) bad('Modler cannot read the meshes in this .blend version. Export it as FBX or OBJ'); const notes = []; if (mods) notes.push(mods + (mods > 1 ? ' objects have' : ' object has') + ' modifiers, which are not applied'); if (lost) notes.push(lost + ' unreadable meshes were skipped');
  return { up: 'z', parts, note: notes.join('. ') };
}

/* ---------- front door ---------- */
export const ACCEPT = '.obj,.mtl,.stl,.ply,.glb,.gltf,.bin,.fbx,.3mf,.dae,.blend,.zip,.json,.png,.jpg,.jpeg,.webp';
const READ = { obj: readOBJ, stl: readSTL, ply: readPLY, glb: readGLTF, gltf: readGLTF, fbx: readFBX, '3mf': read3MF, dae: readDAE, blend: readBLEND };
const ext = n => n.split('.').pop().toLowerCase(), base = n => n.split('/').pop().replace(/\.[^.]+$/, '');
// files: [[name, Uint8Array]]. Returns one result per model file.
export async function readModels(files) {
  const flat = []; for (const [n, b] of files) { if (ext(n) === 'zip') { const z = await unzip(b); for (const q of z.names) if (!q.endsWith('/') && !/^__MACOSX/.test(q)) flat.push([q.split('/').pop(), await z.get(q)]); } else flat.push([n, b]); }
  const out = [];
  for (const [n, b] of flat) { const r = READ[ext(n)]; if (!r) continue; try { const m = await r(b, base(n), flat); m.parts = m.parts.filter(p => p.mesh.v.length); if (!m.parts.length) bad('No geometry found'); out.push({ scale: 1, file: n, kind: ext(n), ...m }); } catch (e) { out.push({ file: n, error: e.friendly ? e.message : 'This file could not be read' }); if (!e.friendly) console.warn(n, e); } }
  return out;
}
// Applies the import sheet: up axis, scale, welding and quads. Keeps each object's own origin.
export function finish(res, { up, scale = 1, weld = false, quads = false, center = false }) {
  const k = scale * res.scale, turn = (up || res.up) === 'y' ? p => [p[0] * k, -p[2] * k, p[1] * k] : p => [p[0] * k, p[1] * k, p[2] * k];
  let parts = res.parts.map(p => { const o = turn(p.origin || K.mean(p.mesh.v)); let m = { v: p.mesh.v.map(q => K.sub(turn(q), o)), f: p.mesh.f, e: p.mesh.e || [] }; const was = m; if (weld) m = K.weld(m); if (quads) m = K.trisToQuads(m); return { ...(p.vc ? { vc: m.v.length === was.v.length ? p.vc : spread(carry(null, was, m), p.vc) } : {}), name: p.name, color: p.color, mat: p.mat, pic: p.pic, pos: o, mesh: m }; });
  if (center) { let lo = [1e99, 1e99, 1e99], hi = [-1e99, -1e99, -1e99]; for (const p of parts) for (const q of p.mesh.v) for (let i = 0; i < 3; i++) { const x = q[i] + p.pos[i]; lo[i] = Math.min(lo[i], x); hi[i] = Math.max(hi[i], x); } const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]; parts = parts.map(p => ({ ...p, pos: K.sub(p.pos, c) })); }
  return parts;
}

/* ---------- export ---------- */
export function zip(files) { // [[name, string|Uint8Array]], stored
  const enc = new TextEncoder(), u4 = v => [v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24], u2 = v => [v & 255, v >>> 8], body = [], dir = []; let at = 0, dl = 0;
  const T = new Uint32Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? i >>> 1 ^ 0xEDB88320 : i >>> 1; return i; });
  for (const [name, data] of files) { const d = typeof data === 'string' ? enc.encode(data) : data, n = enc.encode(name); let c = -1; for (const x of d) c = c >>> 8 ^ T[(c ^ x) & 255]; const core = [20, 0, 0, 0, 0, 0, 0, 0, 0x9c, 0x5d, ...u4(~c >>> 0), ...u4(d.length), ...u4(d.length), ...u2(n.length), 0, 0], h = new Uint8Array([80, 75, 3, 4, ...core, ...n]), e = new Uint8Array([80, 75, 1, 2, 20, 0, ...core, ...Array(10).fill(0), ...u4(at), ...n]); body.push(h, d); dir.push(e); at += h.length + d.length; dl += e.length; }
  return new Blob([...body, ...dir, new Uint8Array([80, 75, 5, 6, 0, 0, 0, 0, ...u2(files.length), ...u2(files.length), ...u4(dl), ...u4(at), 0, 0])], { type: 'application/zip' });
}
export function toSTL(parts) {
  const t = parts.flatMap(({ mesh: m }) => m.f.flatMap(f => K.triangulate(m, f).map(q => q.map(i => m.v[i])))), b = new ArrayBuffer(84 + t.length * 50), d = new DataView(b); d.setUint32(80, t.length, true);
  t.forEach((q, i) => { const n = K.norm(K.cross(K.sub(q[1], q[0]), K.sub(q[2], q[0]))); [n, ...q].forEach((p, j) => p.forEach((x, k) => d.setFloat32(84 + i * 50 + j * 12 + k * 4, x, true))); }); return new Uint8Array(b);
}
