// The Rendered view: physically based materials, a sky, a sun, lamps, a floor
// that catches shadows, and pictures of all that.
import * as K from './mesh.js';
import { dress } from './shaders.js';
export const WORLD = { sky: 'studio', fill: 1, turn: 0, sun: 2, high: 48, round: -45, warm: .15, floor: true, back: 'dark', expo: 1 };
export const SKIES = { studio: 'Studio', day: 'Day', sunset: 'Sunset', night: 'Night' };
export const BACKS = { dark: 'Dark', white: 'White', sky: 'Sky', clear: 'None' };
export const MAT = { rough: .5, metal: 0, glow: 0, glass: 0, coat: 0, coatr: .05, spec: .5, ior: 1.45, sheen: 0, sheenc: '#ffffff', film: 0, alpha: 1, shader: 'pbr', steps: 3, rim: 0, rimc: '#ffffff', pat: null };
export const PRESETS = {
  Plastic: { rough: .35 }, Clay: { rough: .95 }, Rubber: { rough: .8, color: '#2b2c2f' }, 'Car paint': { rough: .35, metal: .5, coat: 1, color: '#a3232b' }, Steel: { rough: .28, metal: 1, color: '#c3c6ca' }, Chrome: { rough: .04, metal: 1, color: '#e9eaec' },
  Gold: { rough: .2, metal: 1, color: '#f2b84b' }, Copper: { rough: .3, metal: 1, color: '#d9825b' }, Glass: { rough: .03, glass: 1, color: '#f4f8f8' }, Frosted: { rough: .45, glass: 1, color: '#eef4f6' }, Glow: { rough: .6, glow: 3, color: '#ffc46b' },
  Velvet: { rough: .9, sheen: 1, sheenc: '#ff9aa8', color: '#7a1626' }, Pearl: { rough: .25, film: 1, coat: .6, color: '#f1e8e4' }, 'Soap film': { rough: .02, film: 1, alpha: .35, color: '#ffffff' }, Water: { rough: .02, glass: 1, ior: 1.33, color: '#cfe9f2' }, Diamond: { rough: .01, glass: 1, ior: 2.4, color: '#ffffff' },
  Toon: { shader: 'toon', rough: 1, color: '#e58a4e' }, 'Toon, shiny': { shader: 'toon', rough: .25, rim: .5, color: '#4e8fe5' }, 'Flat colour': { shader: 'flat', color: '#f0c34a' },
  Marble: { rough: .15, coat: .4, color: '#f3f0ea', pat: { k: 'marble', c: '#6d7078', s: 1.6, d: 5, w: 1.1, x: 0, b: 0, r: 0 } }, Wood: { rough: .55, color: '#b87b45', pat: { k: 'wood', c: '#6b3d1c', s: 2.4, d: 4, w: .5, x: 0, b: .1, r: .1 } }, Bricks: { rough: .85, color: '#a5533c', pat: { k: 'brick', c: '#c9c3b8', s: 1.6, d: 2, w: 0, x: 0, b: -.6, r: .1 } },
  Rust: { rough: .45, metal: .8, color: '#8d9197', pat: { k: 'noise', c: '#8a431c', s: 2.2, d: 6, w: .4, x: .6, b: .4, r: .5 } }, 'Hammered metal': { rough: .25, metal: 1, color: '#c9a36a', pat: { k: 'voronoi', c: '#a87f48', s: 5, d: 2, w: 0, x: 0, b: .9, r: 0 } }, Stone: { rough: .95, color: '#8f8b84', pat: { k: 'noise', c: '#4f4c49', s: 3, d: 7, w: .8, x: 0, b: 1, r: 0 } }, Lava: { rough: .8, color: '#ff6a1f', glow: 2.5, pat: { k: 'noise', c: '#0b0706', s: 1.8, d: 5, w: .9, x: .75, b: .4, r: 0 } }
};
export const LAMPS = { point: { name: 'Point light' }, spot: { name: 'Spot light' } };
// What a lamp or camera looks like in the viewport: loose edges only.
export function lampMesh(kind) {
  const v = [], e = [], n = 16, ring = (r, f) => { const s = v.length; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; v.push(f(Math.cos(a) * r, Math.sin(a) * r)); e.push([s + i, s + (i + 1) % n]); } return s; }, seg = (a, b) => { v.push(a, b); e.push([v.length - 2, v.length - 1]); };
  if (kind === 'point') { ring(.16, (x, y) => [x, y, 0]); ring(.16, (x, y) => [x, 0, y]); ring(.16, (x, y) => [0, x, y]); for (const a of [0, 1, 2]) for (const s of [-1, 1]) { const p = [0, 0, 0], q = [0, 0, 0]; p[a] = s * .22; q[a] = s * .32; seg(p, q); } }
  else if (kind === 'spot') { ring(.1, (x, y) => [x, y, 0]); const b = ring(.34, (x, y) => [x, y, -.7]); for (const i of [0, 4, 8, 12]) e.push([i, b + i]); seg([0, 0, -.7], [0, 0, -1.3]); }
  else { const w = .32, h = .2, z = -.5; v.push([0, 0, 0], [-w, -h, z], [w, -h, z], [w, h, z], [-w, h, z], [-.12, h + .04, z], [.12, h + .04, z], [0, h + .18, z]); e.push([0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [2, 3], [3, 4], [4, 1], [5, 6], [6, 7], [7, 5]); }
  return { v, f: [], e };
}
export const EMPTIES = { axes: 'Axes', arrow: 'Arrow', cube: 'Cube', sphere: 'Sphere', circle: 'Circle' };
export function emptyMesh(kind) {
  const v = [], e = [], ring = f => { const s = v.length, n = 24; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; v.push(f(Math.cos(a), Math.sin(a))); e.push([s + i, s + (i + 1) % n]); } }, seg = (a, b) => { v.push(a, b); e.push([v.length - 2, v.length - 1]); };
  if (kind === 'cube') { for (let i = 0; i < 8; i++) v.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]); for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) e.push([i, i | b]); } else if (kind === 'sphere') { ring((x, y) => [x, y, 0]); ring((x, y) => [x, 0, y]); ring((x, y) => [0, x, y]); } else if (kind === 'circle') ring((x, y) => [x, y, 0]);
  else if (kind === 'arrow') { seg([0, 0, 0], [0, 0, 1]); seg([0, 0, 1], [.12, 0, .8]); seg([0, 0, 1], [-.12, 0, .8]); seg([0, 0, 1], [0, .12, .8]); seg([0, 0, 1], [0, -.12, .8]); } else for (const a of [0, 1, 2]) { const p = [0, 0, 0], q = [0, 0, 0]; p[a] = 1; q[a] = -1; seg(p, q); }
  return { v, f: [], e };
}
const boxes = new WeakMap(); function boxOf(m) { let b = boxes.get(m); if (!b) { b = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]; for (const p of m.v) for (let i = 0; i < 3; i++) { if (p[i] < b[0][i]) b[0][i] = p[i]; if (p[i] > b[1][i]) b[1][i] = p[i]; } boxes.set(m, b); } return b; }

export function makeLook(T, renderer, scene) {
  let on = false, envKey = '', env = null, size = 4; const lamps = new Map();
  const sun = new T.DirectionalLight('#fff', 2), floor = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ opacity: .5, depthWrite: false })), rig = new T.Group();
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3; floor.receiveShadow = true; floor.renderOrder = -.8; rig.add(sun, sun.target, floor); rig.visible = false; scene.add(rig);
  renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  // Small light rooms drawn once into a reflection map. Z is up, as in the scene.
  function sky(kind) {
    const s = new T.Scene(), S = { studio: ['#8e939b', '#8d9095', '#807c76'], day: ['#3f7fd0', '#cfe2f2', '#948c7e'], sunset: ['#2c3a6b', '#f0935a', '#6b4f48'], night: ['#101a38', '#33457a', '#1b2136'] }[kind].map(c => new T.Color(c));
    const dome = new T.Mesh(new T.SphereGeometry(50, 48, 32), new T.ShaderMaterial({ side: T.BackSide, uniforms: { a: { value: S[0] }, b: { value: S[1] }, c: { value: S[2] }, k: { value: { studio: .75, day: 1.25, sunset: 1.1, night: .8 }[kind] } }, vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;uniform vec3 a,b,c;uniform float k;void main(){float z=normalize(p).z;vec3 q=z>0.?mix(b,a,pow(z,.55)):mix(b,c,smoothstep(0.,.12,-z));gl_FragColor=vec4(q*k,1.);}' })); s.add(dome);
    const card = (x, y, z, w, h, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    if (kind === 'studio') { card(0, 0, 14, 12, 12, '#ffffff', 7); card(-14, -6, 5, 5, 13, '#fff4e6', 9); card(13, -8, 4, 3, 12, '#e6f0ff', 7); card(4, 15, 6, 12, 3, '#ffffff', 6); }
    if (kind === 'sunset') card(-24, 24, 3, 9, 9, '#ffb066', 26); if (kind === 'night') { card(-10, 8, 14, 4, 4, '#b9cdff', 7); card(16, -9, 1, 14, 2, '#5c74c8', 2); }
    const g = new T.PMREMGenerator(renderer), t = g.fromScene(s, .012, .1, 200); g.dispose(); s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); return t;
  }
  // Drawn in the scene, not behind the canvas, so that glass has something to show.
  const flats = {}; function flat(k) { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); if (k === 'dark') { g.scale(256, 256); g.translate(.5, .35); g.scale(1.2, .9); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, '#47484d'); q.addColorStop(1, '#2c2d31'); g.fillStyle = q; g.fillRect(-2, -2, 4, 4); } else if (k === 'clear') { for (let i = 0; i < 1024; i++) { g.fillStyle = ((i % 32) ^ (i >> 5)) & 1 ? '#3a3b40' : '#303135'; g.fillRect(i % 32 * 8, (i >> 5) * 8, 8, 8); } } else { g.fillStyle = '#f1f0ed'; g.fillRect(0, 0, 256, 256); } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; }
  const mats = () => new T.MeshPhysicalMaterial({ side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  return {
    get on() { return on; },
    material(s, o) { const l = [o, ...o.slots || []].map((q, i) => this.one((s.phys ||= [])[i] ||= mats(), s, q, i)); s.mesh.castShadow = (o.mat?.glass || 0) < .5; s.mesh.receiveShadow = true; return o.slots?.length && s.mesh.geometry.groups.length ? l : l[0]; },
    one(m, s, o, slot) {
      const dm = slot ? null : s.dmap || null, bm = dm && s.bump ? dm : null; if (m.roughnessMap !== dm || m.bumpMap !== bm) { m.roughnessMap = m.metalnessMap = dm; m.bumpMap = bm; m.needsUpdate = true; } if (bm) m.bumpScale = s.bump;
      const q = { ...MAT, ...o.mat }, map = slot ? null : s.map || null, tint = !!s.tinted, white = map || s.hued, see = q.alpha < 1; if (m.map !== map) { m.map = m.emissiveMap = map; m.needsUpdate = true; } if (m.vertexColors !== tint) { m.vertexColors = tint; m.needsUpdate = true; } if (m.transparent !== see) { m.transparent = see; m.needsUpdate = true; }
      m.color.set(white ? '#ffffff' : o.color); m.roughness = dm ? 1 : q.rough; m.metalness = dm ? 1 : q.metal; m.emissive.set(map ? '#ffffff' : o.color); m.emissiveIntensity = q.glow; m.clearcoat = q.coat; m.clearcoatRoughness = q.coatr; m.transmission = q.glass; m.ior = q.ior; m.thickness = q.glass ? size * .12 : 0; m.opacity = q.alpha; m.depthWrite = q.alpha > .5;
      m.specularIntensity = q.spec * 2; m.sheen = q.sheen; m.sheenRoughness = .35; m.sheenColor.set(q.sheenc); m.iridescence = q.film; m.iridescenceIOR = 1.6; m.iridescenceThicknessRange = [180, 420]; dress(m, q, T, true, !!bm); return m;
    },
    // items: [{ o, mesh, M }] of what is visible.
    sync(show, world, items) {
      on = show; const w = { ...WORLD, ...world }; rig.visible = on; renderer.shadowMap.enabled = true; const drop = id => { const l = lamps.get(id); scene.remove(l.light); if (l.light.target) scene.remove(l.light.target); l.light.dispose(); lamps.delete(id); };
      if (!on) { for (const id of [...lamps.keys()]) drop(id); scene.environment = scene.background = null; renderer.toneMapping = T.NoToneMapping; return; }
      if (envKey !== w.sky) { env?.dispose(); env = sky(w.sky); envKey = w.sky; } scene.environment = env.texture; scene.environmentIntensity = w.fill * .6; scene.environmentRotation.set(0, 0, w.turn * Math.PI / 180);
      scene.background = w.back === 'sky' ? env.texture : flats[w.back] ||= flat(w.back); scene.backgroundBlurriness = .25; scene.backgroundIntensity = w.back === 'sky' ? w.fill * .8 : 1; scene.backgroundRotation.copy(scene.environmentRotation);
      renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = w.expo * 1.15; renderer.shadowMap.needsUpdate = true;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], p = new T.Vector3(), seen = new Set();
      for (const { o, mesh, M } of items) {
        if (o.lamp) {
          seen.add(o.id); let l = lamps.get(o.id); if (l && l.kind !== o.lamp.kind) { drop(o.id); l = null; } if (!l) { const light = o.lamp.kind === 'spot' ? new T.SpotLight('#fff', 1, 0, .6, .4, 2) : new T.PointLight('#fff', 1, 0, 2); l = { kind: o.lamp.kind, light }; if (l.kind === 'spot') { light.castShadow = true; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -.0006; scene.add(light.target); } scene.add(light); lamps.set(o.id, l); }
          l.light.position.setFromMatrixPosition(M); l.light.color.set(o.color); l.light.intensity = o.lamp.power; if (l.kind === 'spot') { l.light.angle = o.lamp.angle * Math.PI / 360; l.light.penumbra = o.lamp.soft; l.light.target.position.set(0, 0, -1).applyMatrix4(M); } continue;
        }
        const b = boxOf(mesh); if (b[0][0] > b[1][0]) continue; for (let i = 0; i < 8; i++) { p.set(b[i & 1][0], b[i >> 1 & 1][1], b[i >> 2][2]).applyMatrix4(M); ['x', 'y', 'z'].forEach((k, a) => { lo[a] = Math.min(lo[a], p[k]); hi[a] = Math.max(hi[a], p[k]); }); }
      }
      for (const id of [...lamps.keys()]) if (!seen.has(id)) drop(id);
      if (lo[0] > hi[0]) { lo.fill(-1); hi.fill(1); } const c = K.mix(lo, hi, .5), R = size = Math.max(.01, K.len(K.sub(hi, lo)) / 2), a = w.high * Math.PI / 180, r = w.round * Math.PI / 180, d = [Math.sin(r) * Math.cos(a), -Math.cos(r) * Math.cos(a), Math.sin(a)];
      sun.intensity = w.sun; sun.color.setRGB(1, 1 - w.warm * .45, 1 - w.warm * .85); sun.position.set(...K.mad(c, d, R * 3)); sun.target.position.set(...c); const q = sun.shadow.camera; q.left = q.bottom = -R * 1.05; q.right = q.top = R * 1.05; q.near = R * .5; q.far = R * 4 + R * 2 / Math.max(.12, Math.sin(a)); q.updateProjectionMatrix(); sun.shadow.normalBias = R * .004; sun.shadow.bias = -.0004; sun.castShadow = w.sun > 0;
      floor.visible = w.floor; floor.position.set(c[0], c[1], lo[2] - R * .0008); floor.scale.setScalar(R * 60);
    },
    refreshShadows() { renderer.shadowMap.needsUpdate = true; },
    free(s) { for (const m of s.phys || []) m.dispose(); }
  };
}
// GLB with materials, lamps and cameras. parts: [{ name, pos, quat, scl, P, N, index, color, mat, lamp, eye }]
import { pose, restOf, mm, inv, split } from './rig.js';
export function toGLB(parts, scale = 1) {
  const images = [], textures = [], chunks = [], views = [], accessors = [], meshes = [], materials = [], nodes = [], skins = [], tracks = [], jointsOf = new Map(), kidIds = new Set(), lights = [], cameras = [], used = new Set(), bound = []; let at = 0;
  const put = (a, target) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), pad = (4 - b.length % 4) % 4; views.push({ buffer: 0, byteOffset: at, byteLength: b.length, target }); chunks.push(b); if (pad) chunks.push(new Uint8Array(pad)); at += b.length + pad; return views.length - 1; };
  const lin = h => [1, 3, 5].map(i => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return +(x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).toFixed(5); });
  for (const p of parts) {
    const node = { name: p.name, translation: p.pos, rotation: p.quat, scale: p.scl }; nodes.push(node); if (p.track) tracks.push([nodes.length - 1, p.track]);
    if (p.rig) { const me = nodes.length - 1, first = nodes.length, rest = [], ids = p.rig.bones.map(b => b.id); node.children = []; p.rig.bones.forEach((b, i) => { const P = pose(p.rig), M = P.get(b.id), up = ids.indexOf(b.parent), t = split(up < 0 ? M : mm(inv(P.get(b.parent)), M)); nodes.push({ name: b.name, translation: t.pos, rotation: t.quat, scale: t.scl }); kidIds.add(first + i); rest.push(inv(restOf(b))); if (p.poses) tracks.push([first + i, p.poses.map(l => l[i])]); }); p.rig.bones.forEach((b, i) => { const up = ids.indexOf(b.parent), n = up < 0 ? nodes[me] : nodes[first + up]; (n.children ||= []).push(first + i); }); jointsOf.set(p.id, { first, me, rest }); continue; }
    if (p.lamp) { used.add('KHR_lights_punctual'); lights.push({ type: p.lamp.kind, color: lin(p.color), intensity: p.lamp.power, ...(p.lamp.kind === 'spot' ? { spot: { outerConeAngle: p.lamp.angle * Math.PI / 360, innerConeAngle: p.lamp.angle * Math.PI / 360 * (1 - p.lamp.soft) } } : {}) }); node.extensions = { KHR_lights_punctual: { light: lights.length - 1 } }; continue; }
    if (p.eye) { node.camera = cameras.length; cameras.push({ type: 'perspective', perspective: { yfov: p.eye.fov, znear: .01, zfar: 1000 } }); continue; }
    if (!p.index?.length) { continue; } const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.P.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], p.P[i]); hi[k] = Math.max(hi[k], p.P[i]); }
    const n = p.P.length / 3, slots = [p, ...p.slots || []].map((s, i) => {
      const q = { ...MAT, ...s.mat }, c = lin(s.color), m = { name: s.name, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [...c, q.alpha], metallicFactor: q.shader === 'pbr' ? q.metal : 0, roughnessFactor: q.rough } }, x = {}; if (q.alpha < 1) m.alphaMode = 'BLEND';
      if (q.glow) { m.emissiveFactor = c; if (q.glow !== 1) x.KHR_materials_emissive_strength = { emissiveStrength: q.glow }; } if (q.shader === 'flat') x.KHR_materials_unlit = {}; if (q.shader === 'pbr') { if (q.glass) { x.KHR_materials_transmission = { transmissionFactor: q.glass }; x.KHR_materials_ior = { ior: q.ior }; } if (q.coat) x.KHR_materials_clearcoat = { clearcoatFactor: q.coat, clearcoatRoughnessFactor: q.coatr }; if (q.sheen) x.KHR_materials_sheen = { sheenColorFactor: lin(q.sheenc).map(v => v * q.sheen), sheenRoughnessFactor: .35 }; if (q.film) x.KHR_materials_iridescence = { iridescenceFactor: q.film, iridescenceIor: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420 }; if (q.spec !== .5) x.KHR_materials_specular = { specularFactor: Math.min(1, q.spec * 2) }; } if (Object.keys(x).length) { m.extensions = x; Object.keys(x).forEach(k => used.add(k)); }
      if (!i && p.png) { textures.push({ source: images.length, sampler: 0 }); images.push({ name: p.name, mimeType: 'image/png', bufferView: put(p.png) }); m.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, q.alpha]; m.pbrMetallicRoughness.baseColorTexture = { index: textures.length - 1 }; if (q.glow) { m.emissiveFactor = [1, 1, 1]; m.emissiveTexture = { index: textures.length - 1 }; } }
      if (!i && p.maps) { const pic = (b, n) => { textures.push({ source: images.length, sampler: 0 }); images.push({ name: p.name + ' ' + n, mimeType: 'image/png', bufferView: put(b) }); return { index: textures.length - 1 }; }; if (p.maps.rm && q.shader === 'pbr') { m.pbrMetallicRoughness.metallicRoughnessTexture = pic(p.maps.rm, 'roughness and metal'); m.pbrMetallicRoughness.roughnessFactor = m.pbrMetallicRoughness.metallicFactor = 1; } if (p.maps.normal) m.normalTexture = pic(p.maps.normal, 'normal'); }
      if (p.VC) m.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, q.alpha]; return m;
    });
    const first_ = materials.length; materials.push(...slots); const base = accessors.length; accessors.push({ bufferView: put(p.P, 34962), componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi }, { bufferView: put(p.N, 34962), componentType: 5126, count: n, type: 'VEC3' }, { bufferView: put(p.index, 34963), componentType: 5125, count: p.index.length, type: 'SCALAR' }); if (p.T) accessors.push({ bufferView: put(p.T, 34962), componentType: 5126, count: n, type: 'VEC2' });
    const at_ = { POSITION: base, NORMAL: base + 1, ...(p.T ? { TEXCOORD_0: base + 3 } : {}) }; if (p.VC) { const C = new Uint16Array(n * 4); for (let i = 0; i < n; i++) { const v = (p.V ? p.V[i] : i) * 4; for (let k = 0; k < 3; k++) { const x = p.VC[v + k] / 255; C[i * 4 + k] = Math.round((x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4) * 65535); } C[i * 4 + 3] = 65535; } at_.COLOR_0 = accessors.push({ bufferView: put(C, 34962), componentType: 5123, normalized: true, count: n, type: 'VEC4' }) - 1; } if (p.skin) { at_.JOINTS_0 = accessors.push({ bufferView: put(p.skin.J, 34962), componentType: 5123, count: n, type: 'VEC4' }) - 1; at_.WEIGHTS_0 = accessors.push({ bufferView: put(p.skin.W, 34962), componentType: 5126, count: n, type: 'VEC4' }) - 1; bound.push([node, p.skin, p.name]); }
    node.mesh = meshes.length; meshes.push({ name: p.name, primitives: (p.groups || [[0, 0, 0]]).map(([s, len, k]) => ({ attributes: at_, indices: p.groups ? accessors.push({ bufferView: put(p.sorted.slice(s, s + len), 34963), componentType: 5125, count: len, type: 'SCALAR' }) - 1 : base + 2, material: first_ + Math.min(k, slots.length - 1) })) });
  }
  for (const [node, sk, name] of bound) { const j = jointsOf.get(sk.rig); if (!j) continue; const M = new Float32Array(j.rest.length * 16); j.rest.forEach((r, i) => M.set(mm(r, sk.to), i * 16)); node.skin = skins.push({ name, joints: j.rest.map((_, i) => j.first + i), skeleton: j.me, inverseBindMatrices: accessors.push({ bufferView: put(M), componentType: 5126, count: j.rest.length, type: 'MAT4' }) - 1 }) - 1; }
  const animations = []; { const samplers = [], channels = [], n = tracks[0]?.[1].length || 0; let time = -1; for (const [node, l] of tracks) for (const [k, path, w] of [['pos', 'translation', 3], ['quat', 'rotation', 4], ['scl', 'scale', 3]]) { if (n < 2 || !l.some(t => t[k].some((x, i) => Math.abs(x - l[0][k][i]) > 1e-6))) continue; const a = new Float32Array(n * w); l.forEach((t, i) => { let v = t[k]; if (w === 4 && i) { let d = 0; for (let j = 0; j < 4; j++) d += v[j] * a[(i - 1) * 4 + j]; if (d < 0) v = v.map(x => -x); } a.set(v, i * w); }); if (time < 0) time = accessors.push({ bufferView: put(Float32Array.from({ length: n }, (_, i) => i / parts.fps)), componentType: 5126, count: n, type: 'SCALAR', min: [0], max: [Math.fround((n - 1) / parts.fps)] }) - 1; samplers.push({ input: time, output: accessors.push({ bufferView: put(a), componentType: 5126, count: n, type: w === 4 ? 'VEC4' : 'VEC3' }) - 1, interpolation: 'LINEAR' }); channels.push({ sampler: samplers.length - 1, target: { node, path } }); } if (channels.length) animations.push({ name: 'Animation', samplers, channels }); }
  const s = Math.SQRT1_2, root = nodes.push({ name: 'Modler', rotation: [-s, 0, 0, s], ...(scale !== 1 ? { scale: [scale, scale, scale] } : {}), children: nodes.map((_, i) => i).filter(i => !kidIds.has(i)) }) - 1, json = { asset: { version: '2.0', generator: 'Modler' }, scene: 0, scenes: [{ nodes: [root] }], nodes, buffers: [{ byteLength: at }] };
  for (const [k, l] of Object.entries({ bufferViews: views, accessors, meshes, materials, skins, animations, cameras, images, textures, samplers: textures.length ? [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] : [] })) if (l.length) json[k] = l; if (!at) delete json.buffers; if (used.size) json.extensionsUsed = [...used]; if (lights.length) json.extensions = { KHR_lights_punctual: { lights } };
  let j = new TextEncoder().encode(JSON.stringify(json)); if (j.length % 4) { const q = new Uint8Array(j.length + 4 - j.length % 4).fill(32); q.set(j); j = q; }
  const out = new Uint8Array(20 + j.length + (at ? 8 + at : 0)), d = new DataView(out.buffer); d.setUint32(0, 0x46546C67, true); d.setUint32(4, 2, true); d.setUint32(8, out.length, true); d.setUint32(12, j.length, true); d.setUint32(16, 0x4E4F534A, true); out.set(j, 20);
  if (at) { let o = 20 + j.length; d.setUint32(o, at, true); d.setUint32(o + 4, 0x004E4942, true); o += 8; for (const c of chunks) { out.set(c, o); o += c.length; } } return out;
}
