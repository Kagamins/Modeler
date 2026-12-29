// Where the points of a changed mesh came from. A map gives every point up to four
// source points and their shares, so colours follow a mesh through edits and modifiers.
// null stands for "the same points in the same order".
import { edgeMap } from './mesh.js';
const blank = n => ({ I: new Uint32Array(n * 4), W: new Float32Array(n * 4) });

// How a tool or modifier laid out its points: [{ m, h }], one entry per step in between.
const VIA = new WeakMap();
export const via = (r, ...l) => { VIA.set(r.v, l); return r; };
export const viaOf = r => VIA.get(r.v) || [{ m: r }];

// Hints: { mod: n } point j copies j % n. { head: n } the first n are the old ones.
// { of: j => i } any other rule, with -1 for "work it out".
export function carry(map, src, dst, h) {
  if (dst.v === src.v) return map; const n = dst.v.length, N = src.v.length, from = new Int32Array(n).fill(-1), S = src.v, D = dst.v; let left = 0, hit = 0, same = n === N;
  if (h?.mod) for (let j = 0; j < n; j++) from[j] = j < (h.to ?? n) ? j % h.mod : -1; else if (h?.head) for (let j = 0; j < Math.min(n, h.head); j++) from[j] = j; else if (h?.of) for (let j = 0; j < n; j++) from[j] = h.of(j) ?? -1;
  else { let k = 0; if (same) while (k < n && S[k] === D[k]) k++; if (same && k === n) return map; const at = new Map(); for (let i = 0; i < N; i++) if (!at.has(S[i])) at.set(S[i], i); for (let j = 0; j < n; j++) { const i = same && S[j] === D[j] ? j : at.get(D[j]); if (i !== undefined) { from[j] = i; hit++; } } if (same && (h?.keep || src.f === dst.f || hit < n * .02)) for (let j = 0; j < n; j++) from[j] = j; }
  for (let j = 0; j < n; j++) if (from[j] < 0 || from[j] >= N) { from[j] = -1; left++; } else if (from[j] !== j) same = false; if (!left && same) return map;
  const o = blank(n), known = new Uint8Array(n), put = (j, i) => { if (!map) { o.I[j * 4] = i; o.W[j * 4] = 1; } else for (let q = 0; q < 4; q++) { o.I[j * 4 + q] = map.I[i * 4 + q]; o.W[j * 4 + q] = map.W[i * 4 + q]; } known[j] = 1; };
  for (let j = 0; j < n; j++) if (from[j] >= 0) put(j, from[j]); if (!left) return o;
  const I = [], W = [], blend = (j, l, w) => { I.length = W.length = 0; l.forEach((k, x) => { const s = w ? w[x] : 1; for (let q = k * 4; q < k * 4 + 4; q++) { const v = o.W[q] * s; if (!v) continue; const y = I.indexOf(o.I[q]); if (y < 0) { I.push(o.I[q]); W.push(v); } else W[y] += v; } }); keep(j); };
  const keep = j => { let s = 0; for (let q = 0; q < 4 && I.length; q++) { let b = 0; for (let x = 1; x < W.length; x++) if (W[x] > W[b]) b = x; o.I[j * 4 + q] = I[b]; s += o.W[j * 4 + q] = W[b]; I.splice(b, 1); W.splice(b, 1); } if (s) for (let q = j * 4; q < j * 4 + 4; q++) o.W[q] /= s; };
  // New points take after the old ones they are joined to, ring by ring.
  const { at, to } = edgeMap(dst).near; let todo = []; if (left < n && (h || hit > N * .5)) { for (let j = 0; j < n; j++) if (!known[j]) todo.push(j);
    while (todo.length) { const got = [], rest = []; for (const j of todo) { const l = []; for (let k = at[j]; k < at[j + 1]; k++) if (known[to[k]]) l.push(to[k]); l.length ? got.push([j, l]) : rest.push(j); } if (!got.length) break; for (const [j, l] of got) blend(j, l); for (const [j] of got) known[j] = 1; todo = rest; } }
  else for (let j = 0; j < n; j++) if (!known[j]) todo.push(j); if (!todo.length || !N) return o;
  const g = grid(S); for (const j of todo) { const l = g(D[j]), t = l.map(q => 1 / (q[0] + 1e-12)); I.length = W.length = 0; l.forEach(([, i], x) => { for (let q = 0; q < (map ? 4 : 1); q++) { const a = map ? map.I[i * 4 + q] : i, v = (map ? map.W[i * 4 + q] : 1) * t[x]; if (!v) continue; const y = I.indexOf(a); if (y < 0) { I.push(a); W.push(v); } else W[y] += v; } }); keep(j); } return o;
}
// The three nearest points, as [squared distance, index].
export function grid(V) {
  const lo = [1e99, 1e99, 1e99], hi = [-1e99, -1e99, -1e99]; for (const p of V) for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } const g = Math.max(1, Math.min(64, Math.round(Math.sqrt(V.length / 3)))), cell = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-9) / g, H = new Map(), key = (x, y, z) => (x * 131 + y) * 131 + z, c = (p, k) => Math.max(0, Math.min(g, Math.floor((p[k] - lo[k]) / cell)));
  V.forEach((p, i) => { const k = key(c(p, 0), c(p, 1), c(p, 2)), l = H.get(k); if (l) l.push(i); else H.set(k, [i]); });
  return p => { const x = c(p, 0), y = c(p, 1), z = c(p, 2), out = Math.hypot(...[0, 1, 2].map(k => Math.max(0, lo[k] - p[k], p[k] - hi[k]))), l = []; for (let r = 0; r <= g + 1; r++) { for (let a = Math.max(0, x - r); a <= Math.min(g, x + r); a++) for (let b = Math.max(0, y - r); b <= Math.min(g, y + r); b++) { const side = Math.max(Math.abs(a - x), Math.abs(b - y)) === r; for (let d = side ? Math.max(0, z - r) : z - r; d <= Math.min(g, z + r); d += side ? 1 : 2 * r || 1) { if (d < 0) continue; const q = H.get(key(a, b, d)); if (q) for (const i of q) { const v = V[i], u = (v[0] - p[0]) ** 2 + (v[1] - p[1]) ** 2 + (v[2] - p[2]) ** 2; if (l.length < 3 || u < l[2][0]) { l.push([u, i]); l.sort((m, n) => m[0] - n[0]); if (l.length > 3) l.length = 3; } } } } if (l.length === Math.min(3, V.length) && l.at(-1)[0] <= (Math.max(0, r * cell - out)) ** 2) break; } if (l[0]?.[0] < (cell * 1e-4) ** 2) l.length = 1; return l; };
}
// Colours (or any bytes, four to a point) seen through a map.
export function spread(map, C) { if (!map) return C; const n = map.W.length / 4, o = new Uint8Array(n * 4); for (let i = 0; i < n * 4; i += 4) { let r = 0, g = 0, b = 0, a = 0; for (let q = i; q < i + 4; q++) { const w = map.W[q]; if (!w) continue; const k = map.I[q] * 4; r += C[k] * w; g += C[k + 1] * w; b += C[k + 2] * w; a += C[k + 3] * w; } o[i] = r + .5; o[i + 1] = g + .5; o[i + 2] = b + .5; o[i + 3] = a + .5; } return o; }
