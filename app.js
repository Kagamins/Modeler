// Modler tablet prototype: viewport, touch input, tools and panels.
// Geometry lives in mesh.js. The document is immutable: every change makes a new
// one, so undo is a list of documents and an operator can re-run from its base.
import * as K from './mesh.js';
import * as IO from './io.js';
import * as X from './modifiers.js';
import { remesh } from './solid.js';
import * as MO from './more.js';
import { makeFind } from './find.js';
import { Session, FALLS, HELD, CARRY, BRUSHES, reflections } from './sculpt.js';
import { flatOf, blocksOf, diff, adopt, bySlot, Skin, visible, veiled, faceOf, buried } from './fast.js';
import { makeParts } from './parts.js';
import * as MT from './tools.js';
import { makeLook, WORLD, SKIES, BACKS, MAT, PRESETS, LAMPS, lampMesh, EMPTIES, emptyMesh, toGLB } from './look.js';
import * as U from './uv.js';
import { dress, SHADES, shadeTexture, PAT } from './shaders.js';
import { makeMatTab, patternInk } from './matui.js';
import { makeLayers } from './layerui.js';
import { resizeLayers, packLayers, openLayers } from './layers.js';
import { Board, Stroke, PAINTS, TIPS, tipAt, flood, blank, checker, fromImage, toCanvas, toPNG, resized, fillFaces, uvHit, stampPic, rgb, hexOf } from './paint.js';
import { makeUVEditor, makePicker } from './uvedit.js';
import { makeExport } from './export.js';
import * as RG from './rig.js';
import * as AN from './anim.js';
import * as PL from './poly.js';
import * as VT from './vert.js';
import { makeViews } from './views.js';
import { makePenButtons, PARTS, DRAGS } from './penbtn.js';
import { makeCursor } from './cursor.js';
import { makeKnife } from './knife.js';
import { makeRig, WEIGHTS } from './rigui.js';
import { makeCurves } from './curveui.js';
import { useFill, walk, valid as goodCurve } from './curve.js';
import { makeVPaint, VPAINTS, solid as plainVC } from './vpaint.js';
import { carry, spread } from './vmap.js';
import { makeSpaces, MODES } from './spaces.js';
import { makeOutliner, makeLayout, makeImport, makeModifiers, ALL } from './panels.js';

const $ = id => document.getElementById(id);
let T;
try { T = await import('https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js'); }
catch (e) { $('boot').textContent = 'The 3D library could not load. Check the connection and reopen this page.'; throw e; }

const store = { get(k) { try { return localStorage.getItem('modler.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('modler.' + k, v); } catch { /* private mode */ } } };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ================= icons ================= */
const I = {
  connect: '<path d="M4 5h16v14H4z" opacity=".5"/><path class="h" d="M4 19L20 5"/><circle class="hf" cx="4" cy="19" r="2.200"/><circle class="hf" cx="20" cy="5" r="2.200"/>', rip: '<path d="M4 5h16M4 19h16" opacity=".5"/><path d="M12 5L8 12l4 7"/><path class="h" d="M12 5l5 7-5 7"/><circle class="hf" cx="17" cy="12" r="2"/>', vbevel: '<path d="M4 20V10l6-6h10v16z" opacity=".55"/><path class="h" d="M4 10l6-6" stroke-width="2.600"/><circle class="hf" cx="4" cy="10" r="2"/><circle class="hf" cx="10" cy="4" r="2"/>', vslide: '<path d="M4 18L20 6" opacity=".55"/><circle class="hf" cx="9" cy="14.300" r="2.600"/><path class="h" d="M13 14.500l5-3.700M14.800 9.800l3.400.8-.800 3.500"/>', dissolve: '<path d="M4 5h16v14H4z" opacity=".5"/><circle class="h" cx="12" cy="12" r="3.500" stroke-dasharray="2 2"/>', cursor3: '<circle class="h" cx="12" cy="12" r="6" stroke-dasharray="3 2.500"/><path d="M12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5"/>', sphere: '<rect x="4" y="4" width="16" height="16" opacity=".5"/><circle class="h" cx="12" cy="12" r="8"/>', shear: '<path d="M4 19h12l4-14H8z"/><path class="h" d="M9 9.500h8"/>', line: '<circle class="hf" cx="4.500" cy="12" r="2"/><circle class="hf" cx="12" cy="12" r="2"/><circle class="hf" cx="19.500" cy="12" r="2"/><path d="M4.500 12h15" opacity=".6"/>', ruler: '<path d="M3.500 15.500l12-12 5 5-12 12z"/><path class="h" d="M7 12l2 2M10 9l2 2M13 6l2 2"/>', pivot: '<circle class="hf" cx="12" cy="12" r="2.500"/><path d="M4 9a8.500 8.500 0 0 1 16 0M20 15a8.500 8.500 0 0 1-16 0" opacity=".8"/>',
  crease: '<path class="h" d="M4 9l8-5 8 5v7l-8 5-8-5z"/><path d="M12 4v17"/><path class="hf" d="M10.500 11h3l-1.500 5z"/>', views: '<rect x="3" y="4" width="18" height="16" rx="2"/><path class="h" d="M12 4v16M3 12h18"/>', slow: '<path d="M4 17a8 8 0 0 1 16 0"/><path class="h" d="M12 17l-5-3"/>', big: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  bones: '<path d="M12 3l3 4-3 14-3-14z"/><path class="h" d="M9 7h6"/><circle class="hf" cx="12" cy="3" r="1.800"/><circle class="hf" cx="12" cy="21" r="1.800"/>', pose: '<circle cx="12" cy="4.500" r="2.200"/><path d="M12 7v7M12 14l-4 6.500M12 14l4.500 6"/><path class="h" d="M12 9L5 6.500M12 9l6-1 2-4.500"/>', weight: '<path d="M4 18c4-1 5-10 9-10s4 6 7 7"/><circle class="hf" cx="13" cy="8" r="3"/><path d="M4 21h16" opacity=".5"/>', play: '<path class="s" d="M7 4.500l13 7.500-13 7.500z"/>', pause: '<path class="s" d="M6.500 5h4v14h-4zM13.500 5h4v14h-4z"/>', toStart: '<path d="M6 5v14"/><path class="s" d="M19 5v14L8.500 12z"/>', prevKey: '<path d="M14 6l-6 6 6 6"/><path class="hf" d="M19 9.500l2.500 2.500-2.500 2.500-2.500-2.500z"/>', nextKey: '<path d="M10 6l6 6-6 6"/><path class="hf" d="M5 9.500L7.500 12 5 14.500 2.500 12z"/>', key: '<path d="M12 3.500l7 8.500-7 8.500L5 12z"/><path class="hf" d="M12 8l3.300 4-3.300 4-3.300-4z"/>', left: '<path d="M14 7l-5 5 5 5"/>', link: '<circle cx="6" cy="7" r="2.500"/><circle class="h" cx="18" cy="17" r="2.500"/><path d="M8.500 7H13a3 3 0 0 1 3 3v4.500"/>', ik: '<path d="M4 20l5-9 8-2"/><circle class="s" cx="9" cy="11" r="1.600"/><circle class="h" cx="18.500" cy="8.500" r="3"/>', bind: '<path d="M12 4l2.500 3.500L12 20 9.500 7.500z"/><path class="h" d="M7 5C3.500 8 3.500 16 7 19M17 5c3.500 3 3.500 11 0 14"/>', drawbone: '<path d="M5 19L16 8"/><circle class="s" cx="5" cy="19" r="2"/><circle class="hf" cx="17" cy="7" r="2.500"/><path class="h" d="M19 13v5M16.500 15.500h5"/>', smear: '<path d="M4 17c4 0 5-3 8-6s5-5 8-5"/><path class="h" d="M4 21c5 0 8-3 11-6"/><circle class="hf" cx="19" cy="6" r="2.500"/>', lighter: '<circle class="hf" cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2 2M16.400 16.400l2 2M18.400 5.600l-2 2M7.600 16.400l-2 2"/>', darker: '<path class="s" d="M20 14A8.500 8.500 0 1 1 10 4a7 7 0 0 0 10 10z"/>', wSet: '<path d="M4 18h5V8h7v10h4"/><path class="h" d="M9 4.500h7"/>', scatter: '<circle class="hf" cx="6" cy="8" r="2.200"/><circle class="hf" cx="16" cy="6" r="1.600"/><circle class="hf" cx="12" cy="13" r="2.600"/><circle class="hf" cx="19" cy="15" r="1.800"/><path d="M3 20h18"/>', pipes: '<path d="M4 6h9a4 4 0 0 1 4 4v10"/><path class="h" d="M4 11h6a2 2 0 0 1 2 2v7"/>', blocks: '<path d="M4 20V12h8v8zM12 20v-8h8v8zM8 12V4h8v8z"/>', slice: '<path d="M5 9l7-4 7 4v3M5 15v2l7 4 7-4v-2"/><path class="h" d="M2 14l20-4"/>', build: '<path d="M4 20h16M4 20v-5h5v5M9 15h5v5M4 15v-5h5v5"/><path class="h" stroke-dasharray="2 2" d="M14 15h5v5M9 10h5v5"/>', stretch: '<path class="h" d="M12 9V3M9 5.500L12 3l3 2.500M12 15v6M9 18.500l3 2.500 3-2.500"/><path d="M6 9h12v6H6z"/>', skew: '<path d="M4 19h11l5-14H9z"/>', wave: '<path d="M3 12c3-8 6-8 9 0s6 8 9 0"/>', wrap: '<circle cx="12" cy="13" r="5"/><path class="h" d="M3 14c0-13 18-13 18 0"/>', magnet: '<path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4z"/><path class="h" d="M6 8h4M14 8h4"/>', vcol: '<path d="M12 4l8 5v7l-8 4-8-4V9z"/><circle class="hf" cx="12" cy="4" r="2"/><circle class="hf" cx="4" cy="9" r="2"/><circle class="hf" cx="20" cy="16" r="2"/>', wAdd: '<path d="M4 17c4 0 5-7 8-7s4 7 8 7"/><path class="h" d="M12 3v5M9.500 5.500h5"/>', wSub: '<path d="M4 9c4 0 5 7 8 7s4-7 8-7"/><path class="h" d="M9.500 5.500h5"/>',
  unseam: '<path d="M5 7l7-3 7 3v10l-7 3-7-3zM5 7l7 3 7-3" opacity=".5"/><path class="h" d="M12 10v2M12 18v2M9 13l6 4M15 13l-6 4"/>', path: '<path d="M4 18h5v-6h6V6h5" stroke-dasharray="3 2.500" opacity=".7"/><circle class="hf" cx="4.500" cy="18" r="2.200"/><circle class="hf" cx="19.500" cy="6" r="2.200"/>', edges: '<path d="M5 7l7-3 7 3v10l-7 3-7-3z" opacity=".45"/><path class="h" d="M5 7l7 3 7-3M12 10v10" stroke-width="2.600"/>', faces: '<path d="M4 4h16v16H4zM12 4v16M4 12h16" opacity=".6"/><path class="hf" d="M4 4h8v8H4z" opacity=".8"/>', offset: '<path d="M4 6l16-2v16L4 18z" opacity=".5"/><path d="M12 5v14"/><path class="h" d="M9 5.500v13M15 4.700v14.600"/>', arrange: '<path d="M4 4v16"/><path d="M7 6h12v4H7z"/><path class="h" d="M7 14h7v4H7z"/>',
  lamp: '<circle class="h" cx="12" cy="10" r="5"/><path d="M10 15v3h4v-3M10.500 20.500h3M12 2v1.500M4.500 10H3M21 10h-1.500M6 4l1.200 1.200M18 4l-1.200 1.200"/>', cam: '<rect x="3" y="8" width="12" height="9" rx="1.500"/><path class="h" d="M15 12l6-3.500v8L15 13.500"/>', render: '<circle cx="12" cy="12" r="8.500"/><path class="s" d="M5 16.500A8.500 8.500 0 0 0 20.300 10 12 12 0 0 1 5 16.500z"/><circle class="hf" cx="9.500" cy="8.500" r="1.800"/>',
  slide: '<path d="M4 6l16-2v14L4 20z" opacity=".55"/><path class="h" d="M12 5v14M15 12h4M17.300 9.800l2.200 2.200-2.200 2.200"/>', poke: '<rect x="4" y="4" width="16" height="16"/><path class="h" d="M4 4l16 16M20 4L4 20"/>', tris: '<rect x="4" y="4" width="16" height="16"/><path class="h" d="M4 20L20 4"/>', ball: '<circle cx="12" cy="12" r="8.500"/><ellipse cx="12" cy="12" rx="8.500" ry="3"/><ellipse cx="12" cy="12" rx="3" ry="8.500"/>',
  mirror: '<path d="M12 3v18" stroke-dasharray="2.500 2.500"/><path d="M9 7L3.500 17H9z"/><path class="h" d="M15 7l5.500 10H15z"/>', bool: '<rect x="3.500" y="3.500" width="12" height="12" rx="1"/><circle class="h" cx="15" cy="15" r="5.500"/>', array: '<rect x="3" y="8" width="5" height="8"/><rect class="h" x="10" y="8" width="5" height="8"/><path class="h" d="M17 8h4v8h-4z" opacity=".55"/>', radial: '<circle cx="12" cy="4.500" r="2.200"/><circle class="h" cx="18.500" cy="8.300" r="2.200"/><circle class="h" cx="18.500" cy="15.700" r="2.200"/><circle cx="12" cy="19.500" r="2.200"/><circle cx="5.500" cy="15.700" r="2.200"/><circle cx="5.500" cy="8.300" r="2.200"/>', screw: '<path d="M12 3v18"/><path class="h" d="M6 7c0-2 12-2 12 0S6 10 6 12s12 2 12 0M6 17c0-2 12-2 12 0"/>', wire: '<path d="M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9"/><path class="h" d="M4 17l8-5 8 5M4 8l8 13 8-13"/>', grid: '<rect x="4" y="4" width="16" height="16"/><path class="h" d="M9.300 4v16M14.700 4v16M4 9.300h16M4 14.700h16"/>', decimate: '<path d="M4 19L12 4l8 15z"/><path class="h" d="M8 11.500h8L12 19z"/>', tri: '<rect x="4" y="4" width="16" height="16"/><path class="h" d="M4 20L20 4"/>', twist: '<path d="M7 3c0 6 10 12 10 18"/><path class="h" d="M17 3c0 6-10 12-10 18M8.500 7h7M8.500 17h7"/>', bend: '<path d="M4 20C4 11 11 4 20 4"/><path class="h" d="M10 20c0-6 4-10 10-10"/>', taper: '<path d="M8 4h8l4 16H4z"/><path class="h" d="M12 8v8"/>',
  surface: '<circle cx="12" cy="12" r="8.500"/><path class="hf" d="M12 3.500c5 3 5 14 0 17a8.500 8.500 0 0 0 0-17z"/>', star: '<path d="M12 3.800l2.500 5.200 5.700.800-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800z"/>', spin: '<path d="M4 19a15 15 0 0 1 15-15"/><path class="h" d="M10 19a9 9 0 0 1 9-9M4 19h6M19 4v6M7 9.500l4.500 4M12 5.800l2.700 5.200"/>', bisect: '<path d="M5 7l7-3 7 3v10l-7 3-7-3z" opacity=".55"/><path class="h" d="M3 16L21 7"/>', clean: '<path d="M14 4l-5 9M6 13l6 3.500-3 3.500H4c1.500-2 1.500-4.500 2-7z"/><path class="h" d="M17 12v4M15 14h4M19 18v2M18 19h2"/>',
  bStrips: '<path d="M3 19h18"/><path class="h" d="M5 19l2-4h5l-2 4M10 15l2-4h5l-2 4"/>', bSharp: '<path d="M3 8h6l3 11 3-11h6"/>', bScrape: '<path d="M3 18c2 0 3-5 5-5h8c2 0 3 5 5 5"/><path class="h" d="M6 9h9M12 6l3 3-3 3"/>', bFill: '<path d="M3 9c4 0 5 9 9 9s5-9 9-9"/><path class="h" d="M6.500 11h11"/>', bElastic: '<circle cx="12" cy="14" r="6.500" stroke-dasharray="3 2.500"/><path class="h" d="M12 14V4M9.500 6.500L12 4l2.500 2.500"/>', bSnake: '<path d="M3 20h5c4 0 1-8 5-11 2-1.500 4-1 5-3"/><path class="h" d="M15 5.500l3.500-1.500 1 3.700"/>', bThumb: '<path d="M4 18h16"/><path class="h" d="M6 14c3-5 8-5 11-2M14 8.500l3.500 3.700-4.800 1.300"/>', bNudge: '<path d="M4 18h16M4 12c2-3 4-3 6 0"/><path class="h" d="M12 12h8M17 9l3 3-3 3"/>', bSlip: '<path d="M4 7h16M4 17h16M7 4v16M17 4v16" opacity=".5"/><path class="h" d="M7 12h10M14 9.500l3 2.500-3 2.500"/>',
  bDraw: '<path d="M3 18h4c2 0 2.500-7 5-7s3 7 5 7h4"/><path class="h" d="M12 8V3M9.500 5.300L12 2.800l2.500 2.500"/>', bClay: '<path d="M3 18h18"/><path class="h" d="M6 18v-4h12v4M9 14v-3.500h6V14"/>', bCrease: '<path d="M3 8c5 0 7 2 9 10 2-8 4-10 9-10"/><path class="h" d="M12 3v7M9.700 7.800L12 10l2.300-2.200"/>', bFlat: '<path d="M3 17c3 0 4-4 9-4s6 4 9 4" opacity=".55"/><path class="h" d="M4 9h16"/>', sculpt: '<path d="M4 20c1-6 4-9 8-9s4-5 8-7"/><circle class="hf" cx="13" cy="11" r="3"/>', invert: '<circle cx="12" cy="12" r="8.500"/><path class="s" d="M12 3.500a8.500 8.500 0 0 1 0 17z"/>', wireobj: '<path d="M5 7l7-3 7 3v10l-7 3-7-3zM5 7l7 3 7-3M12 10v10" stroke-dasharray="2 2.500"/>',
  knife: '<path class="h" d="M4 20L20 4"/><path d="M4 9l6-5 10 9-4 7H6z" opacity=".55"/>', bridge: '<ellipse cx="6" cy="12" rx="2.500" ry="7"/><ellipse cx="18" cy="12" rx="2.500" ry="7"/><path class="h" d="M6 5h12M6 19h12"/>', fatten: '<rect x="8" y="8" width="8" height="8"/><path class="h" d="M12 6V2.500M12 18v3.500M6 12H2.500M18 12h3.500"/>', relax: '<path d="M3 15l4-7 4 8 4-9 5 7" opacity=".5"/><path class="h" d="M3 13c5-5 11 4 18-1"/>', split: '<path d="M4 8l5-2v10l-5 2z"/><path class="h" d="M14 8l6-2v10l-6 2z"/>', image: '<rect x="3.500" y="5" width="17" height="14" rx="1.500"/><path d="M4 17l5-5 4 4 3-3 4 4"/><circle class="s" cx="15.500" cy="9.500" r="1.500"/>',
  folder: '<path d="M3.500 7V5.500h6L11.500 8h9v11h-17z"/>', addfolder: '<path d="M3.500 7V5.500h6L11.500 8h9v11h-17z"/><path d="M12 11v5M9.500 13.500h5"/>', search: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/>', lock: '<rect x="5.500" y="11" width="13" height="9" rx="1.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', unlock: '<rect x="5.500" y="11" width="13" height="9" rx="1.500"/><path d="M8 11V8a4 4 0 0 1 7.500-2"/>', down: '<path d="M7 10l5 5 5-5"/>', right: '<path d="M10 7l5 5-5 5"/>', layout: '<rect x="3.500" y="4.500" width="17" height="15" rx="1.500"/><path d="M8 4.500v15M15 4.500v15M15 12h5.500"/>', pencil: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>', reset: '<path d="M5 12a7 7 0 1 0 2.500-5.300"/><path d="M4.500 4.500v4h4"/>',
  pDraw: '<path d="M14 5l5 5-7 7-5-5z"/><path class="hf" d="M7 12l5 5c-2 3-5 3.500-8 3 1.500-1 .500-5 3-8z"/>', pGrad: '<path d="M4 5h16v14H4z"/><path class="hf" d="M4 5h5v14H4z"/><path class="h" d="M12 5v14M15.500 5v14" stroke-dasharray="2 2.500"/>', pClone: '<circle cx="8" cy="15" r="4.500" stroke-dasharray="2.500 2.200"/><circle class="h" cx="16" cy="9" r="4.500"/><path class="h" d="M16 7v4M14 9h4"/>', adjust: '<path d="M5 7h14M5 12h14M5 17h14"/><circle class="hf" cx="9" cy="7" r="2.200"/><circle class="hf" cx="15" cy="12" r="2.200"/><circle class="hf" cx="8" cy="17" r="2.200"/>', layers: '<path d="M12 4l8 4-8 4-8-4z"/><path class="h" d="M4 12l8 4 8-4M4 16l8 4 8-4"/>', pAir: '<path d="M9 9h7v11H9zM10.500 9V6h4v3"/><circle class="hf" cx="5" cy="5" r="1.200"/><circle class="hf" cx="4" cy="9" r="1.200"/><circle class="hf" cx="7.500" cy="7" r=".9"/><circle class="hf" cx="7" cy="3" r=".9"/>', pErase: '<path d="M4 14l9-9 7 7-8 8H8z"/><path class="h" d="M9 9.500l6.500 6.500"/>', pFill: '<path d="M4 12l8-8 8 8-8 8z"/><path class="hf" d="M5 12.500h14L12 19z"/><path class="h" d="M20.500 16.500v2.500"/>', pPick: '<path d="M13 7l4 4-9 9H4v-4z"/><path class="h" d="M12 6l6 6M15 5l4 4 1.500-1.500a2.500 2.500 0 0 0-4-4z"/>', brush: '<path d="M14 5l5 5-7 7-5-5z"/><path class="hf" d="M7 12l5 5c-2 3-5 3.500-8 3 1.500-1 .500-5 3-8z"/>', uv: '<rect x="4" y="4" width="16" height="16"/><path class="h" d="M7 16l3-8 8 1-2 8z"/><path d="M4 9h2M4 14h2M9 4v2M14 4v2" opacity=".6"/>', seam: '<path d="M5 7l7-3 7 3v10l-7 3-7-3zM5 7l7 3 7-3" opacity=".5"/><path class="h" d="M12 10v10" stroke-dasharray="2.500 2"/>', lines: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8M8 6l8 4v8M16 6L8 10v8M4 12l8 4 8-4"/>',
  paint: '<path d="M14 5l5 5-7 7-5-5z"/><path class="hf" d="M7 12l5 5c-2 3-5 3.500-8 3 1.500-1 .500-5 3-8z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', side: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M14 5v14"/>',
  v: '<path d="M5 7l7-3 7 3v10l-7 3-7-3z" opacity=".45"/><circle class="hf" cx="12" cy="11" r="3"/>', e: '<path d="M5 7l7-3 7 3v10l-7 3-7-3z" opacity=".45"/><path class="h" d="M12 10v10" stroke-width="3"/>', f: '<path d="M5 7l7-3 7 3v10l-7 3-7-3z" opacity=".45"/><path class="hf" d="M5 7l7 3v10l-7-3z"/>',
  move: '<path d="M12 3v18M3 12h18M9.5 5.5L12 3l2.500 2.500M9.500 18.500L12 21l2.500-2.500M5.500 9.500L3 12l2.500 2.500M18.500 9.500L21 12l-2.500 2.500"/>',
  rotate: '<path d="M19.500 12a7.500 7.500 0 1 1-2.400-5.500"/><path d="M17.500 2.800v4h-4"/>', scale: '<rect x="4" y="12" width="8" height="8" rx="1"/><path d="M13 11l7-7M14.500 4H20v5.500"/>',
  extrude: '<path d="M4 13h16v7H4z"/><path class="h" d="M12 13V4M8.800 7L12 3.800 15.200 7"/>', inset: '<rect x="3.500" y="3.500" width="17" height="17" rx="1"/><rect class="h" x="8.500" y="8.500" width="7" height="7"/><path d="M3.500 3.500l5 5M20.500 3.500l-5 5M3.500 20.500l5-5M20.500 20.500l-5-5" opacity=".6"/>',
  bevel: '<path d="M4 20V11M13 4h7v16H4"/><path class="h" d="M4 11c0-4 4-7 9-7"/>', loop: '<path d="M4 7l8-3 8 3v10l-8 3-8-3z"/><path class="h" d="M4 12l8 3 8-3"/>',
  fill: '<path class="hf" d="M6 7l12-1 1 11-13 1z" opacity=".7"/><circle class="s" cx="6" cy="7" r="2"/><circle class="s" cx="18" cy="6" r="2"/><circle class="s" cx="19" cy="17" r="2"/><circle class="s" cx="6" cy="18" r="2"/>',
  del: '<path d="M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13"/>', more: '<circle class="s" cx="5" cy="12" r="1.800"/><circle class="s" cx="12" cy="12" r="1.800"/><circle class="s" cx="19" cy="12" r="1.800"/>',
  add: '<path d="M12 5v14M5 12h14"/>', dup: '<rect x="4" y="8" width="12" height="12" rx="1.500"/><path d="M8 8V4h12v12h-4"/>',
  undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a5.500 5.500 0 0 1 0 11h-3"/>', redo: '<path d="M16 5l4 4-4 4"/><path d="M20 9H10a5.500 5.500 0 0 0 0 11h3"/>',
  shift: '<path d="M12 4l8 8h-4v7H8v-7H4z"/>', snap: '<path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4"/>', box: '<rect x="4" y="5" width="16" height="14" stroke-dasharray="3 3"/>',
  xray: '<path d="M5 8l7-3 7 3v9l-7 3-7-3z"/><path d="M5 17l7-3 7 3M12 5v9" stroke-dasharray="2 2.500"/>', prop: '<circle cx="12" cy="12" r="8.500" stroke-dasharray="3 3"/><circle class="s" cx="12" cy="12" r="3"/>',
  persp: '<path d="M4 6l16 3v6L4 18z"/><path d="M12 7.500v9"/>', ortho: '<rect x="4" y="6" width="16" height="12"/><path d="M12 6v12"/>', frame: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle class="s" cx="12" cy="12" r="2.500"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', ok: '<path d="M5 13l4.500 4.500L19 7"/>', eye: '<path d="M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.500"/>', mask: '<circle cx="12" cy="12" r="8.500"/><path class="h" d="M12 3.500a8.500 8.500 0 0 1 0 17z" style="fill:currentColor"/>', masks: '<circle cx="9.500" cy="9.500" r="6"/><path class="h" d="M9.500 3.500a6 6 0 0 1 0 12z" style="fill:currentColor"/><path d="M14 19h7M17.500 15.500v7"/>', noeye: '<path d="M3 12s3.500-6 9-6 9 6 9 6M5 19L19 5"/>',
  merge: '<path d="M4 4l5.500 5.500M20 4l-5.500 5.500M4 20l5.500-5.500M20 20l-5.500-5.500"/><circle class="hf" cx="12" cy="12" r="3"/>', sub: '<rect x="4" y="4" width="16" height="16"/><path class="h" d="M12 4v16M4 12h16"/>',
  curve: '<path d="M4 18C4 8 13 20 14 10"/><path class="h" d="M7 6h14"/><circle class="hf" cx="14" cy="6" r="2"/><circle class="s" cx="7" cy="6" r="1.400"/><circle class="s" cx="21" cy="6" r="1.400"/>', handle: '<path d="M4 19L20 5"/><circle class="hf" cx="12" cy="12" r="2.400"/><circle cx="4.500" cy="18.500" r="1.800"/><circle cx="19.500" cy="5.500" r="1.800"/>', text: '<path d="M5 7V4.500h14V7M12 4.500v15M9 19.500h6"/>', empty: '<path d="M12 3v18M3 12h18M6 6l12 12"/>',
  save: '<path d="M12 4v11M7.500 11L12 15.500 16.500 11M4 20h16"/>', open: '<path d="M12 15.500V4.500M7.500 9L12 4.500 16.500 9M4 20h16"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700"/><circle class="s" cx="12" cy="16.800" r="1"/>',
  flip: '<path d="M8 6L4 10l4 4M16 6l4 4-4 4M4 10h16"/>', smooth: '<circle cx="12" cy="12" r="8.500"/><path d="M7 9a6 6 0 0 1 4-3"/>', edit: '<path d="M5 7l7-3 7 3v10l-7 3-7-3zM5 7l7 3 7-3M12 10v10"/><circle class="hf" cx="12" cy="10" r="2.500"/>', cube: '<path d="M5 7l7-3 7 3v10l-7 3-7-3zM5 7l7 3 7-3M12 10v10"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>'
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

/* ================= document ================= */
const COLORS = ['#c9c6c0', '#d9794f', '#d8b04a', '#7fa86a', '#5e97b8', '#8b78b8', '#c56b86', '#55575c'];
let uid = 1;
const newObj = (name, mesh, x = {}) => ({ id: uid++, name, mesh, pos: [0, 0, 0], quat: [0, 0, 0, 1], scl: [1, 1, 1], mods: [], shade: 'flat', color: COLORS[0], hidden: false, ...x });
const S = (mode, it = []) => ({ mode, set: new Set(it) });
function freshDoc() { const o = newObj('Cube', K.primitive('cube')); return { objs: [o], cols: [], active: o.id, osel: new Set([o.id]), mode: 'edit', sel: S('f', [1]) }; }
let doc = freshDoc(), undoStack = [], redoStack = [], op = null;
const active = (d = doc) => d.objs.find(o => o.id === d.active);
const withObj = (d, id, patch) => ({ ...d, objs: d.objs.map(o => o.id === id ? { ...o, ...patch } : o) });
// Blender-style names: Cube, Cube.001, Cube.002
function freeName(name, used = new Set(doc.objs.map(o => o.name))) { const b = name.replace(/\.\d{3}$/, ''); let n = name, i = 1; while (used.has(n)) n = b + '.' + String(i++).padStart(3, '0'); used.add(n); return n; }
const bare = o => !!(o.img || o.lamp || o.eye || o.rig || o.empty), sign = o => !!(o.lamp || o.eye || o.empty); // no mesh of its own: pictures, skeletons, and signs for lights, cameras and empties
useFill((o, h) => { const v = l => l.map(p => new T.Vector2(p[0], p[1])); return T.ShapeUtils.triangulateShape(v(o), h.map(v)); });
const hid = (o, d = doc) => o.hidden || (o.col != null && !!d.cols.find(c => c.id === o.col)?.hidden);
const pickedObjs = (d = doc) => d.objs.filter(o => d.osel.has(o.id) && !hid(o, d));

const extra = (m, k, fn) => m.f.some(f => f[k]) ? { [k]: m.f.map(f => f[k] ? fn(f[k]) : 0) } : {}, plainMesh = m => ({ v: m.v.map(p => p.map(x => +x.toFixed(5))), f: m.f.map(f => f.slice()), e: m.e, ...extra(m, 'uv', l => l.map(x => +x.toFixed(6))), ...extra(m, 'sm', l => l), ...(m.f.some(f => f.mt) ? { mt: m.f.map(f => f.mt || 0) } : {}), ...(m.f.some(f => f.hd) ? { hd: m.f.map(f => f.hd || 0) } : {}) });
// Typed arrays go into IndexedDB several times faster than nested lists.
const packed = new WeakMap(); function tightMesh(m) { let t = packed.get(m); if (!t) { const n = m.f.length, c = new Uint16Array(n), i = new Uint32Array(m.f.reduce((a, f) => a + f.length, 0)); let k = 0; m.f.forEach((f, x) => { c[x] = f.length; for (const y of f) i[k++] = y; }); const p = new Float64Array(m.v.length * 3); m.v.forEach((q, x) => { p[x * 3] = q[0]; p[x * 3 + 1] = q[1]; p[x * 3 + 2] = q[2]; }); let u = null, s = null; if (m.f.some(f => f.uv || f.sm)) { u = new Float32Array(k * 2).fill(NaN); s = new Uint8Array(k); k = 0; for (const f of m.f) { if (f.uv) u.set(f.uv, k * 2); if (f.sm) s.set(f.sm, k); k += f.length; } } packed.set(m, t = { p, c, i, e: m.e, u, s, mt: m.f.some(f => f.mt) ? Uint8Array.from(m.f, f => f.mt || 0) : null, hd: m.f.some(f => f.hd) ? Uint8Array.from(m.f, f => f.hd || 0) : null }); } return t; }
const looseMesh = t => { if (t.v) { for (const k of ['uv', 'sm']) if (t[k]) t.f.forEach((f, i) => { const l = t[k][i]; if (Array.isArray(l) && l.length === f.length * (k === 'uv' ? 2 : 1) && l.every(Number.isFinite)) f[k] = l; }); if (t.mt) t.f.forEach((f, i) => { const k = t.mt[i]; if (Number.isInteger(k) && k > 0 && k < 64) f.mt = k; }); if (t.hd) t.f.forEach((f, i) => { if (t.hd[i]) f.hd = 1; }); return { v: t.v, f: t.f, e: t.e }; } const v = [], f = []; for (let k = 0; k < t.p.length; k += 3) v.push([t.p[k], t.p[k + 1], t.p[k + 2]]); let k = 0; for (const n of t.c) { const q = []; for (let j = 0; j < n; j++) q.push(t.i[k++]); if (t.u && t.u[(k - n) * 2] === t.u[(k - n) * 2]) q.uv = [...t.u.subarray((k - n) * 2, k * 2)]; if (t.s) { const l = [...t.s.subarray(k - n, k)]; if (l.some(Boolean)) q.sm = l; } if (t.mt?.[f.length]) q.mt = t.mt[f.length]; if (t.hd?.[f.length]) q.hd = 1; f.push(q); } return { v, f, e: t.e }; };
const to64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }, from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const pack = (d, mesh = plainMesh) => ({ fr: d.fr, time: d.time, c3: d.c3, bsel: [...d.bsel || []], bact: d.bact, objs: d.objs.map(o => ({ ...o, mesh: mesh(o.mesh), ...(o.vc ? { vc: mesh === plainMesh ? to64(fitVC(o) || new Uint8Array()) : fitVC(o) || undefined } : {}), ...(o.mk ? { mk: mesh === plainMesh ? to64(fitMask(o) || new Uint8Array()) : fitMask(o) || undefined } : {}), ...(o.skin && mesh === plainMesh ? { skin: { rig: o.skin.rig, I: [...o.skin.I], W: Array.from(o.skin.W, x => +x.toFixed(4)) } } : {}) })), cols: d.cols, world: d.world, active: d.active, osel: [...d.osel], mode: d.mode, sel: [d.sel.mode, [...d.sel.set]] });
function unpack(s) {
  if (!s?.objs || !Array.isArray(s.objs)) return null;
  const cols = s.cols || []; uid = Math.max(0, ...s.objs.map(o => o.id), ...cols.map(c => c.id), ...s.objs.flatMap(o => (o.mods || []).map(m => m.id))) + 1;
  return { objs: s.objs.map(o => ({ ...X.migrate(o, () => uid++), mesh: looseMesh(o.mesh), ...(o.curve ? { curve: goodCurve(o.curve) ? o.curve : undefined } : {}), ...(o.slots ? { slots: Array.isArray(o.slots) ? o.slots.slice(0, 63).map(q => ({ name: String(q.name).slice(0, 60), color: /^#[0-9a-f]{6}$/i.test(q.color) ? q.color : '#c9c6c0', ...(q.mat ? { mat: q.mat } : {}) })) : undefined } : {}), ...(o.vc ? { vc: typeof o.vc === 'string' ? from64(o.vc) : o.vc } : {}), ...(o.mk ? { mk: typeof o.mk === 'string' ? from64(o.mk) : o.mk } : {}), ...(o.skin ? { skin: { rig: o.skin.rig, I: Uint16Array.from(o.skin.I), W: Float32Array.from(o.skin.W) } } : {}) })), fr: s.fr, time: s.time, ...(Array.isArray(s.c3) && s.c3.length === 3 && s.c3.every(Number.isFinite) ? { c3: s.c3 } : {}), bsel: new Set(s.bsel || []), bact: s.bact, cols, world: s.world, active: s.active, osel: new Set(s.osel), mode: s.mode, sel: S(s.sel[0], s.sel[1]) };
}
// Scenes go to IndexedDB, because imported meshes outgrow localStorage.
const db = new Promise(ok => { try { const q = indexedDB.open('modler', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch { ok(null); } });
const kv = async (mode, fn) => { const d = await db; if (!d) return undefined; return new Promise(ok => { try { const q = fn(d.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => ok(q.result); q.onerror = () => ok(undefined); } catch { ok(undefined); } }); };
const settled = () => op && op.phase !== 'done' ? op.base : doc;
let saveTimer = 0; const save = async () => { if (live()) { saveTimer = setTimeout(save, 700); return; } const d = settled(); if (await kv('readwrite', s => s.put(pack(d, tightMesh), 'doc')) === undefined) store.set('doc', JSON.stringify(pack({ ...d, objs: d.objs.map(({ tex, lay, ...o }) => o) }))); };
function changed() {
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 700);
  refresh();
}
// Steps share everything they did not change, but each still lists its vertices and faces.
function trim() { let room = 4e7, n = 0; const seen = new Set(); for (let i = undoStack.length - 1; i >= 0 && n < 200; i--, n++) { for (const o of undoStack[i].objs) for (const l of [o.mesh.v, o.mesh.f]) if (!seen.has(l)) { seen.add(l); room -= l.length; } for (const o of undoStack[i].objs) if (o.vc && !seen.has(o.vc)) { seen.add(o.vc); room -= o.vc.length / 8; } const tile = t => { if (t && !seen.has(t)) { seen.add(t); room -= t.length / 4; } }; for (const o of undoStack[i].objs) { if (o.tex && !seen.has(o.tex)) { seen.add(o.tex); o.tex.tiles.forEach(tile); o.tex.dat?.tiles.forEach(tile); } if (o.lay && !seen.has(o.lay.list)) { seen.add(o.lay.list); for (const L of o.lay.list) { L.tiles?.forEach(tile); L.val?.tiles.forEach(tile); for (const m of L.masks || []) { m.tiles?.forEach(tile); m.val?.tiles.forEach(tile); } } } } if (room < 0 && n > 4) break; } if (n < undoStack.length) undoStack.splice(0, undoStack.length - n); }
// The key button in the timeline can be left on: then every change is keyed at the current frame.
const autoKey = (prev, next) => { if (!timeline || !tctx.auto || prev === next) return next; let any = false; const was = new Map(prev.objs.map(o => [o.id, o])), f = Math.round(next.fr ?? 1), objs = next.objs.map(o => { const p = was.get(o.id); if (!p || p === o || p.mesh !== o.mesh || p.par !== o.par) return o; const l = AN.changes(p, o); if (!l.length) return o; any = true; return AN.withKeys(o, l, f); }); return any ? { ...next, fr: f, objs } : next; };
// Links between objects stay true after any change: children of deleted parents keep their
// place, and skin weights follow the mesh when its points change.
function tidy(prev, next) {
  if (prev.objs === next.objs || !next.objs.some(o => o.par || o.skin || o.vc || o.mk || o.curve)) return next; const by = new Map(next.objs.map(o => [o.id, o])), was = new Map(prev.objs.map(o => [o.id, o])); let any = false;
  const objs = next.objs.map(o => { let q = o; if (o.curve) { const old = was.get(o.id); if (old && old.curve === o.curve && old.mesh !== o.mesh) q = { ...q, curve: undefined }; } if (o.par) { const p = by.get(o.par.id); if (!p || (o.par.bone != null && !p.rig?.bones.some(b => b.id === o.par.bone))) q = freed(q, was.has(o.id) ? prev : next); } if (o.skin) { const old = was.get(o.id); if (!by.get(o.skin.rig)?.rig) q = { ...q, skin: undefined }; else if (!old || old.mesh !== o.mesh || old.mods !== o.mods) { const m = evalObj(o); if (old?.skin) skinFor(old, evalObj(old)); const sk = skinFor(o, m, old && old.mesh.f !== o.mesh.f && old.mesh.f.length !== o.mesh.f.length); if (sk !== o.skin) q = { ...q, skin: { ...sk, rig: o.skin.rig } }; } } if (o.vc) { const vc = fitVC(o, prev); if (vc !== o.vc) q = { ...q, vc: vc || undefined }; } if (o.mk) { const mk = fitMask(o, prev); if (mk !== o.mk) q = { ...q, mk: mk || undefined }; } if (q !== o) any = true; return q; }); return any ? { ...next, objs } : next;
}
// Hidden parts are never selected.
function unveil(d) {
  if (d.mode !== 'edit') return d; const o = active(d); if (!o || !d.sel.set.size || !veiled(o.mesh) || d.sel.ok === o.mesh) return d; const m = o.mesh, s = new Set(), shut = buried(m), k = d.sel.mode, em = k === 'e' ? K.edgeMap(visible(m)) : null; for (const i of d.sel.set) if (k === 'f' ? !m.f[i]?.hd : k === 'v' ? !shut[i] : em.has(i)) s.add(i); return { ...d, sel: { mode: k, set: s, ok: m } };
}
function commit(next, label, raw) { // one undoable step
  if (!next || next === doc) return false; next = unveil(tidy(doc, next)); if (!raw) next = autoKey(doc, next);
  undoStack.push(doc); trim(); redoStack = []; op = null; doc = next; changed(); if (label) toast(label); return true;
}
function undo() { if (op?.type === 'knife') { if (knife.back()) return; knife.leave(); op = null; } if (op?.type === 'curveDraw' && op.phase === 'armed') { op = null; } if (op && op.phase !== 'done') return cancelOp(); if (!undoStack.length) return toast('Nothing to undo'); redoStack.push(doc); doc = undoStack.pop(); op = null; changed(); toast('Undo'); }
function redo() { if (op?.type === 'knife' && knife.again()) return; if (op && op.phase !== 'done') return; if (!redoStack.length) return toast('Nothing to redo'); undoStack.push(doc); doc = redoStack.pop(); op = null; changed(); toast('Redo'); }
// Run a mesh function on the object being edited.
function meshEdit(fn, label) {
  settle(); const o = active(); if (!o) return; const r = fn(o.mesh, doc.sel); if (!r) return toast('Nothing to ' + label.toLowerCase());
  commit({ ...withObj(doc, o.id, { mesh: U.inherit(o.mesh, r.mesh) }), sel: r.sel || doc.sel }, label);
}
function needSel() { if (doc.mode === 'edit' ? doc.sel.set.size : boney() ? doc.bsel?.size : pickedObjs().length) return true; toast('Select something first'); return false; }

/* ================= renderer ================= */
const gl = $('gl'), ov = $('ov'), octx = ov.getContext('2d'), nav = $('nav');
let renderer;
try { renderer = new T.WebGLRenderer({ canvas: gl, antialias: true, alpha: true }); }
catch (e) { $('boot').textContent = 'This browser has WebGL turned off, so the viewport cannot draw.'; throw e; }
renderer.setClearColor(0, 0);
gl.style.background = 'radial-gradient(120% 90% at 50% 35%,#47484d,#2c2d31)';
const scene = new T.Scene(), pcam = new T.PerspectiveCamera(40, 1, .01, 1000), ocam = new T.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
let W = 1, H = 1, DPR = 1, cam = pcam; const free = { x: 0, w: 1, t: 0, b: 0 }, area = { x: 0, w: 1, t: 0, b: 0 }; // `area` is what tabs and docked panels leave clear, `free` the view in it that is being worked in
const clearH = () => Math.max(60, H - free.t - free.b), midY = () => free.t + clearH() / 2, tall = () => Math.max(1, clearH() / free.w * .8) * H / clearH();
const FOV = Math.tan(20 * Math.PI / 180);
const view = { t: [0, 0, 0], yaw: .62, pitch: .48, dist: 9, ortho: false, auto: false, label: 'User' };
const V3 = p => new T.Vector3(p[0], p[1], p[2]);
const basis = () => {
  const c = Math.cos(view.yaw), s = Math.sin(view.yaw), cp = Math.cos(view.pitch), right = [c, s, 0], back = [s * cp, -c * cp, Math.sin(view.pitch)];
  return { right, back, up: K.cross(back, right) };
};
const PV = new T.Matrix4();
function syncCam() {
  const { right, back, up } = basis(), m = new T.Matrix4().makeBasis(V3(right), V3(up), V3(back));
  cam = view.ortho ? ocam : pcam;
  cam.quaternion.setFromRotationMatrix(m); cam.position.copy(V3(K.mad(view.t, back, view.dist)));
  const h = view.dist * FOV * tall(); // keep things in frame when the screen is tall
  if (view.ortho) { ocam.top = h; ocam.bottom = -h; ocam.right = h * W / H; ocam.left = -ocam.right; ocam.near = -view.dist * 60; ocam.far = view.dist * 60; }
  else { pcam.fov = Math.atan(h / view.dist) * 360 / Math.PI; pcam.aspect = W / H; pcam.near = view.dist / 80; pcam.far = view.dist * 80; }
  cam.updateProjectionMatrix(); const off = (free.x + free.w / 2) / W * 2 - 1, lift = 1 - midY() / H * 2, pe = cam.projectionMatrix.elements; if (view.ortho) { pe[12] += off; pe[13] += lift; } else { pe[8] -= off; pe[9] -= lift; } cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld(true);
  PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
}
function proj(p) {
  const e = PV.elements, w = e[3] * p[0] + e[7] * p[1] + e[11] * p[2] + e[15];
  return [((e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12]) / w * .5 + .5) * W, (.5 - (e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13]) / w * .5) * H, w > 0 ? 1 : -1];
}
function perPx(p) { // world units per screen pixel at a point
  const { right } = basis(), a = proj(p), b = proj(K.add(p, right)); return 1 / Math.max(1e-6, Math.hypot(a[0] - b[0], a[1] - b[1]));
}
function rayAt(x, y) {
  const nx = x / W * 2 - 1, ny = 1 - y / H * 2, a = new T.Vector3(nx, ny, -1).unproject(cam), b = new T.Vector3(nx, ny, 1).unproject(cam);
  const o = [a.x, a.y, a.z]; return { o, d: K.norm([b.x - a.x, b.y - a.y, b.z - a.z]) };
}

/* materials */
const matcap = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#7b7c82'; g.fillRect(0, 0, 256, 256);
  const blob = (x, y, r, a, b) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, 256, 256); };
  blob(128, 240, 150, '#4a4c54', '#4a4c5400'); blob(92, 74, 165, '#ffffff', '#ffffff00'); blob(84, 64, 60, '#ffffff', '#ffffff00'); blob(236, 150, 70, '#b9c4d6aa', '#b9c4d600');
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
})();
const res = { value: new T.Vector2(1, 1) }, dpr = { value: 1 };
const lineMat = (w, opts = {}) => new T.ShaderMaterial({
  uniforms: { res, w: { value: w }, alpha: { value: 1 } }, transparent: true, depthWrite: false, side: T.DoubleSide, ...opts,
  vertexShader: `attribute vec3 a,b,ca,cb;uniform vec2 res;uniform float w;varying vec3 c;void main(){mat4 m=projectionMatrix*modelViewMatrix;vec4 A=m*vec4(a,1.),B=m*vec4(b,1.);
   float e=.0001;if(projectionMatrix[3][3]==0.){if(A.w<e&&B.w>e)A=mix(A,B,(e-A.w)/(B.w-A.w));else if(B.w<e&&A.w>e)B=mix(B,A,(e-B.w)/(A.w-B.w));}
   vec2 d=(B.xy/B.w-A.xy/A.w)*res;d=length(d)>1e-6?normalize(d):vec2(1.,0.);vec4 p=mix(A,B,position.x);p.xy+=vec2(-d.y,d.x)*position.y*w/res*p.w;p.z-=.00016*p.w;c=mix(ca,cb,position.x);gl_Position=p;}`,
  fragmentShader: 'uniform float alpha;varying vec3 c;void main(){gl_FragColor=vec4(c,alpha);}'
});
class Lines extends T.Mesh {
  constructor(w, opts) { super(new T.InstancedBufferGeometry(), lineMat(w, opts)); this.frustumCulled = false; this.renderOrder = 3; }
  set(a, b, ca, cb) {
    this.geometry.dispose(); const g = this.geometry = new T.InstancedBufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [k, l] of Object.entries({ a, b, ca, cb })) g.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(l), 3));
    g.instanceCount = a.length / 3; this.visible = a.length > 0;
  }
}
const dotMat = new T.ShaderMaterial({
  uniforms: { dpr }, transparent: true, depthWrite: false,
  vertexShader: 'attribute vec3 color;attribute float size;uniform float dpr;varying vec3 c;varying float big;void main(){c=color;big=step(13.,size);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z-=.0003*gl_Position.w;gl_PointSize=size*dpr;}',
  fragmentShader: 'varying vec3 c;varying float big;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;vec3 rim=c.b>.9?vec3(1.,.5,.12):vec3(1.);gl_FragColor=vec4(big>.5?(d>.42?vec3(.07):d>.29?rim:c):(d>.36?vec3(.07):c),1.);}'
});
const outlineMat = new T.ShaderMaterial({
  uniforms: { res, col: { value: new T.Color() } }, side: T.DoubleSide,
  vertexShader: 'attribute vec3 sn;uniform vec2 res;void main(){mat4 m=projectionMatrix*modelViewMatrix;vec4 p=m*vec4(position,1.);vec2 n=(m*vec4(position+sn*.01,1.)).xy-p.xy*1.;vec4 q=m*vec4(position+sn*.01,1.);n=(q.xy/q.w-p.xy/p.w)*res;if(length(n)>1e-7)p.xy+=normalize(n)*5./res*p.w;p.z+=.0012*p.w;gl_Position=p;}',
  fragmentShader: 'uniform vec3 col;void main(){gl_FragColor=vec4(col,1.);}'
});
const grid = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
  transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { fade: { value: 30 }, ctr: { value: new T.Vector2() }, ax: { value: new T.Vector3() }, ay: { value: new T.Vector3() }, unit: { value: 1 } },
  vertexShader: 'varying vec2 q;uniform float fade;uniform vec2 ctr;void main(){q=position.xy*fade*2.+ctr;gl_Position=projectionMatrix*modelViewMatrix*vec4(q,0.,1.);}',
  fragmentShader: `varying vec2 q;uniform float fade,unit;uniform vec2 ctr;uniform vec3 ax,ay;
   float ln(vec2 p,float s){vec2 c=p/s,w=fwidth(c);vec2 g=abs(fract(c-.5)-.5)/w;float l=1.-min(min(g.x,g.y),1.);return l*clamp(1.-max(w.x,w.y)*2.5,0.,1.);}
   void main(){float a=max(ln(q,unit)*.16,ln(q,unit*10.)*.3);vec3 c=vec3(.93);vec2 w=fwidth(q);float x=1.-min(abs(q.y)/w.y/1.3,1.),y=1.-min(abs(q.x)/w.x/1.3,1.);
   if(x>0.){c=mix(c,ax,x);a=max(a,x*.85);}if(y>0.){c=mix(c,ay,y);a=max(a,y*.85);}a*=1.-smoothstep(.35,1.,length(q-ctr)/fade);if(a<.004)discard;gl_FragColor=vec4(c,a);}`
}));
grid.frustumCulled = false; grid.renderOrder = -1; scene.add(grid);
const AX = { x: [.93, .33, .36], y: [.55, .8, .25], z: [.33, .58, .95] }, AXC = { x: '#f0555c', y: '#8fce42', z: '#5796f5' };

/* object meshes */
const HEAVY = 40000; // edges, above which lines are drawn one pixel wide straight from the vertex buffer
const attr = (a, n, norm) => { const b = new T.BufferAttribute(a, n, norm); b.setUsage(T.DynamicDrawUsage); return b; };
const send = (b, lo, hi) => { b.clearUpdateRanges(); b.addUpdateRange(lo * b.itemSize, (hi - lo) * b.itemSize); b.needsUpdate = true; };
function skinGeo(k) { const g = new T.BufferGeometry(); g.setAttribute('position', attr(k.P, 3)); g.setAttribute('normal', attr(k.N, 4, true)); g.setAttribute('sn', attr(k.S, 4, true)); if (k.T) g.setAttribute('uv', new T.BufferAttribute(k.T, 2)); const by = bySlot(k.m, k.F, k.index); g.setIndex(new T.BufferAttribute(by ? by[0] : k.index, 1)); for (const q of by?.[1] || []) g.addGroup(...q); return g; }
// All edges of a mesh, sharing one position buffer.
function thinLines(m, pos) { const { A, B, n } = K.edgeMap(m).pairs, I = new Uint32Array(n * 2); for (let i = 0; i < n; i++) { I[i * 2] = A[i]; I[i * 2 + 1] = B[i]; } const g = new T.BufferGeometry(); g.setAttribute('position', pos); g.setIndex(new T.BufferAttribute(I, 1)); return g; }
const loose = g => { g.deleteAttribute('position'); g.dispose(); }; // its positions may belong to someone else
const localM = o => new T.Matrix4().compose(V3(o.pos), new T.Quaternion(...o.quat), V3(o.scl));
// What an object hangs from: its parent, or a bone of it, as it was when they were joined.
function anchor(o, d = doc, n = 0) { const p = o.par && n < 40 && d.objs.find(q => q.id === o.par.id); if (!p) return null; const M = matrixOf(p, d, n + 1); if (o.par.bone != null && p.rig) { const b = RG.pose(p.rig).get(o.par.bone); if (b) M.multiply(new T.Matrix4().fromArray(b)); } return M.multiply(new T.Matrix4().fromArray(o.par.inv)); }
function matrixOf(o, d = doc, n = 0) { const A = o.par ? anchor(o, d, n) : null; return A ? A.multiply(localM(o)) : localM(o); }
const placeOf = (o, d = doc) => { if (!o.par) return o.pos; const e = matrixOf(o, d).elements; return [e[12], e[13], e[14]]; };
const fromM = M => RG.split(M.elements);
const freed = (o, d = doc) => ({ ...o, par: undefined, ...fromM(matrixOf(o, d)) }); // stands alone, in the same place
const inWorld = (o, d, fn) => { const A = o.par ? anchor(o, d) : null; if (!A) return fn(o); const w = fn({ ...o, ...fromM(matrixOf(o, d)) }); return { ...w, ...fromM(A.invert().multiply(localM(w))) }; };
const apply = (M, p) => { const e = M.elements; return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]]; };
const applyDir = (M, p) => K.sub(apply(M, p), apply(M, [0, 0, 0]));
// Every object keeps its evaluated steps, so moving one slider only redoes what follows it.
const memos = new Map(), rels = new Map(), memoOf = o => { let c = memos.get(o.id); if (!c) memos.set(o.id, c = {}); return c; };
// A curve with thickness still counts as a line: its first spline's centre.
function lineIn(c, M) { const s = c.sp.find(s => s.p.length > 1); if (!s) return null; const p = walk(s, c.res).map(q => apply(M, q.p)); if (s.c) p.push(p[0]); return { p, closed: !!s.c }; }
function evalObj(o, guard = []) {
  if (!o.mods.length) return o.mesh; const env = { target(id) {
    const t = id === o.id || guard.includes(id) ? null : doc.objs.find(q => q.id === id); if (!t || bare(t)) return null; const m = evalObj(t, [...guard, o.id]), M = matrixOf(o).invert().multiply(matrixOf(t)), k = o.id + '_' + id, key = M.elements.map(x => x.toFixed(7)).join(); let c = rels.get(k);
    if (!c || c.m !== m || c.key !== key) rels.set(k, c = { m, key, out: { v: m.v.map(p => apply(M, p)), f: M.determinant() < 0 ? m.f.map(K.flipped) : m.f, e: m.e, line: t.curve && lineIn(t.curve, M) } }); return c.out;
  }, frame: doc.fr ?? 1, fps: doc.time?.fps || 24 };
  return X.evalStack(o.mesh, o.mods, env, memoOf(o));
}
// The mesh bent by its skeleton. Weights belong to points, so they are fitted again when the points change.
const skinSrc = new WeakMap(), skinFit = new WeakMap(), bent = new Map();
function skinFor(o, m, again) {
  const sk = o.skin; if (sk.I.length === m.v.length * 4 && !again) { skinSrc.set(sk.I, m.v); return sk; } let f = skinFit.get(m); if (f && f.I === sk.I) return f.sk; const from = skinSrc.get(sk.I); let q; if (from) q = RG.transfer(from, sk, m.v); else { const r = doc.objs.find(x => x.id === sk.rig); q = r?.rig ? RG.autoWeights(m, r.rig.bones, matrixOf(r).invert().multiply(matrixOf(o)).elements) : RG.blankSkin(m.v.length); }
  f = { I: sk.I, sk: { ...q, rig: sk.rig } }; skinFit.set(m, f); skinSrc.set(q.I, m.v); return f.sk;
}
function posed(o, d = doc) {
  const m = evalObj(o); if (!o.skin || !m.v.length) return m; const r = d.objs.find(q => q.id === o.skin.rig); if (!r?.rig || (d.mode === 'bones' && d.active === r.id)) return m; const to = matrixOf(r, d).invert().multiply(matrixOf(o, d)).elements, sk = skinFor(o, m), c = bent.get(o.id);
  if (c && c.m === m && c.sk === sk && c.rig === r.rig && c.to.every((x, i) => Math.abs(x - to[i]) < 1e-9)) return c.out; const out = RG.deform(m, sk, r.rig, to) || m; bent.set(o.id, { m, sk, rig: r.rig, to: to.slice(), out }); return out;
}
// Vertex colours sit on the points of the mesh itself. After an edit they are fitted to the
// new points once, by following each new point back to the old ones.
const wearing = { vc: new WeakMap(), mk: new WeakMap() }, fitMask = (o, from) => fitVC(o, from, 'mk'), hues = new WeakMap(), ways = new WeakMap();
function fitVC(o, from, key = 'vc') {
  const wears = wearing[key], vc = o[key], m = o.mesh; if (!vc) return null; const w = wears.get(m); if (w?.vc === vc) return w.out; const keep = out => { wears.set(m, { vc, out }); return out; }, ds = from ? [from] : [op?.base, undoStack.at(-1), doc].filter(Boolean); let p = null; for (const d of ds) if ((p = d.objs.find(q => q.id === o.id && q[key] === vc && q.mesh !== m) || d.objs.find(q => q[key] === vc && q.mesh !== m))) break;
  const fits = vc.length === m.v.length * 4; if (!p || (fits && p.mesh.f === m.f)) return fits ? keep(vc) : null; const W = wears.get(p.mesh), C = W?.vc === vc ? W.out : p.mesh.v.length * 4 === vc.length ? vc : null; return C ? keep(spread(carry(null, p.mesh, m), C)) : fits ? keep(vc) : null;
}
// Which real points each shown point comes from; null when they are the same ones.
function mapOf(o) { const m = evalObj(o); if (m.v === o.mesh.v) return null; const c = ways.get(m); if (c && c.v === o.mesh.v) return c.map; let map = null, at = o.mesh; for (const s of memoOf(o).steps || []) for (const w of s.way || []) { map = carry(map, at, w.m, w.h); at = w.m; } ways.set(m, { v: o.mesh.v, map }); return map; }
function paletteOf(o) { const C = fitVC(o); if (!C) return null; const m = evalObj(o), c = hues.get(m); if (c && c.C === C) return c.out; const out = spread(mapOf(o), C); hues.set(m, { C, out }); return out; }
const shownMesh = o => o.id !== doc.active || (doc.mode !== 'edit' && !brushy()) ? posed(o) : visible(doc.mode === 'edit' || doc.mode === 'sculpt' ? evalObj(o) : posed(o)); // shape work happens at rest
// Does a's result depend on b?
const leansOn = (a, b, seen = new Set()) => { if (!a || seen.has(a.id)) return false; seen.add(a.id); return a.mods.some(m => m.target != null && (m.target === b || leansOn(doc.objs.find(o => o.id === m.target), b, seen))); };

const shown = new Map(); // id -> { ref, group, mesh, line }
const thinMat = new T.LineBasicMaterial({ color: '#0d0d0f', transparent: true, opacity: .55, depthWrite: false }), paleMat = new T.LineBasicMaterial({ color: '#dddcd8', transparent: true, opacity: .55, depthWrite: false }), warmMat = new T.LineBasicMaterial({ color: '#ff9f45', transparent: true, opacity: .75, depthWrite: false }), hotMat = new T.LineBasicMaterial({ color: '#ff8f33' });
const cage = { thin: new T.LineSegments(new T.BufferGeometry(), thinMat), thinHot: new T.LineSegments(new T.BufferGeometry(), hotMat), edges: new Lines(1.6), hot: new Lines(3), seam: new Lines(4), crease: new Lines(5), dots: new T.Points(new T.BufferGeometry(), dotMat), faces: new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: '#ff8f33', transparent: true, opacity: .42, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })), group: new T.Group(), key: null };
const preview = new Lines(3.5, { depthTest: false }); preview.visible = false;
cage.dots.frustumCulled = cage.faces.frustumCulled = false; cage.dots.renderOrder = 4; cage.faces.renderOrder = 2; cage.thin.frustumCulled = cage.thinHot.frustumCulled = false; cage.thin.renderOrder = 3; cage.thinHot.renderOrder = 4; cage.thin.visible = cage.thinHot.visible = false; cage.group.add(cage.thin, cage.thinHot, cage.faces, cage.edges, cage.seam, cage.crease, cage.hot, cage.dots, preview); cage.group.matrixAutoUpdate = false; scene.add(cage.group);
const mods = { inv: false, shift: false, snap: false, box: false, xray: false, prop: false }; let propRadius = 1.5, solid = true, wires = clamp(+store.get('wires') || 0, 0, 2); // wireframe view: 0 off, 1 over the surface, 2 on its own
const boney = (d = doc) => d.mode === 'bones' || d.mode === 'pose' || d.mode === 'curve', part = (d = doc) => d.mode === 'curve' ? cv : rig, brushy = (d = doc) => d.mode === 'sculpt' || d.mode === 'paint' || d.mode === 'weight' || d.mode === 'vcol', through = () => mods.xray || wires === 2;

let lays = null; const boardOf = o => lays.board(o); // the texture as the graphics card sees it
const drawn = new WeakMap(), texCanvas = o => { if (!o?.tex) return null; let c = drawn.get(o.tex); if (!c) drawn.set(o.tex, c = toCanvas(o.tex)); return c; };
let timeline = null, vpaint = null, rig = null, cv = null, tctx = null; const live = () => ptrScrub || timeline?.playing || stroke?.weight || stroke?.vpaint || (op && op.phase === 'drag');
const look = makeLook(T, renderer, scene); let rendered = store.get('look') === '1';
const ball = () => shadeNow === 'studio' ? matcap : shadeTexture(shadeNow, T); let shadeNow = SHADES[store.get('shade')] ? store.get('shade') : 'studio';
function setShade(k) { shadeNow = k; store.set('shade', k); if (rendered) setLook(false); propSig = ''; refresh(); }
// The Solid view: one lit-ball picture for all, tinted by each material and its pattern.
function solidMats(s, o) {
  const cap = ball(), see = s.mat.transparent, hot = see && doc.mode === 'object' && doc.osel.has(o.id), one = (m, q, i) => {
    if (m.matcap !== cap) { m.matcap = cap; m.needsUpdate = true; } if (i) { if (m.vertexColors !== s.tinted) { m.vertexColors = s.tinted; m.needsUpdate = true; } if (m.transparent !== see) { m.transparent = see; m.needsUpdate = true; } m.opacity = s.mat.opacity; m.depthWrite = !see; }
    m.color.set(hot ? '#ff9a45' : shadeNow === 'normal' || s.hued || (!i && s.map) ? '#ffffff' : q.color); const bm = !i && s.bump && s.dmap || null; if (m.bumpMap !== bm) { m.bumpMap = bm; m.needsUpdate = true; } if (bm) m.bumpScale = s.bump; dress(m, shadeNow === 'normal' || hot ? null : q.mat, T, false, !!bm); return m; };
  const l = [o, ...o.slots || []].map((q, i) => one(i ? (s.more ||= [])[i] ||= solidMat() : s.mat, q, i)); return l.length > 1 && s.mesh.geometry.groups.length ? l : l[0];
}
const solidMat = () => new T.MeshMatcapMaterial({ matcap, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
function syncScene() {
  look.sync(rendered, doc.world, rendered ? doc.objs.filter(o => !hid(o) && !o.img && !o.eye && !o.empty && !o.rig && (!o.wire || o.lamp) && (wires < 2 || o.lamp)).map(o => ({ o, mesh: doc.mode === 'sculpt' && o.id === doc.active ? o.mesh : shownMesh(o), M: matrixOf(o) })) : []);
  if (doc.mode !== 'sculpt') carve = null;
  const seen = new Set();
  for (const o of doc.objs) {
    seen.add(o.id); let s = shown.get(o.id);
    if (!s) {
      s = { group: new T.Group(), mat: solidMat(), wire: new Lines(1.3) };
      s.mesh = new T.Mesh(new T.BufferGeometry(), s.mat); s.out = new T.Mesh(s.mesh.geometry, outlineMat.clone()); s.out.material.uniforms.res = res; s.out.frustumCulled = s.mesh.frustumCulled = false;
      s.group.add(s.out, s.mesh, s.wire); s.group.matrixAutoUpdate = false; scene.add(s.group); shown.set(o.id, s);
    }
    if (o.img && !s.img) { // reference picture: unlit, see-through, never written to depth
      s.img = true; s.mat = s.mesh.material = new T.MeshBasicMaterial({ transparent: true, side: T.DoubleSide, depthWrite: false, toneMapped: false }); const pic = new Image(); pic.onload = () => { const t = new T.Texture(pic); t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; t.wrapS = T.RepeatWrapping; s.mat.map = t; s.mat.needsUpdate = true; syncScene(); draw(); }; pic.src = o.img; s.mat.onBeforeCompile = q => { q.uniforms.far = s.far ||= { value: 0 }; q.vertexShader = 'uniform float far;\n' + q.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nif(far>.5)gl_Position.z=gl_Position.w*.99999;'); };
    }
    const editing = doc.mode === 'edit' && o.id === doc.active, carving = doc.mode === 'sculpt' && o.id === doc.active, see = mods.xray && !carving && !brushy() && wires < 2, m = carving ? null : shownMesh(o);
    { // sculpting works on the bare mesh, so its mirrored halves are drawn as reflections
      const bits = carving ? o.mods.reduce((b, q) => q.type === 'mirror' && q.on && !q.cut ? b | 1 << q.axis : b, 0) : 0; if (bits !== (s.halves || 0)) { for (const t of s.twins || []) s.group.remove(t); s.twins = []; s.halves = bits; for (let b = 1; b < 8; b++) if ((b & bits) === b) { const t = new T.Mesh(s.mesh.geometry, s.mat); t.scale.set(b & 1 ? -1 : 1, b & 2 ? -1 : 1, b & 4 ? -1 : 1); t.frustumCulled = false; s.group.add(t); s.twins.push(t); } }
    }
    if (carving) showSculpt(o, s);
    else if (s.src !== m || s.shade !== o.shade) {
      const same = s.skin && s.shade === o.shade && s.src ? s.skin.update(m, live()) : null; s.src = m; s.shade = o.shade; s.wired = false;
      if (same) { const g = s.mesh.geometry.attributes; if (same[1]) for (const b of [g.position, g.normal, g.sn]) send(b, ...same); } else {
      s.mesh.geometry.dispose(); s.skin = new Skin(m, o.shade); s.mesh.geometry = s.out.geometry = skinGeo(s.skin); }
      if (o.img) { const p = s.mesh.geometry.attributes.position, uv = []; let mx = 0, mz = 0; for (let i = 0; i < p.count; i++) { mx = Math.max(mx, Math.abs(p.getX(i))); mz = Math.max(mz, Math.abs(p.getZ(i))); } for (let i = 0; i < p.count; i++) uv.push((p.getX(i) / mx + 1) / 2, (p.getZ(i) / mz + 1) / 2); s.mesh.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); }
    }
    const hot = sign(o) && doc.osel.has(o.id) ? 2 : sign(o) ? 1 : 0; const over = wires > 0 && !bare(o) && !!o.mesh.f.length && !(editing && !o.mods.some(q => q.on)), tone = hot ? 'h' + hot : o.img ? 'warm' : wires === 2 ? (doc.mode === 'object' && doc.osel.has(o.id) ? 'warm' : 'pale') : 'dark'; if (s.tone !== tone) { s.tone = tone; s.wired = false; }
    if (carving) { // lines share the positions that the brush moves
      if (s.cut !== carve || s.wired) { s.cut = carve; s.wired = false; s.thin ||= new T.LineSegments(new T.BufferGeometry(), thinMat); s.thin.frustumCulled = false; s.group.add(s.thin); loose(s.thin.geometry); if (over) s.thin.geometry = thinLines(visible(o.mesh), carve.geo.attributes.position); else { s.thin.geometry = new T.BufferGeometry(); s.cut = null; } }
    } else if (s.cut) { s.cut = null; s.wired = false; loose(s.thin.geometry); s.thin.geometry = new T.BufferGeometry(); }
    const wire = o.img ? doc.mode === 'object' && doc.osel.has(o.id) : !carving && (over || (!editing && (see || o.wire || !m.f.length)));
    if (wire && !s.wired) {
      const { A, B, n } = K.edgeMap(m).pairs; s.wired = true; s.big = n > HEAVY; if (s.big) { s.thin ||= new T.LineSegments(new T.BufferGeometry(), thinMat); s.thin.frustumCulled = false; s.group.add(s.thin); loose(s.thin.geometry); s.thin.geometry = thinLines(m, new T.BufferAttribute(flatOf(m).P, 3)); }
      else { const a = [], b = [], c = []; for (let i = 0; i < n; i++) { a.push(...m.v[A[i]]); b.push(...m.v[B[i]]); c.push(...(hot === 2 ? [1, .62, .27] : hot ? [.85, .8, .62] : tone === 'warm' ? [1, .62, .27] : tone === 'pale' ? [.8, .8, .78] : [.06, .06, .07])); } s.wire.set(a, b, c, c); }
    }
    s.wire.visible = wire && !s.big; if (s.thin) { s.thin.visible = carving ? over : wire && s.big; s.thin.material = tone === 'pale' ? paleMat : tone === 'warm' ? warmMat : thinMat; } s.group.matrix.copy(matrixOf(o)); s.group.matrixWorldNeedsUpdate = true; s.group.visible = !hid(o); s.mesh.visible = (!o.wire || editing || brushy() && o.id === doc.active) && (wires < 2 || !!o.img); s.solid = !o.wire;
    if (o.img) { (s.far ||= { value: 0 }).value = (o.depth || 'back') === 'back' ? 1 : 0; s.mat.depthTest = o.depth !== 'front'; s.mesh.renderOrder = o.depth === 'front' ? 6 : -.5; if (s.mat.map) { s.mat.map.repeat.x = o.flip ? -1 : 1; s.mat.map.offset.x = o.flip ? 1 : 0; } s.mat.opacity = o.alpha ?? .6; s.out.visible = false; continue; }
    if (o.lay) lays.tend(o); s.map = o.tex && !(doc.mode === 'vcol' && o.vc && o.id === doc.active) ? boardOf(o).map : null; s.dmap = s.map && o.tex.dat ? lays.dboard(o).map : null; s.bump = s.dmap && o.lay?.list.some(L => L.bump !== undefined && !L.off) ? lays.depth(o) * (Math.cbrt(Math.abs(matrixOf(o).determinant())) || 1) : 0; s.tinted = !!o.vc && !!fitVC(o); if (s.tinted && !(doc.mode === 'weight' && o.id === doc.active)) vpaint?.tint(s, carving ? { ...o, mods: [] } : o); s.hued = s.tinted; if (carving && shadeMask(s, o)) s.tinted = true; if (s.mat.vertexColors !== s.tinted) { s.mat.vertexColors = s.tinted; s.mat.needsUpdate = true; } if (s.mat.map !== s.map) { s.mat.map = s.map; s.mat.needsUpdate = true; } s.mat.color.set(s.map || s.hued ? '#ffffff' : o.color); if (s.mat.transparent !== see) { s.mat.transparent = see; s.mat.needsUpdate = true; } s.mat.opacity = see ? .42 : 1; s.mat.depthWrite = !see; const heat = doc.mode === 'weight' && o.id === doc.active && s.skin; if (heat) { rig.shade(s, o, evalObj(o)); s.heat ||= new T.MeshMatcapMaterial({ matcap, vertexColors: true, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); } const mt = heat ? s.heat : look.on && !see ? look.material(s, o) : solidMats(s, o); s.mesh.material = mt; for (const t of s.twins || []) { t.geometry = s.mesh.geometry; t.material = mt; t.visible = s.mesh.visible; }
    s.out.visible = !editing && doc.mode === 'object' && doc.osel.has(o.id) && !see && !o.wire && wires < 2; s.wire.material.uniforms.alpha.value = o.wire && !see && !doc.osel.has(o.id) ? .45 : 1; s.out.material.uniforms.col.value.setRGB(...(o.id === doc.active ? [1, .62, .27] : [.93, .4, .1]));
    
  }
  for (const [id, s] of shown) if (!seen.has(id)) { scene.remove(s.group); s.mesh.geometry.dispose(); look.free(s); for (const m of s.more || []) m?.dispose(); shown.delete(id); memos.delete(id); bent.delete(id); }
  lays?.sweep();
  const o = active(); cage.group.visible = doc.mode === 'edit' && !!o;
  if (cage.group.visible) {
    cage.group.matrix.copy(matrixOf(o)); cage.group.matrixWorldNeedsUpdate = true;
    if (cage.mesh !== o.mesh || cage.sel !== doc.sel || cage.pale !== (wires === 2) || cage.knife !== (op?.type === 'knife')) { cage.knife = op?.type === 'knife'; cage.mesh = o.mesh; cage.sel = doc.sel; cage.pale = wires === 2; cage.thin.material = cage.pale ? paleMat : thinMat; buildCage(o.mesh, doc.sel); }
    for (const l of [cage.edges, cage.seam, cage.crease, cage.hot, cage.thinHot, cage.thin]) l.material.depthTest = !mods.xray; dotMat.depthTest = !mods.xray; cage.faces.material.depthTest = !mods.xray;
  }
}
const V0 = m => visible(m);
function buildCage(m, sel) {
  if (cage.knife) sel = { mode: 'e', set: new Set() }; // only the cuts light up while the knife is out
  { const a = [], b = [], c = []; if (m.f.some(f => f.sm)) for (const k of U.seams(V0(m))) { const [i, j] = K.everts(k); if (a.length > 9e4) break; a.push(...m.v[i]); b.push(...m.v[j]); c.push(.95, .2, .22); } cage.seam.set(a, b, c, c); }
  { const a = [], b = [], c = []; if (m.f.some(f => f.sm)) for (const [k, w] of K.creases(V0(m))) { const [i, j] = K.everts(k); if (a.length > 9e4) break; a.push(...m.v[i]); b.push(...m.v[j]); c.push(.3 + .6 * w, .25 * w + .12, .35 + .65 * w); } cage.crease.set(a, b, c, c); }
  const V = visible(m), shut = buried(m), big = K.edgeMap(V).size > HEAVY; cage.thin.visible = big; cage.edges.visible = !big; if (big) return bigCage(m, sel); cage.big = null; cage.thinHot.visible = false; cage.f = null;
  const HOT = [1, .56, .2], COLD = cage.pale ? [.74, .74, .72] : [.05, .05, .06], sv = K.selVerts(m, sel), se = K.selEdges(m, sel), a = [], b = [], ca = [], cb = [], A = [], B = [], C = [], P = K.edgeMap(V).pairs;
  for (let x = 0; x < P.n; x++) {
    const i = P.A[x], j = P.B[x];
    if (se.has(K.ekey(i, j))) { A.push(...m.v[i]); B.push(...m.v[j]); C.push(...HOT); }
    else { a.push(...m.v[i]); b.push(...m.v[j]); const g = sel.mode === 'v'; ca.push(...(g && sv.has(i) ? HOT : COLD)); cb.push(...(g && sv.has(j) ? HOT : COLD)); }
  }
  cage.edges.set(a, b, ca, cb); cage.hot.set(A, B, C, C); if (cage.knife) { const p = []; m.v.forEach((q, i) => shut?.[i] || p.push(...q)); setDots(p, p.map(() => .8), Array(p.length / 3).fill(7)); cage.faces.visible = false; return; }
  const p = [], c = [], z = [], add = (q, hot, s) => { p.push(...q); c.push(...(hot ? HOT : [.12, .12, .14])); z.push(s); };
  if (sel.mode === 'v') { const last = lastOf(sel.set), s = sv.size > 300 ? 11 : 15; m.v.forEach((q, i) => { if (shut?.[i] || sv.has(i)) return; add(q, false, 8); }); for (const i of sv) if (!shut?.[i]) { p.push(...m.v[i]); c.push(...(i === last ? [1, 1, 1] : HOT)); z.push(s); } } else if (sel.mode === 'f') m.f.forEach((f, i) => f.hd || add(K.faceCenter(m, f), sel.set.has(i), 6));
  setDots(p, c, z); const q = []; for (const fi of K.selFaces(m, sel)) for (const t of K.triangulate(m, m.f[fi])) for (const i of t) q.push(...m.v[i]);
  cage.faces.geometry.dispose(); cage.faces.geometry = new T.BufferGeometry(); cage.faces.geometry.setAttribute('position', new T.Float32BufferAttribute(q, 3)); cage.faces.visible = q.length > 0;
}
function setDots(p, c, z) { cage.dots.geometry.dispose(); const g = cage.dots.geometry = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setAttribute('size', new T.Float32BufferAttribute(z, 1)); cage.dots.visible = p.length > 0; }
// Heavy meshes: every layer indexes one shared position buffer, so moving vertices
// only sends the changed stretch and selecting only rebuilds index lists.
function bigCage(m, sel) {
  let c = cage.big; const fresh = !c || c.f !== m.f || c.e !== m.e || c.m.v.length !== m.v.length;
  if (fresh) { c = cage.big = { f: m.f, e: m.e, m, pos: attr(flatOf(m).P.slice(), 3) }; cage.thin.geometry.dispose(); cage.thin.geometry = thinLines(visible(m), c.pos); }
  else if (c.m !== m) { let lo = Infinity, hi = 0; for (const i of diff(c.m.v, m.v)) { c.pos.array.set(m.v[i], i * 3); if (i < lo) lo = i; hi = i + 1; } c.m = m; if (hi > lo) send(c.pos, lo, hi); }
  const drop = o => { o.geometry.deleteAttribute('position'); o.geometry.dispose(); }; // the shared buffer has to outlive its users
  const indexed = I => { const g = new T.BufferGeometry(); g.setAttribute('position', c.pos); g.setIndex(new T.BufferAttribute(I, 1)); return g; };
  if (fresh || c.sel !== sel) {
    c.sel = sel; const se = sel.mode === 'v' ? K.selEdges(m, sel) : sel.mode === 'e' ? sel.set : K.selEdges(m, sel), fs = K.selFaces(m, sel); c.hot = se.size <= HEAVY / 4 ? se : null;
    if (!c.hot) { const I = new Uint32Array(se.size * 2); let k = 0; for (const q of se) { const [a, b] = K.everts(q); I[k++] = a; I[k++] = b; } drop(cage.thinHot); cage.thinHot.geometry = indexed(I); }
    const q = []; if (fs.size < 2000) { for (const fi of fs) for (const t of K.triangulate(m, m.f[fi])) q.push(...t); } else { const t = flatOf(m); for (let i = 0; i < t.tris; i++) if (fs.has(t.F[i])) q.push(t.I[i * 3], t.I[i * 3 + 1], t.I[i * 3 + 2]); }
    drop(cage.faces); cage.faces.geometry = indexed(Uint32Array.from(q)); cage.faces.visible = q.length > 0; c.dots = sel.mode === 'v' ? [...sel.set] : [];
  }
  cage.thinHot.visible = !c.hot; if (c.hot) { const A = [], B = [], C = []; for (const k of c.hot) { const [a, b] = K.everts(k); A.push(...m.v[a]); B.push(...m.v[b]); C.push(1, .56, .2); } cage.hot.set(A, B, C, C); } else cage.hot.visible = false;
  if (c.dots.length <= 20000) { const p = []; for (const i of c.dots) p.push(...m.v[i]); setDots(p, c.dots.flatMap((_, i) => c.dots.length <= 300 && i === c.dots.length - 1 ? [1, 1, 1] : [1, .56, .2]), c.dots.map(() => c.dots.length > 2000 ? 5 : c.dots.length > 300 ? 9 : 15)); } else cage.dots.visible = false;
}

/* ================= drawing ================= */
let queued = false;
// Very heavy scenes are drawn coarser, and without the wire lines, while the view moves.
const LIGHT = 250000; let coast = 0, coarse = false; const heft = () => { let n = 0; for (const s of shown.values()) if (s.group.visible) n += (s.mesh.geometry.index?.count || s.mesh.geometry.attributes.position?.count || 0) / 3; return n; };
const glide = () => { if (!coast) { if (heft() < LIGHT) return; coast = 1; } clearTimeout(coast); coast = setTimeout(() => { if (ptr.size && G?.moved) return glide(); coast = 0; draw(); }, 160); };
const setCoarse = on => { if (on === coarse) return; coarse = on; const r = on ? Math.min(DPR, 1) : DPR; renderer.setPixelRatio(r); dpr.value = r; };
const draw = () => { if (!queued) { queued = true; requestAnimationFrame(render); } };
function render() {
  queued = false; setCoarse(!!coast); const thin = coast && !live() && [cage.thin, cage.thinHot].filter(l => l.visible); if (thin) for (const l of thin) l.visible = false; if (look.on && doc.mode === 'sculpt') look.refreshShadows(); octx.setTransform(DPR, 0, 0, DPR, 0, 0); octx.clearRect(0, 0, W, H); let at = null;
  views.each((i, main, r) => {
    if (r) { renderer.setScissorTest(true); renderer.setScissor(r[0], H - r[1] - r[3], r[2], r[3]); octx.save(); octx.beginPath(); octx.rect(...r); octx.clip(); }
    renderView(); at = overlay(main); if (r) { octx.restore(); renderer.setScissorTest(false); views.paint(i, main); } else drawBall(nav);
  });
  if (thin) for (const l of thin) l.visible = true; cursor?.at(at || null, ptr.size > 0 && (G?.moved || G?.kind === 'pie'));
}
function renderView() {
  syncCam();
  const { back } = basis(), big = 'xyz'[[0, 1, 2].reduce((a, i) => Math.abs(back[i]) > Math.abs(back[a]) ? i : a, 0)], side = view.ortho && Math.abs(back['xyz'.indexOf(big)]) > .9999 && big !== 'z';
  const u = grid.material.uniforms, t = view.t; u.fade.value = view.dist * 5; u.unit.value = 10 ** Math.floor(Math.log10(Math.max(view.dist, .01) / 4) + .35);
  if (!side) { grid.rotation.set(0, 0, 0); u.ctr.value.set(t[0], t[1]); u.ax.value.set(...AX.x); u.ay.value.set(...AX.y); }
  else if (big === 'y') { grid.rotation.set(Math.PI / 2, 0, 0); u.ctr.value.set(t[0], t[2]); u.ax.value.set(...AX.x); u.ay.value.set(...AX.z); }
  else { grid.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZXY'); u.ctr.value.set(t[1], t[2]); u.ax.value.set(...AX.y); u.ay.value.set(...AX.z); }
  const eye = K.mad(view.t, back, view.dist); for (const o of doc.objs) if (o.eye) { const q = shown.get(o.id); if (q) q.group.visible = !hid(o) && K.len(K.sub(placeOf(o), eye)) > view.dist * .01; } // not from inside its own frame
  for (const o of doc.objs) if (o.img && o.only) { const q = shown.get(o.id); if (q) { const n = applyDir(q.group.matrix, [0, -1, 0]); q.group.visible = !hid(o) && Math.abs(K.dot(K.norm(n), back)) > .9995; } }
  renderer.render(scene, cam);
}
// The view as a picture, without grid, outlines or handles. Long side in pixels.
function picture(long, square) {
  settle(); const keep = [W, H, free.x, free.w, free.t, free.b], hide = [cage.group, grid]; for (const s of shown.values()) { hide.push(s.out, s.wire); if (s.thin) hide.push(s.thin); if (s.img) hide.push(s.mesh); else if (s.solid) s.mesh.visible = true; } const was = hide.map(o => o.visible), out = document.createElement('canvas'), g = out.getContext('2d');
  const a = square ? 1 : free.w / clearH(), w = Math.round(a >= 1 ? long : long * a), h = Math.round(a >= 1 ? long / a : long); out.width = w; out.height = h;
  try {
    hide.forEach(o => { o.visible = false; }); W = w; H = h; free.x = free.t = free.b = 0; free.w = w; renderer.setPixelRatio(1); renderer.setSize(w, h, false); syncCam(); if (look.on && { ...WORLD, ...doc.world }.back === 'clear') scene.background = null; renderer.render(scene, cam);
    if (!look.on) { const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, '#47484d'); q.addColorStop(1, '#2c2d31'); g.save(); g.translate(w / 2, h * .35); g.scale(w * 1.2, h * .9); g.fillStyle = q; g.fillRect(-2, -2, 4, 4); g.restore(); }
    g.drawImage(gl, 0, 0);
  } finally { [W, H, free.x, free.w, free.t, free.b] = keep; hide.forEach((o, i) => { o.visible = was[i]; }); syncScene(); resize(); }
  return out;
}
const shotCfg = { size: 1920, square: false };
async function savePicture() {
  toast('Drawing the picture'); await new Promise(q => setTimeout(q, 40)); const max = Math.min(renderer.capabilities.maxTextureSize, 4096), c = picture(Math.min(shotCfg.size, max), shotCfg.square), data = await new Promise(q => c.toBlob(q, 'image/png')); saveFile('modler.png', data, 'Picture saved');
}
/* lights and cameras */
function addLamp(kind) { settle(); const p = K.mad(K.add(view.t, [0, 0, view.dist * .26]), basis().right, view.dist * .16), o = newObj(freeName(LAMPS[kind].name), lampMesh(kind), { lamp: { kind, power: Math.round(view.dist ** 2 * .6), angle: 50, soft: .4 }, color: '#ffe9c9', pos: p }); if (kind === 'spot') { const d = K.norm(K.sub(view.t, p)); o.quat = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, -1), V3(d)).toArray(); } commit({ ...doc, mode: 'object', objs: [...doc.objs, o], active: o.id, osel: new Set([o.id]) }, rendered ? o.name + ' added' : 'Added. Lights show in the Rendered view'); }
const eyeNow = () => { const { right, back, up } = basis(); return { pos: K.mad(view.t, back, view.dist), quat: new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(V3(right), V3(up), V3(back))).toArray(), eye: { dist: view.dist, fov: 40 * Math.PI / 180 } }; };
function addEmpty(kind) { settle(); const r = view.dist * .06, o = newObj(freeName('Empty'), emptyMesh(kind), { empty: kind, color: '#d8d4c8', pos: K.mul(view.t, 1), scl: [r, r, r] }); commit({ ...doc, mode: 'object', objs: [...doc.objs, o], active: o.id, osel: new Set([o.id]) }, 'Empty added. Parent things to it to move them together'); }
function addCam() { settle(); const o = newObj(freeName('Camera'), lampMesh('cam'), { ...eyeNow(), color: '#9fb8cf' }); commit({ ...doc, mode: 'object', objs: [...doc.objs, o], active: o.id, osel: new Set([o.id]) }, 'Camera saved from this view'); }
function eyeView(o) { const w = fromM(matrixOf(o)), q = new T.Quaternion(...w.quat), b = new T.Vector3(0, 0, 1).applyQuaternion(q), r = new T.Vector3(1, 0, 0).applyQuaternion(q), back = [b.x, b.y, b.z]; return { yaw: Math.hypot(b.x, b.y) > .02 ? Math.atan2(b.x, -b.y) : Math.atan2(r.y, r.x), pitch: Math.asin(clamp(b.z, -1, 1)), dist: o.eye.dist, t: K.mad(w.pos, back, -o.eye.dist) }; }
function lookThrough(o) { view.ortho = view.auto = false; view.label = o.name; syncView(); flyTo({ ...eyeView(o), done: syncStats }); }
function setLook(v) { v = !!v; if (spaces) spaces.note({ look: v }); rendered = v; store.set('look', v ? '1' : '0'); lookB.classList.toggle('on', v); syncScene(); propSig = ''; syncProps(); draw(); }
const line = (g, a, b, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
const disc = (g, p, r, c, stroke) => { g.beginPath(); g.arc(p[0], p[1], r, 0, 7); if (c) { g.fillStyle = c; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); } };

let gizmoKind = 'move', rect = null, lasso = null, hover = null;
let pivot = store.get('pivot') || 'mid', snapOn = store.get('snapto') || 'inc', lens = store.get('lens') === '1', placing = false; const c3of = (d = doc) => d.c3 || [0, 0, 0];
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
// Where the current selection sits in the world, and which way it faces.
function selInfo(d = doc, kind = gizmoKind) { const s = midOf(d, kind); if (!s || boney(d) || !/^(rotate|scale|shear|sphere)$/.test(kind)) return s; if (pivot === 'cursor') return { ...s, P: c3of(d) }; const a = active(d); return pivot === 'active' && d.mode === 'object' && a ? { ...s, P: placeOf(a, d) } : s; }
function midOf(d, kind) {
  if (brushy(d)) return null; if (boney(d)) return part(d).info(d, kind);
  if (d.mode === 'object') { const l = pickedObjs(d); return l.length ? { P: K.mean(l.map(o => placeOf(o, d))), N: null } : null; }
  const o = active(d); if (!o || !d.sel.set.size) return null; const M = matrixOf(o), vs = [...K.selVerts(o.mesh, d.sel)]; if (!vs.length) return null;
  const fs = K.selFaces(o.mesh, d.sel); let N = null;
  if (fs.size) { let n = [0, 0, 0]; for (const fi of fs) n = K.add(n, K.faceNormal(o.mesh, o.mesh.f[fi])); if (K.len(n) < 1e-6) n = K.faceNormal(o.mesh, o.mesh.f[[...fs][0]]); const v = V3(n).applyMatrix3(new T.Matrix3().getNormalMatrix(M)).normalize(); N = [v.x, v.y, v.z]; }
  return { P: apply(M, K.mean(vs.map(i => o.mesh.v[i]))), N, faces: fs.size };
}
let handles = []; // { kind, axis, hit(x,y) -> distance in px }
const segDist = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); };
// The 3D cursor, lengths of selected edges, and the point a dragged one has caught.
function marks(g) {
  if (doc.c3 || pivot === 'cursor' || placing) { const p = proj(c3of()); if (p[2] > 0) { const [x, y] = p; g.lineWidth = 2; for (let i = 0; i < 8; i++) { g.strokeStyle = i % 2 ? '#f4f2ee' : '#f0555c'; g.beginPath(); g.arc(x, y, 10, i * Math.PI / 4, (i + 1) * Math.PI / 4); g.stroke(); } for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { line(g, [x + a * 6, y + b * 6], [x + a * 18, y + b * 18], '#17181a', 3); line(g, [x + a * 6, y + b * 6], [x + a * 18, y + b * 18], '#f4f2ee', 1.5); } } }
  if (op?.pull && op.phase === 'drag') { const p = proj(op.pull); disc(g, p, 13, null, '#17181a'); disc(g, p, 11, null, '#ff9f45'); disc(g, p, 3, '#ff9f45'); }
  const o = active(); if (lens && doc.mode === 'edit' && o) { const l = [...K.selEdges(o.mesh, doc.sel)]; if (l.length && l.length <= 80) { const M = matrixOf(o); g.font = '600 14px "Barlow Semi Condensed",sans-serif'; g.textBaseline = 'middle'; for (const k of l) { const [a, b] = K.everts(k).map(i => apply(M, o.mesh.v[i])), p = proj(K.mix(a, b, .5)); if (p[2] < 0) continue; const s = n2(K.len(K.sub(a, b))), w = g.measureText(s).width + 10; g.fillStyle = '#1b1c1fdd'; g.beginPath(); g.roundRect(p[0] - w / 2, p[1] - 10, w, 20, 5); g.fill(); g.fillStyle = '#ffd447'; g.fillText(s, p[0] - w / 2 + 5, p[1] + 1); } } }
}
// `main` is the view under the hand. The others show the selection but not what follows the finger.
function overlay(main) {
  const g = octx; handles = [];
  if (main && rect) { g.fillStyle = '#ffffff14'; g.strokeStyle = '#eeece7'; g.setLineDash([6, 5]); g.lineWidth = 1.5; const r = [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.abs(rect[2] - rect[0]), Math.abs(rect[3] - rect[1])]; g.fillRect(...r); g.strokeRect(...r); g.setLineDash([]); }
  if (main && lasso) { g.beginPath(); lasso.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fillStyle = '#ffffff14'; g.fill(); g.strokeStyle = '#eeece7'; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.stroke(); g.setLineDash([]); }
  if (main && hover) { if (hover.pts) { g.beginPath(); hover.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (hover.pts.length > 2) g.closePath(); g.strokeStyle = '#ffd447'; g.lineWidth = 3; g.stroke(); if (hover.pts.length === 1) { const q = hover.pts[0], r = hover.press ? 28 : 12; disc(g, q, r + 2, null, '#17181a'); disc(g, q, r, null, '#ffd447'); if (hover.press) disc(g, q, 12, null, '#ffd447'); } } if (hover.pen) disc(g, [hover.x, hover.y], 3, '#ffd447'); }
  if (rig) rig.overlay(g); if (cv) cv.overlay(g);
  if (brushy()) { if (main && brushAt) { const paint = doc.mode === 'paint', r = paint ? /fill|pick|grad/.test(paintKind()) ? 12 : stroke?.pr || PC.r : doc.mode === 'weight' ? /pick|grad/.test(rig.WC.brush) ? 12 : rig.WC.r : doc.mode === 'vcol' ? /fill|pick/.test(vpaint.VC.brush) ? 12 : vpaint.VC.r : SC.r, c = paint ? hexOf(inkNow()) : doc.mode === 'vcol' ? PC.color : mods.inv ? '#7fb4ff' : '#ffd447'; g.lineWidth = 3; g.strokeStyle = '#17181a88'; g.beginPath(); g.arc(brushAt.x, brushAt.y, r, 0, 7); g.stroke(); disc(g, [brushAt.x, brushAt.y], r, null, c); disc(g, [brushAt.x, brushAt.y], 2.5, c); if (brushAt.still) { brushAt = null; } } if (main && doc.mode === 'paint') { if (gradAt) { const [a, b] = gradAt; for (const [w, k] of [[5, '#17181a'], [2.5, '#ffd447']]) { g.lineWidth = w; g.strokeStyle = k; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); } disc(g, a, 6, '#ffd447'); } if (PC.brush === 'clone' && cloneAt?.id === doc.active) { const q = proj(apply(matrixOf(active()), cloneAt.p)); for (const [w, k] of [[5, '#17181a'], [2.5, '#ffd447']]) { g.lineWidth = w; g.strokeStyle = k; g.beginPath(); g.moveTo(q[0] - 11, q[1]); g.lineTo(q[0] + 11, q[1]); g.moveTo(q[0], q[1] - 11); g.lineTo(q[0], q[1] + 11); g.stroke(); } } } return; }
  if (op?.type === 'knife') { knife.overlay(g, main, line, disc, gl, DPR); return; } marks(g); const live = op && op.phase !== 'done';
  if (live && op.info) {
    const P = op.info.P, a = axisVec(op, op.p.axis);
    if (a && op.def.axes) line(g, proj(K.mad(P, a, -view.dist * .7)), proj(K.mad(P, a, view.dist * .7)), AXC[op.p.axis] || '#ffd447', 1.5);
    if (main && op.type === 'rotate' && op.phase === 'drag') { g.setLineDash([4, 4]); line(g, proj(P), op.at, '#eeece7aa', 1.5); g.setLineDash([]); }
  }
  if (main && op?.def.draw && op.phase === 'drag' && op.cut) { const [a, b] = op.cut; line(g, a, b, '#17181a', 5); line(g, a, b, '#ffd447', 2.5); disc(g, a, 5, '#ffd447'); disc(g, b, 5, '#ffd447'); }
  if (op?.p.radius && op.info) { const P = op.info.P; disc(g, proj(P), op.p.radius / perPx(P), null, '#eeece7aa'); }
  if (main && op?.phase === 'drag' && op.def.read) { // the value, clear of the fingertip
    const s = op.def.read(op.p) + (slowNow() ? '   slow' : ''); g.font = '600 17px "Barlow Semi Condensed",sans-serif'; const w = g.measureText(s).width + 22, x = clamp(op.at[0] - w / 2, 6, W - w - 6), y = clamp(op.at[1] - 84, 60, H); g.fillStyle = '#1b1c1fee'; g.beginPath(); g.roundRect(x, y, w, 32, 9); g.fill(); g.fillStyle = '#eeece7'; g.textBaseline = 'middle'; g.fillText(s, x + 11, y + 17);
  }
  if (live || $('dock').classList.contains('busy')) return; const s = selInfo(); if (!s) return;
  const c = proj(s.P); if (c[2] < 0) return; const L = 84, px = perPx(s.P), tip = (a, l) => proj(K.mad(s.P, a, l * px));
  if (gizmoKind === 'rotate') {
    const { back } = basis();
    for (const k of 'xyz') {
      const a = AXES[k], u = K.norm(Math.abs(a[2]) < .9 ? K.cross(a, [0, 0, 1]) : [1, 0, 0]), w = K.cross(a, u), pts = [];
      for (let i = 0; i <= 64; i++) { const t = i / 64 * Math.PI * 2, d = K.add(K.mul(u, Math.cos(t)), K.mul(w, Math.sin(t))); const q = tip(d, L); q.front = K.dot(d, back) > -.08; pts.push(q); }
      const flat = Math.abs(K.dot(a, back)) > .97;
      g.lineWidth = 4; g.strokeStyle = AXC[k]; g.beginPath(); pts.forEach((q, i) => { if (i && (flat || (q.front && pts[i - 1].front))) { g.moveTo(...pts[i - 1].slice(0, 2)); g.lineTo(q[0], q[1]); } }); g.stroke();
      handles.push({ kind: 'rotate', axis: k, hit: (x, y) => Math.min(...pts.map((q, i) => i && (flat || (q.front && pts[i - 1].front)) ? segDist(x, y, pts[i - 1], q) : 1e9)) });
    }
    disc(g, c, L + 16, null, '#eeece766'); handles.push({ kind: 'rotate', axis: 'view', slack: 2, hit: (x, y) => Math.abs(Math.hypot(x - c[0], y - c[1]) - L - 16) });
    return c;
  }
  if (s.N && gizmoKind === 'move' && doc.mode === 'edit') {
    let q = tip(s.N, 138); if (Math.hypot(q[0] - c[0], q[1] - c[1]) < 50) q = [c[0] + 74, c[1] - 92, 1];
    line(g, c, q, '#ffd447', 3); disc(g, q, 15, '#ffd447'); line(g, [q[0] - 6, q[1]], [q[0] + 6, q[1]], '#17181a', 2.5); line(g, [q[0], q[1] - 6], [q[0], q[1] + 6], '#17181a', 2.5);
    handles.push({ kind: 'extrude', axis: 'n', slack: -10, hit: (x, y) => Math.hypot(x - q[0], y - q[1]) - 8 });
  }
  for (const k of 'xyz') {
    const q = tip(AXES[k], L), l = Math.hypot(q[0] - c[0], q[1] - c[1]); if (l < 22) continue; const d = [(q[0] - c[0]) / l, (q[1] - c[1]) / l], st = [c[0] + d[0] * 16, c[1] + d[1] * 16];
    line(g, st, q, AXC[k], 4); g.fillStyle = AXC[k];
    if (gizmoKind === 'scale') g.fillRect(q[0] - 8, q[1] - 8, 16, 16);
    else { g.beginPath(); g.moveTo(q[0] + d[0] * 14, q[1] + d[1] * 14); g.lineTo(q[0] - d[1] * 9, q[1] + d[0] * 9); g.lineTo(q[0] + d[1] * 9, q[1] - d[0] * 9); g.fill(); }
    const from = [c[0] + d[0] * 30, c[1] + d[1] * 30], to = [q[0] + d[0] * 14, q[1] + d[1] * 14]; handles.push({ kind: gizmoKind, axis: k, hit: (x, y) => segDist(x, y, from, to) });
  }
  disc(g, c, 11, '#eeece733', '#eeece7'); handles.push({ kind: gizmoKind, axis: null, hit: (x, y) => Math.hypot(x - c[0], y - c[1]) }); return c;
}
function hitHandle(x, y, touch) { let best = null, bd = touch === 'pen' ? 18 : touch ? 24 : 12; for (const h of handles) { const d = h.hit(x, y) + (h.slack || 0); if (d < bd) { bd = d; best = h; } } return best; }

const balls_ = new WeakMap();
function drawBall(cv) {
  const n = cv.clientWidth; if (!n) return; if (cv.width !== Math.round(n * DPR)) cv.width = cv.height = Math.round(n * DPR); let balls = []; const g = cv.getContext('2d'), c = n / 2, R = c - 14; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, n, n); disc(g, [c, c], c - 1, '#1b1c1f99');
  const { right, up, back } = basis();
  for (const k of 'xyz') for (const s of [1, -1]) { const a = K.mul(AXES[k], s); balls.push({ k, s, x: c + K.dot(a, right) * R, y: c - K.dot(a, up) * R, z: K.dot(a, back) }); }
  balls.sort((a, b) => a.z - b.z); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 13px "Barlow Semi Condensed",sans-serif';
  for (const b of balls) { g.globalAlpha = .55 + .45 * (b.z + 1) / 2; if (b.s > 0) { line(g, [c, c], [b.x, b.y], AXC[b.k], 2.5); disc(g, [b.x, b.y], 11, AXC[b.k]); g.fillStyle = '#141517'; g.fillText(b.k.toUpperCase(), b.x, b.y + 1); } else disc(g, [b.x, b.y], 7, '#1b1c1f', AXC[b.k]); }
  g.globalAlpha = 1; g.textAlign = 'left'; balls_.set(cv, balls);
}

/* ================= view control ================= */
let anim = 0, flight = null; const land = () => { const to = flight; if (!to) return; cancelAnimationFrame(anim); flight = null; for (const p of ['yaw', 'pitch', 'dist']) if (to[p] !== undefined) view[p] = to[p]; if (to.t) view.t = to.t.slice(); to.done?.(); }, still = () => { cancelAnimationFrame(anim); flight = null; };
function flyTo(to) {
  still(); flight = to; const from = { ...view, t: view.t.slice() }, t0 = performance.now();
  if (to.yaw !== undefined) to.yaw = from.yaw + Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
  const step = now => { const k = calm ? 1 : clamp((now - t0) / 190, 0, 1), e = 1 - (1 - k) ** 3; for (const p of ['yaw', 'pitch', 'dist']) if (to[p] !== undefined) view[p] = from[p] + (to[p] - from[p]) * e; if (to.t) view.t = K.mix(from.t, to.t, e); if (k < 1) anim = requestAnimationFrame(step); else { flight = null; to.done?.(); } draw(); };
  step(t0 + (calm ? 200 : 0));
}
function orbit(dx, dy) { still(); glide(); view.yaw -= dx * .0075; view.pitch = clamp(view.pitch + dy * .0075, -Math.PI / 2, Math.PI / 2); if (view.auto) { view.ortho = view.auto = false; syncView(); } if (view.label !== 'User') { view.label = 'User'; syncStats(); } draw(); }
function pan(dx, dy) { still(); glide(); const { right, up } = basis(), k = perPx(view.t); view.t = K.add(view.t, K.add(K.mul(right, -dx * k), K.mul(up, dy * k))); draw(); }
function zoom(f, x = free.x + free.w / 2, y = midY()) { // towards the fingers, like a map
  still(); glide(); const d = clamp(view.dist / f, .05, 2000), k = perPx(view.t), { right, up } = basis(), s = 1 - d / view.dist; view.t = K.add(view.t, K.add(K.mul(right, (x - free.x - free.w / 2) * k * s), K.mul(up, -(y - midY()) * k * s))); view.dist = d; draw();
}
function axisView(k, s) {
  const V = { x: [s * Math.PI / 2, 0, s > 0 ? 'Right' : 'Left'], y: [s > 0 ? Math.PI : 0, 0, s > 0 ? 'Back' : 'Front'], z: [0, s * Math.PI / 2, s > 0 ? 'Top' : 'Bottom'] }[k];
  flyTo({ yaw: V[0], pitch: V[1], done() { if (!view.ortho) { view.ortho = view.auto = true; } view.label = V[2]; syncView(); syncStats(); draw(); } });
}
function frame(all) {
  let pts = []; const o = active();
  if (doc.mode === 'edit' && o) { const M = matrixOf(o), sv = K.selVerts(o.mesh, doc.sel); pts = (sv.size ? [...sv].map(i => o.mesh.v[i]) : o.mesh.v).map(p => apply(M, p)); }
  else if (boney()) { const o_ = active(); pts = part().points(o_, doc.bsel?.size > 0); } else for (const q of pickedObjs().length ? pickedObjs() : doc.objs.filter(q => !hid(q) && !sign(q))) { const M = matrixOf(q); for (const p of posed(q).v) pts.push(apply(M, p)); if (q.rig) pts.push(...rig.points(q)); }
  if (!pts.length) return; const lo = [0, 1, 2].map(i => pts.reduce((a, p) => Math.min(a, p[i]), Infinity)), hi = [0, 1, 2].map(i => pts.reduce((a, p) => Math.max(a, p[i]), -Infinity));
  const to = { t: K.mix(lo, hi, .5), dist: Math.max(.4, K.len(K.sub(hi, lo)) / 2 / FOV * 1.35) }; if (all === true) views.all(to); flyTo(to);
}
function wireBall(nav, first) {
  let d = null; nav.addEventListener('pointerdown', e => { first?.(); nav.setPointerCapture(e.pointerId); d = [e.clientX, e.clientY, 0]; e.preventDefault(); });
  nav.addEventListener('pointermove', e => { if (!d) return; const dx = e.clientX - d[0], dy = e.clientY - d[1]; d[2] += Math.hypot(dx, dy); if (d[2] > 6) orbit(dx * 1.4, dy * 1.4); d[0] = e.clientX; d[1] = e.clientY; });
  nav.addEventListener('pointerup', e => { if (d && d[2] <= 6) { const r = nav.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; const b = (balls_.get(nav) || []).filter(b => Math.hypot(b.x - x, b.y - y) < 20).sort((a, c) => c.z - a.z || 0)[0]; if (b) axisView(b.k, b.s); } d = null; });
}
wireBall(nav);

/* ================= picking ================= */
function rayMesh(m, o, d, far = Infinity, any) { const h = blocksOf(m).ray(o, d, far, any); return h && { face: flatOf(m).F[h.tri], t: h.t }; } // nearest hit in the mesh's own space
// Screen place of every vertex, three numbers each: x, y and 1 or -1 for in front or behind.
function editSpace() {
  const o = active(), M = matrixOf(o), Mi = M.clone().invert(), m = o.mesh, e = PV.clone().multiply(M).elements, n = m.v.length, sp = new Float32Array(n * 3);
  for (let i = 0, k = 0; i < n; i++, k += 3) { const p = m.v[i], x = p[0], y = p[1], z = p[2], w = e[3] * x + e[7] * y + e[11] * z + e[15]; sp[k] = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w * .5 + .5) * W; sp[k + 1] = (.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w * .5) * H; sp[k + 2] = w > 0 ? 1 : -1; } return { o, m, seen: visible(m), shut: buried(m), M, Mi, sp, at: i => [sp[i * 3], sp[i * 3 + 1], sp[i * 3 + 2]] };
}
function seen(E, p) { // is this local point in front of the surface?
  if (through()) return true; const s = proj(apply(E.M, p)), r = rayAt(s[0], s[1]), o = apply(E.Mi, r.o), v = K.sub(p, o), l = K.len(v); return !rayMesh(E.seen, o, K.mul(v, 1 / l), l * .997, true);
}
function pickEdit(x, y, mode, touch) {
  const E = editSpace(), R = touch === 'pen' ? 20 : touch ? 30 : 14, c = [];
  if (mode === 'f') { const r = rayAt(x, y), o = apply(E.Mi, r.o), d = K.norm(applyDir(E.Mi, r.d)), h = rayMesh(E.seen, o, d); return h ? faceOf(E.m, h.face) : null; }
  if (mode === 'v') { const s = E.sp; for (let i = 0, k = 0; k < s.length; i++, k += 3) { const a = s[k] - x, b = s[k + 1] - y; if (a < R && a > -R && b < R && b > -R && s[k + 2] > 0) { const d = Math.hypot(a, b); if (d < R && !E.shut?.[i]) c.push([d, i, E.m.v[i]]); } } }
  else { const { A, B, n } = K.edgeMap(E.seen).pairs, s = E.sp; for (let q = 0; q < n; q++) { const i = A[q], j = B[q], u = i * 3, w = j * 3; if (s[u + 2] < 0 || s[w + 2] < 0 || (s[u] < x - R && s[w] < x - R) || (s[u] > x + R && s[w] > x + R) || (s[u + 1] < y - R && s[w + 1] < y - R) || (s[u + 1] > y + R && s[w + 1] > y + R)) continue; const k = K.ekey(i, j), a = E.at(i), b = E.at(j); const d = segDist(x, y, a, b); if (d < R) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = clamp(((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l / l, .02, .98); c.push([d, k, K.mix(E.m.v[i], E.m.v[j], t)]); } } }
  c.sort((a, b) => a[0] - b[0]); for (const q of c.slice(0, 24)) if (seen(E, q[2])) return q[1]; return null;
}
function pickObj(x, y, touch) {
  { const h = rig.pickObj(x, y, touch); if (h !== null) return h; } const r = rayAt(x, y); let best = null, bt = Infinity;
  { const near = (touch ? 16 : 9); let bd = near; for (const o of doc.objs) if (o.wire && !hid(o) && !o.locked) { const M = matrixOf(o), m = posed(o), sp = m.v.map(p => proj(apply(M, p))); for (const k of K.edgeMap(m).keys()) { const [i, j] = K.everts(k); if (sp[i][2] < 0 || sp[j][2] < 0) continue; const d = segDist(x, y, sp[i], sp[j]); if (d < bd) { bd = d; best = o.id; } } } if (best !== null) return best; }
  for (const o of doc.objs) { if (hid(o) || o.locked || o.wire || (o.img && shown.get(o.id)?.group.visible === false)) continue; const M = matrixOf(o), Mi = M.clone().invert(), lo = apply(Mi, r.o), ld = applyDir(Mi, r.d), h = rayMesh(posed(o), lo, ld); if (!h) continue; const t = !o.img ? h.t : o.depth === 'front' ? h.t * 1e-6 : (o.depth || 'back') === 'back' ? h.t + 1e6 : h.t; if (t < bt) { bt = t; best = o.id; } }
  if (best === null) { let bd = touch ? 26 : 12; for (const o of doc.objs) if (!hid(o) && !o.locked) { const s = proj(placeOf(o)), d = Math.hypot(s[0] - x, s[1] - y); if (d < bd) { bd = d; best = o.id; } } }
  return best;
}
let lastTap = null;
// Puts the 3D cursor on the surface under the pointer, else on the floor, else level with the view.
function placeC3(x, y) { placing = false; const r = rayAt(x, y); let t = Infinity; for (const o of doc.objs) { if (hid(o) || bare(o)) continue; const Mi = matrixOf(o).invert(), h = rayMesh(posed(o), apply(Mi, r.o), applyDir(Mi, r.d)); if (h && h.t < t) t = h.t; } if (t === Infinity && r.d[2] < -.02) t = -r.o[2] / r.d[2]; if (!(t > 0) || t > view.dist * 200) { const { back } = basis(); t = K.dot(K.sub(view.t, r.o), back) / K.dot(r.d, back); } commit({ ...doc, c3: K.mad(r.o, r.d, t).map(v => mods.snap && snapOn === 'inc' ? Math.round(v * 10) / 10 : v) }, '3D cursor placed. New shapes start there'); syncTools(); }
let pathOn = false; const lastOf = s => { let l; for (l of s); return l; };
function tap(x, y, touch, add, now, way) {
  const twice = lastTap && now - lastTap.t < 330 && Math.hypot(x - lastTap.x, y - lastTap.y) < 26; add = add || mods.shift; if (placing) return placeC3(x, y); if (boney()) return part().tap(x, y, touch, add); if (brushy()) return;
  if (doc.mode === 'object') {
    const id = pickObj(x, y, touch);
    if (twice && id !== null && lastTap.id === id) { lastTap = null; const q = doc.objs.find(o => o.id === id); return setMode(q.rig ? 'pose' : 'edit', id); }
    lastTap = { t: now, x, y, id }; const s = new Set(add ? doc.osel : []); let act = doc.active;
    if (id !== null) { if (add && s.has(id) && id === doc.active) s.delete(id); else { s.add(id); act = id; } } else if (add) return;
    if (id === null && !doc.osel.size) return; return commit({ ...doc, osel: s, active: act });
  }
  if (!active()) return; const mode = doc.sel.mode, m = active().mesh;
  if (twice && lastTap.mesh === m) { // loop, or everything connected in face mode
    const base = lastTap.prev; lastTap = null; let hit = null;
    if (mode === 'f') { const f = pickEdit(x, y, 'f', touch); if (f !== null) hit = K.convertSel(m, { mode: 'v', set: K.linkedVerts(m, m.f[f]) }, 'f'); }
    else { const e = pickEdit(x, y, 'e', touch); if (e !== null) hit = K.convertSel(m, { mode: 'e', set: K.edgeLoop(m, e) }, mode); }
    if (hit) { undoStack.pop(); doc = base; const s = new Set(add ? base.sel.set : []); for (const i of hit.set) s.add(i); return commit({ ...doc, sel: { mode, set: s } }, mode === 'f' ? 'Linked faces' : 'Edge loop'); }
    return;
  }
  if ((way || pathOn) && doc.sel.set.size) { const h = pickEdit(x, y, mode, touch), a = lastOf(doc.sel.set); if (h === null || h === a) return; const l = PL.path(m, mode, a, h); if (!l) return toast('No way between those'); const s = new Set(doc.sel.set); for (const i of l) s.add(i); s.delete(h); s.add(h); lastTap = null; return commit({ ...doc, sel: { mode, set: s } }); }
  const h = pickEdit(x, y, mode, touch), prev = doc; const s = new Set(add ? doc.sel.set : []);
  if (h !== null) { if (add && s.has(h)) s.delete(h); else s.add(h); } else if (add || !doc.sel.set.size) { lastTap = null; return; }
  commit({ ...doc, sel: { mode, set: s } }); lastTap = h === null ? null : { t: now, x, y, mesh: m, prev };
}
// What the camera sees, as depths read back once from the graphics card. Testing
// thousands of points against it is far cheaper than a ray for each.
let depthT = null; const depthMat = new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: 'varying float d;void main(){vec4 p=modelViewMatrix*vec4(position,1.);d=-p.z;gl_Position=projectionMatrix*p;}', fragmentShader: 'varying float d;void main(){gl_FragColor=vec4(d,0.,0.,1.);}' });
function depthMap() {
  if (!renderer.extensions.get('EXT_color_buffer_float')) return () => true; const w = Math.round(W), h = Math.round(H), s = shown.get(doc.active); if (!depthT || depthT.width !== w || depthT.height !== h) { depthT?.dispose(); depthT = new T.WebGLRenderTarget(w, h, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); }
  const only = new T.Mesh(s.mesh.geometry, depthMat); only.matrixAutoUpdate = false; only.matrix.copy(s.group.matrix); only.frustumCulled = false; const sc = new T.Scene(); sc.add(only); const buf = new Float32Array(w * h * 4); renderer.setRenderTarget(depthT); renderer.clear(); renderer.render(sc, cam); renderer.readRenderTargetPixels(depthT, 0, 0, w, h, buf); renderer.setRenderTarget(null);
  const f = cam.matrixWorldInverse.elements; return p => { const q = proj(p), x = Math.round(q[0]), y = h - 1 - Math.round(q[1]), d = -(f[2] * p[0] + f[6] * p[1] + f[10] * p[2] + f[14]), slack = perPxAt(d) * 3 + d * .0005; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= w || Y >= h) return true; const z = buf[(Y * w + X) * 4], bare = buf[(Y * w + X) * 4 + 3] === 0; if (bare || z >= d - slack) return true; } return false; };
}
const perPxAt = d => view.dist * FOV * tall() * 2 / H * (view.ortho ? 1 : d / view.dist);
const inside = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
// r is a rectangle [x0, y0, x1, y1]; poly, when given, is a lasso outline instead.
function boxSelect(r, add, sub, poly) {
  const x0 = Math.min(r[0], r[2]), x1 = Math.max(r[0], r[2]), y0 = Math.min(r[1], r[3]), y1 = Math.max(r[1], r[3]), inn = s => s[2] > 0 && s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1 && (!poly || inside(poly, s[0], s[1])); add = add || mods.shift; if (boney()) return part().box(inn, add, sub); if (brushy()) return region && parts.region(inn);
  if (doc.mode === 'object') {
    const hit = doc.objs.filter(o => { if (hid(o) || o.locked) return false; const M = matrixOf(o); return inn(proj(placeOf(o))) || (o.rig ? rig.points(o).some(p => inn(proj(p))) : (o.skin ? posed(o) : o.mesh).v.some(p => inn(proj(apply(M, p))))); }).map(o => o.id), s = new Set(add || sub ? doc.osel : []);
    for (const id of hit) sub ? s.delete(id) : s.add(id); return commit({ ...doc, osel: s, active: hit.at(-1) ?? doc.active });
  }
  if (!active()) return; const E = editSpace(), m = E.m, mode = doc.sel.mode, s = new Set(add || sub ? doc.sel.set : []), deep = !through() && m.v.length > 3000 ? depthMap() : null, vis = p => deep ? deep(apply(E.M, p)) : seen(E, p), put = i => sub ? s.delete(i) : s.add(i);
  if (mode === 'v') m.v.forEach((p, i) => { if (!E.shut?.[i] && inn(E.at(i)) && vis(p)) put(i); });
  else if (mode === 'e') { for (const k of K.edgeMap(E.seen).keys()) { const [a, b] = K.everts(k); if (inn(E.at(a)) && inn(E.at(b)) && vis(K.mix(m.v[a], m.v[b], .5))) put(k); } }
  else m.f.forEach((f, i) => { if (f.hd) return; const c = K.faceCenter(m, f); if (inn(proj(apply(E.M, c))) && vis(c)) put(i); });
  commit({ ...doc, sel: { mode, set: s } });
}

/* ================= operators ================= */
const n2 = x => (Math.abs(x) < 5e-4 ? 0 : x).toFixed(3).replace(/\.?0+$/, '') || '0';
const axisVec = (o, k) => k === 'n' ? o.info.N : k === 'view' ? o.info.view : AXES[k] || null;
let wMemo = {}; const weightsOf = (m, sel, r) => { if (wMemo.m !== m || wMemo.sel !== sel || wMemo.r !== r) wMemo = { m, sel, r, w: K.weightsFor(m, K.selVerts(m, sel), r) }, r && buried(m)?.forEach((s, i) => { if (s) wMemo.w.delete(i); }); return wMemo.w; }; // a drag asks for the same ones every frame
// Change every selected thing by a world-space point function.
function moveAll(d, fn, radius, objFn) {
  if (d.mode === 'bones' || d.mode === 'curve') return part(d).moveJoints(d, fn); if (d.mode === 'object') { const led = o => { for (let p = o, n = 0; p?.par && n < 40; n++) { p = d.objs.find(q => q.id === p.par.id); if (p && d.osel.has(p.id) && !hid(p, d)) return true; } return false; }; return { ...d, objs: d.objs.map(o => d.osel.has(o.id) && !hid(o, d) && !led(o) ? inWorld(o, d, objFn) : o) }; } // children come along by themselves
  const o = active(d), M = matrixOf(o), Mi = M.clone().invert(), w = weightsOf(o.mesh, d.sel, radius);
  return withObj(d, o.id, { mesh: K.transformVerts(o.mesh, w, (p, i) => apply(Mi, fn(apply(M, p), i)), X.clipOf(o)) });
}
const editMesh = (o, fn) => { const d = o.base, a = active(d), r = fn(a.mesh, d.sel, a, matrixOf(a).invert()); return !r ? d : { ...withObj(d, a.id, { mesh: U.inherit(a.mesh, r.mesh) }), sel: r.sel }; };
const F = (k, name, step, x = {}) => ({ k, name, step, ...x });
const vec = [0, 1, 2].map(i => F('d' + i, 'XYZ'[i], .01, { get: p => p.d[i], set: (p, v) => { p.d = p.d.slice(); p.d[i] = v; } }));
const radiusF = F('radius', 'Radius', .02, { min: .01, when: o => o.p.radius > 0 });
const along = (o, a, dx, dy) => { // screen drag -> distance along a world axis
  const p = proj(o.info.P), q = proj(K.mad(o.info.P, a, o.info.px * 100)), v = [(q[0] - p[0]) / 100, (q[1] - p[1]) / 100], l = v[0] ** 2 + v[1] ** 2; return l < .05 ? -dy * o.info.px : (dx * v[0] + dy * v[1]) / l * o.info.px;
};
const slowNow = () => mods.shift || !!op?.slow || shiftDown; let shiftDown = false; // finer control, from any of the ways to ask for it
const snapTo = (v, s) => { if (!mods.snap) return v; if (slowNow()) s /= s === 15 ? 3 : 10; return Math.round(v / s) * s; };
const unit = () => view.dist > 25 ? 1 : view.dist > 6 ? .25 : .1;
// Around what each point turns or grows: one shared pivot, or the middle of its own piece.
const about = o => { const P = o.info.P; if (o.piv !== 'each' || o.base.mode !== 'edit') return () => P; if (!o.isl) { const a = active(o.base), M = matrixOf(a), l = VT.islands(a.mesh, K.selVerts(a.mesh, o.base.sel)), seen = new Map(); o.isl = new Map([...l].map(([i, p]) => { let w = seen.get(p); if (!w) seen.set(p, w = apply(M, p)); return [i, w]; })); } return i => o.isl.get(i) || P; };
const SNAPS = { inc: 'Increments', v: 'Vertices', e: 'Edges', f: 'Faces' };
// Finds what the nearest moving point could land on, and how far it has to go.
function magnet(o, dx, dy) {
  if (!o.near) {
    const edit = o.base.mode === 'edit', a = active(o.base), go = [], still = [];
    for (const q of o.base.objs) { if (hid(q, o.base) || bare(q)) continue; const M = matrixOf(q, o.base), mine = edit ? q === a : o.base.osel.has(q.id), m = mine && edit ? q.mesh : posed(q), sel = mine && edit ? K.selVerts(m, o.base.sel) : null; if (mine && go.length < 2e4) for (const i of sel || m.v.keys()) go.push(apply(M, m.v[i])); if (mine && !edit) continue; const W_ = m.v.map(p => apply(M, p)); still.push({ m, W_, S_: W_.map(proj), sel, solid: null }); } if (!go.length) go.push(o.info.P); o.near = { go, still }; o.src = null;
  }
  if (o.srcAt !== o.start) { o.srcAt = o.start; let b = Infinity; for (const p of o.near.go) { const s = proj(p), d = Math.hypot(s[0] - o.start[0], s[1] - o.start[1]); if (d < b) { b = d; o.src = p; } } }
  const s = proj(o.src), x = s[0] + dx, y = s[1] + dy; let hit = null, bd = 26; o.pull = null;
  if (snapOn === 'f') { const r = rayAt(x, y); let t = Infinity; for (const q of o.near.still) { q.solid ||= { v: q.W_, f: q.sel ? q.m.f.filter(f => !f.some(i => q.sel.has(i))) : q.m.f, e: [] }; if (!q.solid.f.length) continue; const h = rayMesh(q.solid, r.o, r.d); if (h && h.t < t) { t = h.t; hit = K.mad(r.o, r.d, h.t); } } }
  else for (const q of o.near.still) {
    if (snapOn === 'v') q.S_.forEach((p, i) => { if (p[2] < 0 || q.sel?.has(i)) return; const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; hit = q.W_[i]; } });
    else { const { A, B, n } = K.edgeMap(q.m).pairs; for (let k = 0; k < n; k++) { const i = A[k], j = B[k], a = q.S_[i], b = q.S_[j]; if (a[2] < 0 || b[2] < 0 || q.sel?.has(i) || q.sel?.has(j)) continue; const u = b[0] - a[0], w = b[1] - a[1], t = clamp(((x - a[0]) * u + (y - a[1]) * w) / (u * u + w * w || 1), 0, 1), d = Math.hypot(a[0] + u * t - x, a[1] + w * t - y); if (d < bd) { bd = d; const P = q.W_[i], Q = q.W_[j], { back } = basis(), eye = view.dist, z = p => view.ortho ? 1 : Math.max(1e-6, eye - K.dot(K.sub(p, view.t), back)), zi = z(P), zj = z(Q); hit = K.mix(P, Q, t * zi / (t * zi + (1 - t) * zj)); } } }
  }
  if (!hit) return null; o.pull = hit; const d = K.sub(hit, o.src), a = axisVec(o, o.p.axis); return a ? K.mul(a, K.dot(d, a)) : d;
}
const freeMove = (o, dx, dy) => {
  const to = mods.snap && snapOn !== 'inc' && /^(object|edit)$/.test(o.base.mode) && o.type === 'move'; o.pull = null; if (to) { const d = magnet(o, dx, dy); if (d) { o.p.d = d; return; } }
  const a = axisVec(o, o.p.axis), { right, up } = basis(), k = o.info.px, u = unit(), snap = to ? v => v : snapTo;
  o.p.d = a ? K.mul(a, snap(along(o, a, dx, dy), u)) : K.add(K.mul(right, dx * k), K.mul(up, -dy * k)).map(v => snap(v, u));
};
let filterKind = 'smooth', cutKeep = { front: false, back: false, fill: true };
const OPS = {
  spin: { name: 'Spin', edit: true, axes: 'xyz', free: 'z', instant: true, init: () => ({ axis: 'z', a: 90, n: 9, up: 0, copies: false }), fields: [F('a', 'Angle', .5, { unit: '°' }), F('n', 'Steps', .05, { min: 1, max: 200, int: true }), F('up', 'Rise', .01), F('copies', 'Copies', 0, { bool: true })], main: 'a',
    run: o => editMesh(o, (m, s, a, Mi) => { const M = matrixOf(a), C = c3of(o.base), ax = AXES[o.p.axis || 'z'], q = new T.Quaternion(), full = Math.abs(Math.abs(o.p.a) - 360) < .01 && Math.abs(o.p.up) < 1e-6; return MO.spin(m, s, { steps: Math.max(full ? 3 : 1, o.p.n), copies: o.p.copies, full, turn: (p, t) => { q.setFromAxisAngle(V3(ax), o.p.a * t * Math.PI / 180); const v = V3(K.sub(apply(M, p), C)).applyQuaternion(q); return apply(Mi, [v.x + C[0] + ax[0] * o.p.up * t, v.y + C[1] + ax[1] * o.p.up * t, v.z + C[2] + ax[2] * o.p.up * t]); } }); }) },
  bisect: { name: 'Bisect', edit: true, draw: true, init: () => ({ ...cutKeep }), fields: [F('front', 'Clear one side', 0, { bool: true }), F('back', 'Clear the other', 0, { bool: true }), F('fill', 'Fill the cut', 0, { bool: true })], hint: 'Drag a line across the shape. It cuts all of it, or only what is selected',
    solve(o, dx, dy) { const a = o.start, b = [a[0] + dx, a[1] + dy]; o.cut = [a, b]; if (Math.hypot(dx, dy) < 6) { o.plane = null; return; } const Mi = matrixOf(active(o.base)).invert(), r = rayAt(...a), q = rayAt(...b), A = apply(Mi, r.o), B = apply(Mi, K.add(r.o, r.d)), C = apply(Mi, K.add(q.o, K.mul(q.d, 5))), n = K.norm(K.cross(K.sub(B, A), K.sub(C, A))); o.plane = K.len(n) ? { n, d: K.dot(n, A) } : null; },
    run: o => !o.plane ? o.base : editMesh(o, (m, s) => { const { front, back, fill } = o.p; cutKeep = { front, back, fill }; const f = K.selFaces(m, s); return MO.bisect(m, f.size ? f : new Set([...m.f.keys()].filter(i => !m.f[i].hd)), o.plane.n, o.plane.d, { clear: front === back ? 0 : front ? 1 : -1, fill }); }) },
  wall: { name: 'Solidify faces', edit: true, need: 'e', instant: true, init: () => ({ t: sizeOf() * .05, off: -1 }), fields: [F('t', 'Thickness', .005), F('off', 'Offset', .01, { min: -1, max: 1 })], main: 't', run: o => editMesh(o, (m, s) => MO.wall(m, s, o.p.t || 1e-4, o.p.off)) },
  wiref: { name: 'Wireframe faces', edit: true, need: 'e', instant: true, init: () => ({ t: sizeOf() * .03 }), fields: [F('t', 'Thickness', .002, { min: .0001 })], main: 't', run: o => editMesh(o, (m, s) => MO.wire(m, s, o.p.t)) },
  filter: { name: 'Filter', whole: true, sculpt: true, instant: true, init: () => ({ kind: filterKind, a: MO.FILTERS[filterKind][2], n: 1 }), fields: [F('a', 'Amount', .005, { min: -1, max: 2 }), F('n', 'Repeat', .05, { min: 1, max: 50, int: true, when: o => /smooth|slip|sharpen|detail/.test(o.p.kind) })], main: 'a', run: o => { const a = active(o.base); return withObj(o.base, a.id, { mesh: MO.filter(a.mesh, o.p.kind, o.p.a, o.p.n, a.mk ? fitMask(a) : null), ...(a.shade === 'flat' ? { shade: 'smooth' } : {}) }); } },
  strew: { name: 'Randomize objects', whole: true, instant: true, init: () => ({ loc: .5, rot: 45, scl: .2, seed: 1 }), fields: [F('loc', 'Move', .01, { min: 0 }), F('rot', 'Turn', .5, { min: 0, max: 360, unit: '°' }), F('scl', 'Scale', .005, { min: 0, max: .95 }), F('seed', 'Seed', .05, { min: 1, max: 999, int: true })], main: 'loc', run: o => { let n = Math.round(o.p.seed) * 7919; const r = () => ((n = n * 16807 % 2147483647) / 2147483647) * 2 - 1; for (let i = 0; i < 3; i++) r(); return { ...o.base, objs: o.base.objs.map(q => !o.base.osel.has(q.id) || hid(q, o.base) ? q : { ...q, pos: q.pos.map(v => v + r() * o.p.loc), quat: new T.Quaternion().setFromEuler(new T.Euler(...[r(), r(), r()].map(x => x * o.p.rot * Math.PI / 180))).multiply(new T.Quaternion(...q.quat)).toArray(), scl: (k => q.scl.map(v => v * k))(1 + r() * o.p.scl) }) }; } },
  move: { name: 'Move', axes: 'xyz', init: () => ({ d: [0, 0, 0], axis: null }), fields: [...vec, radiusF, F('weld', 'Merge touching', 0, { bool: true, when: o => o.base.mode === 'edit' && mods.snap && snapOn !== 'inc' }), F('chain', 'Bones', .04, { min: 1, max: 12, int: true, when: o => o.p.chain > 0 })], main: 'd', solve: freeMove, read: p => p.d.map(n2).join('  '),
    run(o) { if (o.base.mode === 'pose') return rig.pose(o, 'move'); const d = moveAll(o.base, p => K.add(p, o.p.d), o.p.radius, x => ({ ...x, pos: K.add(x.pos, o.p.d) })); if (!o.p.weld || o.base.mode !== 'edit') return d; const a = active(d), r = K.mergeByDistance(a.mesh, 1e-4); return r.merged ? { ...withObj(d, a.id, { mesh: U.inherit(a.mesh, r.mesh) }), sel: S(d.sel.mode) } : d; } },
  vslide: { name: 'Vertex slide', edit: true, init: () => ({ t: 0 }), fields: [F('t', 'Slide', .005, { min: 0, max: 1 })], main: 't', read: p => n2(p.t),
    solve(o, dx, dy) { // each point follows the edge that points most along the drag
      const a = active(o.base), M = matrixOf(a), m = a.mesh; if (!o.ways) { const s = K.selVerts(m, o.base.sel), nb = K.edgeMap(m).near; let b = Infinity; o.ways = []; for (const i of s) { const p = proj(apply(M, m.v[i])), l = Array.from(nb.of(i)).filter(j => !s.has(j)).map(j => { const q = proj(apply(M, m.v[j])); return [j, q[0] - p[0], q[1] - p[1]]; }); if (!l.length) continue; const w = [i, l], d = Math.hypot(p[0] - o.start[0], p[1] - o.start[1]); o.ways.push(w); if (d < b) { b = d; o.lead = w; } } }
      if (!o.ways.length) return; const D = Math.hypot(dx, dy) || 1, best = l => l.reduce((x, y) => (y[1] * dx + y[2] * dy) / (Math.hypot(y[1], y[2]) || 1) > (x[1] * dx + x[2] * dy) / (Math.hypot(x[1], x[2]) || 1) ? y : x), k = best(o.lead[1]), l = Math.hypot(k[1], k[2]) || 1; o.to = new Map(o.ways.map(([i, q]) => [i, best(q)[0]])); void D; o.p.t = snapTo(clamp((dx * k[1] + dy * k[2]) / (l * l), 0, 1), .1);
    }, run: o => o.to ? editMesh(o, (m, s) => ({ mesh: VT.slideVerts(m, o.to, o.p.t), sel: s })) : o.base },
  vbevel: { name: 'Vertex bevel', edit: true, init: () => ({ w: 0, n: lastSeg }), fields: [F('w', 'Width', .005, { min: 0 }), F('n', 'Segments', .05, { min: 1, max: 12, int: true })], main: 'w', read: p => n2(p.w), solve(o, dx, dy) { o.p.w = snapTo(Math.hypot(dx, dy) * o.info.px * .6, .05); }, run: o => { lastSeg = o.p.n; return editMesh(o, (m, s) => VT.bevelVerts(m, K.selVerts(m, s), o.p.w, o.p.n)); } },
  rip: { name: 'Rip', edit: true, axes: 'xyz', init: () => ({ d: [0, 0, 0], axis: null, fill: ripFill }), fields: [...vec, F('fill', 'Fill the gap', 0, { bool: true })], main: 'd', hint: 'Drag to the side that should come away', read: p => p.d.map(n2).join('  '), solve(o, dx, dy) { freeMove(o, dx, dy); o.dir = [dx, dy]; },
    run(o) { const a = active(o.base), M = matrixOf(a), [x, y] = o.dir || [0, 0], aim = (p, q) => { const s = proj(apply(M, p)), t = proj(apply(M, q)); return (s[0] - t[0]) * x + (s[1] - t[1]) * y; }; ripFill = o.p.fill; return editMesh(o, (m, s, q, Mi) => { const r = VT.rip(m, s, aim, o.p.fill); if (!r) return null; const v = applyDir(Mi, o.p.d); return { mesh: K.transformVerts(r.mesh, new Map([...r.moved].map(i => [i, 1])), p => K.add(p, v), X.clipOf(q)), sel: r.sel }; }); } },
  esplit: { name: 'Edge split', edit: true, need: 'e', instant: true, init: () => ({ other: false }), fields: [F('other', 'Other side', 0, { bool: true })], main: 'other', run: o => editMesh(o, (m, s) => VT.tear(m, K.selEdges(m, s), () => o.p.other)) },
  crease: { name: 'Edge crease', edit: true, need: 'e', init: () => { const m = active().mesh, c = K.creases(m), l = [...K.selEdges(m, doc.sel)]; return { c: l.reduce((a, k) => a + (c.get(k) || 0), 0) / (l.length || 1), sub: false }; }, fields: [F('c', 'Crease', .005, { min: 0, max: 1 }), F('sub', 'Add Subdivision', 0, { bool: true, when: o => !active(o.base)?.mods.some(m => m.type === 'subsurf') })], main: 'c', hint: 'Drag right to sharpen, left to soften', read: p => n2(p.c),
    solve(o, dx, dy) { o.c0 ??= o.p.c; o.p.c = snapTo(clamp(o.c0 + (dx - dy * .5) / 200, 0, 1), .1); },
    run(o) { const a = active(o.base), m = K.setCrease(a.mesh, K.selEdges(a.mesh, o.base.sel), o.p.c); if (!m) return o.base; o.sid ??= uid++; return { ...withObj(o.base, a.id, { mesh: m, ...(o.p.sub ? { mods: [...a.mods, { ...X.makeMod('subsurf', o.sid, m), n: 2, open: false }] } : {}) }), sel: o.base.sel }; } },
  sphere: { name: 'To sphere', edit: true, init: () => ({ f: 0 }), fields: [F('f', 'Factor', .005, { min: 0, max: 1 }), radiusF], main: 'f', read: p => n2(p.f), solve(o, dx) { o.p.f = snapTo(clamp(Math.abs(dx) / 220, 0, 1), .1); }, run(o) { const P = o.info.P; if (o.R === undefined) { const a = active(o.base), M = matrixOf(a), s = K.selVerts(a.mesh, o.base.sel); o.R = 0; for (const i of s) o.R += K.len(K.sub(apply(M, a.mesh.v[i]), P)) / s.size; } return moveAll(o.base, p => { const d = K.sub(p, P), l = K.len(d); return l < 1e-9 ? p : K.mix(p, K.mad(P, d, o.R / l), o.p.f); }, o.p.radius); } },
  shear: { name: 'Shear', edit: true, init: () => ({ s: 0 }), fields: [F('s', 'Amount', .005), radiusF], main: 's', read: p => n2(p.s), solve(o, dx) { o.B ||= basis(); o.p.s = snapTo(dx / 160, .1); }, run(o) { const { right, up } = o.B || basis(), P = o.info.P; return moveAll(o.base, p => K.mad(p, right, K.dot(K.sub(p, P), up) * o.p.s), o.p.radius); } },
  jitter: { name: 'Randomize', edit: true, init: () => ({ a: 0, seed: 1 }), fields: [F('a', 'Amount', .003, { min: 0 }), F('seed', 'Seed', .05, { min: 1, max: 999, int: true })], main: 'a', read: p => n2(p.a), solve(o, dx, dy) { o.p.a = Math.hypot(dx, dy) * o.info.px * .4; }, run: o => moveAll(o.base, (p, i) => p.map((x, k) => { const r = Math.sin((i + 1) * 127.1 + k * 311.7 + o.p.seed * 74.7) * 43758.5453; return x + (r - Math.floor(r) - .5) * 2 * o.p.a; }), 0) },
  autoMirror: { name: 'Auto mirror', axes: 'xyz', free: 'x', instant: true, init: () => ({ axis: 'x', other: false, mid: null, bake: false }), fields: [F('other', 'Keep the other side', 0, { bool: true }), F('mid', 'Cut in the middle', 0, { bool: true }), F('bake', 'Apply', 0, { bool: true })], main: 'bake', run: autoMirror },
  rotate: { name: 'Rotate', axes: 'xyz', init: () => ({ a: 0, axis: 'view' }), free: 'view', fields: [F('a', 'Angle', .5, { unit: '°' }), radiusF], main: 'a', read: p => n2(p.a) + '°',
    solve(o, dx, dy) {
      const c = proj(o.info.P), s = [o.start[0], o.start[1]], q = [s[0] + dx, s[1] + dy], prev = o.lastA ?? Math.atan2(s[1] - c[1], s[0] - c[0]), now = Math.atan2(q[1] - c[1], q[0] - c[0]);
      if (Math.hypot(q[0] - c[0], q[1] - c[1]) > 16) { o.sum = (o.sum || 0) + Math.atan2(Math.sin(now - prev), Math.cos(now - prev)); o.lastA = now; }
      const v = axisVec(o, o.p.axis), sign = K.dot(v, basis().back) >= 0 ? -1 : 1; o.p.a = snapTo((o.sum || 0) * sign * 180 / Math.PI, 15);
    },
    run(o) {
      if (o.base.mode === 'pose') return rig.pose(o, 'rotate', { axis: axisVec(o, o.p.axis), a: o.p.a * Math.PI / 180 });
      const q = new T.Quaternion().setFromAxisAngle(V3(axisVec(o, o.p.axis)), o.p.a * Math.PI / 180), at = about(o), fn = (p, i) => { const P = at(i), v = V3(K.sub(p, P)).applyQuaternion(q); return [P[0] + v.x, P[1] + v.y, P[2] + v.z]; };
      return moveAll(o.base, fn, o.p.radius, x => ({ ...x, pos: o.piv === 'each' ? x.pos : fn(x.pos), quat: q.clone().multiply(new T.Quaternion(...x.quat)).normalize().toArray() }));
    } },
  scale: { name: 'Scale', axes: 'xyz', init: () => ({ s: 1, axis: null }), fields: [F('s', 'Factor', .005), F('flat', 'Flatten', 0, { bool: true, when: o => o.base.mode !== 'pose' }), radiusF], main: 's', read: p => p.s === 0 ? 'Flat' + (p.axis ? ' on ' + p.axis.toUpperCase() : '') : '× ' + n2(p.s),
    solve(o, dx, dy) { // away from the middle grows, back to the middle flattens to exactly 0
      const c = proj(o.info.P), x = o.start[0] - c[0], y = o.start[1] - c[1], d0 = Math.hypot(x, y), t = d0 > 34 ? (dx * x + dy * y) / d0 : dx, full = d0 > 34 ? Math.min(d0 * .9, 150) : 110, s = 1 + t / (t < 0 ? full : Math.max(d0, 110)); o.p.s = snapTo(s < .04 && !slowNow() ? 0 : Math.max(0, s), .1); },
    run(o) { const k = 'xyz'.indexOf(o.p.axis || '-'), f = [0, 1, 2].map(i => k < 0 || i === k ? o.p.flat ? 0 : o.p.s : 1); if (o.base.mode === 'pose') return rig.pose(o, 'scale', f.map(v => v || 1e-4)); const at = about(o), fn = (p, j) => { const P = at(j); return p.map((v, i) => P[i] + (v - P[i]) * f[i]); }; return moveAll(o.base, fn, o.p.radius, x => ({ ...x, pos: o.piv === 'each' ? x.pos : fn(x.pos), scl: x.scl.map((v, i) => v * (f[i] || 1e-4)) })); } },
  extrude: { name: 'Extrude', edit: true, axes: 'nxyz', init: () => ({ a: 0, axis: 'n' }), fields: [F('a', 'Depth', .01), F('individual', 'Individual', 0, { bool: true })], main: 'a', read: p => n2(p.a),
    solve(o, dx, dy) { o.p.a = snapTo(along(o, axisVec(o, o.p.axis), dx, dy), unit()); },
    run: o => editMesh(o, (m, s, a, Mi) => K.extrudeFaces(m, K.selFaces(m, s), o.p.a, { individual: o.p.individual, mirror: X.clipOf(a), dir: o.p.individual && o.p.axis === 'n' ? null : applyDir(Mi, axisVec(o, o.p.axis)) })) },
  extrudeOpen: { name: 'Extrude', edit: true, axes: 'xyz', init: () => ({ d: [0, 0, 0], axis: null }), fields: vec, main: 'd', solve: freeMove, read: p => p.d.map(n2).join('  '),
    run: o => editMesh(o, (m, s, a, Mi) => { const e = K.selEdges(m, s), v = applyDir(Mi, o.p.d); return s.mode === 'v' && !e.size ? K.extrudeVerts(m, s.set, v, X.clipOf(a)) : K.extrudeEdges(m, e, v, X.clipOf(a)); }) },
  inset: { name: 'Inset', edit: true, need: 'f', init: () => ({ w: 0, depth: 0 }), fields: [F('w', 'Width', .005, { min: 0 }), F('depth', 'Depth', .01), F('individual', 'Individual', 0, { bool: true })], main: 'w', read: p => n2(p.w),
    solve(o, dx, dy) { o.p.w = snapTo(Math.hypot(dx, dy) * o.info.px * .6, .05); }, run: o => editMesh(o, (m, s, a) => K.insetFaces(m, K.selFaces(m, s), o.p.w, { ...o.p, mirror: X.clipOf(a) })) },
  bevel: { name: 'Bevel', edit: true, need: 'e', init: () => ({ w: 0, n: lastSeg }), fields: [F('w', 'Width', .005, { min: 0 }), F('n', 'Segments', .05, { min: 1, max: 12, int: true })], main: 'w', read: p => n2(p.w),
    solve(o, dx, dy) { o.p.w = snapTo(Math.hypot(dx, dy) * o.info.px * .6, .05); }, run: o => { lastSeg = o.p.n; return editMesh(o, (m, s) => K.bevelEdges(m, K.selEdges(m, s), o.p.w, o.p.n)); } },
  fatten: { name: 'Shrink/fatten', edit: true, init: () => ({ a: 0 }), fields: [F('a', 'Offset', .005)], main: 'a', read: p => n2(p.a),
    solve(o, dx, dy) { o.p.a = snapTo((Math.abs(dx) > Math.abs(dy) ? dx : -dy) * o.info.px * .6, .05); }, run: o => editMesh(o, (m, s, a) => ({ mesh: K.fatten(m, K.selVerts(m, s), o.p.a, X.clipOf(a)), sel: s })) },
  relax: { name: 'Smooth', edit: true, instant: true, init: () => ({ f: .5, n: 1 }), fields: [F('f', 'Factor', .005, { min: 0, max: 1 }), F('n', 'Repeat', .05, { min: 1, max: 30, int: true })], main: 'f', run: o => editMesh(o, (m, s, a) => ({ mesh: K.smoothVerts(m, K.selVerts(m, s), o.p.f, o.p.n, X.clipOf(a)), sel: s })) },
  boneExtrude: { name: 'Extrude', axes: 'xyz', init: () => ({ d: [0, 0, 0], axis: null }), fields: vec, main: 'd', solve: freeMove, read: p => p.d.map(n2).join('  '), run: o => rig.extrude(o.base, o.p.d) },
  boneAdd: { name: 'Draw bone', draw: true, init: () => ({}), fields: [], hint: 'Drag from joint to joint, over the shape', solve(o, dx, dy) { const a = o.start, b = [a[0] + dx, a[1] + dy]; o.cut = [a, b]; rig.drawBone(o, ...b); }, run: o => rig.addDrawn(o) },
  offset: { name: 'Offset loops', edit: true, need: 'e', init: () => ({ t: .2 }), fields: [F('t', 'Distance', .004, { min: .01, max: .99 })], main: 't', read: p => n2(p.t), solve(o, dx, dy) { o.p.t = snapTo(clamp(.02 + Math.hypot(dx, dy) / 220, .02, .98), .1); }, run: o => editMesh(o, (m, s) => PL.offsetLoop(m, K.selEdges(m, s), o.p.t)) },
  gridFill: { name: 'Grid fill', edit: true, instant: true, init: () => { const n = PL.ringOf(active().mesh, doc.sel)?.length || 4; return { span: Math.max(1, Math.round(n / 4)), turn: 0 }; }, fields: [F('span', 'Span', .05, { min: 1, max: 200, int: true }), F('turn', 'Turn', .05, { int: true })], main: 'span', run: o => editMesh(o, (m, s) => { const r = PL.ringOf(m, s); return r && PL.gridFill(m, r, o.p.span, o.p.turn); }) },
  curveExtrude: { name: 'Extrude', axes: 'xyz', init: () => ({ d: [0, 0, 0], axis: null }), fields: vec, main: 'd', solve: freeMove, read: p => p.d.map(n2).join('  '), run: o => cv.extrude(o.base, o.p.d) },
  curveDraw: { name: 'Draw curve', draw: true, init: () => ({}), fields: [], hint: 'Draw a line with the pen or a finger. It lands on what is under it', solve(o, dx, dy) { if (o.from_ !== o.start) { o.from_ = o.start; o.S = null; cv.drawTo(o, ...o.start); } cv.drawTo(o, o.start[0] + dx, o.start[1] + dy); }, run: o => cv.addDrawn(o) },
  knife: { name: 'Knife', edit: true, draw: true, init: () => knife.opt, armedFields: true, hint: 'Tap from point to point, or drag a line', fields: [F('through', 'Cut through', 0, { bool: true }), F('mid', 'Midpoints', 0, { bool: true })], run: o => o.base },
  slide: { name: 'Edge slide', edit: true, need: 'e', init: () => ({ t: 0, even: false }), fields: [F('t', 'Slide', .01, { min: -1, max: 1 }), F('even', 'Even', 0, { bool: true })], main: 't', read: p => n2(p.t),
    solve(o, dx, dy) {
      const a = active(o.base), M = matrixOf(a), v = a.mesh.v, R = slideRails(o); if (!o.lead) { let best = Infinity; for (const [i, r] of R) { const s = proj(apply(M, v[i])), d = Math.hypot(s[0] - o.start[0], s[1] - o.start[1]); if (d < best) { best = d; o.lead = r.map(q => { if (!q) return null; const e = proj(apply(M, K.add(v[i], q))); return [e[0] - s[0], e[1] - s[1]]; }); } } }
      const [x, y] = (o.lead || [null, null]).map(q => { const l = q ? q[0] ** 2 + q[1] ** 2 : 0; return l > 16 ? (dx * q[0] + dy * q[1]) / l : 0; }); o.p.t = snapTo(clamp(x >= y ? x : -y, -1, 1), .1);
    },
    run: o => editMesh(o, (m, s, a) => ({ mesh: MT.slide(m, slideRails(o), o.p.t, o.p.even, X.clipOf(a)), sel: s })) },
  shape: { name: 'Shape', init: () => ({}), fields: [F('size', 'Size', .01, { min: .001 }), F('r', 'Radius', .01, { min: .001 }), F('r2', 'Radius 2', .01, { min: 0 }), F('h', 'Height', .01, { min: .001 }), F('seg', 'Segments', .1, { min: 3, max: 256, int: true }), F('rings', 'Rings', .1, { min: 3, max: 128, int: true }), F('div', 'Detail', .04, { min: 1, max: 6, int: true })].map(f => ({ ...f, when: o => f.k in o.p })),
    run(o) {
      const d = o.base, s = MT.SHAPES[o.kind], a = active(d); let mesh = MT.shape(o.kind, o.p); if (d.mode === 'edit' && a) { if (d.c3) { const c = apply(matrixOf(a).invert(), d.c3); mesh = { ...mesh, v: mesh.v.map(p => K.add(p, c)) }; } const r = U.inherit(a.mesh, K.concat(a.mesh, mesh)), v = new Set(); for (let i = a.mesh.v.length; i < r.v.length; i++) v.add(i); return { ...withObj(d, a.id, { mesh: r }), sel: K.convertSel(r, { mode: 'v', set: v }, d.sel.mode) }; }
      return { ...d, objs: [...d.objs, { ...o.made, mesh }], active: o.made.id, osel: new Set([o.made.id]), mode: 'object' };
    } },
  loopcut: { name: 'Loop cut', edit: true, need: null, init: () => ({ edge: null, cuts: 1, slide: 0 }), fields: [F('cuts', 'Cuts', .05, { min: 1, max: 24, int: true }), F('slide', 'Slide', .01, { min: -.98, max: .98, when: o => o.phase === 'done' })], main: 'cuts', hint: 'Touch an edge to place the cut',
    run: o => editMesh(o, m => K.loopCut(m, o.p.edge, o.p.cuts, o.p.slide)) }
};
const slideRails = o => o.rails ||= MT.slideRails(active(o.base).mesh, K.selEdges(active(o.base).mesh, o.base.sel));
let lastSeg = 1, ripFill = false;
// Cuts each selected object in half and lets a Mirror modifier with clipping make the other side.
function autoMirror(o) {
  const d = o.base, ax = 'xyz'.indexOf(o.p.axis || 'x'), ids = new Set(d.mode === 'object' ? pickedObjs(d).map(q => q.id) : [d.active]); o.ids ||= new Map(); let hit = false; const moved = new Map();
  if (o.p.mid === null) { const q = active(d) && ids.has(d.active) ? active(d) : d.objs.find(q => ids.has(q.id)); let lo = Infinity, hi = -Infinity; for (const p of q?.mesh?.v || []) { lo = Math.min(lo, p[ax]); hi = Math.max(hi, p[ax]); } const s = hi - lo; o.p.mid = !(Math.abs(hi + lo) < s * .04 || Math.abs(lo) < s * .02 || Math.abs(hi) < s * .02); }
  let objs = d.objs.map(q => {
    if (!ids.has(q.id) || bare(q) || !q.mesh.v.length) return q; const keep = q.mods.filter(m => !(m.type === 'mirror' && m.axis === ax)); if (!o.ids.has(q.id)) o.ids.set(q.id, uid++); const mod = { ...X.makeMod('mirror', o.ids.get(q.id), q.mesh), axis: ax, clip: true, open: false };
    if (q.curve) { hit = true; return { ...q, mods: [{ ...mod, cut: true }, ...keep] }; } let lo = Infinity, hi = -Infinity; for (const p of q.mesh.v) { lo = Math.min(lo, p[ax]); hi = Math.max(hi, p[ax]); } const s = hi - lo, at = o.p.mid ? (lo + hi) / 2 : 0, one = !o.p.mid && (lo > -s * .02 || hi < s * .02);
    let h = one ? q.mesh : VT.half(q.mesh, ax, at, o.p.other); if (!h) return q; hit = true; h = U.inherit(q.mesh, h); if (o.p.bake) h = K.mirror(h, ax, 1e-4); const v = [0, 0, 0]; v[ax] = at; if (at) moved.set(q.id, v); return { ...q, mesh: h, pos: at ? apply(localM(q), v) : q.pos, mods: o.p.bake ? keep : [mod, ...keep] };
  });
  if (!hit) return d; if (moved.size) objs = objs.map(q => { const v = q.par && q.par.bone == null && moved.get(q.par.id); return v ? { ...q, par: { ...q.par, inv: new T.Matrix4().makeTranslation(-v[0], -v[1], -v[2]).multiply(new T.Matrix4().fromArray(q.par.inv)).elements.slice() } } : q; }); return { ...d, objs, sel: S(d.sel.mode) };
}
// Faces turned towards the viewer and not hidden behind others.
function facing(m, M) {
  const Mi = M.clone().invert(), o = new Set(), eye = view.ortho ? null : apply(Mi, K.mad(view.t, basis().back, view.dist)), bd = applyDir(Mi, basis().back), flip = M.determinant() < 0 ? -1 : 1, heavy = m.f.length > 60000;
  m.f.forEach((f, i) => { const c = K.faceCenter(m, f), v = eye ? K.sub(eye, c) : K.mul(bd, view.dist * 4), l = K.len(v), d = K.mul(v, 1 / l); if (K.dot(K.faceNormal(m, f), d) * flip <= 1e-4) return; if (f.hd) return; if (heavy || !rayMesh(visible(m), K.mad(c, d, l * .002), d, l, true)) o.add(i); }); return o;
}
const settle = () => { if (op && op.phase !== 'done') op.type === 'knife' ? knifeDone() : cancelOp(); };
// Leaving the knife any way but Cancel keeps the cuts, as one undoable step.
function knifeDone() {
  const n = knife.count, r = knife.result(); knife.leave(); op = null; const a = active(); if (!r) { changed(); syncTools(); if (n) toast('Those cuts end inside a face, so nothing was cut'); return; }
  commit({ ...withObj(doc, a.id, { mesh: U.inherit(a.mesh, r.mesh) }), sel: r.sel }, n === 1 ? 'Cut' : n + ' cuts made'); syncTools();
}
function startOp(type, { axis, hover } = {}) {
  if (timeline?.playing) timeline.play(false); settle(); if (doc.mode === 'bones' && type === 'extrude') type = 'boneExtrude'; if (doc.mode === 'curve' && type === 'extrude') type = 'curveExtrude'; if (boney() && !(doc.mode === 'curve' ? /^(move|rotate|scale|curve)/ : /^(move|rotate|scale|bone)/).test(type)) return null; if (/^curve/.test(type) && doc.mode !== 'curve') return null; if (type === 'strew' && doc.mode !== 'object') return null; if ((brushy() && !(OPS[type].sculpt && doc.mode === 'sculpt')) || (OPS[type].sculpt && !brushy()) || (OPS[type].edit && doc.mode !== 'edit')) return null; if (type === 'extrude' && !K.selFaces(active().mesh, doc.sel).size) type = 'extrudeOpen';
  const def = OPS[type]; const free_ = type === 'loopcut' || def.draw || def.whole; if (!free_ && !needSel()) return null; const info = type === 'loopcut' ? null : def.draw || def.whole ? { P: view.t } : selInfo(doc, type); if (!info && type !== 'loopcut') { toast('Select something first'); return null; }
  if (def.need === 'f' && !info.faces) { toast('Inset needs a face'); return null; }
  if (def.need === 'e' && (!K.selEdges(active().mesh, doc.sel).size || (type === 'slide' && doc.sel.mode === 'f'))) { toast(type === 'slide' ? 'Select edges to slide' : def.name + ' needs an edge or face'); return null; }
  if (info) { info.px = perPx(info.P); info.view = basis().back; }
  op = { type, def, piv: pivot, base: doc, p: def.init(), info, phase: 'armed', raw: [0, 0], typed: '' }; if (axis !== undefined) op.p.axis = axis;
  if (mods.prop && doc.mode === 'edit' && ['move', 'rotate', 'scale'].includes(type)) op.p.radius = propRadius;
  if (type === 'knife') { knife.enter(); changed(); }
  lastTool = type; if (['move', 'rotate', 'scale'].includes(type)) gizmoKind = type; if (def.instant) { op.phase = 'drag'; finishOp(); if (doc === op.base) { op = null; refresh(); toast(type === 'esplit' ? 'Those edges are already open' : 'Nothing to change there'); return null; } if (type === 'spin') toast('Turns around the 3D cursor'); if (type === 'filter') { op.def.name = MO.FILTERS[op.p.kind][0]; opKey = ''; syncOp(); } if (type === 'esplit') toast('Split. One side is selected, drag it away'); if (type === 'autoMirror') toast('Mirrored. Edit one half and the other follows'); return op; } if (hover && !free_) { op.hover = true; dragStart(mouse.x, mouse.y); }
  syncOp(); syncTools(); draw(); return op;
}
function dragStart(x, y) { op.phase = 'drag'; op.start = [x, y]; op.last = [x, y]; op.at = [x, y]; op.raw = [0, 0]; op.sum = 0; op.lastA = undefined; op.info.px = perPx(op.info.P); op.info.view = basis().back; syncOp(); }
function dragTo(x, y, fine) {
  if (op.typed) return; shiftDown = !!fine; const k = slowNow() ? .1 : 1; op.raw[0] += (x - op.last[0]) * k; op.raw[1] += (y - op.last[1]) * k; op.last = op.at = [x, y]; op.def.solve(op, ...op.raw); rerun();
}
let rerunQueued = false;
function rerun() { // at most one mesh rebuild per frame
  if (rerunQueued) return; rerunQueued = true; requestAnimationFrame(() => { rerunQueued = false; if (op) runNow(); });
}
function runNow() { if (op.type === 'knife') return; if (op.type === 'loopcut' && op.p.edge === null) return; { const was = active(), next = op.def.run(op), o = next.objs.find(q => q.id === next.active), q = was && o && was.id === o.id ? adopt(was.mesh, o.mesh) : null; doc = q && q !== o.mesh ? withObj(next, o.id, { mesh: q }) : next; if (op.phase === 'done' && doc !== op.base) doc = autoKey(op.base, tidy(op.base, doc)); } if (op.p.radius) propRadius = op.p.radius; changed(); }
function finishOp() {
  if (!op || op.phase === 'done') return; if (op.type === 'knife') return knifeDone(); if (op.phase === 'armed') return cancelOp(); op.phase = 'done'; runNow(); op.hover = false; if (doc !== op.base) { undoStack.push(op.base); redoStack = []; } else doc = op.base; preview.visible = false; changed(); syncTools(); if (op?.type === 'curveDraw') startOp('curveDraw');
}
function cancelOp() { if (!op) return; if (op.type === 'knife') knife.leave(); if (op.phase !== 'done') doc = op.base; op = null; preview.visible = false; changed(); syncTools(); }
function setAxis(k) {
  if (!op) return; const free = op.def.free || null; const next = op.p.axis === k && k !== 'n' ? (op.type === 'extrude' ? 'n' : free) : k;
  if (op.p.d && op.phase !== 'drag') { const l = K.len(op.p.d), v = AXES[next]; if (v) op.p.d = K.mul(v, l * (K.dot(op.p.d, v) < 0 ? -1 : 1)); }
  op.p.axis = next; if (op.phase === 'drag') { if (op.type === 'rotate') op.lastA = undefined, op.sum = 0; op.def.solve(op, ...op.raw); } if (op.phase !== 'armed') rerun(); syncOp(); draw();
}
function typeNum(ch) {
  if (ch === '⌫') op.typed = op.typed.slice(0, -1); else if (ch === '-') op.typed = op.typed[0] === '-' ? op.typed.slice(1) : '-' + op.typed; else op.typed += ch;
  const v = parseFloat(op.typed) || 0; if (op.def.main === 'd') { const a = axisVec(op, op.p.axis) || [1, 0, 0]; op.p.d = K.mul(a, v); } else { const f = op.def.fields.find(f => f.k === op.def.main); op.p[op.def.main] = fix(f, v); } rerun(); syncOp();
}
function previewLoop(x, y, touch) {
  const k = pickEdit(x, y, 'e', touch) ?? null; op.p.edge = k; if (k === null) { preview.visible = false; return draw(); }
  const m = active().mesh, { ring, closed } = K.edgeRing(m, k), a = [], b = [], c = [];
  for (let t = 1; t <= op.p.cuts; t++) { const q = ring.map(([i, j]) => K.mix(m.v[i], m.v[j], t / (op.p.cuts + 1))); for (let i = 0; i + (closed ? 0 : 1) < q.length; i++) { a.push(...q[i]); b.push(...q[(i + 1) % q.length]); c.push(1, .83, .28); } }
  preview.set(a, b, c, c); draw();
}

/* ================= viewport input ================= */
const pressure = e => e.pointerType === 'pen' ? e.pressure || .02 : .5;
const ptr = new Map(), mouse = { x: 0, y: 0 }; let penNow = 0, G = null, penAt = -1e9, penSeen = false;
let region = null; const setRegion = r => { region = r; gl.classList.toggle('aim', !!r); if (r) toast(r.say); };
const pb = makePenButtons({ gl, store, brushy: () => brushy(), quiet: () => !$('sheet').hidden || !$('help').hidden, run: (k, x, y) => TAPS[k]?.[1](x, y) });
const penCfg = { drag: 'box', always: false }; try { Object.assign(penCfg, JSON.parse(store.get('pen'))); } catch { /* defaults */ }
const gone = () => { if (hover?.press) hover = null; if (G) clearTimeout(G.hold); rect = lasso = null; };
// A pen wins over any hand already resting on the glass.
function dropTouches() { if (!G) return; const k = G.kind; if (k === 'sculpt') strokeEnd(true); if (k === 'knife') knife.drop(); gone(); ptr.clear(); G = null; if ((k === 'op' || k === 'gizmo') && op && op.phase !== 'done') { doc = op.base; if (k === 'op') { op.phase = 'armed'; op.p = { ...op.p, ...op.def.init(), axis: op.p.axis }; changed(); } else cancelOp(); } if (k === 'loop' && op) { op.p.edge = null; preview.visible = false; } if (k === 'pie') closePops(); }
let hoverAt = 0, hoverCost = 0, cursor = null, views = { each: fn => fn(0, true, null), all() {}, many: false };
const MODN = { v: 'vertex', e: 'edge', f: 'face' }, AXN = { x: ' X', y: ' Y', z: ' Z', n: '', view: '' };
// What pressing here would do, as an icon and a word or two.
const flip = k => () => { modBtns[k].flip(); toast(modBtns[k].textContent + (mods[k] ? ' on' : ' off')); }, tool = k => () => { if (doc.mode === 'object' && OPS[k].edit) return toast(OPS[k].name + ' works in Edit mode'); startOp(k); };
let lastTool = null; const brushSet = () => doc.mode === 'sculpt' ? [Object.keys(BRUSHES), SC.brush, k => { SC.brush = k; keepSC(); }] : doc.mode === 'paint' ? [Object.keys(PAINTS), PC.brush, setPaint] : doc.mode === 'vcol' ? [Object.keys(VPAINTS), vpaint.VC.brush, k => vpaint.setBrush(k)] : doc.mode === 'weight' ? [Object.keys(WEIGHTS), rig.WC.brush, k => { rig.WC.brush = k; rig.keep(); }] : null;
const nextBrush = d => () => { const s = brushSet(); if (!s) return toast('Brushes are in Sculpt and the paint modes'); const l = s[0].filter(k => k !== 'stamp'), i = l.indexOf(s[1]); s[2](l[(i + d + l.length) % l.length]); syncTools(); syncOp(); const t = brushSet(); toast(({ sculpt: BRUSHES, paint: PAINTS, vcol: VPAINTS, weight: WEIGHTS })[doc.mode][t[1]].name); draw(); };
// What a click with a pen button can do: [name, action].
const TAPS = {
  pie: ['Pie menu', (x, y) => { if (op?.type === 'knife') return knife.chain ? knife.end() : knifeDone(); if (op && op.phase !== 'done') return cancelOp(); aimPie(x, y, 'pen'); openPie(x, y); }], select: ['Select', (x, y) => tap(x, y, 'pen', false, performance.now())], undo: ['Undo', () => undo()], redo: ['Redo', () => redo()],
  mode: ['Object or Edit mode', () => setMode(doc.mode !== 'object' ? 'object' : active()?.rig ? 'bones' : 'edit')], hide: ['Hide', () => parts.hide(false)], reveal: ['Show hidden parts', () => parts.reveal()], sculpt: ['Sculpt mode on or off', () => setMode(doc.mode === 'sculpt' ? 'object' : 'sculpt')], selmode: ['Vertex, edge, face', () => { if (doc.mode !== 'edit') return toast('Works in Edit mode'); const m = { v: 'e', e: 'f', f: 'v' }[doc.sel.mode]; setSelMode(m); toast({ v: 'Vertices', e: 'Edges', f: 'Faces' }[m]); }],
  again: ['Last tool again', () => lastTool ? startOp(lastTool) : toast('No tool used yet')], move: ['Move', tool('move')], rotate: ['Rotate', tool('rotate')], scale: ['Scale', tool('scale')], extrude: ['Extrude', tool('extrude')], loopcut: ['Loop cut', tool('loopcut')], bevel: ['Bevel', tool('bevel')], knife: ['Knife', tool('knife')],
  axis: ['Next axis, while a tool runs', () => op && op.def.axes ? setAxis({ x: 'y', y: 'z', z: null }[op.p.axis] === undefined ? 'x' : { x: 'y', y: 'z', z: 'z' }[op.p.axis]) : toast('Start Move, Rotate or Scale first')], del: ['Delete', () => brushy() ? 0 : doc.mode === 'edit' ? remove(doc.sel.mode) : boney() ? part().remove?.() : remove()], dup: ['Duplicate', () => duplicateSel()], all: ['Select all or none', () => selectAll()], invert: ['Invert selection', () => invert()],
  shift: ['Shift on or off', flip('shift')], snap: ['Snap on or off', flip('snap')], box: ['Box select on or off', flip('box')], xray: ['X-ray on or off', flip('xray')], inv: ['Invert brush on or off', flip('inv')], brush: ['Next brush', nextBrush(1)], back: ['Previous brush', nextBrush(-1)],
  frame: ['Frame selected', () => frame()], wire: ['Wireframe', () => wireB.click()], render: ['Rendered view', () => setLook(!rendered)], big: ['One view or split', () => views.many || views.k === '1' ? (views.many ? views.big() : views.back ? views.back() : views.set('h')) : 0], play: ['Play animation', () => timeline.play()], find: ['Find a tool', () => finder.open()], favs: ['Favorites', (x, y) => openMenu(finder.menu(), { left: x, right: x, top: y, bottom: y, height: 0 })], none: ['Nothing', () => {}]
};
function aimAt(x, y, how, hit) {
  if (placing) return { icon: 'cursor3', text: 'Place the 3D cursor', css: 'crosshair' }; if (op && op.phase !== 'done') return op.phase === 'armed' ? { icon: OPI[op.type] || 'move', text: op.def.name, css: 'crosshair' } : null;
  if (brushy()) { const m = doc.mode, q = m === 'sculpt' ? BRUSHES[mods.shift ? 'relax' : SC.brush] : m === 'paint' ? PAINTS[paintKind()] : m === 'vcol' ? VPAINTS[vpaint.VC.brush] : WEIGHTS[rig.WC.brush]; return q ? { icon: q.icon, text: '', css: 'none' } : null; }
  const h = hitHandle(x, y, how); if (h) return { icon: h.kind, text: OPS[h.kind].name + AXN[h.axis ?? 'n'], css: 'grab' }; if (mods.box) return { icon: 'box', text: 'Box select', css: 'crosshair' };
  if (doc.mode === 'edit') { if (hit == null) return null; const s = doc.sel, k = MODN[s.mode], has = s.set.has(hit); return pathOn && s.set.size ? { icon: 'path', text: 'Path to here', css: 'pointer' } : { icon: s.mode, text: mods.shift ? (has ? 'Deselect ' : 'Add ') + k : has ? 'Hold for tools' : 'Select ' + k, css: 'pointer' }; }
  if (doc.mode === 'object') { const o = hit != null && doc.objs.find(q => q.id === hit); if (!o) return null; const has = doc.osel.has(o.id); return { icon: o.curve ? 'curve' : o.lamp ? 'lamp' : o.rig ? 'bones' : o.eye ? 'cam' : 'cube', text: has && !mods.shift ? 'Hold for tools' : (mods.shift ? has ? 'Deselect ' : 'Add ' : '') + o.name.slice(0, 24), css: 'pointer' }; }
  return hover?.pts ? { icon: doc.mode === 'curve' ? 'curve' : 'bones', text: '', css: 'pointer' } : null;
}
function tell(x, y, how, hit) { const h = aimAt(x, y, how, hit); gl.style.cursor = h?.css || 'default'; cursor.say(x, y, h); }
function penHover(x, y, how = 'pen') { // show what the tip would pick before it lands
  if (performance.now() - hoverAt < 40 + hoverCost * 3) return; hoverAt = performance.now(); const t0 = hoverAt; hoverNow(x, y, how); hoverCost = performance.now() - t0; }
function hoverNow(x, y, how) {
  if (op?.type === 'knife') { hover = null; const h = knife.hover(x, y, how); gl.style.cursor = h.css; return cursor.say(x, y, h); }
  if (op?.type === 'loopcut' && op.phase === 'armed') { hover = null; tell(x, y, how); return previewLoop(x, y, how); }
  if (brushy()) { brushAt = { x, y }; tell(x, y, how); return draw(); }
  let hit = null; hover = { x, y, pen: how === 'pen' }; if (doc.mode === 'object' && !(op && op.phase !== 'done') && !hitHandle(x, y, how)) hit = pickObj(x, y, how); const o = active(); if (boney() && !(op && op.phase !== 'done') && !hitHandle(x, y, how)) { const l = part().line(x, y, how); if (l) hover.pts = l; } if (doc.mode === 'edit' && o && !(op && op.phase !== 'done') && !hitHandle(x, y, how)) { const m = o.mesh, h = hit = pickEdit(x, y, doc.sel.mode, how), M = matrixOf(o); if (h !== null) hover.pts = (doc.sel.mode === 'v' ? [h] : doc.sel.mode === 'e' ? K.everts(h) : m.f[h]).map(i => proj(apply(M, m.v[i]))); } tell(x, y, how, hit); draw();
}
const near = e => { if (views.many && !ptr.size && !(op && (op.hover || op.phase === 'drag')) && !stroke) views.use(views.at(e.clientX, e.clientY)); }; for (const t of ['pointerdown', 'pointermove', 'wheel']) gl.addEventListener(t, near, { capture: true, passive: true });
const endHover = () => { cursor?.say(); if (op?.type === 'knife' && !ptr.size) knife.lift(); if (brushAt && !stroke) { brushAt = null; draw(); } if (hover) { hover = null; draw(); } };
gl.addEventListener('pointerdown', e => {
  e.preventDefault(); closePops(); document.activeElement?.blur?.(); const real = e.pointerType === 'pen', touch = e.pointerType === 'touch', pen = real || (touch && penCfg.always), x = e.clientX, y = e.clientY;
  if (e.pointerType !== 'touch') cursor.say(); if (e.pointerType === 'mouse') hover = null; if (real) { endHover(); if (!penSeen) { penSeen = true; toast('Pen found. Fingers move the view'); } if (!G?.real) dropTouches(); }
  if (touch && (G?.real || performance.now() - penAt < 250 || (penSeen && Math.max(e.width, e.height) > 60))) return; // resting palm
  if (e.pointerType === 'mouse') { mouse.x = x; mouse.y = y; if (op?.hover) return e.button === 2 ? cancelOp() : finishOp(); if (e.button === 2) { if (op?.type === 'knife') return knife.chain ? knife.end() : knifeDone(); return op && op.phase !== 'done' ? cancelOp() : (aimPie(x, y, false), openPie(x, y)); } }
  try { gl.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
  ptr.set(e.pointerId, { x, y }); const btnOf = real ? pb.partOf(e) : null;
  if (ptr.size === 1) {
    G = { x, y, id: e.pointerId, touch: real ? 'pen' : touch, pen, real, part: btnOf, t: e.timeStamp, max: 1, moved: false, began: performance.now(), kind: 'wait', mid: e.button === 1, add: e.shiftKey, sub: e.ctrlKey };
    if (btnOf) { G.kind = 'side'; if (btnOf === 'rub') sideDrag(x, y, e, true); return; }
    if (region && brushy() && !G.mid && (pen || !touch || !penSeen)) { G.kind = 'region'; return; }
    if (brushy() && !G.mid) { brushAt = { x, y }; G.kind = (pen || !touch || !penSeen) && !(e.pointerType === 'mouse' && e.button) && strokeStart(x, y, pressure(e), e) ? 'sculpt' : 'orbit'; draw(); return; }
    if (G.mid) { G.kind = e.shiftKey ? 'pan' : 'orbit'; return; }
    if (op?.type === 'knife') { if (touch && !pen && penSeen) { G.kind = 'orbit'; return; } G.kind = 'knife'; knife.down(x, y, G.touch); return; }
    if (op && op.phase === 'armed') { G.kind = op.type === 'loopcut' ? 'loop' : 'op'; if (G.kind === 'loop') previewLoop(x, y, touch); else dragStart(x, y); return; }
    const h = hitHandle(x, y, touch); if (h) { G.kind = 'handle'; G.h = h; }
    if (doc.mode === 'edit' && G.kind === 'wait' && !(op && op.phase !== 'done') && active()?.mesh.v.length < 2e5) pressMark(x, y);
    G.hold = setTimeout(() => { if (G && G.kind !== 'pie' && !G.moved && ptr.size === 1) { G.kind = 'pie'; navigator.vibrate?.(12); aimPie(x, y, G.touch); openPie(x, y); } }, 430);
  } else if (G) {
    G.max = Math.max(G.max, ptr.size); clearTimeout(G.hold); if (hover?.press) { hover = null; draw(); } if (G.kind === 'pie') return;
    if (G.kind === 'sculpt') { if (G.real || (performance.now() - G.began > 260 && (G.far || 0) > 34)) return; strokeEnd(true); brushAt = null; }
    if (G.kind === 'op') { if (Math.hypot(...op.raw) > 24) return; doc = op.base; op.phase = 'armed'; op.p = { ...op.def.init(), axis: op.p.axis, radius: op.p.radius }; changed(); }
    if (G.kind === 'loop') { preview.visible = false; op.p.edge = null; } if (G.kind === 'knife') knife.drop();
    if (G.kind === 'gizmo') return; rect = null; G.kind = 'nav'; G.two = pinch(); draw();
  }
});
// While a finger or pen is down, a ring shows what lifting it would pick.
function pressMark(x, y) { const m = active().mesh, h = pickEdit(x, y, doc.sel.mode, G.touch); if (h === null) return; const M = matrixOf(active()); hover = { x, y, press: true, pts: (doc.sel.mode === 'v' ? [h] : doc.sel.mode === 'e' ? K.everts(h) : m.f[h]).map(i => proj(apply(M, m.v[i]))) }; draw(); }
// A drag with a pen button does what was chosen for it. An eraser in a brush mode marks from the first touch.
function sideDrag(x, y, e, now) {
  const j = pb.get(G.part, 'drag'), b = brushy(), ink = b && (j === 'smooth' || j === 'erase'); if (now && !ink) return; pb.tell(PARTS[G.part] + ', held and dragged');
  if (ink) { brushAt = { x, y }; settle(); G.kind = strokeStart(x, y, pressure(e), { pointerType: 'pen', pressure: e.pressure, clientX: x, clientY: y, shiftKey: j === 'smooth', ctrlKey: false, altKey: false, buttons: j === 'erase' ? 32 : 1 }) ? 'sculpt' : 'orbit'; draw(); return; }
  if (j === 'pan' || j === 'zoom') G.kind = j; else if (j === 'none') G.kind = 'idle'; else if (b || !/box|add|less|lasso|grab/.test(j)) G.kind = 'orbit'; else { settle(); if (j === 'add') G.add = true; if (j === 'less') G.sub = true; G.kind = j === 'lasso' || j === 'grab' ? j : 'box'; }
}
const pinch = () => { const [a, b] = [...ptr.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };
gl.addEventListener('pointermove', e => {
  if (op?.type === 'knife') shiftDown = e.shiftKey; const x = e.clientX, y = e.clientY; if (e.pointerType === 'mouse') { mouse.x = x; mouse.y = y; if (op?.hover) return dragTo(x, y, e.shiftKey); if (op?.type === 'loopcut' && op.phase === 'armed' && !ptr.size) { tell(x, y, false); return previewLoop(x, y, false); } }
  if (e.pointerType === 'mouse' && !ptr.size) return brushy() ? (brushAt = { x, y }, tell(x, y, false), draw()) : penHover(x, y, false);
  const p = ptr.get(e.pointerId); if (e.pointerType === 'pen') { if (p) penAt = performance.now(); else if (!ptr.size) return penHover(x, y); } if (!p || !G) return; const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
  if (G.kind === 'nav') {
    if (ptr.size < 2) return; const q = pinch(), o = G.two; if (Math.abs(q.d - o.d) + Math.hypot(q.x - o.x, q.y - o.y) > 7) G.moved = true; if (!G.moved) return; pan(q.x - o.x, q.y - o.y); if (o.d > 10 && q.d > 10) zoom(q.d / o.d, q.x, q.y); G.two = q; return;
  }
  if (e.pointerId !== G.id) return;
  if (G.kind === 'pie') return pieMove(x, y);
  if (G.kind === 'sculpt') { if (!G.moved && Math.hypot(x - G.x, y - G.y) < 4) return; G.moved = true; G.far = Math.max(G.far || 0, Math.hypot(x - G.x, y - G.y)); brushAt = { x, y }; const l = e.getCoalescedEvents?.() || []; for (const c of l.length > 1 && !HELD.test(stroke?.kind) && stroke?.kind !== 'stamp' ? l : [e]) if (stroke) strokeTo(c.clientX, c.clientY, pressure(e.pointerType === 'pen' ? c : e)); return; }
  if (G.kind === 'op' && op?.type === 'curveDraw') { penNow = e.pointerType === 'pen' ? pressure(e) : 0; for (const c of e.getCoalescedEvents?.() || []) dragTo(c.clientX, c.clientY); return dragTo(x, y); } if (G.kind === 'op' || G.kind === 'gizmo') return op && dragTo(x, y, e.shiftKey);
  if (G.kind === 'knife') return knife.on && knife.move(x, y, G.touch);
  if (G.kind === 'loop') return op && previewLoop(x, y, G.touch);
  if (!G.moved && Math.hypot(x - G.x, y - G.y) > (G.touch ? 9 : 4)) { // a pen tip jitters like a finger does
    G.moved = true; clearTimeout(G.hold); if (hover?.press) { hover = null; draw(); }
    if (G.kind === 'handle') { if (startOp(G.h.kind, { axis: G.h.axis === null ? null : G.h.axis })) { G.kind = 'gizmo'; dragStart(G.x, G.y); dragTo(x, y); } return; }
    if (G.kind === 'region') G.kind = region.lasso ? 'lasso' : 'box';
    if (G.kind === 'side') sideDrag(G.x, G.y, e);
    if (G.kind === 'wait') G.kind = mods.box || (G.pen && G.sub) ? 'box' : boney() && !G.add && (G.pen || !G.touch) && part().pick(G.x, G.y, G.touch) ? 'grab' : G.pen ? penCfg.drag : G.touch ? 'orbit' : 'box';
    if (G.kind === 'lasso') lasso = [[G.x, G.y]];
    if (G.kind === 'grab') { if (grabAt(G.x, G.y, G.touch) && startOp('move', { axis: null })) { G.kind = 'gizmo'; dragStart(G.x, G.y); dragTo(x, y); } else G.kind = 'box'; }
    if (G.kind === 'orbit') return;
  }
  if (!G.moved && !G.mid) return;
  if (G.kind === 'orbit') orbit(dx, dy); else if (G.kind === 'pan') pan(dx, dy); else if (G.kind === 'zoom') zoom(Math.exp(-dy * .008), G.x, G.y); else if (G.kind === 'box') { rect = [G.x, G.y, clamp(x, free.x, free.x + free.w), clamp(y, free.t, H - free.b)]; draw(); } else if (G.kind === 'lasso') { for (const c of e.getCoalescedEvents?.() || []) lasso.push([c.clientX, c.clientY]); lasso.push([x, y]); draw(); }
});
function up(e, cancelled) {
  if (!ptr.delete(e.pointerId) || !G) return; if (e.pointerType === 'pen') penAt = performance.now();
  if (e.pointerId === G.id && G.kind === 'pie') { G.kind = 'done'; cancelled ? closePops() : pieUp(); }
  if (e.pointerId === G.id && (G.kind === 'op' || G.kind === 'gizmo') && op) { if (cancelled) cancelOp(); else if (Math.hypot(...op.raw) < 3) { if (G.kind === 'op') { op.phase = 'armed'; doc = op.base; changed(); } else cancelOp(); } else finishOp(); G.kind = 'done'; }
  if (e.pointerId === G.id && G.kind === 'knife') { if (knife.on) knife.up(cancelled); G.kind = 'done'; }
  if (e.pointerId === G.id && G.kind === 'loop' && op) { if (op.p.edge !== null && !cancelled) { op.phase = 'drag'; finishOp(); } else preview.visible = false; G.kind = 'done'; }
  if (e.pointerId === G.id && G.kind === 'sculpt') { strokeEnd(cancelled); G.kind = 'done'; if (G.touch === true) brushAt = null; }
  if (ptr.size) return; const g = G, r = rect, loop = lasso; gone(); G = null; if (cancelled) return draw();
  if (g.kind === 'nav' && !g.moved && e.timeStamp - g.t < 420) return g.max === 2 ? undo() : g.max === 3 ? redo() : 0;
  if (g.kind === 'side') { draw(); return pb.click(g.part, g.x, g.y); } if (g.kind === 'box' && r) return boxSelect(r, g.add, g.sub); if (g.kind === 'lasso' && loop?.length > 2) { const X = loop.map(p => p[0]), Y = loop.map(p => p[1]); return boxSelect([Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], g.add, g.sub, loop); } if ((g.kind === 'wait' || g.kind === 'handle') && !g.moved) tap(g.x, g.y, g.touch, g.add, e.timeStamp, g.sub && !g.real); draw();
}
// Pen drag set to Grab: pick what is under the tip, then move it in the same stroke.
function grabAt(x, y, touch) {
  if (boney()) return part().grab(x, y, touch);
  if (doc.mode === 'object') { const id = pickObj(x, y, touch); if (id === null) return false; if (!doc.osel.has(id)) commit({ ...doc, osel: new Set([id]), active: id }); return true; }
  const h = pickEdit(x, y, doc.sel.mode, touch); if (h === null) return false; if (!doc.sel.set.has(h)) commit({ ...doc, sel: { mode: doc.sel.mode, set: new Set([h]) } }); return true;
}
gl.addEventListener('pointerleave', endHover); gl.addEventListener('pointerout', e => { if (e.pointerType === 'pen') endHover(); });
gl.addEventListener('pointerup', e => up(e, false)); gl.addEventListener('pointercancel', e => { if (e.isTrusted && e.pointerType === 'pen' && ptr.has(e.pointerId) && bridge.live.size) { bridge.map.set([...bridge.live].at(-1), e.pointerId); return; } up(e, true); });
// Safety net for tablets whose browser sends a pen as plain touch or mouse events, or
// takes the stroke away half-way: those events are turned back into pen events here.
const bridge = { live: new Set(), map: new Map(), last: null, mouse: false }, fake = (type, id, t, o = {}) => gl.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'pen', clientX: t.clientX, clientY: t.clientY, width: 1, height: 1, pressure: t.force || .5, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true, bubbles: true, cancelable: true, ...o }));
gl.addEventListener('pointerdown', e => { if (e.isTrusted) bridge.last = { t: performance.now(), x: e.clientX, y: e.clientY }; }, true);
const sawPointer = t => bridge.last && performance.now() - bridge.last.t < 400 && Math.hypot(t.clientX - bridge.last.x, t.clientY - bridge.last.y) < 40;
gl.addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches) { bridge.live.add(t.identifier); if (e.changedTouches.length === 1 && e.touches.length === 1 && !sawPointer(t)) { bridge.map.set(t.identifier, 9000 + t.identifier); fake('pointerdown', 9000 + t.identifier, t); } } }, { passive: false });
gl.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (bridge.map.has(t.identifier)) fake('pointermove', bridge.map.get(t.identifier), t); }, { passive: false });
for (const k of ['touchend', 'touchcancel']) gl.addEventListener(k, e => { e.preventDefault(); for (const t of e.changedTouches) { bridge.live.delete(t.identifier); if (bridge.map.has(t.identifier)) { fake(k === 'touchend' ? 'pointerup' : 'pointercancel', bridge.map.get(t.identifier), t); bridge.map.delete(t.identifier); } } }, { passive: false });
gl.addEventListener('mousedown', e => { if (!sawPointer(e) && !ptr.size && e.button === 0) { bridge.mouse = true; fake('pointerdown', 8999, e); } }); addEventListener('mousemove', e => { if (bridge.mouse) fake('pointermove', 8999, e); }); addEventListener('mouseup', e => { if (bridge.mouse) { bridge.mouse = false; fake('pointerup', 8999, e); } });
gl.addEventListener('wheel', e => { e.preventDefault(); if (e.shiftKey) pan(-e.deltaX - e.deltaY, 0); else zoom(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
addEventListener('contextmenu', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
for (const t of ['gesturestart', 'touchmove']) document.addEventListener(t, e => { if (e.target === gl || t === 'gesturestart') e.preventDefault(); }, { passive: false });

/* ================= sculpting ================= */
// The stroke edits a Session (flat arrays, see sculpt.js). It becomes one undoable
// step when the pen lifts, and is thrown away if a second finger turns it into navigation.
const SC = { brush: 'draw', r: 70, s: .5, sym: [true, false, false], press: 's', fall: 'soft', auto: 0 }; try { Object.assign(SC, JSON.parse(store.get('sculpt'))); } catch { /* defaults */ } if (!BRUSHES[SC.brush]) SC.brush = 'draw'; if (!FALLS[SC.fall]) SC.fall = 'soft';
const keepSC = () => store.set('sculpt', JSON.stringify(SC)); let carve = null, stroke = null, brushAt = null;
function showSculpt(o, s) {
  if (!carve || carve.id !== o.id || carve.mesh.f !== o.mesh.f || carve.n !== o.mesh.v.length) { carve = new Session(o.mesh, visible(o.mesh)); carve.id = o.id; const g = carve.geo = new T.BufferGeometry(); g.setAttribute('position', attr(carve.P, 3)); g.setAttribute('normal', attr(carve.N, 3)); const V = visible(o.mesh), F = flatOf(V).F, by = F.length * 3 === carve.I.length && bySlot(V, F, carve.I); g.setIndex(new T.BufferAttribute(by ? by[0] : carve.I, 1)); for (const q of by?.[1] || []) g.addGroup(...q); } else if (carve.mesh !== o.mesh) carve.load(o.mesh);
  if (s.mesh.geometry !== carve.geo) { s.mesh.geometry.dispose(); s.mesh.geometry = s.out.geometry = carve.geo; } s.src = s.skin = null; carve.clipTo(X.clipOf(o)); carve.wear(o.mk ? fitMask(o) : null); upload();
}
// Masked parts are drawn darker, on top of any colours the points have.
function shadeMask(s, o) {
  if (!carve?.mk) return false; const g = carve.geo, n = carve.n, C = o.vc ? fitVC(o) : null; if (!carve.col || carve.colFor !== C) { carve.colFor = C; const b = carve.tintOf = new Float32Array(n * 3).fill(1); if (C) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) b[i * 3 + k] = vpaint.LIN[C[i * 4 + k]]; carve.col = attr(new Float32Array(n * 3), 3); carve.mlo = 0; carve.mhi = n; }
  if (g.attributes.color !== carve.col) g.setAttribute('color', carve.col); inkMask(); return true;
}
function inkMask() { const { mk, col, tintOf: b } = carve; if (!col || carve.mhi <= carve.mlo) return; const a = col.array; for (let i = carve.mlo; i < carve.mhi; i++) { const w = 1 - mk[i] / 255 * .72; a[i * 3] = b[i * 3] * w; a[i * 3 + 1] = b[i * 3 + 1] * w; a[i * 3 + 2] = b[i * 3 + 2] * w; } send(col, carve.mlo, carve.mhi); carve.mlo = carve.n; carve.mhi = 0; }
function upload() { if (carve.hi > carve.lo) { for (const k of ['position', 'normal']) send(carve.geo.attributes[k], carve.lo, carve.hi); } carve.lo = carve.n; carve.hi = 0; if (carve.mk && carve.col) inkMask(); }
const local = (x, y) => { const r = rayAt(x, y); const t = stroke.tw; return t ? [apply(stroke.Mi, r.o).map((v, i) => v * t[i]), applyDir(stroke.Mi, r.d).map((v, i) => v * t[i])] : [apply(stroke.Mi, r.o), applyDir(stroke.Mi, r.d)]; };
function strokeStart(x, y, pr, e) {
  if (timeline?.playing) timeline.play(false); if (doc.mode === 'weight') { stroke = rig.wStart(x, y, pr, e); return !!stroke; } if (doc.mode === 'vcol') { stroke = vpaint.start(x, y, pr, e); return !!stroke; } if (doc.mode === 'paint') return paintStart(x, y, pr, e);
  if (op?.phase === 'done') { op = null; refresh(); } const o = active(); if (!carve || !o || op) return false; const M = matrixOf(o), Mi = M.clone().invert(); stroke = { M, Mi, last: [x, y, pr], from: [x, y], base: o.mesh, dabs: 0, inv: mods.inv || e.ctrlKey || (e.buttons & 32) > 0, kind: SC.brush === 'mask' ? mods.shift || e.shiftKey ? 'maskSoft' : 'mask' : mods.shift || e.shiftKey ? 'relax' : SC.brush }; if (/^mask/.test(stroke.kind) && !carve.mk) { carve.blank(); syncScene(); } let h = null, tw = null; for (const t of [null, ...(shown.get(o.id)?.twins || []).map(t => t.scale.toArray())]) { stroke.tw = t; const q = carve.ray(...local(x, y)); if (q && (!h || q.t < h.t)) { h = q; tw = t; } } stroke.tw = tw; if (!h) { stroke = null; return false; } // a mirrored half can be touched too
  stroke.k = Math.cbrt(Math.abs(M.determinant())) || 1; stroke.p = apply(M, h.p); stroke.hit = h.p; carve.fall = SC.fall; carve.begin(stroke.kind); stroke.lastP = null; if (CARRY.test(stroke.kind)) { stroke.px = perPx(stroke.p); stroke.flips = reflections(SC.sym); stroke.spots = stroke.flips.map(f => h.p.map((v, i) => v * f[i])); } if (HELD.test(stroke.kind)) { stroke.px = perPx(stroke.p); stroke.flips = reflections(SC.sym); const R = reach(pr) * stroke.px / stroke.k * (stroke.kind === 'elastic' ? 2.6 : 1); stroke.n0 = carve.facing(h.p, R * .5); stroke.holds = stroke.flips.map(f => carve.hold(h.p.map((v, i) => v * f[i]), R)); } return true;
}
const force = pr => ({ s: 1, b: 1 }[SC.press] ? .12 + pr * 1.5 : 1), reach = pr => SC.r * ({ z: 1, b: 1 }[SC.press] ? .35 + pr * 1.1 : 1);
function dabAt(x, y, pr) { const h = carve.ray(...local(x, y)); if (!h) return; const R = reach(pr) * perPx(apply(stroke.M, h.p)) / stroke.k, power = stroke.kind === 'relax' ? 1 : 1; const way = stroke.lastP && K.sub(h.p, stroke.lastP); stroke.lastP = h.p; for (const f of reflections(SC.sym)) { const at = h.p.map((v, i) => v * f[i]); if (way && K.len(way) > 1e-9) carve.way = way.map((v, i) => v * f[i]); carve.dab(stroke.kind, at, R, SC.s * force(pr) * power, stroke.inv ? -1 : 1); if (SC.auto > 0 && !/^(mask|relax|slip)/.test(stroke.kind)) carve.dab('relax', at, R, SC.auto * .6); } stroke.dabs++; }
function strokeTo(x, y, pr) {
  if (stroke.weight) return rig.wTo(stroke, x, y, pr); if (stroke.vpaint) return vpaint.to(stroke, x, y, pr); if (stroke.paint) return paintTo(x, y, pr);
  if (CARRY.test(stroke.kind)) { const { right, up } = basis(), k = stroke.px, l = stroke.last, d = applyDir(stroke.Mi, K.add(K.mul(right, (x - l[0]) * k), K.mul(up, -(y - l[1]) * k))).map((v, i) => stroke.tw ? v * stroke.tw[i] : v), R = reach(pr) * k / stroke.k, n = Math.max(1, Math.min(12, Math.ceil(K.len(d) / (R * .2)))); for (let t = 0; t < n; t++) stroke.flips.forEach((f, i) => { stroke.spots[i] = carve.carry(stroke.kind, stroke.spots[i], R, d.map((v, j) => v * f[j] / n), SC.s * force(pr)); }); stroke.last = [x, y, pr]; stroke.dabs++; }
  else if (stroke.kind === 'twist') { const a = (x - stroke.from[0]) * .012, n = stroke.n0; carve.pull(stroke.holds, stroke.flips.map(f => { const c = stroke.hit.map((v, i) => v * f[i]), m = n.map((v, i) => v * f[i]), odd = f[0] * f[1] * f[2]; return (p, w) => { const t = a * w * odd, q = K.sub(p, c), C = Math.cos(t), S_ = Math.sin(t), u = K.dot(q, m) * (1 - C), z = K.cross(m, q); return q.map((v, i) => v * C + z[i] * S_ + m[i] * u - v); }; })); stroke.dabs++; }
  else if (HELD.test(stroke.kind)) { const { right, up } = basis(), k = stroke.px, d = applyDir(stroke.Mi, K.add(K.mul(right, (x - stroke.from[0]) * k), K.mul(up, -(y - stroke.from[1]) * k))).map((v, i) => stroke.tw ? v * stroke.tw[i] : v); if (stroke.kind === 'thumb') { const u = K.dot(d, stroke.n0); for (let i = 0; i < 3; i++) d[i] -= stroke.n0[i] * u; } carve.pull(stroke.holds, stroke.flips.map(f => d.map((v, i) => v * f[i]))); stroke.dabs++; }
  else { const l = stroke.last, gap = Math.max(3, reach(pr) * .14); if (!stroke.dabs) dabAt(...l); let d = Math.hypot(x - l[0], y - l[1]), a = l; while (d >= gap) { const t = gap / d; a = [a[0] + (x - a[0]) * t, a[1] + (y - a[1]) * t, a[2] + (pr - a[2]) * t]; dabAt(...a); d -= gap; } stroke.last = a; }
  upload(); draw();
}
function strokeEnd(cancelled) {
  const s = stroke; if (!s) return; if (s.weight) { stroke = null; return rig.wEnd(s, cancelled); } if (s.vpaint) { stroke = null; return vpaint.end(s, cancelled); } if (s.paint) return paintEnd(cancelled); stroke = null; if (cancelled) { if (s.dabs) { carve.load(s.base); carve.wear(active().mk ? fitMask(active()) : null, true); syncScene(); upload(); } return draw(); } if (!s.dabs && !HELD.test(s.kind) && !CARRY.test(s.kind)) { stroke = s; dabAt(...s.last); stroke = null; upload(); } if (!s.dabs) return draw(); if (/^mask/.test(s.kind)) return parts.keep(); commit(withObj(doc, doc.active, { mesh: carve.finish(), ...(active().shade === 'flat' ? { shade: 'smooth' } : {}) }));
}
const halfBy = (ax, sd) => meshEdit(m => { const r = MO.symmetrize(m, ax, sd); return r && { mesh: r, sel: S(doc.sel.mode) }; }, 'Symmetrize'), symMenu = () => ['Keep this half, mirror it over', ...[0, 1, 2].flatMap(i => [1, -1].map(d => ['mirror', (d > 0 ? '+' : '-') + 'XYZ'[i] + ' to ' + (d > 0 ? '-' : '+') + 'XYZ'[i], () => halfBy(i, d)])), 'Nearly symmetric already', ...[0, 1, 2].map(i => ['snap', 'Even out both sides of ' + 'XYZ'[i], () => { settle(); const o = active(), r = MO.snapSym(o.mesh, i, sizeOf() * .02); if (!r) return toast('Nothing to even out'); commit({ ...withObj(doc, o.id, { mesh: r.mesh }) }, r.n.toLocaleString('en') + ' points evened out'); }])], symmetrize = () => openMenu(symMenu(), $('tools'));
const sizeOf = () => { const m = active()?.mesh; if (!m?.v.length) return 1; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const q of m.v) for (let i = 0; i < 3; i++) { if (q[i] < lo[i]) lo[i] = q[i]; if (q[i] > hi[i]) hi[i] = q[i]; } return Math.max(...hi.map((h, i) => h - lo[i])) || 1; };
const said = (fn, label, no) => { settle(); const o = active(); if (!o || bare(o)) return toast('Select a mesh object first'); const r = fn(o.mesh, doc.sel); if (!r) return toast(no || 'Nothing to fix'); commit({ ...withObj(doc, o.id, { mesh: U.inherit(o.mesh, r.mesh) }), sel: r.sel || S(doc.sel.mode) }, r.say || (r.n ? label + ': ' + r.n.toLocaleString('en') : label)); };
const cleanMenu = () => [['clean', 'Clean up everything', () => said(MO.cleanAll, '', 'This mesh is clean already')], 'One at a time', ['merge', 'Merge by distance', () => said(m => { const r = K.mergeByDistance(m, .001); return r.merged ? { mesh: r.mesh, n: r.merged } : null; }, 'Points merged', 'No points that close together')], ['del', 'Delete loose points and edges', () => said(MO.loose, 'Loose parts deleted', 'Nothing is loose')], ['del', 'Delete faces without area', () => said(m => MO.thin(m), 'Empty faces deleted', 'Every face has an area')], ['fill', 'Fill all holes', () => said(MO.fillHoles, 'Holes filled', 'There are no holes')], ['decimate', 'Limited dissolve', () => said(MO.limited, 'Flat parts joined', 'No flat neighbours to join')], ['tris', 'Split bent faces', () => said(MO.splitBent, 'Bent faces split', 'Every face is flat')], ['bFlat', 'Make faces planar', () => said(MO.planar, 'Faces pulled flat', 'Only triangles here, and those are flat')], ['smooth', 'Recalculate normals', () => meshEdit(m => ({ mesh: K.recalcNormals(m) }), 'Recalculate')], ['mirror', 'Symmetrize', symmetrize]];
const runFilter = k => { filterKind = k; startOp('filter'); }, filterMenu = () => ['The whole model, except what is masked', ...Object.entries(MO.FILTERS).map(([k, q]) => [q[1], q[0], () => runFilter(k)])];
// Mirrors what is selected, points or whole objects, across the pivot.
const flipOn = i => { settle(); if (!needSel()) return; const C = (selInfo(doc, 'scale') || { P: [0, 0, 0] }).P, over = p => { const q = p.slice(); q[i] = 2 * C[i] - q[i]; return q; }; if (doc.mode === 'edit') { const M = matrixOf(active()), Mi = M.clone().invert(); return meshEdit((m, s) => MO.mirrorSel(m, s, p => apply(Mi, over(apply(M, p)))), 'Mirrored on ' + 'XYZ'[i]); } const Z = new T.Matrix4().makeScale(...[0, 1, 2].map(k => k === i ? -1 : 1)), X1 = new T.Matrix4().makeScale(-1, 1, 1); patchPicked(o => inWorld(o, doc, q => { if (bare(o) || o.curve || o.skin) return { ...q, pos: over(q.pos) }; const t = fromM(Z.clone().multiply(localM(q)).multiply(X1)); return { ...q, ...t, pos: over(q.pos), mesh: { ...q.mesh, v: q.mesh.v.map(p => [-p[0], p[1], p[2]]), f: q.mesh.f.map(K.flipped) } }; }), 'Mirrored on ' + 'XYZ'[i]); }, flipMenu = () => ['Mirror the selection', ...[0, 1, 2].map(i => ['mirror', 'Across ' + 'XYZ'[i], () => flipOn(i)])];
/* many objects at once */
const toOthers = (fn, label) => () => { settle(); const a = active(); if (!a || pickedObjs().length < 2) return toast('Select the others first, then the one to copy from'); patchPicked(o => o === a || bare(o) ? {} : fn(a, o), label); };
const evenly = i => { settle(); const l = pickedObjs().map(o => [o, placeOf(o)[i]]).sort((a, b) => a[1] - b[1]); if (l.length < 3) return toast('Select three or more objects'); const lo = l[0][1], step = (l.at(-1)[1] - lo) / (l.length - 1), to = new Map(l.map(([o], k) => [o.id, lo + step * k])); patchPicked(o => inWorld(o, doc, q => { const pos = q.pos.slice(); pos[i] = to.get(o.id); return { ...q, pos }; }), 'Spaced evenly on ' + 'XYZ'[i]); };
const pickLike = (test, label) => () => { settle(); const a = active(); if (!a) return toast('Select an object first'); const l = doc.objs.filter(o => !hid(o) && !o.locked && test(o, a)); commit({ ...doc, osel: new Set(l.map(o => o.id)) }, label + ': ' + l.length); }, kindOf = o => o.lamp ? 'lamp' : o.eye ? 'eye' : o.rig ? 'rig' : o.img ? 'img' : o.empty ? 'empty' : o.curve ? 'curve' : 'mesh';
const objMenu = () => ['Clear', ['move', 'Clear location', () => patchPicked(() => ({ pos: [0, 0, 0] }), 'Location cleared')], ['rotate', 'Clear rotation', () => patchPicked(() => ({ quat: [0, 0, 0, 1] }), 'Rotation cleared')], ['scale', 'Clear scale', () => patchPicked(() => ({ scl: [1, 1, 1] }), 'Scale cleared')],
  'Copy from the active object', ['wire', 'Copy modifiers', toOthers(a => ({ mods: a.mods.map(q => ({ ...q, id: uid++ })) }), 'Modifiers copied')], ['surface', 'Copy materials', toOthers(a => ({ color: a.color, mat: a.mat, slots: a.slots }), 'Materials copied')], ['rotate', 'Copy rotation', toOthers(a => ({ quat: a.quat.slice() }), 'Rotation copied')], ['scale', 'Copy scale', toOthers(a => ({ scl: a.scl.slice() }), 'Scale copied')], ['cube', 'Copy its shape', toOthers((a, o) => o.skin || o.curve || a.curve || bare(a) ? {} : { mesh: a.mesh, mk: undefined, vc: a.vc, tex: undefined, lay: undefined, shade: a.shade }, 'Shape copied')],
  'Arrange', ['prop', 'Randomize', () => startOp('strew')], ...[0, 1, 2].map(i => ['layout', 'Space evenly on ' + 'XYZ'[i], () => evenly(i)]), ...flipMenu().slice(1).map(q => [q[0], 'Mirror ' + q[1].toLowerCase(), q[2]]),
  'Select', ['box', 'Same kind', pickLike((o, a) => kindOf(o) === kindOf(a), 'Same kind')], ['surface', 'Same color', pickLike((o, a) => o.color === a.color, 'Same color')], ['wire', 'Same modifiers', pickLike((o, a) => o.mods.map(q => q.type).join() === a.mods.map(q => q.type).join(), 'Same modifiers')], ['folder', 'Same collection', pickLike((o, a) => (o.col ?? null) === (a.col ?? null), 'Same collection')], ['link', 'Its children', pickLike((o, a) => { for (let p = o, n = 0; p?.par && n < 40; n++) { if (p.par.id === a.id) return true; p = doc.objs.find(q => q.id === p.par.id); } return o === a; }, 'With children')], ['invert', 'Invert the selection', () => { settle(); commit({ ...doc, osel: new Set(doc.objs.filter(o => !hid(o) && !o.locked && !doc.osel.has(o.id)).map(o => o.id)) }, 'Selection inverted'); }]];
// Works on the whole shape when a Mirror modifier shows only half of it, then keeps that half.
const inFull = fn => m => { const bits = active().mods.reduce((b, q) => q.type === 'mirror' && q.on && !q.cut ? b | 1 << q.axis : b, 0), ax = [0, 1, 2].filter(i => bits & 1 << i), neg = ax.filter(i => m.v.every(p => p[i] < 1e-3)); for (const i of ax) m = K.mirror(m, i, 1e-3); m = fn(m); const turn = i => { m = { ...m, v: m.v.map(p => { const q = p.slice(); q[i] = -q[i]; return q; }), f: m.f.map(K.flipped) }; }; for (const i of ax) { if (neg.includes(i)) turn(i); m = K.bisect(m, i); if (neg.includes(i)) turn(i); } return m; };
function denser() { const o = active(); if (o.mesh.f.length * 4 > 1200000) return toast('That would pass 1.2 million faces'); toast('Subdividing'); setTimeout(() => meshEdit(m => ({ mesh: inFull(K.catmullClark)(m), sel: S(doc.sel.mode) }), 'Subdivide'), 30); }
function voxels(n) { toast('Remeshing'); setTimeout(() => meshEdit(m => { const r = inFull(m => remesh(m, n))(m); return r.f.length ? { mesh: r, sel: S(doc.sel.mode) } : null; }, 'Remesh'), 30); }
const remeshMenu = () => [['Low', 32], ['Medium', 64], ['High', 128], ['Very high', 200]].map(([t, n]) => ['grid', `${t}, ${n} cells`, () => voxels(n)]);
const sculptMenu = () => [['masks', 'Mask ops', () => openMenu(parts.maskMenu(), $('tools'))], ['noeye', 'Hide and show', () => openMenu(parts.hideMenu(), $('tools'))], 0, ['sub', 'Subdivide the mesh', denser], 'Remesh evenly', ...remeshMenu(), 0, 'Shape', ['relax', 'Filters for the whole model', () => openMenu(filterMenu(), $('tools'))], ['mirror', 'Symmetrize', symmetrize], ['clean', 'Clean up', () => openMenu(cleanMenu(), $('tools'))]];
function sculptPanel() {
  const p = $('op'); if (opKey === 'sculpt') { p.querySelector('b').textContent = BRUSHES[SC.brush].full || BRUSHES[SC.brush].name; return; } opKey = 'sculpt'; p.op = null; p.hidden = false; p.textContent = ''; const t = el('b'); t.textContent = BRUSHES[SC.brush].full || BRUSHES[SC.brush].name; p.append(t);
  p.append(numField(F('', 'Size', .4, { min: 8, max: 400, int: true }), () => SC.r, v => { SC.r = v; keepSC(); brushAt = { x: free.x + free.w / 2, y: midY(), still: true }; draw(); }), numField(F('', 'Strength', .004, { min: .02, max: 1 }), () => SC.s, v => { SC.s = v; keepSC(); }), numField(F('', 'Auto smooth', .004, { min: 0, max: 1 }), () => SC.auto, v => { SC.auto = v; keepSC(); })); const fb = btn('tog', 'Edge: ' + FALLS[SC.fall][0], () => openMenu(['How the brush fades', ...Object.entries(FALLS).map(([k, q]) => [k === SC.fall ? 'ok' : 'taper', q[0], () => { SC.fall = k; keepSC(); opKey = ''; syncOp(); }])], fb)); p.append(fb);
  const c = el('div', 'chips'); 'XYZ'.split('').forEach((k, i) => { const b = btn(SC.sym[i] ? 'on' : '', k, () => { SC.sym = SC.sym.map((v, j) => j === i ? !v : v); b.classList.toggle('on', SC.sym[i]); b.setAttribute('aria-pressed', SC.sym[i]); keepSC(); }, 'Symmetry ' + k); b.setAttribute('aria-pressed', SC.sym[i]); c.append(b); }); const l = el('p'); l.textContent = 'Symmetry'; p.append(l, c); const d = btn('tog', 'Mesh', () => openMenu(sculptMenu(), d)); p.append(d);
}

/* ================= painting ================= */
// Works on the shape with its modifiers applied. The texture is changed in place while
// the pen is down and becomes one undoable step when it lifts.
const PC = { brush: 'draw', r: 40, s: 1, hard: .5, color: '#d9794f', two: '#f2f1ec', mv: 1, sym: [false, false, false], tip: 'round', steady: 0, gap: .12, scatter: 0, rsize: 0, rcol: 0, only: false, area: 'isle' }; try { Object.assign(PC, JSON.parse(store.get('paint'))); } catch { /* defaults */ } if (!PAINTS[PC.brush] || PC.brush === 'pick') PC.brush = 'draw'; if (!/^#[0-9a-f]{6}$/i.test(PC.color)) PC.color = '#d9794f'; if (!/^#[0-9a-f]{6}$/i.test(PC.two)) PC.two = '#f2f1ec'; if (!TIPS[PC.tip]) PC.tip = 'round';
let cloneAt = null, gradAt = null; const onMask = () => !!active()?.lay?.on, inkNow = () => onMask() ? [1, 1, 1].map(() => Math.round(PC.mv * 255)) : rgb(PC.color), swapInk = () => { if (onMask()) PC.mv = 1 - PC.mv; else { const x = PC.color; PC.color = PC.two; PC.two = x; } keepPC(); opKey = ''; syncOp(); draw(); };
let picBrush = null, wasBrush = 'draw'; const keepPC = () => store.set('paint', JSON.stringify(PC)), paintKind = () => mods.shift && PC.brush !== 'pick' ? 'soft' : PC.brush, setPaint = k => { if (k === 'stamp' && !picBrush) return pickPic('stamp'); if (k === 'pick' && PC.brush !== 'pick') wasBrush = PC.brush; PC.brush = k; if (k !== 'pick') keepPC(); syncTools(); syncOp(); draw(); };
const setColor = v => { PC.color = v; keepPC(); if (/pick/.test(PC.brush) && !stroke) setPaint(wasBrush); const b = $('op').querySelector('.ink'); if (b) b.style.background = v; };
// Colours move between points and texture through the corners of each triangle.
const texToVC = () => { settle(); const o = active(), m = o.mesh; if (!o.tex || !U.hasUV(m)) return toast('There is no texture to read'); const b = boardOf(o), n = m.v.length, S_ = new Float64Array(n * 4); for (const f of m.f) if (f.uv) f.forEach((v, i) => { const c = b.color(f.uv[i * 2], f.uv[i * 2 + 1]); for (let k = 0; k < 3; k++) S_[v * 4 + k] += c[k]; S_[v * 4 + 3]++; }); const C = plainVC(n, o.color); for (let i = 0; i < n; i++) if (S_[i * 4 + 3]) for (let k = 0; k < 3; k++) C[i * 4 + k] = S_[i * 4 + k] / S_[i * 4 + 3] + .5; commit(withObj(doc, o.id, { vc: C }), 'Colours taken from the texture'); };
// Draws a material's pattern into the object's texture. ink(point, normal, rgb) gives the colour.
function bakePattern(o, size) {
  const pat = o.mat?.pat; if (!pat || !PATTERN_ON(pat) || !o.mesh.f.length) return null; const x = dressed(o, !o.tex && size ? blank(size, size, o.color) : undefined), q = { ...o, ...x, id: o.id }, ink = patternInk(pat), b = new Board(T, q.tex), s = new Stroke(b, q.mesh, 'draw'), { P, I, F, tris } = s.flat;
  for (let t = 0; t < tris; t++) { const i = I[t * 3] * 3, n = K.faceNormal(q.mesh, q.mesh.f[F[t]]), A = [P[i], P[i + 1], P[i + 2]]; s.texels(t, A, 1e9, (at, dx, dy, dz) => { const h = at * 4, c = ink([A[0] + dx, A[1] + dy, A[2] + dz], n, [b.data[h], b.data[h + 1], b.data[h + 2]]); b.data[h] = c[0]; b.data[h + 1] = c[1]; b.data[h + 2] = c[2]; s.mark(at); }); } s.end(); b.flush(); const tex = b.finish(); b.dispose();
  return { ...lays.put(o, { ...x, tex }, 'Pattern'), mat: { ...o.mat, pat: null } };
}
const PATTERN_ON = p => !!p && p.k !== 'none';
const vcToTex = () => { settle(); const o = active(), C = fitVC(o); if (!C) return; toast('Copying'); setTimeout(() => { const x = dressed(o), q = { ...o, ...x }, b = boardOf(q), s = new Stroke(b, q.mesh, 'draw'), { P, I, tris } = s.flat; for (let t = 0; t < tris; t++) { const [i, j, k] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]], A = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], u = K.sub([P[j * 3], P[j * 3 + 1], P[j * 3 + 2]], A), v = K.sub([P[k * 3], P[k * 3 + 1], P[k * 3 + 2]], A), uu = K.dot(u, u), vv = K.dot(v, v), uv = K.dot(u, v), D = uu * vv - uv * uv; if (!(D > 1e-24)) continue; s.texels(t, A, 1e9, (at, dx, dy, dz) => { const w = [dx, dy, dz], a = K.dot(w, u), c = K.dot(w, v), y = (a * vv - c * uv) / D, z = (c * uu - a * uv) / D, e = 1 - y - z, h = at * 4; for (let n = 0; n < 3; n++) b.data[h + n] = clamp(C[i * 4 + n] * e + C[j * 4 + n] * y + C[k * 4 + n] * z, 0, 255); s.mark(at); }); } s.end(); b.flush(); commit(withObj(doc, o.id, { ...lays.put(o, { ...x, tex: b.finish() }, 'Vertex colours'), vc: undefined }), 'Copied into the texture. The vertex colours were removed so they do not show twice'); }, 30); };
const pickedFaces = o => doc.sel?.set.size ? K.selFaces(o.mesh, doc.sel) : null;
function paintStart(x, y, pr, e) {
  const o = active(); if (!o?.tex || op) return false; const m = shownMesh(o), M = matrixOf(o), Mi = M.clone().invert(), k = Math.cbrt(Math.abs(M.determinant())) || 1, erase = (e.buttons & 32) > 0; stroke = { paint: true, M, Mi, m, k, id: o.id, kind: erase ? 'erase' : e.altKey && PC.brush !== 'clone' ? 'pick' : e.shiftKey ? 'soft' : paintKind(), last: [x, y, pr], from: [x, y], far: 0, dabs: 0, seed: 7 };
  const h = paintHit(x, y); if (!h) { stroke = null; return false; } if (!m.f[flatOf(m).F[h.tri]].uv) { stroke = null; toast('This part has no UVs. Unwrap it in Edit mode'); return false; } const s = stroke; s.hit = h; s.b = boardOf(o); s.o = o; if (s.kind === 'pick') { paintPick(h); return true; }
  if (s.kind === 'clone' && (e.altKey || cloneAt?.id !== o.id)) { cloneAt = { id: o.id, p: h.p }; stroke = null; toast('Copies from here. Now paint somewhere else'); opKey = ''; syncOp(); draw(); return true; }
  const t = lays.target(o); if (typeof t === 'string') { stroke = null; toast(t); return false; } if (PC.only) { const fs = pickedFaces(o); if (fs?.size && m.f.length === o.mesh.f.length) s.only = fs; else if (fs?.size) toast('Only selected faces does not work with modifiers that add faces'); }
  s.sh = t; s.work = t || s.b; s.col = inkNow(); if (!/fill|grad/.test(s.kind)) { s.ink = new Stroke(s.work, m, { line: 'draw', clone: 'stamp' }[s.kind] || s.kind); s.ink.only = s.only; } if (s.kind === 'stamp') stampAt(h, reach2(pr), 0); return true;
}
const showInk = () => { const s = stroke; s.sh ? lays.live(s.o, s.sh) : s.b.flush(); };
// A dependable kind of chance: a line that is drawn again looks the same.
const luck = () => { const s = stroke; s.seed = Math.imul(s.seed, 1664525) + 1013904223 | 0; return (s.seed >>> 0) / 4294967296; };
// The faces that a fill or a gradient reaches from where it was tapped. null: all of them.
function areaFaces(s) { const f = flatOf(s.m).F[s.hit.tri]; let r = PC.area === 'all' ? null : PC.area === 'face' ? new Set([f]) : PC.area === 'part' ? K.selFaces(s.m, MT.linked(s.m, { mode: 'f', set: new Set([f]) })) : new Set(U.islands(s.m).find(q => q.corner.has(f))?.faces); if (s.only) r = r ? new Set([...r].filter(i => s.only.has(i))) : s.only; return r; }
const paintHit = (x, y) => { const [o, d] = local(x, y), h = blocksOf(stroke.m).ray(o, d); return h && { tri: h.tri, p: K.mad(o, d, h.t) }; }, reach2 = pr => PC.r * ({ z: 1, b: 1 }[SC.press] ? .3 + pr * 1.4 : 1), force2 = pr => ({ s: 1, b: 1 }[SC.press] ? Math.min(1, .05 + pr * 1.9) : 1);
// Direction to the viewer, and which side of the surface faces them.
function facingAt(h) { const w = apply(stroke.M, h.p), v = applyDir(stroke.Mi, view.ortho ? basis().back : K.sub(K.mad(view.t, basis().back, view.dist), w)), { P, I } = flatOf(stroke.m), q = i => { const j = I[h.tri * 3 + i] * 3; return [P[j], P[j + 1], P[j + 2]]; }, a = q(0); return { eye: v, sign: K.dot(K.cross(K.sub(q(1), a), K.sub(q(2), a)), v) < 0 ? -1 : 1, px: perPx(w) / stroke.k }; }
function paintPick(h) { const uv = uvHit(stroke.m, h.tri, h.p); if (uv) setColor(hexOf(stroke.b.color(uv[0], uv[1]))); }
const sideways = a => { const { right, up } = basis(), c = Math.cos(a), s = Math.sin(a), d = v => K.norm(applyDir(stroke.Mi, v)); return [d(K.add(K.mul(right, c), K.mul(up, s))), d(K.add(K.mul(right, -s), K.mul(up, c)))]; };
function paintDab(x, y, pr) {
  const s = stroke; let r = reach2(pr); if (PC.rsize) r *= 1 - PC.rsize * luck() * .85; if (PC.scatter && !/soft|smear|clone/.test(s.kind)) { const a = luck() * 6.2832, d = Math.sqrt(luck()) * PC.scatter * r; x += Math.cos(a) * d; y += Math.sin(a) * d; } const h = paintHit(x, y); if (!h) return; const { eye, sign, px } = facingAt(h), R = r * px; if (s.kind === 'clone') { cloneDab(x, y, r, h, eye, sign, R, PC.s * force2(pr)); s.dabs++; return; }
  const def = TIPS[PC.tip], q = { color: s.col, s: PC.s * force2(pr), hard: s.kind === 'air' ? 0 : def.f ? Math.max(.6, PC.hard) : PC.hard }; if (PC.rcol) { const t = PC.rcol * 110, a = (luck() - .5) * t; q.color = s.col.map(v => clamp(v + a + (luck() - .5) * t * .8, 0, 255)); } const turn = def.turn === 'any' ? luck() * 6.2832 : s.way || 0, [a, b] = def.f ? sideways(turn) : [];
  reflections(PC.sym).forEach((f, i) => { const g = v => v.map((x, i) => x * f[i]); s.ink.dab(g(h.p), R, g(eye), sign, { ...q, side: i, tip: def.f ? tipAt(PC.tip, g(a), g(b), 0) : null }); }); s.dabs++;
}
// Clone: looks at the source from where you stand and lays that down under the brush.
function cloneDab(x, y, r, h, eye, sign, R, s) {
  const n = 56, src = stroke.srcAt ||= proj(apply(stroke.M, cloneAt.p)), cx = src[0] + x - stroke.from[0], cy = src[1] + y - stroke.from[1], d = new Uint8ClampedArray(n * n * 4), { tex } = stroke.o, N_ = Math.ceil(tex.w / 128); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = (i + .5) / n * 2 - 1, v = (j + .5) / n * 2 - 1; if (u * u + v * v > 1.1) continue; const q = paintHit(cx + u * r, cy + v * r), t = q && uvHit(stroke.m, q.tri, q.p); if (!t) continue; const X = ((Math.floor(t[0] * tex.w) % tex.w) + tex.w) % tex.w, Y = ((Math.floor(t[1] * tex.h) % tex.h) + tex.h) % tex.h, k = ((Y % 128) * 128 + X % 128) * 4, p = tex.tiles[(Y >> 7) * N_ + (X >> 7)], o = (j * n + i) * 4; d[o] = p[k]; d[o + 1] = p[k + 1]; d[o + 2] = p[k + 2]; d[o + 3] = 255; }
  const [a, b] = sideways(0), hard = PC.hard * .98, soft = l => { const t = Math.sqrt(l); if (t >= 1) return 0; if (t <= hard) return 1; const z = (1 - t) / (1 - hard); return z * z * (3 - 2 * z); }; for (const f of reflections(PC.sym)) { const g = v => v.map((x, i) => x * f[i]); stroke.ink.stamp(g(h.p), R, g(eye), sign, g(a), g(b), { w: n, h: n, d }, s, soft); }
}
// Paints from one place to the next, evenly spaced.
function paintRun(a, x, y, pr) { const s = stroke, def = TIPS[PC.tip], gap = Math.max(1.5, reach2(pr) * (/soft|smear/.test(s.kind) ? .2 : s.kind === 'clone' ? .3 : Math.max(PC.gap, /^(draw|air|line|erase|light|dark)$/.test(s.kind) ? def.gap || (def.turn === 'any' ? .32 : 0) : 0))); if (Math.hypot(x - a[0], y - a[1]) > 2) s.way = -Math.atan2(y - a[1], x - a[0]); if (!s.dabs) paintDab(...a); let d = Math.hypot(x - a[0], y - a[1]); while (d >= gap) { const t = gap / d; a = [a[0] + (x - a[0]) * t, a[1] + (y - a[1]) * t, a[2] + (pr - a[2]) * t]; paintDab(...a); d -= gap; } return a; }
function stampAt(h, r, turn) { const { eye, sign, px } = facingAt(h), { right, up } = basis(), c = Math.cos(turn), s = Math.sin(turn), d = v => K.norm(applyDir(stroke.Mi, v)), a = d(K.add(K.mul(right, c), K.mul(up, -s))), b = d(K.add(K.mul(right, s), K.mul(up, c))); stroke.ink.clear(); for (const f of reflections(PC.sym)) { const g = v => v.map((x, i) => x * f[i]); stroke.ink.stamp(g(h.p), r * px, g(eye), sign, g(a), g(b), picBrush, PC.s); } stroke.dabs++; stroke.pr = r; showInk(); draw(); }
function paintTo(x, y, pr) {
  const s = stroke; if (s.kind === 'fill') return; if (s.kind === 'pick') { const h = paintHit(x, y); if (h) paintPick(h); return draw(); }
  if (s.kind === 'stamp') { const dx = x - s.from[0], dy = y - s.from[1], l = Math.hypot(dx, dy); brushAt = { x: s.from[0], y: s.from[1] }; if (l > 14) stampAt(s.hit, l, Math.atan2(dy, dx)); return; } // pull out from the middle to size and turn it
  if (s.kind === 'grad') { s.end = [x, y]; gradAt = [s.from, s.end]; return draw(); } if (s.kind === 'line') { if (Math.hypot(x - s.from[0], y - s.from[1]) < 4) return; s.ink.clear(); s.dabs = 0; s.seed = 7; paintRun([...s.from, pr], x, y, pr); gradAt = null; showInk(); return draw(); }
  s.raw = [x, y, pr]; if (PC.steady) { const k = 1 - PC.steady * .94, q = s.smooth ||= [...s.from, pr]; x = q[0] += (x - q[0]) * k; y = q[1] += (y - q[1]) * k; } s.last = paintRun(s.last, x, y, pr); showInk(); draw();
}
function paintGrad(s) { // the colour at the first end, nothing at the other
  const A = s.hit.p, { eye } = facingAt(s.hit), n = K.norm(eye), [o, d] = local(...s.end), t = K.dot(K.sub(A, o), n) / (K.dot(d, n) || 1e-9), v = K.sub(K.mad(o, d, t), A), l = K.dot(v, v); if (!(l > 1e-14)) return false; const ink = s.ink = new Stroke(s.work, s.m, 'draw'); return flood(ink, areaFaces(s), (x, y, z, q) => { const k = clamp(1 - ((x - A[0]) * v[0] + (y - A[1]) * v[1] + (z - A[2]) * v[2]) / l, 0, 1); q[0] = s.col[0]; q[1] = s.col[1]; q[2] = s.col[2]; q[3] = k * PC.s * 255; });
}
function paintEnd(cancelled) {
  const s = stroke, o = active(); gradAt = null; if (cancelled || !o || o.id !== s.id) { s.ink?.clear(); s.ink?.end(); stroke = null; if (s.sh) lays.cancel(s.o); return draw(); }
  if (s.kind === 'pick') { stroke = null; if (PC.brush === 'pick') setPaint(wasBrush); picker.used(PC.color); return draw(); }
  if (s.kind === 'fill') { s.ink = new Stroke(s.work, s.m, 'draw'); if (!flood(s.ink, areaFaces(s), (x, y, z, q) => { q[0] = s.col[0]; q[1] = s.col[1]; q[2] = s.col[2]; })) { stroke = null; return; } } else if (s.kind === 'grad') { if (!s.end || Math.hypot(s.end[0] - s.from[0], s.end[1] - s.from[1]) < 8) { stroke = null; toast('Drag from where the colour is full to where it ends'); return draw(); } if (!paintGrad(s)) { stroke = null; return draw(); } }
  else { if (!s.dabs) paintDab(...s.last); else if (s.smooth && s.raw) paintRun(s.last, ...s.raw); s.ink.end(); if (!s.ink.any) { stroke = null; return draw(); } }
  if (!/erase|soft|stamp|smear|clone|light|dark/.test(s.kind) && !onMask()) picker.used(PC.color); let r; if (s.sh) { r = lays.keep(o, s.sh); } else { s.b.flush(); r = { tex: s.b.finish() }; } stroke = null; commit(withObj(doc, o.id, r));
}
// UVs and a texture for an object that has none yet.
function dressed(o, tex) { const x = {}; if (!U.hasUV(o.mesh) || (!o.tex && o.mesh.f.some(f => !f.uv))) x.mesh = U.smart(o.mesh).mesh; if (tex || !o.tex) x.tex = tex || blank(1024, 1024, o.color); return x; }
function setTex(tex, label, name) { settle(); const o = active(); if (!o || bare(o) || !o.mesh.f.length) return toast('Select a mesh object first'); const x = tex ? lays.put(o, dressed(o, o.lay && (tex.w !== o.tex.w || tex.h !== o.tex.h) ? resized(tex, o.tex.w, o.tex.h) : tex), name || 'Picture') : { tex: undefined, lay: undefined }; commit(withObj(doc, o.id, x), label + (x.mesh ? '. UVs were made for it' : '')); }
const sizeTex = n => { const o = active(), t = o?.tex; if (!t) return setTex(blank(n, n, o?.color || '#c9c6c0'), n + ' px texture added'); const k = n / Math.max(t.w, t.h), w = Math.max(1, Math.round(t.w * k)), h = Math.max(1, Math.round(t.h * k)), done = 'Texture is ' + n + ' px now'; if (!o.lay) return setTex(resized(t, w, h), done); settle(); toast('Resizing every layer'); setTimeout(() => { const o = active(); commit(withObj(doc, o.id, { tex: resized({ w: t.w, h: t.h, base: t.base, tiles: lays.whole(o).tiles }, w, h), lay: resizeLayers(o.lay, o.tex, w, h) }), done); }, 30); };
const fillLayer = faces => { settle(); const o = active(), r = lays.fillTarget(o, faces, inkNow()); typeof r === 'string' ? toast(r) : commit(withObj(doc, o.id, r), 'Filled'); };
const texMenu = () => { const o = active(), t = o?.tex; return [['open', 'Load an image', () => pickPic('tex')], ['grid', 'UV test grid', () => setTex(checker(), 'Test grid')], t ? 'Resize to' : 'New, plain colour', ...[512, 1024, 2048, ...(renderer.capabilities.maxTextureSize >= 4096 ? [4096] : [])].map(n => ['image', n + ' × ' + n, () => sizeTex(n)]), ...(t ? [0, ['pFill', o.lay ? 'Fill the layer with the colour' : 'Fill it all with the colour', () => o.lay ? fillLayer(null) : setTex({ ...blank(t.w, t.h, PC.color), ...(t.under ? { under: t.under } : {}) }, 'Filled')], ...(downloads ? [['save', 'Save as PNG', async () => saveFile(o.name.replace(/[^\w.-]+/g, '_') + '.png', await toPNG(lays.whole(active())), 'Texture saved')]] : []), ['del', 'Remove the texture', () => { if (doc.mode === 'paint') { doc = { ...doc }; settle(); commit({ ...withObj(doc, o.id, { tex: undefined, lay: undefined }), mode: 'object' }, 'Texture removed'); } else setTex(null, 'Texture removed'); }]] : [])]; };
function paintPanel() {
  const p = $('op'), name = PAINTS[PC.brush].name, mk = onMask(), key = ['paint', PC.brush, mk, PC.tip, cloneAt?.id].join(); if (opKey === key) { const l = p.querySelectorAll('.inks .ink'); l[0].style.background = hexOf(inkNow()); l[1].style.background = mk ? hexOf([1, 1, 1].map(() => 255 - PC.mv * 255)) : PC.two; return; } opKey = key; p.op = null; p.hidden = false; p.textContent = ''; const t = el('b'); t.textContent = mk ? name + ', mask' : name;
  const ink = btn('ink', '', () => mk ? swapInk() : picker.open(PC.color, ink, setColor), mk ? 'Swap black and white' : 'Colour'), two = btn('ink two', '', swapInk, 'Swap with the second colour'), sw = el('span', 'inks'); ink.style.background = hexOf(inkNow()); two.style.background = mk ? hexOf([1, 1, 1].map(() => 255 - PC.mv * 255)) : PC.two; sw.append(ink, two); p.append(t, sw);
  if (PC.brush === 'stamp') { const q = btn('ink', '', () => pickPic('stamp'), 'Choose the stamp picture'); q.style.background = `#fff center/contain no-repeat url(${picBrush.url})`; p.append(q); } if (PC.brush === 'clone') p.append(btn('tog', cloneAt?.id === doc.active ? 'New source' : 'Tap the source', () => { cloneAt = null; opKey = ''; syncOp(); draw(); toast('Tap the place to copy from'); }));
  const num = (n, k, step, x) => numField(F('', n, step, x), () => PC[k], v => { PC[k] = v; keepPC(); if (k === 'r') { brushAt = { x: free.x + free.w / 2, y: midY(), still: true }; draw(); } if (k === 'mv') { ink.style.background = hexOf(inkNow()); } }); if (mk) p.append(num('White', 'mv', .004, { min: 0, max: 1 })); if (!/fill|grad|pick/.test(PC.brush)) p.append(num('Size', 'r', .4, { min: 1, max: 400, int: true })); p.append(num('Strength', 's', .004, { min: .02, max: 1 })); if (!/fill|grad|pick|air|stamp/.test(PC.brush)) p.append(num('Hardness', 'hard', .004, { min: 0, max: 1 }));
  if (/^(draw|air|line|erase|light|dark)$/.test(PC.brush)) { const b = btn('tog', TIPS[PC.tip].name, () => openMenu(Object.entries(TIPS).map(([k, q]) => [k === PC.tip ? 'ok' : 'pDraw', q.name, () => { PC.tip = k; keepPC(); opKey = ''; syncOp(); propSig = ''; syncProps(); }]), b), 'Brush tip'); p.append(b); } if (/fill|grad/.test(PC.brush)) { const A = { face: 'One face', isle: 'UV island', part: 'Joined part', all: 'Everything' }, b = btn('tog', A[PC.area], () => openMenu(Object.entries(A).map(([k, n]) => [k === PC.area ? 'ok' : 'pFill', n, () => { PC.area = k; keepPC(); opKey = ''; syncOp(); propSig = ''; syncProps(); }]), b), 'How far it reaches'); p.append(b); }
  const c = el('div', 'chips'); 'XYZ'.split('').forEach((k, i) => { const b = btn(PC.sym[i] ? 'on' : '', k, () => { PC.sym = PC.sym.map((v, j) => j === i ? !v : v); b.classList.toggle('on', PC.sym[i]); b.setAttribute('aria-pressed', PC.sym[i]); keepPC(); }, 'Symmetry ' + k); b.setAttribute('aria-pressed', PC.sym[i]); c.append(b); }); if (!/fill|grad|pick/.test(PC.brush)) { const l = el('p'); l.textContent = 'Symmetry'; p.append(l, c); }
}
/* pictures for references, textures and stamps come through one picker */
let picFor = 'ref'; function pickPic(what) { picFor = what; $('pic').click(); }
$('pic').addEventListener('change', async e => { const l = [...e.target.files]; e.target.value = ''; for (const f of l) try { if (picFor === 'ref') await addImage(f); else if (picFor === 'layer' || (picFor === 'tex' && active()?.lay)) await lays.addImage(f); else if (picFor === 'tex') setTex(await fromImage(f, active()?.color), 'Texture loaded'); else { picBrush = await stampPic(f); opKey = ''; PC.brush = 'stamp'; syncTools(); syncOp(); toast('Tap to stamp, or pull outwards to size and turn it'); } } catch { toast('That picture could not be opened'); } });

/* ================= UVs ================= */
// Without UVs yet, or with nothing selected, the whole mesh is unwrapped.
function uvRun(fn, label) { settle(); const o = active(); if (doc.mode !== 'edit' || !o) return; const m = o.mesh, s = K.selFaces(m, doc.sel), all = !U.hasUV(m) || !s.size || s.size === m.f.length; toast('Unwrapping'); setTimeout(() => { const r = fn(m, all ? null : s), q = r.mesh || r; commit(withObj(doc, o.id, { mesh: q }), typeof label === 'function' ? label(r) : label + (all ? '' : ' for the selected faces')); }, 20); }
const isles = r => (r.islands === 1 ? '1 island' : r.islands + ' islands') + (r.split ? '. Closed parts without seams were split by angle' : '');
function setSeams(edges, on) { settle(); const o = active(); if (!edges?.size) return toast('Select edges first'); const q = U.markSeams(o.mesh, edges, on); if (q) commit(withObj(doc, o.id, { mesh: q }), on ? 'Seams marked' : 'Seams cleared'); }
function uvDo(fn, label) { settle(); const o = active(), s = K.selFaces(o.mesh, doc.sel); if (!U.hasUV(o.mesh)) return toast('No UVs yet'); const q = fn(o.mesh, s.size && s.size < o.mesh.f.length ? s : null); q ? commit(withObj(doc, o.id, { mesh: q.mesh || q }), label) : toast('Nothing to change there'); }
const uvArrange = () => [['box', 'Pack islands', () => uvPack(true)], ['box', 'Pack without turning', () => uvPack(false)], ['scale', 'Same scale everywhere', () => uvDo(U.sameScale, 'Islands evened out')], ['grid', 'Straighten into a grid', () => uvDo(U.straighten, 'Straightened')], ['link', 'Stitch along selected edges', () => { const e = K.selEdges(active().mesh, doc.sel); if (!e.size) return toast('Select the edges where islands should join'); uvDo(m => U.stitch(m, e), 'Stitched'); }], ['seam', 'Seams around islands', () => setSeams(U.islandSeams(active().mesh), true)]];
const selSeams = () => { const s = U.seams(active().mesh); s.size ? commit({ ...doc, sel: { mode: 'e', set: s } }, s.size + ' seam edges') : toast('No seams yet'); };
const edgeSel = () => { const o = active(), e = o && K.selEdges(o.mesh, doc.sel); if (e?.size) return e; toast('Select edges first'); return null; }, edgeDo = (fn, label) => { settle(); const e = edgeSel(); if (e) meshEdit(m => fn(m, e), label); }, wider = (fn, label) => { settle(); const e = edgeSel(); if (e) { const s = fn(active().mesh, e); commit({ ...doc, sel: { mode: 'e', set: s } }, label + ': ' + s.size); } };
const loopSeams = () => { const e = edgeSel(); if (e) setSeams(PL.loops(active().mesh, e), true); };
const goGrid = () => { settle(); const l = PL.ringOf(active().mesh, doc.sel); if (!l || l.length % 2 || l.length < 4) return toast('Select one closed ring with an even number of edges'); startOp('gridFill'); };
const togglePath = () => { pathOn = !pathOn; syncTools(); toast(pathOn ? 'Tap a start, then tap the end' : 'Path off'); };
const connectSel = () => { settle(); if (K.selVerts(active().mesh, doc.sel).size < 2) return toast('Select two or more points'); meshEdit(VT.connect, 'Connect'); }, vertDo = (fn, label, no) => { settle(); const o = active(), r = fn(o.mesh, doc.sel); if (!r) return toast(no); commit({ ...withObj(doc, o.id, { mesh: U.inherit(o.mesh, r.mesh) }), sel: r.sel || doc.sel }, r.merged ? label + ': ' + r.merged : label); };
const mergeMenu = () => [['merge', 'At centre', merge], ['v', 'At the first', () => vertDo((m, s) => VT.mergeAt(m, s, 'first'), 'Merged', 'Select two or more points')], ['v', 'At the last', () => vertDo((m, s) => VT.mergeAt(m, s, 'last'), 'Merged', 'Select two or more points')], ['cursor3', 'At the 3D cursor', () => vertDo((m, s) => VT.mergeAt(m, s, apply(matrixOf(active()).invert(), c3of())), 'Merged', 'Select two or more points')], ['merge', 'Collapse each group', () => edgeDo(PL.collapse, 'Collapse')], ['merge', 'By distance', () => vertDo((m, s) => VT.mergeNear(m, s, .01), 'Merged', 'No points closer than 0.01')]];
const lineUp = i => { settle(); if (!needSel()) return; const P = midOf(doc, 'move').P; commit(moveAll(doc, p => { const q = p.slice(); q[i] = P[i]; return q; }, 0), 'Lined up on ' + 'XYZ'[i]); }, setLens = () => { lens = !lens; store.set('lens', lens ? '1' : '0'); draw(); toast(lens ? 'Lengths of selected edges are shown' : 'Lengths off'); };
const vertMenu = () => [['extrude', 'Extrude', () => startOp('extrude')], ['vbevel', 'Bevel', () => startOp('vbevel')], ['vslide', 'Slide along edges', () => startOp('vslide')], ['rip', 'Rip', () => { ripFill = false; startOp('rip'); }], ['rip', 'Rip and fill', () => { ripFill = true; startOp('rip'); }], ['connect', 'Connect', connectSel], ['fill', 'New edge or face', act.fill.go], ['merge', 'Merge', () => openMenu(mergeMenu(), $('tools'))], ['dissolve', 'Dissolve', () => remove('d')], 0, ['relax', 'Smooth', () => startOp('relax')], ['line', 'Straighten', () => vertDo((m, s) => VT.straighten(m, s), 'Straightened', 'Select three or more points')], ['line', 'Straighten and space evenly', () => vertDo((m, s) => VT.straighten(m, s, true), 'Straightened', 'Select three or more points')], ['line', 'Space evenly along the line', () => vertDo(VT.space, 'Spaced evenly', 'Select one row of joined points')], ['bFlat', 'Flatten', () => meshEdit(PL.flatten, 'Flatten')], ['ball', 'Make a circle', () => meshEdit(PL.circle, 'Circle')], ['layout', 'Line up on an axis', () => openMenu([...'XYZ'].map((n, i) => ['move', 'Same ' + n, () => lineUp(i)]), $('tools'))], 0, ['sphere', 'To sphere', () => startOp('sphere')], ['shear', 'Shear', () => startOp('shear')], ['prop', 'Randomize', () => startOp('jitter')], ['ruler', lens ? 'Hide edge lengths' : 'Show edge lengths', setLens]];
/* 3D cursor, pivot and snapping */
const setC3 = (p, label) => commit({ ...doc, c3: p.every(v => Math.abs(v) < 1e-9) ? undefined : p }, label), place3 = () => { settle(); placing = !placing; syncTools(); draw(); if (placing) toast('Tap where the 3D cursor should go'); }, setPivot = k => { pivot = k; store.set('pivot', k); refresh(); toast('Turns and scales around ' + PIVOTS[k].toLowerCase()); }, setSnap = k => { snapOn = k; store.set('snapto', k); mods.snap = true; modBtns.snap.classList.add('on'); opKey = ''; refresh(); toast('Snaps to ' + SNAPS[k].toLowerCase()); };
const PIVOTS = { mid: 'The middle', active: 'The active object', each: 'Each one itself', cursor: 'The 3D cursor' }, snapMenu = () => Object.entries(SNAPS).map(([k, n]) => [mods.snap && k === snapOn ? 'ok' : 'snap', n, () => setSnap(k)]);
// Moves the selection as a whole, so that its middle lands on p; or every item on its own with fn.
function selTo(p, fn, label) { settle(); const s = midOf(doc, 'move'); if (!s) return toast('Select something first'); const d = p && K.sub(p, s.P), go = q => fn ? fn(q) : K.add(q, d); commit(moveAll(doc, go, 0, x => ({ ...x, pos: go(x.pos) })), label); }
const cursorMenu = () => { const near = v => Math.round(v / unit()) * unit(), sel = () => midOf(doc, 'move')?.P; return ['3D cursor', ['cursor3', placing ? 'Stop placing it' : 'Place with a tap', place3], ['cursor3', 'Move to the selection', () => { const p = sel(); p ? setC3(p, '3D cursor on the selection') : toast('Select something first'); }], ['cursor3', 'Move to the nearest grid point', () => setC3(c3of().map(near), '3D cursor on the grid')], ['reset', 'Back to the centre', () => setC3([0, 0, 0], '3D cursor at the centre')], 'Selection', ['move', 'Move to the 3D cursor', () => selTo(c3of(), null, 'Moved to the 3D cursor')], ['grid', 'Move to grid points', () => selTo(null, q => q.map(near), 'On the grid')], 'Turn and scale around', ...Object.entries(PIVOTS).map(([k, n]) => [pivot === k ? 'ok' : 'pivot', n, () => setPivot(k)]), 'Snap to', ...snapMenu()]; };
const originTo = (at, label) => patchHeld(o => { if (bare(o) || !o.mesh.v.length) return {}; const M = localM(o), c = at(o); if (o.curve) return { ...cv.moved(o, p => K.sub(p, c)), pos: apply(M, c) }; return { mesh: { ...o.mesh, v: o.mesh.v.map(p => K.sub(p, c)) }, pos: apply(M, c) }; }, label), originMenu = () => [['frame', 'To the middle of the shape', () => originToGeo()], ['down', 'To the bottom', () => originTo(o => { const lo = [1, 1, 1].map(() => Infinity), hi = lo.map(() => -Infinity); for (const p of o.mesh.v) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]; }, 'Origin at the bottom')], ['cursor3', 'To the 3D cursor', () => originTo(o => apply(matrixOf(o).invert(), c3of()), 'Origin at the 3D cursor')], ['cube', 'Move the shape to its origin', () => patchHeld(o => { if (bare(o) || !o.mesh.v.length) return {}; const c = K.mean(o.mesh.v); return o.curve ? cv.moved(o, p => K.sub(p, c)) : { mesh: { ...o.mesh, v: o.mesh.v.map(p => K.sub(p, c)) } }; }, 'Shape moved to its origin')]];
const creaseAll = v => { if (!needSel()) return; settle(); const o = active(), e = K.selEdges(o.mesh, doc.sel); if (!e.size) return toast('Select edges or faces'); const m = K.setCrease(o.mesh, e, v); if (m) commit({ ...withObj(doc, o.id, { mesh: m }), sel: doc.sel }, v ? 'Creased. ' + (o.mods.some(q => q.type === 'subsurf') ? 'Subdivision keeps it sharp' : 'It shows once the object has a Subdivision modifier') : 'Crease cleared'); };
const edgeMenu = () => [['loop', 'Select loops', () => wider(PL.loops, 'Loops')], ['radial', 'Select rings', () => wider(PL.rings, 'Rings')], ['path', pathOn ? 'Path select off' : 'Path select', togglePath], ['e', 'Sharp edges', () => pickBy(m => MT.sharpEdges(m), 'Sharp')], 0, ['slide', 'Slide', () => startOp('slide')], ['offset', 'Offset loops both sides', () => startOp('offset')], ['bevel', 'Bevel', () => startOp('bevel')], ['extrude', 'Extrude edges', () => { settle(); if (edgeSel()) { if (doc.sel.mode === 'f') setSelMode('e'); startOp('extrudeOpen'); } }], ['bridge', 'Bridge loops', bridgeSel], ['sub', 'Subdivide', subdiv], 0, ['rotate', 'Turn edge', () => edgeDo((m, e) => PL.rotateEdges(m, e), 'Turn')], ['rotate', 'Turn edge back', () => edgeDo((m, e) => PL.rotateEdges(m, e, true), 'Turn')], ['split', 'Split open', () => startOp('esplit')], ['merge', 'Collapse', () => edgeDo(PL.collapse, 'Collapse')], ['merge', 'Dissolve', () => remove('d')], ['ball', 'Make a circle', () => meshEdit(PL.circle, 'Circle')], 0, ['crease', 'Crease', () => startOp('crease')], ['crease', 'Crease fully', () => creaseAll(1)], ['reset', 'Clear crease', () => creaseAll(0)], ['e', 'Select creased edges', () => pickBy(m => ({ mode: 'e', set: new Set(K.creases(m).keys()) }), 'Creased')], 0, ['seam', 'Mark seams', () => setSeams(edgeSel(), true)], ['unseam', 'Clear seams', () => setSeams(edgeSel(), false)]];
const faceMenu = () => [['fill', 'Fill', act.fill.go], ['grid', 'Grid fill', goGrid], ['bridge', 'Bridge faces', bridgeSel], 0, ['extrude', 'Extrude', () => startOp('extrude')], ['inset', 'Inset', () => startOp('inset')], ['fatten', 'Shrink/fatten', () => startOp('fatten')], ['fatten', 'Solidify', () => startOp('wall')], ['wire', 'Wireframe', () => startOp('wiref')], ['spin', 'Spin', () => startOp('spin')], ['poke', 'Poke', () => meshEdit(MT.poke, 'Poke')], ['sub', 'Subdivide', subdiv], 0, ['bFlat', 'Flatten', () => meshEdit(PL.flatten, 'Flatten')], ['tris', 'Triangulate', () => meshEdit(MT.toTris, 'Triangulate')], ['f', 'Tris to quads', () => meshEdit(MT.toQuads, 'Join triangles')], 0, ['dup', 'Duplicate', duplicateSel], ['split', 'Split and separate', () => openMenu(parts.splitMenu(), $('tools'))], ['noeye', 'Hide and show', () => openMenu(parts.hideMenu(), $('tools'))], ['merge', 'Dissolve', () => remove('d')], ['flip', 'Flip normals', () => meshEdit(K.flipFaces, 'Flip')], ['smooth', 'Recalculate normals', () => meshEdit(m => ({ mesh: K.recalcNormals(m) }), 'Recalculate')]];
function uvPack(turn_) { const o = active(), s = K.selFaces(o.mesh, doc.sel), q = U.repack(o.mesh, s.size && s.size < o.mesh.f.length ? s : null, turn_); q ? commit(withObj(doc, o.id, { mesh: q }), 'Packed') : toast('No UVs yet'); }
function paintFaces() { settle(); const o = active(), s = K.selFaces(o.mesh, doc.sel); if (!s.size) return toast('Select faces first'); if (o.lay) return fillLayer(s); const x = dressed(o), q = { ...o, ...x }, b = boardOf(q); if (!fillFaces(b, q.mesh, s, rgb(PC.color))) return; b.flush(); commit(withObj(doc, o.id, { ...x, tex: b.finish() }), 'Faces filled'); }
const flatView = () => { const M = matrixOf(active()); syncCam(); return p => { const q = proj(apply(M, p)); return [q[0], -q[1]]; }; };
const uvMenu = () => [['uv', uved.open ? 'Close the UV editor' : 'Open the UV editor', () => uved.toggle()], 0, ['seam', 'Unwrap along seams', () => uvRun(U.unwrap, isles)], ['uv', 'Smart unwrap', () => uvRun(U.smart, isles)], ['cube', 'Box projection', () => uvRun((m, s) => U.project(m, s, 'box'), 'Box projection')], ['cube', 'Cylinder projection', () => uvRun((m, s) => U.project(m, s, 'cylinder'), 'Cylinder projection')], ['ball', 'Sphere projection', () => uvRun((m, s) => U.project(m, s, 'sphere'), 'Sphere projection')], ['persp', 'Project from this view', () => { const v = flatView(); uvRun((m, s) => U.project(m, s, 'view', v), 'Projected'); }], ['f', 'Whole picture on every face', () => uvRun((m, s) => U.project(m, s, 'face'), 'Reset')], 0,
  ['seam', 'Mark seams', () => setSeams(edgeSel(), true)], ['unseam', 'Clear seams', () => setSeams(edgeSel(), false)], ['loop', 'Seams along whole loops', loopSeams], ['e', 'Select all seams', selSeams], ['seam', 'Seams on sharp edges', () => setSeams(MT.sharpEdges(active().mesh).set, true)], ['seam', 'Seams around islands', () => setSeams(U.islandSeams(active().mesh), true)], 0, ['arrange', 'Arrange islands', () => openMenu(uvArrange(), $('tools'))], ['pFill', 'Fill faces with the paint colour', paintFaces], ['image', 'Texture', () => openMenu(texMenu(), $('tools'))]];

/* ================= actions ================= */
// Which modes an object can be worked on in.
const modesOf = o => !o ? ['object'] : o.rig ? ['object', 'bones', 'pose'] : bare(o) ? ['object'] : o.curve ? ['object', 'edit', 'curve', 'paint'] : ['object', 'edit', 'sculpt', 'paint', 'vcol', ...(o.skin ? ['weight'] : [])];
// The mode bar also offers Weights where a skeleton still has to be added or bound.
const barOf = o => !o ? ['object', 'edit', 'sculpt', 'paint', 'vcol', 'weight'] : o.rig ? ['object', 'bones', 'pose', 'weight'] : bare(o) ? ['object', 'edit', 'sculpt', 'paint'] : ['object', 'edit', 'sculpt', 'paint', 'vcol', 'weight'];
const meshFirst = (o, m) => [MODES[m] + ' needs a mesh', ['cube', 'Convert this curve and go on', () => { setMode('object'); commit(withObj(doc, o.id, { curve: undefined, mesh: { ...o.mesh } })); setMode(m); }]];
function setMode(m, id) {
  if (timeline?.playing) timeline.play(false); settle(); if (m === 'edit' && (id ? doc.objs.find(o => o.id === id) : active())?.curve) m = 'curve'; if (m === doc.mode && !id) return; const was = doc.mode, kept = was === 'edit' ? { mesh: active()?.mesh, sel: doc.sel } : doc.kept; pathOn = false;
  if (m !== 'object') {
    const o = id ? doc.objs.find(o => o.id === id) : active(); if (!o || hid(o)) return toast('Select an object first'); if (m === 'weight' && !o.skin && !o.img && !sign(o)) return o.curve ? openMenu(meshFirst(o, m), document.querySelector(`[data-m=${m}]`)) : rig.start(o); if (o.curve && (m === 'sculpt' || m === 'vcol')) return openMenu(meshFirst(o, m), document.querySelector(`[data-m=${m}]`)); if (!modesOf(o).includes(m)) { if (id && was !== 'object') { commit({ ...doc, mode: 'object', active: id, osel: new Set([id]), kept }); return; } return toast(o.img ? 'Reference images have no mesh to edit' : o.rig ? 'A skeleton has no mesh. Use Bones or Pose' : bare(o) ? 'Lights, cameras and empties have no mesh to edit' : m === 'weight' ? 'Bind it to a skeleton first' : 'Select a skeleton first'); }
    const base = { ...doc, mode: m, active: o.id, osel: new Set([o.id]), kept }; if (m === 'bones' || m === 'pose') { const l = was === m && id === doc.active ? null : o.rig.bones.some(b => b.id === doc.bact) && (was === 'bones' || was === 'pose') ? rig.ids() : []; gizmoKind = m === 'pose' ? 'rotate' : 'move'; return commit({ ...base, bsel: m === 'bones' ? rig.keysOf(l || []) : new Set((l || []).map(String)), bact: o.rig.bones.some(b => b.id === doc.bact) ? doc.bact : o.rig.bones[0]?.id }); }
    if (m === 'curve') { gizmoKind = 'move'; return commit({ ...base, bsel: new Set() }); }
    if (m === 'weight') { const b = doc.objs.find(q => q.id === o.skin.rig)?.rig.bones || []; return commit({ ...base, bact: b.some(q => q.id === doc.bact) ? doc.bact : b.find(q => !q.off)?.id }, 'Pick a bone below, then paint where it should pull'); }
    if (m !== 'edit' && !o.mesh.f.length) return toast((m === 'paint' || m === 'vcol' ? 'Painting' : 'Sculpting') + ' needs faces'); if (m === 'vcol') { if (wires === 2) setWires(0); return commit(base, o.mesh.v.length < 400 ? 'Few points to hold colour. Fills, Add points gives it more' : undefined); } if (m === 'paint') { const x = dressed(o); if (wires === 2) setWires(0); return commit({ ...withObj(doc, o.id, x), mode: m, active: o.id, osel: new Set([o.id]), kept }, x.mesh ? 'Unwrapped, with a new 1024 px texture' : x.tex ? 'New 1024 px texture' : undefined); }
    return commit({ ...base, sel: kept?.mesh === o.mesh ? kept.sel : S(doc.sel.mode) }, m === 'sculpt' && o.mods.some(q => q.on) ? 'Modifiers are paused while you sculpt' : m === 'sculpt' && o.mesh.v.length < 1500 ? 'Few points to push. Use Mesh to add more' : o.skin && posed(o) !== evalObj(o) ? 'Shown at rest while you change its shape' : undefined);
  }
  commit({ ...doc, mode: 'object', osel: new Set(doc.active ? [doc.active] : []), kept });
}
// A workspace opens in its own mode, on the most likely object.
function enter(m, selMode, quiet) {
  if (m === 'edit' && doc.mode === 'curve') return;
  if (m !== doc.mode) { const o = active(), can = q => q && !hid(q) && modesOf(q).includes(m) && (m === 'object' || q.rig || q.mesh.f.length); const l = [o, o?.skin && doc.objs.find(q => q.id === o.skin.rig), ...(o?.rig ? doc.objs.filter(q => q.skin?.rig === o.id) : []), ...pickedObjs(), ...(m === 'bones' || m === 'pose' ? doc.objs : doc.objs.filter(can).length === 1 ? doc.objs : [])], q = l.find(can); if (m === 'object') setMode('object'); else if (q) { if (q !== o || doc.mode !== m) setMode(m, q.id); } else { if (doc.mode !== 'object') setMode('object'); quiet || toast(m === 'bones' || m === 'pose' ? 'No skeleton yet. Add one with the Skeleton button' : m === 'weight' ? 'Tap Weights to add a skeleton or bind one' : 'Select a mesh, then tap ' + MODES[m]); } }
  if (selMode && doc.mode === 'edit') setSelMode(selMode);
}
function setSelMode(m) { settle(); if (doc.mode !== 'edit') return; if (m !== doc.sel.mode) commit({ ...doc, sel: K.convertSel(active().mesh, doc.sel, m) }); }
function allOf(m, k) { const shut = buried(m); return k === 'e' ? K.edgeMap(visible(m)).keys() : k === 'f' ? shut ? [...m.f.keys()].filter(i => !m.f[i].hd) : m.f.keys() : shut ? [...m.v.keys()].filter(i => !shut[i]) : m.v.keys(); }
function selectAll() {
  if (brushy()) return;
  settle(); if (boney()) return part().all(); if (doc.mode === 'object') { const all = doc.objs.filter(o => !hid(o) && !o.locked).map(o => o.id); return commit({ ...doc, osel: new Set(doc.osel.size === all.length ? [] : all) }); }
  const m = active().mesh, k = doc.sel.mode, s = new Set(allOf(m, k)); commit({ ...doc, sel: { mode: k, set: doc.sel.set.size === s.size ? new Set() : s } });
}
function invert() { if (brushy()) return; settle(); if (boney()) return part().invert(); if (doc.mode === 'object') return commit({ ...doc, osel: new Set(doc.objs.filter(o => !doc.osel.has(o.id) && !hid(o) && !o.locked).map(o => o.id)) }); const m = active().mesh, k = doc.sel.mode, all = allOf(m, k); commit({ ...doc, sel: { mode: k, set: new Set([...all].filter(i => !doc.sel.set.has(i))) } }); }
function addPrim(kind) {
  settle(); const q = MT.SHAPES[kind]; op = { type: 'shape', def: { ...OPS.shape, name: q.name }, kind, made: newObj(freeName(q.name), null, { shade: q.auto ? 'auto' : 'flat', pos: c3of().slice() }), base: doc, p: { ...q.p }, info: { P: [0, 0, 0] }, phase: 'drag', raw: [0, 0], typed: '' }; finishOp(); toast('Added ' + (doc.mode === 'edit' ? q.name.toLowerCase() : op.made.name) + '. Set its size below');
}
function duplicateSel() {
  settle(); if (boney()) return toast(doc.mode === 'curve' ? 'Use Extrude or Draw for curves' : 'Use Extrude or Split for bones'); if (!needSel()) return; const before = doc;
  if (doc.mode === 'object') { const used = new Set(doc.objs.map(o => o.name)), old = pickedObjs(), to = new Map(old.map(o => [o.id, uid++])), re = i => to.get(i) ?? i, made = old.map(o => ({ ...o, id: re(o.id), name: freeName(o.name, used), ...(o.par ? { par: { ...o.par, id: re(o.par.id) } } : {}), ...(o.skin ? { skin: { ...o.skin, rig: re(o.skin.rig) } } : {}) })); doc = { ...doc, objs: [...doc.objs, ...made], osel: new Set(made.map(o => o.id)), active: made.at(-1).id }; }
  else { const r = K.duplicate(active().mesh, doc.sel); doc = { ...withObj(doc, doc.active, { mesh: r.mesh }), sel: r.sel }; }
  undoStack.push(before); redoStack = []; changed(); toast('Duplicated. Drag to place it'); startOp('move', { hover: false });
}
function remove(what) {
  if (boney()) return part().remove();
  settle(); if (!needSel()) return;
  if (doc.mode === 'object') { const objs = doc.objs.filter(o => !doc.osel.has(o.id)); return commit({ ...doc, objs, osel: new Set(), active: objs.at(-1)?.id ?? null }, 'Deleted'); }
  meshEdit((m, s) => what === 'd' ? K.dissolve(m, s) : K.deleteElems(m, s, what), what === 'd' ? 'Dissolve' : 'Delete');
}
const slotOf = q => ({ name: q.name, color: q.color, ...(q.mat ? { mat: q.mat } : {}) });
function joinObjs() {
  settle(); const l = pickedObjs().filter(o => !bare(o)), a = active(); if (l.length < 2 || !doc.osel.has(a?.id) || bare(a)) return toast('Select two or more objects'); const Mi = matrixOf(a).invert(); if (l.every(o => o.curve)) return commit({ ...doc, objs: doc.objs.filter(o => o === a || !l.includes(o)).map(o => o === a ? { ...o, ...cv.weld(a, l.filter(o => o !== a), o => { const M = Mi.clone().multiply(matrixOf(o)); return p => apply(M, p); }) } : o), osel: new Set([a.id]) }, 'Curves joined'); let m = a.mesh; const have = [a, ...a.slots || []].map(slotOf), slotIn = q => { const k = JSON.stringify([q.color, q.mat || null]); let i = have.findIndex(h => JSON.stringify([h.color, h.mat || null]) === k); if (i < 0) i = have.push(slotOf(q)) - 1; return Math.min(i, 63); }, inked = l.some(o => o.vc), hue = inked ? [fitVC(a) || plainVC(m.v.length, a.color)] : null;
  for (const o of l) if (o !== a) { const M = matrixOf(o), bared = { ...o, id: -o.id, vc: fitVC(o) || undefined, mods: o.mods.filter(m => m.type !== 'subsurf') }, e = evalObj(bared); if (hue) hue.push(paletteOf(bared) || plainVC(e.v.length, o.color)); let q = { ...e, v: e.v.map(p => apply(Mi, apply(M, p))) }; if (M.determinant() * Mi.determinant() < 0) q = { ...q, f: q.f.map(K.flipped) }; { const to = [o, ...o.slots || []].map(slotIn); q = { ...q, f: q.f.map(f => { const g = K.like(f.slice(), f); g.mt = to[f.mt || 0] || undefined; return g; }) }; } m = K.concat(m, q); }
  let ink = null; if (hue) { ink = new Uint8Array(m.v.length * 4); let k = 0; for (const h of hue) { ink.set(h, k); k += h.length; } wearing.vc.set(m, { vc: ink, out: ink }); }
  const slots = have.length > 1 && have.length < 64 ? have.slice(1) : undefined; commit({ ...withObj(doc, a.id, { mesh: m }), objs: doc.objs.filter(o => o === a || !l.includes(o)).map(o => o === a ? { ...o, mesh: m, slots, ...(ink ? { vc: ink } : {}) } : o), osel: new Set([a.id]) }, 'Joined');
}
const patchPicked = (fn, label) => { settle(); const l = new Set(doc.mode !== 'object' ? [doc.active] : pickedObjs().map(o => o.id)); if (!l.size) return toast('Select an object first'); commit({ ...doc, objs: doc.objs.map(o => l.has(o.id) ? { ...o, ...fn(o) } : o) }, label); };
// Children keep their place when the object they hang from gets a new origin.
const patchHeld = (fn, label) => { settle(); const l = new Set(doc.mode !== 'object' ? [doc.active] : pickedObjs().map(o => o.id)); if (!l.size) return toast('Select an object first'); const next = { ...doc, objs: doc.objs.map(o => l.has(o.id) ? { ...o, ...fn(o) } : o) }; for (const o of next.objs) if (o.par && l.has(o.par.id)) { const M = matrixOf(o, doc).multiply(localM(doc.objs.find(q => q.id === o.id)).invert()), i = next.objs.indexOf(o); const one = { ...o, par: { ...o.par, inv: RG.ID } }; next.objs[i] = { ...o, par: { ...o.par, inv: anchor(one, next).invert().multiply(M).elements.slice() } }; } commit(next, label); };
const applyXf = () => patchHeld(o => { if (sign(o)) return {}; const M = localM(o); if (o.curve) return { ...cv.moved(o, p => apply(M, p)), pos: [0, 0, 0], quat: [0, 0, 0, 1], scl: [1, 1, 1] }; if (o.rig) return { rig: RG.transformRig(o.rig, M.elements), pos: [0, 0, 0], quat: [0, 0, 0, 1], scl: [1, 1, 1] }; let mesh = { ...o.mesh, v: o.mesh.v.map(p => apply(M, p)) }; if (M.determinant() < 0) mesh = { ...mesh, f: mesh.f.map(K.flipped) }; return { mesh, pos: [0, 0, 0], quat: [0, 0, 0, 1], scl: [1, 1, 1] }; }, 'Transform applied');
const originToGeo = () => patchHeld(o => { if (bare(o) || !o.mesh.v.length) return {}; const c = K.mean(o.mesh.v), M = localM(o); if (o.curve) return { ...cv.moved(o, p => K.sub(p, c)), pos: apply(M, c) }; return { mesh: { ...o.mesh, v: o.mesh.v.map(p => K.sub(p, c)) }, pos: apply(M, c) }; }, 'Origin moved to geometry');
/* modifiers */
const setMods = (o, mods, label, x = {}) => { settle(); commit({ ...withObj(doc, o.id, { mods, ...x }), ...(x.mesh ? { sel: S(doc.sel.mode) } : {}) }, label); };
function addMod(type, x = {}) {
  settle(); const o = active(); if (!o || bare(o)) return toast('Select a mesh object first'); let q = { ...X.makeMod(type, uid++, evalObj(o)), ...x }, patch = {}, label = X.TYPES[type].name + ' added';
  if (type === 'mirror' && (o.curve || o.mods.some(m => m.on))) q.cut = !o.curve || o.mesh.v.some(p => p[0] < -1e-3) && o.mesh.v.some(p => p[0] > 1e-3); else if (type === 'mirror' && o.mesh.v.some(p => p[0] < -1e-3) && o.mesh.v.some(p => p[0] > 1e-3)) { patch.mesh = K.bisect(o.mesh, 0); label = 'Mirror added. Model the +X half'; }
  if (type === 'subsurf' && o.shade === 'flat') patch.shade = 'smooth';
  if (type === 'boolean' && q.target == null) { const l = doc.mode === 'object' ? pickedObjs().filter(t => t !== o && !bare(t) && !leansOn(t, o.id)) : []; if (l.length) return boolSel('diff'); }
  const l = o.mods.map(m => ({ ...m, open: false })), sub = type === 'autocrease' ? l.findIndex(m => m.type === 'subsurf') : -1; if (sub >= 0) label += ' above Subdivision'; l.splice(sub < 0 ? l.length : sub, 0, q); setMods(o, l, label, patch);
}
// Active object with every other selected one as a cutter.
function boolSel(kind) {
  settle(); const o = active(), l = pickedObjs().filter(t => t !== o && !bare(t)); if (!o || bare(o) || !doc.osel.has(o.id) || !l.length) return toast('Select the cutters first, then the object to change'); if (l.some(t => leansOn(t, o.id))) return toast('One of those already uses this object');
  const ids = new Set(l.map(t => t.id)), add = l.map(t => ({ ...X.makeMod('boolean', uid++, o.mesh), op: kind, target: t.id, open: l.length === 1 })); layout.tab('mods');
  commit({ ...doc, objs: doc.objs.map(q => q === o ? { ...o, mods: [...o.mods.map(m => ({ ...m, open: false })), ...add] } : ids.has(q.id) ? { ...q, wire: true } : q) }, { diff: 'Cut', union: 'United', inter: 'Intersected' }[kind] + '. Move the cutter and it stays live');
}
function setMod(id, patch) {
  const o = active(), q = o.mods.find(m => m.id === id), mods = o.mods.map(m => m.id === id ? { ...m, ...patch } : m); let x = {};
  if (q.type === 'mirror' && 'axis' in patch && !q.cut && o.mesh.v.every(p => p[q.axis] > -1e-4)) { const h = K.bisect(K.mirror(o.mesh, q.axis), patch.axis); if (h.f.length) x.mesh = h; } // whole again, then halved the new way
  if (q.type === 'boolean' && patch.target != null) { settle(); return commit({ ...doc, objs: doc.objs.map(t => t === o ? { ...o, mods } : t.id === patch.target ? { ...t, wire: true } : t) }); } setMods(o, mods, undefined, x);
}
function applyMod(i) { // bakes this entry and everything before it, so the shape does not change
  settle(); const o = active(), memo = {}, mesh = X.evalStack(o.mesh, o.mods.slice(0, i + 1), { frame: doc.fr ?? 1, fps: doc.time?.fps || 24, target: id => { evalObj(o); return rels.get(o.id + '_' + id)?.out || null; } }, memo), C = fitVC(o); let ink = null; if (C) { let map = null, at = o.mesh; for (const s of memo.steps) for (const w of s.way || []) { map = carry(map, at, w.m, w.h); at = w.m; } ink = spread(map, C); wearing.vc.set(mesh, { vc: ink, out: ink }); } setMods(o, o.mods.slice(i + 1), i ? 'Applied' : X.TYPES[o.mods[0].type].name + ' applied', { mesh, ...(ink ? { vc: ink } : {}) });
}

function separateSel() {
  settle(); const o = active(), r = K.separate(o.mesh, doc.sel); if (!r) return toast('Select some of the faces first'); const made = { ...o, id: uid++, name: freeName(o.name), mesh: r.part };
  commit({ ...doc, objs: doc.objs.flatMap(q => q === o ? [{ ...o, mesh: r.rest }, made] : [q]), sel: S(doc.sel.mode) }, 'Separated into ' + made.name);
}
const bridgeSel = () => { if (needSel()) meshEdit(K.bridge, 'Bridge'); }, grow = more => { if (needSel()) commit({ ...doc, sel: K.growSel(active().mesh, doc.sel, more) }); };

/* files */
const cutter = o => o.wire && doc.objs.some(q => q.mods.some(m => m.on && m.type === 'boolean' && m.target === o.id)); // left out of exports
const worldParts = () => doc.objs.filter(o => !hid(o) && !bare(o) && !cutter(o)).map(o => { const M = matrixOf(o), m = posed(o), flip = M.determinant() < 0; return { name: o.name, mesh: { v: m.v.map(p => apply(M, p)), f: flip ? m.f.map(K.flipped) : m.f, e: m.e } }; });
let downloads = null; window.claude?.use?.('downloads').then(d => { downloads = d; }).catch(() => {});
async function saveFile(filename, data, done) { try { await downloads.save({ filename, data }); toast(done); return true; } catch (e) { toast(e?.code === 'declined' ? 'Save cancelled' : e?.code === 'host_unavailable' ? 'This app cannot save files. Open the page in a browser' : e?.code === 'rate_limited' ? 'Another save is still open' : 'Saving is not available here'); return false; } }
// Everything an exporter may want to know about each object, in its own space.
async function exportParts({ picked, mods: on = true, lights } = {}) {
  settle(); let l = doc.objs.filter(o => !hid(o) && !o.img && !cutter(o) && (lights || !bare(o)) && (!picked || doc.osel.has(o.id) || (doc.mode !== 'object' && o.id === doc.active))); const out = [], used = new Set(); if (lights) { const have = new Set(l.map(o => o.id)); for (const o of [...l]) { const g = o.skin && doc.objs.find(q => q.id === o.skin.rig); if (g && !have.has(g.id) && !hid(g)) { have.add(g.id); l.push(g); } } }
  const rigs = new Set(l.filter(o => o.rig).map(o => o.id));
  for (let o of l) {
    if (PATTERN_ON(o.mat?.pat) && o.mesh.f.length < 2e4 && !o.rig) { const x = bakePattern(o); if (x) { o = { ...o, id: -9e6 - o.id, ...x }; o.from = -9e6 - o.id; } }
    const q = { id: o.from ?? o.id, name: freeName(o.name, used), ...(o.par ? fromM(matrixOf(o)) : { pos: o.pos, quat: o.quat, scl: o.scl }), color: o.color, mat: o.mat, lamp: o.lamp, eye: o.eye, shade: o.shade, M: matrixOf(o) }; out.push(q); if (o.rig) q.rig = o.rig; if (bare(o)) continue;
    const skinned = lights && on && o.skin && rigs.has(o.skin.rig), rest = on ? evalObj(o) : o.mesh; q.mesh = skinned || !on ? rest : posed(o); const k = new Skin(q.mesh, o.shade), N = new Float32Array(k.count * 3); for (let i = 0; i < k.count; i++) { const n = K.norm([k.N[i * 4], k.N[i * 4 + 1], k.N[i * 4 + 2]]); N.set(K.len(n) ? n : [0, 0, 1], i * 3); } Object.assign(q, { P: k.P, N, index: k.index, V: k.V, R: k.R }); if (o.slots) { const by = bySlot(q.mesh, k.F, k.index); q.slots = o.slots.map(t => ({ ...t, name: freeName(t.name, used) })); if (by) { q.sorted = by[0]; q.groups = by[1]; } } if (k.T) { q.T = k.T.slice(); for (let i = 1; i < q.T.length; i += 2) q.T[i] = 1 - q.T[i]; } if (o.tex) { q.png = await toPNG(lays.whole(o)); if (o.lay) q.maps = await lays.maps(o); } { const C = on ? paletteOf(o) : fitVC(o); if (C) q.VC = C; }
    if (o.from !== undefined) memos.delete(o.id);
    if (skinned) { const g = doc.objs.find(x => x.id === o.skin.rig), sk = skinFor(o, rest), J = new Uint16Array(k.count * 4), W_ = new Float32Array(k.count * 4), at = new Map(g.rig.bones.map((b, i) => [b.id, i])); for (let i = 0; i < k.count; i++) { const v = (k.V ? k.V[i] : i) * 4; let s = 0; for (let j = 0; j < 4; j++) if (sk.W[v + j] && at.has(sk.I[v + j])) { J[i * 4 + j] = at.get(sk.I[v + j]); s += W_[i * 4 + j] = sk.W[v + j]; } if (s > 0) for (let j = 0; j < 4; j++) W_[i * 4 + j] /= s; else W_[i * 4] = 1; } q.skin = { rig: g.id, J, W: W_, to: matrixOf(g).invert().multiply(matrixOf(o)).elements.slice() }; }
  }
  if (lights && doc.objs.some(o => o.anim)) { // every frame written out, so IK and parents survive in other programs
    const t = { ...AN.TIME, ...doc.time }, n = Math.min(5000, t.end - t.start + 1), ob = new Map(l.map(o => [o.id, o])); for (const q of out) { q.track = []; if (q.rig) q.poses = []; }
    for (let i = 0; i < n; i++) { const d = AN.docAt(doc, t.start + i), by = new Map(d.objs.map(o => [o.id, o])); for (const q of out) { const o = by.get(q.id); q.track.push(fromM(matrixOf(o, d))); if (q.rig) q.poses.push(q.rig.bones.map(b => { const P = RG.pose(o.rig), M = P.get(b.id); return RG.split(P.has(b.parent) ? RG.mm(RG.inv(P.get(b.parent)), M) : M); })); } if (i % 60 === 59) await new Promise(r => setTimeout(r)); } out.fps = t.fps; void ob;
  }
  return out;
}
async function projectText() {
  settle(); const urls = new Map(), url = async t => { if (!urls.has(t.tiles)) urls.set(t.tiles, toCanvas(t).toDataURL('image/png')); return urls.get(t.tiles); }, d = pack(doc); for (const o of d.objs) if (o.tex) { if (o.lay) { o.tex = lays.whole(o); o.lay = packLayers(o.lay, o.tex); } const { w, h, base, tiles, under } = o.tex; o.tex = { w, h, base, png: await url(o.tex), ...(under ? { under: under === tiles ? true : await url({ w, h, tiles: under }) } : {}) }; }
  return JSON.stringify({ modler: 1, doc: d, view: { t: view.t, yaw: view.yaw, pitch: view.pitch, dist: view.dist } });
}
const saveProject = async () => { toast('Saving'); return saveFile('modler-project.json', await projectText(), 'Project saved'); };
// Pictures inside a project file become textures again.
async function thaw(o) { const t = o.tex, ok = u => typeof u === 'string' && /^data:image\/png;base64,/.test(u); if (!t) return; if (!ok(t.png) || !/^#[0-9a-f]{6}$/i.test(t.base)) throw 0; const open_ = async u => fromImage(await (await fetch(u)).blob(), t.base, 4096), a = await open_(t.png); if (!t.under) delete a.under; else if (t.under !== true) { if (!ok(t.under)) throw 0; const b = await open_(t.under); if (b.w === a.w && b.h === a.h) a.under = b.tiles; } o.tex = a; if (o.lay) { if (!Array.isArray(o.lay.list)) throw 0; o.lay = await openLayers(o.lay, a); delete a.under; } }
// A project file replaces the scene. New ids keep it apart from the scene that undo brings back.
async function openProject(file) {
  try {
    const j = JSON.parse(await file.text()); if (!j.modler || !j.doc) throw 0; const s = j.doc, at = uid, id = x => x == null ? x : x + at; if (s.objs.some(o => (o.img && !/^data:image\/(png|jpeg|webp);base64,/.test(o.img)) || !/^#[0-9a-f]{6}$/i.test(o.color) || !Number.isFinite(o.id) || (o.rig && !(Array.isArray(o.rig.bones) && o.rig.bones.length && o.rig.bones.every(b => Number.isInteger(b.id) && b.id > 0 && b.id < 65536 && [...b.head, ...b.tail].length === 6 && [...b.head, ...b.tail].every(Number.isFinite)))) || o.mesh.f.some(f => f.some(i => !o.mesh.v[i])))) throw 0; for (const o of s.objs) await thaw(o);
    s.objs = s.objs.map(o => ({ ...o, id: id(o.id), col: id(o.col), ...(o.par ? { par: { ...o.par, id: id(o.par.id) } } : {}), ...(o.skin ? { skin: { ...o.skin, rig: id(o.skin.rig) } } : {}), mods: (o.mods || []).map(m => ({ ...m, id: id(m.id), ...(m.target != null ? { target: id(m.target) } : {}) })) })); s.cols = (s.cols || []).map(c => ({ ...c, id: id(c.id) })); s.active = id(s.active); s.osel = s.osel.map(id); const d = unpack(s); if (!d) throw 0; commit(d, 'Project opened. Undo brings the old scene back'); if (j.view?.t?.length === 3) views.all({ t: j.view.t, dist: +j.view.dist || 9 }), flyTo({ t: j.view.t, yaw: +j.view.yaw || 0, pitch: +j.view.pitch || 0, dist: +j.view.dist || 9 });
  } catch { toast('That is not a Modler project file'); }
}
async function copyOBJ() { try { await navigator.clipboard.writeText(K.toOBJ(worldParts())); toast('OBJ copied. Paste it into a .obj file'); } catch { toast('The browser refused the clipboard'); } }
// Which way a picture stands: the quarter turns that make it face an axis.
const STAND = { Front: [0, 0], Right: [0, 90], Back: [0, 180], Left: [0, -90], Top: [-90, 0], Bottom: [90, 0] }, standQuat = k => { const Q = (x, y, z, a) => new T.Quaternion().setFromAxisAngle(new T.Vector3(x, y, z), a * Math.PI / 180); if (k === 'me') { const { right, up, back } = basis(); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(V3(right), V3(K.mul(back, -1)), V3(up))).toArray(); } const [x, z] = STAND[k]; return Q(0, 0, 1, z).multiply(Q(1, 0, 0, x)).toArray(); };
const nearestView = () => { const { back } = basis(); let i = 0; for (const k of [1, 2]) if (Math.abs(back[k]) > Math.abs(back[i])) i = k; return i === 0 ? back[0] > 0 ? 'Right' : 'Left' : i === 1 ? back[1] > 0 ? 'Back' : 'Front' : back[2] > 0 ? 'Top' : 'Bottom'; };
async function addImage(file) {
  try {
    const b = await createImageBitmap(file), k = Math.min(1, 2048 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); const a = c.width / c.height, alphaPic = /png|webp/.test(file.type), side = nearestView(), big = view.dist * FOV * .8 / Math.max(1, a * .7);
    const m = { v: [[-a, 0, -1], [a, 0, -1], [a, 0, 1], [-a, 0, 1]], f: [[0, 1, 2, 3]], e: [] }, o = newObj(freeName((file.name || 'Reference').replace(/\.[^.]+$/, '').slice(0, 40) || 'Reference'), m, { img: c.toDataURL(alphaPic ? 'image/webp' : 'image/jpeg', .88), alpha: .6, depth: 'back', pos: view.t.slice(), quat: standQuat(side), scl: [big, big, big] });
    commit({ ...doc, mode: 'object', objs: [...doc.objs, o], osel: new Set([o.id]), active: o.id }, 'Reference added, facing ' + side.toLowerCase()); layout.tab('surface');
  } catch { toast('That picture could not be opened'); }
}
async function openFiles(list) {
  settle(); const plans = [...list].filter(f => /\.json$/i.test(f.name)); if (plans.length) await openProject(plans[0]); const files = [...list].filter(f => !plans.includes(f)), pics = files.filter(f => /^image\//.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name)), rest = files.filter(f => !pics.includes(f)); for (const f of pics) await addImage(f);
  if (rest.length) { toast('Reading ' + (rest.length === 1 ? rest[0].name : rest.length + ' files')); await new Promise(r => setTimeout(r, 30)); importer.open(await IO.readModels(await Promise.all(rest.map(async f => [f.name, new Uint8Array(await f.arrayBuffer())])))); }
}
async function addParts(parts, colName) {
  const got = new Map(); for (const p of parts) if (p.pic && p.mesh.f.some(f => f.uv)) { if (!got.has(p.pic)) got.set(p.pic, await fromImage(new Blob([p.pic])).catch(() => null)); p.tex = got.get(p.pic); }
  settle(); const col = colName ? { id: uid++, name: colName.slice(0, 40), hidden: false } : null, used = new Set(doc.objs.map(o => o.name)), made = parts.map(p => newObj(freeName(p.name.slice(0, 60), used), p.mesh, { pos: p.pos, color: p.color || COLORS[0], ...(p.mat ? { mat: p.mat } : {}), ...(p.tex ? { tex: p.tex } : {}), ...(p.vc ? { vc: p.vc } : {}), shade: 'auto', col: col?.id })); if (!made.length) return;
  commit({ ...doc, mode: 'object', cols: col ? [...doc.cols, col] : doc.cols, objs: [...doc.objs, ...made], osel: new Set(made.map(o => o.id)), active: made[0].id }, 'Imported ' + (made.length === 1 ? made[0].name : made.length + ' objects')); frame(true);
}
$('open').addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; if (l.length) openFiles(l); });
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }); addEventListener('drop', e => { if (e.dataTransfer?.files.length) { e.preventDefault(); openFiles(e.dataTransfer.files); } });

/* ================= chrome ================= */
let toastT = 0; function toast(s) { const t = $('toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1500); }
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const btn = (cls, html, fn, label) => { const b = el('button', cls, html); b.type = 'button'; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; };

$('file').innerHTML = icon('menu'); $('seek').innerHTML = icon('search'); $('seek').addEventListener('click', () => finder.open()); $('side-btn').innerHTML = icon('side'); $('ol-find').innerHTML = icon('search'); $('ol-add').innerHTML = icon('addfolder');
document.querySelectorAll('#mode button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.m)));
for (const [k, n] of [['v', 'Vertex'], ['e', 'Edge'], ['f', 'Face']]) { const b = btn('seg', icon(k), () => setSelMode(k), n + ' select'); b.dataset.s = k; $('smode').append(b); }

/* left rail: hold for a moment, or tap to latch */
const modBtns = {};
{
  const box = $('mods').firstElementChild;
  box.append(btn('', icon('undo') + 'Undo', undo), btn('', icon('redo') + 'Redo', redo), el('hr'));
  for (const [k, n, tip] of [['shift', 'Shift', 'Shift: add to selection, or fine control while dragging'], ['snap', 'Snap', 'Snap to increments'], ['box', 'Box', 'Drag to box select'], ['xray', 'X-ray', 'See and select through'], ['prop', 'Soft', 'Proportional editing'], ['inv', 'Invert', 'Push in instead of out']]) {
    const b = el('button', '', icon(k) + n); b.type = 'button'; b.setAttribute('aria-label', tip); b.title = tip; modBtns[k] = b; if (k === 'inv') b.innerHTML = icon('invert') + n; box.append(b); let t = 0, was = false;
    const set = v => { mods[k] = v; k === 'inv' && draw(); b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); syncScene(); draw(); if (k === 'snap' && v) toast('Snaps to ' + SNAPS[snapOn].toLowerCase() + '. Change it under Cursor'); };
    b.flip = () => set(!mods[k]); b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } was = mods[k]; t = performance.now(); set(true); });
    b.addEventListener('pointerup', () => { if (performance.now() - t > 350) set(false); else set(!was); }); b.addEventListener('pointercancel', () => { const pen = () => G?.real || performance.now() - penAt < 300, end = () => { if (ptr.size && G?.real) return setTimeout(end, 60); set(was); }; if (pen()) end(); else setTimeout(() => pen() ? end() : set(was), 350); });
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(!mods[k]); } });
  }
}

/* right rail: tap to arm, or slide straight off the button */
const act = {
  clean: { n: 'Clean up', i: 'clean', menu: () => cleanMenu() }, otools: { n: 'Objects', i: 'layout', menu: () => objMenu() }, filters: { n: 'Filters', i: 'relax', menu: () => filterMenu() }, sym: { n: 'Symmetry', i: 'mirror', menu: () => symMenu() }, flips: { n: 'Mirror', i: 'mirror', menu: () => flipMenu() }, selby: { n: 'Select', i: 'box', menu: () => pickMenu() }, favs: { n: 'Favorites', i: 'star', menu: () => finder.menu() },
  add: { n: 'Add', i: 'add', menu: () => [...Object.entries(MT.SHAPES).map(([k, q]) => [/sphere|ico/.test(k) ? 'ball' : 'cube', q.name, () => addPrim(k)]), ...(doc.mode === 'object' ? [0, ['curve', 'Curve', () => openMenu(cv.menu(), $('tools'))], ['text', 'Text', () => cv.text()], ['empty', 'Empty', () => addEmpty('axes')], ['image', 'Reference image', () => pickPic('ref')], ['lamp', 'Point light', () => addLamp('point')], ['lamp', 'Spot light', () => addLamp('spot')], ['cam', 'Camera from this view', addCam], ['bones', 'Skeleton', () => openMenu(rig.makeMenu(), $('tools'))]] : [])] },
  curve: { n: 'Curve', i: 'curve', menu: () => cv.menu() }, curveSub: { n: 'Subdiv', i: 'sub', go: () => cv.subdivide() }, curveHandle: { n: 'Handles', i: 'handle', menu: () => cv.handleMenu() }, curveSmooth: { n: 'Smooth', i: 'relax', go: () => cv.smooth() }, curveShut: { n: 'Close', i: 'reset', go: () => cv.cyclic() }, delPoint: { n: 'Delete', i: 'del', go: () => cv.remove() },
  skel: { n: 'Skeleton', i: 'bones', menu: () => [...rig.makeMenu(), 0, ['bind', 'Bind to a skeleton', () => { const l = rig.bindMenu(); if (l) openMenu(l, $('tools')); }], ['link', 'Parent', () => openMenu(rig.parentMenu(), $('tools'))]] },
  key: { n: 'Key', i: 'key', go: () => { if (!timeline.open) layout.panel('time', true); rig.key(); } }, bind: { n: 'Bind', i: 'bind', menu: () => rig.bindMenu() }, ik: { n: 'IK', i: 'ik', menu: () => rig.ikMenu() }, boneSplit: { n: 'Split', i: 'split', go: () => rig.split() }, boneMirror: { n: 'Mirror', i: 'mirror', go: () => rig.mirror() }, delBone: { n: 'Delete', i: 'del', go: () => rig.remove() }, poseReset: { n: 'Rest', i: 'reset', go: () => rig.reset() }, poseCopy: { n: 'Copy', i: 'copy', go: () => rig.copy() }, posePaste: { n: 'Paste', i: 'dup', go: () => rig.paste(false) }, poseFlip: { n: 'Mirrored', i: 'flip', go: () => rig.paste(true) },
  seam: { n: 'Seam', i: 'seam', go: () => setSeams(edgeSel(), true) }, unseam: { n: 'Unseam', i: 'unseam', go: () => setSeams(edgeSel(), false) }, path: { n: 'Path', i: 'path', tog: () => pathOn, go: togglePath }, unwrap: { n: 'Unwrap', i: 'uv', go: () => uvRun(U.unwrap, isles) }, uvArrange: { n: 'Arrange', i: 'arrange', menu: uvArrange }, uvPack: { n: 'Pack', i: 'box', go: () => uvPack(true) }, verts: { n: 'Vertex', i: 'v', menu: vertMenu }, connect: { n: 'Connect', i: 'connect', go: connectSel }, vmerge: { n: 'Merge', i: 'merge', menu: mergeMenu }, vdis: { n: 'Dissolve', i: 'dissolve', go: () => remove('d') }, cursor3: { n: 'Cursor', i: 'cursor3', menu: cursorMenu, tog: () => placing }, align: { n: 'Align', i: 'layout', menu: () => [...'XYZ'].map((n, i) => ['move', 'Align ' + n, () => align(i)]) }, editing: { n: 'Edit', i: 'edit', go: () => setMode('edit') }, sculpting: { n: 'Sculpt', i: 'sculpt', go: () => setMode('sculpt') }, posing: { n: 'Pose', i: 'pose', go: () => setMode('pose') }, boning: { n: 'Bones', i: 'bones', go: () => setMode('bones') }, edges: { n: 'Edge', i: 'edges', menu: edgeMenu }, faces: { n: 'Face', i: 'faces', menu: faceMenu },
  uv: { n: 'UVs', i: 'uv', menu: () => doc.mode === 'edit' ? uvMenu() : [['uv', uved.open ? 'Close the UV editor' : 'Open the UV editor', () => uved.toggle()], 0, ...texMenu()] },
  dup: { n: 'Copy', i: 'dup', go: duplicateSel }, mod: { n: 'Modifier', i: 'wire', go: () => { layout.tab('mods', true); modTab.pick($('tools')); } },
  bool: { n: 'Boolean', i: 'bool', menu: () => [['bool', 'Difference', () => boolSel('diff')], ['bool', 'Union', () => boolSel('union')], ['bool', 'Intersect', () => boolSel('inter')]] },
  bridge: { n: 'Bridge', i: 'bridge', go: bridgeSel }, sub: { n: 'Subdivide', i: 'sub', go: () => subdiv() }, merge: { n: 'Merge', i: 'merge', go: () => merge() }, split: { n: 'Separate', i: 'split', go: separateSel }, join: { n: 'Join', i: 'cube', go: joinObjs }, hide: { n: 'Hide', i: 'noeye', go: () => patchPicked(() => ({ hidden: true }), 'Hidden') }, frame: { n: 'Frame', i: 'frame', go: () => frame() },
  fill: { n: 'Fill', i: 'fill', go: () => meshEdit(K.fill, 'Fill') },
  delObj: { n: 'Delete', i: 'del', go: () => remove() },
  del: { n: 'Delete', i: 'del', menu: () => [['v', 'Vertices', () => remove('v')], ['e', 'Edges', () => remove('e')], ['f', 'Faces', () => remove('f')], 0, ['merge', 'Dissolve', () => remove('d')]] },
  layers: { n: 'Layers', i: 'layers', go: () => layout.tab('layers', true) }, masks: { n: 'Mask ops', i: 'masks', menu: () => parts.maskMenu() }, veil: { n: 'Hide', i: 'noeye', menu: () => parts.hideMenu() }, parts: { n: 'Split', i: 'split', menu: () => parts.splitMenu() },
  weights: { n: 'Weights', i: 'weight', go: () => setMode('weight') }, vpFill: { n: 'Fills', i: 'taper', menu: () => vpaint.more() },
  more: { n: 'More', i: 'more', menu: () => doc.mode === 'vcol' ? vpaint.more() : doc.mode === 'curve' ? cv.more() : boney() || doc.mode === 'weight' ? rig.more() : doc.mode === 'paint' ? act.uv.menu() : doc.mode === 'sculpt' ? sculptMenu() : doc.mode === 'edit' ? [
    ['add', 'Add shape to mesh', () => openMenu(act.add.menu(), $('tools'))], ['dup', 'Duplicate', duplicateSel], ['sub', 'Subdivide', subdiv], ['merge', 'Merge at centre', merge], ['bridge', 'Bridge edge loops', bridgeSel], ['split', 'Split and separate', () => openMenu(parts.splitMenu(), $('tools'))], ['noeye', 'Hide and show', () => openMenu(parts.hideMenu(), $('tools'))], ['uv', 'UVs and seams', () => openMenu(uvMenu(), $('tools'))], ['v', 'Vertex tools', () => openMenu(vertMenu(), $('tools'))], ['edges', 'Edge tools', () => openMenu(edgeMenu(), $('tools'))], ['faces', 'Face tools', () => openMenu(faceMenu(), $('tools'))], ['path', 'Path select', togglePath], ['knife', 'Knife', () => startOp('knife')], ['slide', 'Edge slide', () => startOp('slide')], ['poke', 'Poke faces', () => meshEdit(MT.poke, 'Poke')], ['tris', 'Triangulate faces', () => meshEdit(MT.toTris, 'Triangulate')], ['fill', 'Tris to quads', () => meshEdit(MT.toQuads, 'Join triangles')], ['fatten', 'Shrink/fatten', () => startOp('fatten')], ['relax', 'Smooth vertices', () => startOp('relax')], ['merge', 'Merge by distance', () => meshEdit(m => { const r = K.mergeByDistance(m, .001); return r.merged ? { mesh: r.mesh, sel: S(doc.sel.mode) } : null; }, 'Merge')], ['mirror', 'Auto mirror', () => startOp('autoMirror')], ['mirror', 'Mirror the selection', () => openMenu(flipMenu(), $('tools'))], ['mirror', 'Symmetrize', symmetrize], ['clean', 'Clean up', () => openMenu(cleanMenu(), $('tools'))], ['spin', 'Spin', () => startOp('spin')], ['bisect', 'Bisect', () => startOp('bisect')], ['cursor3', '3D cursor, pivot and snap', () => openMenu(cursorMenu(), $('tools'))], 0,
    ['flip', 'Flip normals', () => meshEdit(K.flipFaces, 'Flip')], ['smooth', 'Recalculate normals', () => meshEdit(m => ({ mesh: K.recalcNormals(m) }), 'Recalculate')], 0, ['box', 'Select all or none', selectAll], ['box', 'Invert selection', invert], ['box', 'Select by', () => openMenu(pickMenu(), $('tools'))], ['add', 'Select more', () => grow(true)], ['box', 'Select less', () => grow(false)]] : [
    ['bool', 'Boolean', () => openMenu(act.bool.menu(), $('tools'))], ['wire', 'Add modifier', act.mod.go], ['wireobj', 'Display as wire or solid', () => patchPicked(o => ({ wire: !o.wire }))], ['link', 'Parent', () => openMenu(rig.parentMenu(), $('tools'))], ['bind', 'Bind to a skeleton', () => { const l = rig.bindMenu(); if (l) openMenu(l, $('tools')); }], ['cube', 'Join', joinObjs], ['split', 'Split into objects', () => openMenu(parts.splitMenu(), $('tools'))], ['ok', 'Apply transform', applyXf], ['down', 'Drop to floor', dropToFloor], ['layout', 'Align to active', () => openMenu([...'XYZ'].map((n, i) => ['move', 'Align ' + n, () => align(i)]), $('tools'))], ['frame', 'Set origin', () => openMenu(originMenu(), $('tools'))], ['cursor3', '3D cursor, pivot and snap', () => openMenu(cursorMenu(), $('tools'))], ['layout', 'Copy, arrange and select objects', () => openMenu(objMenu(), $('tools'))], ['clean', 'Clean up the mesh', () => openMenu(cleanMenu(), $('tools'))], ['mirror', 'Symmetrize', symmetrize], 0, ['smooth', 'Shade auto smooth', () => patchPicked(() => ({ shade: 'auto' }), 'Auto smooth')], ['cube', 'Shade flat', () => patchPicked(() => ({ shade: 'flat' }), 'Flat')], 0, ['eye', 'Unhide all', () => commit({ ...doc, objs: doc.objs.map(o => ({ ...o, hidden: false })), cols: doc.cols.map(c => ({ ...c, hidden: false })) }, 'All visible')], ['box', 'Select all or none', selectAll]] }
};
const dropToFloor = () => patchPicked(o => { const M = matrixOf(o), m = bare(o) ? o.mesh : posed(o); let z = Infinity; for (const p of m.v) z = Math.min(z, apply(M, p)[2]); if (o.rig) for (const p of rig.points(o)) z = Math.min(z, p[2]); return Number.isFinite(z) ? inWorld(o, doc, q => ({ ...q, pos: [q.pos[0], q.pos[1], q.pos[2] - z] })) : {}; }, 'On the floor');
const align = i => { const a = active(); if (!a || pickedObjs().length < 2) return toast('Select two or more objects'); const to = placeOf(a)[i]; patchPicked(o => inWorld(o, doc, q => { const pos = q.pos.slice(); pos[i] = to; return { ...q, pos }; }), 'Aligned on ' + 'XYZ'[i]); };
const pickBy = (fn, label) => { settle(); const o = active(), sel = o && fn(o.mesh, doc.sel); if (!sel) return toast('Select something first'); commit({ ...doc, sel }, sel.set.size ? label + ': ' + sel.set.size.toLocaleString('en') : 'Nothing matches'); };
const pickMenu = () => [...Object.entries(MT.LIKE).filter(([, q]) => q[0] === doc.sel.mode).map(([k, q]) => ['box', q[1], () => pickBy((m, s) => MT.similar(m, s, k), 'Similar')]), 0, ['v', 'Everything connected', () => pickBy((m, s) => s.set.size ? MT.linked(m, s) : null, 'Connected')], ['f', 'Flat neighbours', () => pickBy((m, s) => K.selFaces(m, s).size ? MT.flatLinked(m, s) : null, 'Flat')], ['e', 'Border of selection', () => pickBy((m, s) => K.selFaces(m, s).size ? MT.regionBorder(m, s) : null, 'Border')], 0, ['e', 'Sharp edges', () => pickBy(m => MT.sharpEdges(m), 'Sharp')], ['e', 'Open or bad edges', () => pickBy(m => MT.openEdges(m), 'Open')], ['f', 'Every other face', () => pickBy(MT.checker, 'Checker')], ['box', 'Random half', () => pickBy(MT.random, 'Random')], ['box', 'Every other one of the selection', () => pickBy(MO.nth, 'Every other')], 'By shape', ['f', 'Triangles', () => pickBy(m => MO.bySides(m, n => n === 3), 'Triangles')], ['f', 'More than four sides', () => pickBy(m => MO.bySides(m, n => n > 4), 'N-gons')], ['v', 'Poles', () => pickBy(MO.poles, 'Poles')], ['v', 'Loose points', () => pickBy(MO.looseV, 'Loose')], ['f', 'Faces inside the shape', () => pickBy(MO.inner, 'Inside')], 'By place', ...[0, 1, 2].flatMap(i => [1, -1].map(d => ['box', (d > 0 ? 'Plus ' : 'Minus ') + 'XYZ'[i] + ' side', () => pickBy((m, s) => MO.side(m, s.mode, i, d), 'Selected')])), ['f', 'Faces looking up', () => pickBy(m => MO.facing(m, 2, 1), 'Looking up')], ['f', 'Faces looking down', () => pickBy(m => MO.facing(m, 2, -1), 'Looking down')]];
const subdiv = () => { if (needSel()) meshEdit(K.subdivide, 'Subdivide'); }, merge = () => { if (needSel()) meshEdit(K.mergeVerts, 'Merge'); };
const OPI = { gridFill: 'grid', spin: 'spin', bisect: 'bisect', wall: 'fatten', wiref: 'wire', filter: 'relax', strew: 'prop', crease: 'crease', vslide: 'vslide', vbevel: 'vbevel', rip: 'rip', esplit: 'split', autoMirror: 'mirror', sphere: 'sphere', shear: 'shear', jitter: 'prop', extrudeOpen: 'extrude',  curveExtrude: 'extrude', curveDraw: 'pencil', boneExtrude: 'extrude', boneAdd: 'drawbone', offset: 'offset', slide: 'slide', move: 'move', rotate: 'rotate', scale: 'scale', extrude: 'extrude', inset: 'inset', bevel: 'bevel', loopcut: 'loop', knife: 'knife', fatten: 'fatten', relax: 'relax' }, SHORT = { crease: 'Crease', vslide: 'V slide', vbevel: 'V bevel', esplit: 'Split', autoMirror: 'Mirror',  curveDraw: 'Draw', fatten: 'Fatten', slide: 'Slide', boneAdd: 'Draw', offset: 'Offset' };
let railMode = '';
function buildRail() {
  const box = $('tools').firstElementChild; box.textContent = ''; railMode = doc.mode;
  for (const k of layout.tools(doc.mode)) {
    if (!k) { box.append(el('hr')); continue; }
    if (k[0] === '~') { const n = k.slice(1), q = BRUSHES[n], b = btn('', icon(q.icon) + q.name, () => { SC.brush = n; keepSC(); syncTools(); syncOp(); }); b.dataset.brush = n; box.append(b); continue; }
    if (k[0] === '^') { const n = k.slice(1), q = PAINTS[n], b = btn('', icon(q.icon) + q.name, () => setPaint(n)); b.dataset.paint = n; box.append(b); continue; }
    if (k[0] === '@') { const n = k.slice(1), q = VPAINTS[n], b = btn('', icon(q.icon) + q.name, () => vpaint.setBrush(n)); b.dataset.vp = n; box.append(b); continue; }
    if (k[0] === '%') { const n = k.slice(1), q = WEIGHTS[n], b = btn('', icon(q.icon) + q.name, () => rig.setBrush(n)); b.dataset.heat = n; box.append(b); continue; }
    box.append(toolBtn(k)); }
  fitRails();
}
function toolBtn(k, label) {
    if (act[k]) { const a = act[k], b = btn('', icon(a.i) + (label || a.n), () => { if (!a.menu) return a.go(); const l = a.menu(); if (l) openMenu(l, b); }); if (a.tog) b.dataset.tog = k; return b; }
    const b = el('button', '', icon(OPI[k]) + (label || SHORT[k] || OPS[k].name)); b.type = 'button'; b.dataset.op = k; let d = null; b.addEventListener('touchstart', e => { if (b.closest('.long') === null) e.preventDefault(); }, { passive: false }); // keeps the browser from claiming the slide
    b.addEventListener('pointerdown', e => { e.preventDefault(); closePops(); const same = op && op.phase === 'armed' && b.classList.contains('on'); if (same) return settle(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic */ } d = startOp(k) ? [e.clientX, e.clientY] : null; });
    b.addEventListener('pointermove', e => {
      if (!d || !op) return; const x = e.clientX, y = e.clientY;
      if (op.def.draw) return; if (op.type === 'loopcut') { if (Math.hypot(x - d[0], y - d[1]) > 40) previewLoop(x, y, e.pointerType === 'touch'); return; }
      if (op.phase === 'armed') { if (Math.hypot(x - d[0], y - d[1]) > 14) dragStart(x, y); } else if (op.phase === 'drag') dragTo(x, y, e.shiftKey);
    });
    b.addEventListener('pointerup', () => { if (d && op) { if (op.type === 'loopcut') { if (op.p.edge !== null) { op.phase = 'drag'; finishOp(); } } else if (op.phase === 'drag') finishOp(); } d = null; });
    b.addEventListener('pointercancel', () => { if (d) settle(); d = null; });
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startOp(k); } });
    return b;
}
const fitRails = () => layout.place();
function syncTools() { const t = op && op.phase !== 'done' ? op.type.replace('Open', '') : null; for (const b of $('tools').querySelectorAll('[data-op]')) b.classList.toggle('on', b.dataset.op === t); for (const b of $('tools').querySelectorAll('[data-brush]')) b.classList.toggle('on', b.dataset.brush === SC.brush); for (const b of $('tools').querySelectorAll('[data-paint]')) b.classList.toggle('on', b.dataset.paint === PC.brush); for (const b of $('tools').querySelectorAll('[data-heat]')) b.classList.toggle('on', b.dataset.heat === rig.WC.brush); for (const b of $('tools').querySelectorAll('[data-vp]')) b.classList.toggle('on', b.dataset.vp === vpaint.VC.brush); for (const b of $('tools').querySelectorAll('[data-tog]')) b.classList.toggle('on', act[b.dataset.tog].tog()); }

/* view buttons */
const perspB = btn('float2', icon('persp'), () => { view.ortho = !view.ortho; view.auto = false; syncView(); syncStats(); draw(); }, 'Perspective or orthographic');
let viewsB; $('view').append(perspB, btn('', icon('frame'), () => frame(), 'Frame selected'), viewsB = btn('', icon('views'), () => openMenu(views.kinds(), viewsB), 'Split the viewport')); const lookB = btn(rendered ? 'on' : '', icon('render'), () => setLook(!rendered), 'Rendered view'), wireB = btn('', icon('lines'), () => { setWires((wires + 1) % 3); toast(['Wireframe off', 'Wireframe over the surface', 'Wireframe only'][wires]); }, 'Wireframe: off, over the surface, on its own'); $('view').append(wireB, lookB); function setWires(n) { wires = n; if (spaces) spaces.note({ wires: n }); store.set('wires', n); wireB.classList.toggle('on', n > 0); syncScene(); draw(); } wireB.classList.toggle('on', wires > 0); const syncView = () => { perspB.innerHTML = icon(view.ortho ? 'ortho' : 'persp'); };

/* menus */
function openMenu(items, anchor) { // [icon, label, action], 0 for a rule; anchor: element or {left,top,right,bottom,height}
  closePops(); const m = $('menu'); m.textContent = '';
  m.classList.toggle('two', items.length > 16);
  for (const it of items) { if (!it) { m.append(el('hr')); continue; } if (typeof it === 'string') { const q = el('b'); q.textContent = it; m.append(q); continue; } const b = btn('', icon(it[0]), () => { closePops(); it[2](); }), t = el('span'); t.textContent = it[1]; b.append(t); m.append(b); }
  m.hidden = false; const a = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor, r = m.getBoundingClientRect(); const x = a.left > W / 2 ? a.left - r.width - 8 : a.top < 60 ? a.left : a.right + 8, y = a.top < 60 ? a.bottom + 6 : a.top + a.height / 2 - r.height / 2; m.style.left = clamp(x, 8, W - r.width - 8) + 'px'; m.style.top = clamp(y, 8, Math.max(8, H - r.height - 8)) + 'px';
}
function closePops() { picker?.close(); $('menu').hidden = true; $('pie').hidden = true; closePad(); }
addEventListener('pointerdown', e => { if (!$('menu').hidden && !e.target.closest('#menu')) $('menu').hidden = true; if (!$('picker').hidden && !e.target.closest('#picker,.ink')) picker.close(); if (padFor && !e.target.closest('#pad,.num')) closePad(); }, true);
const fileMenu = () => [
  ['open', 'Open project, model or image', () => $('open').click()], ['image', 'Add a reference image', () => pickPic('ref')], ...(downloads ? [['save', 'Export', () => exporter.open()], 0, ['save', 'Save project file', saveProject], ['image', 'Save picture', savePicture]] : []), ['copy', 'Copy OBJ text', copyOBJ], 0,
  ['cube', 'New scene', () => { settle(); commit({ ...freshDoc() }, 'New scene. Undo brings the old one back'); frame(true); }], ['layout', 'Arrange layout', () => layout.arrange(true)], ['pencil', 'Pen buttons and settings', penSheet], ['box', cursor.on ? 'Hide tools at the selection' : 'Show tools at the selection', () => { cursor.on = !cursor.on; }], ['search', 'Find a tool', () => finder.open()], ['star', 'Favorites', () => openMenu(finder.menu(), $('file'))], ['help', 'Gestures', () => { $('help').hidden = false; }]]; $('file').addEventListener('click', () => openMenu(fileMenu(), $('file')));

/* pen settings, with a pad that shows what the tablet really reports */
let penTab = 'model';
function penSheet() {
  const s = $('sheet'), d = el('div'), save = () => store.set('pen', JSON.stringify(penCfg)); s.textContent = ''; s.append(d); const h = el('h1'); h.textContent = 'Pen'; d.append(h);
  const row = (n, opts, get, set) => { const r = el('div', 'row'), l = el('label'), q = el('div', 'chips'); l.textContent = n; for (const [v, t] of opts) q.append(btn(v === get() ? 'on' : '', t, () => { set(v); save(); penSheet(); })); r.append(l, q); d.append(r); };
  row('Pen drag', [['box', 'Box'], ['lasso', 'Lasso'], ['grab', 'Grab'], ['orbit', 'Orbit']], () => penCfg.drag, v => { penCfg.drag = v; }); row('Use as pen', [[false, 'Pens only'], [true, 'Any single touch']], () => penCfg.always, v => { penCfg.always = v; });
  row('Sculpt', [['s', 'Strength'], ['z', 'Size'], ['b', 'Both'], ['n', 'Off']], () => SC.press, v => { SC.press = v; keepSC(); }); d.lastChild.firstChild.textContent = 'Pressure';
  {
    const h2 = el('b', 'cap'); h2.textContent = 'Button shortcuts'; d.append(h2); row('While', [['model', 'Modeling'], ['brush', 'Sculpting, painting']], () => penTab, v => { penTab = v; });
    for (const [k, n] of Object.entries(PARTS)) { const r = el('div', 'pbtn'), t = el('b'); t.textContent = n; r.append(t); for (const [w, cap] of [['tap', 'Click'], ['twice', 'Double click'], ['drag', 'Hold and drag']]) { const l = el('label'), q = el('select'), s_ = el('span'); s_.textContent = cap; for (const [v, name] of Object.entries(w === 'drag' ? DRAGS : TAPS)) { if (w === 'drag' && penTab === 'model' && /smooth|erase/.test(v) || w === 'drag' && penTab === 'brush' && /box|add|less|lasso|grab/.test(v)) continue; const o = el('option'); o.value = v; o.textContent = w === 'drag' ? name : name[0]; q.append(o); } q.value = pb.get(k, w, penTab); q.addEventListener('change', () => pb.put(penTab, k, w, q.value)); q.setAttribute('aria-label', n + ', ' + cap); l.append(s_, q); r.append(l); } d.append(r); }
    const lastB = el('p', 'seen'); lastB.textContent = pb.seen.n ? 'Last button seen: ' + pb.seen.n : 'No pen button seen yet. Hold the pen just above the test area and press its button.'; pb.watch.length = 0; pb.watch.push(n => { lastB.textContent = 'Last button seen: ' + n; }); d.append(lastB); d.append(btn('wide', 'Back to the standard shortcuts', () => { pb.reset(); penSheet(); }));
    const p = el('p'); p.textContent = 'A click works in the air, without touching the screen. If your tablet opens its own menu instead (Air command on a Galaxy tablet), change that in the tablet\'s S Pen settings.'; d.append(p);
  }  const pad = el('div', 'pad'), msg = el('span'), cv = el('canvas'); msg.textContent = 'Draw here to test your pen'; pad.append(cv, msg); d.insertBefore(pad, d.querySelector('.cap')); const g = cv.getContext('2d'); let at = null;
  const seen_ = {}, log = el('small'), count = e => { const k = e.type.replace('pointer', 'pen/finger ').replace('touch', 'touch ').replace('mouse', 'mouse '); seen_[k] = (seen_[k] || 0) + 1; log.textContent = Object.entries(seen_).map(([k, n]) => k + ' ' + n).join(', '); }; pad.append(log); for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'mousedown']) pad.addEventListener(t, count);
  const show = e => { const real = e.pointerType === 'pen', down = e.buttons > 0 || e.type === 'pointerdown'; msg.textContent = `${real ? 'Pen' : e.pointerType === 'touch' ? 'Reported as a finger' : 'Reported as ' + (e.pointerType || 'unknown')}, ${down ? 'pressure ' + e.pressure.toFixed(2) : 'hovering'}, tilt ${e.tiltX || 0}/${e.tiltY || 0}, size ${Math.round(e.width)}, buttons ${e.buttons}` + (e.pointerType === 'touch' ? '. If this was your pen, choose Any single touch above' : ''); };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch { /* synthetic */ } if (cv.width !== cv.clientWidth) { cv.width = cv.clientWidth; cv.height = cv.clientHeight; } at = [e.offsetX, e.offsetY]; show(e); });
  pad.addEventListener('pointermove', e => { show(e); if (!at) return; const b = pad.getBoundingClientRect(), q = [e.clientX - b.left, e.clientY - b.top]; g.lineCap = 'round'; line(g, at, q, '#ffd447', 1 + e.pressure * 9); at = q; }); for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, e => { at = null; if (t === 'pointercancel') msg.textContent = 'The system interrupted the stroke (' + e.pointerType + ')'; });
  d.append(btn('wide on', 'Done', () => { s.hidden = true; s.textContent = ''; })); s.hidden = false;
}

// A tapped tool must not keep the keyboard, or Enter would run it again instead of confirming.
addEventListener('click', e => { if (e.detail && document.activeElement?.closest?.('#tools,#mods,#quick,#smode,#mode,#view,#spaces')) document.activeElement.blur(); }, true);

/* pie menu */
let pie = null;
// Holding on something that is not selected picks it first, so the menu is about that thing.
function aimPie(x, y, touch) {
  settle(); if (doc.mode === 'edit' && active()) { const h = pickEdit(x, y, doc.sel.mode, touch); if (h !== null && !doc.sel.set.has(h)) commit({ ...doc, sel: { mode: doc.sel.mode, set: new Set([...(mods.shift ? doc.sel.set : []), h]) } }); }
  else if (doc.mode === 'object') { const id = pickObj(x, y, touch); if (id !== null && !doc.osel.has(id)) commit({ ...doc, osel: new Set([...(mods.shift ? doc.osel : []), id]), active: id }); }
}
const O_ = (k, n) => [OPI[k], n || OPS[k].name, () => startOp(k)], editPie = () => doc.sel.mode === 'v' ? [O_('extrude'), O_('vslide', 'Slide'), O_('vbevel', 'Bevel'), ['connect', 'Connect', connectSel], ['del', 'Delete', () => remove('v')], ['merge', 'Merge', () => openMenu(mergeMenu(), $('tools'))], ['fill', 'Fill', act.fill.go], O_('rip')]
  : doc.sel.mode === 'e' ? [O_('extrude'), O_('slide', 'Slide'), O_('bevel'), O_('loopcut'), ['del', 'Delete', () => remove('e')], ['bridge', 'Bridge', bridgeSel], ['fill', 'Fill', act.fill.go], O_('esplit', 'Split')]
  : [O_('extrude'), O_('inset'), O_('bevel'), O_('loopcut'), ['del', 'Delete', () => remove('f')], ['merge', 'Merge', merge], ['fill', 'Fill', act.fill.go], ['sub', 'Subdivide', subdiv]];
const pieItems = () => doc.mode === 'vcol' ? vpaint.pie() : doc.mode === 'curve' ? cv.pie() : boney() || doc.mode === 'weight' ? rig.pie() : doc.mode === 'paint' ? [...Object.entries(PAINTS).map(([k, b]) => [b.icon, b.name, () => setPaint(k)]), ['image', 'Texture', () => openMenu(texMenu(), $('tools'))]] : doc.mode === 'sculpt' ? Object.entries(BRUSHES).map(([k, b]) => [b.icon, b.name, () => { SC.brush = k; keepSC(); syncTools(); syncOp(); }]) : doc.mode === 'edit' ? editPie()
  : [['edit', 'Edit mesh', () => setMode('edit')], ['dup', 'Duplicate', duplicateSel], ['smooth', 'Smooth', () => patchPicked(() => ({ shade: 'auto' }), 'Auto smooth')], ['frame', 'Frame', frame], ['del', 'Delete', () => remove()], ['noeye', 'Hide', () => patchPicked(() => ({ hidden: true }), 'Hidden')], ['ok', 'Apply', applyXf], pickedObjs().length > 1 ? ['cube', 'Join', joinObjs] : O_('autoMirror')];
function openPie(x, y) {
  closePops(); settle(); const p = $('pie'); p.textContent = ''; const c = el('div'); const cx = clamp(x, 150, Math.max(150, W - 150)), cy = clamp(y, 130, Math.max(130, H - 130)); c.style.left = cx + 'px'; c.style.top = cy + 'px'; c.append(el('i')); pie = { x, y, cx, cy, items: pieItems(), pick: -1, btns: [] };
  pie.items.forEach((it, i) => { const a = i / 8 * Math.PI * 2, b = btn('', icon(it[0]) + it[1], e => { e.stopPropagation(); closePops(); it[2](); }); b.style.left = Math.sign(Math.round(Math.sin(a) * 9)) * (i % 2 ? 106 : 122) + 'px'; b.style.top = -Math.sign(Math.round(Math.cos(a) * 9)) * (i % 2 ? 60 : 114) + 'px'; c.append(b); pie.btns.push(b); });
  p.append(c); p.hidden = false;
}
function pieMove(x, y) { const dx = x - pie.x, dy = y - pie.y; pie.pick = Math.hypot(dx, dy) > 34 ? (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8 : -1; pie.btns.forEach((b, i) => b.classList.toggle('on', i === pie.pick)); }
function pieUp() { if (pie.pick >= 0) { const it = pie.items[pie.pick]; closePops(); it[2](); } }
$('pie').addEventListener('pointerdown', e => { if (!e.target.closest('button')) { e.preventDefault(); closePops(); } });

/* number fields: drag to scrub, tap for the keypad */
const fix = (f, v) => { if (f.int) v = Math.round(v); return clamp(v, f.min ?? -Infinity, f.max ?? Infinity); };
let padFor = null;
function numField(f, get, set, begin) {
  const e = el('div', 'num'), name = el('span'), out = el('output'); name.textContent = f.name; e.append(name, out); e.tabIndex = 0; e.setAttribute('role', 'spinbutton'); e.setAttribute('aria-label', f.name);
  const show = () => { out.textContent = n2(get()) + (f.unit || ''); e.setAttribute('aria-valuenow', get()); }; e.show = show; show(); let d = null;
  e.addEventListener('pointerdown', v => { v.preventDefault(); try { e.setPointerCapture(v.pointerId); } catch { /* synthetic */ } d = { x: v.clientX, v: get(), moved: false }; });
  e.addEventListener('pointermove', v => { if (!d) return; const dx = v.clientX - d.x; if (!d.moved) { if (Math.abs(dx) < 7) return; d.moved = true; d.x = v.clientX; begin?.(); return; } d.v += dx * f.step * (mods.shift || v.shiftKey ? .1 : 1); d.x = v.clientX; set(fix(f, d.v)); show(); });
  e.addEventListener('pointerup', () => { if (d && !d.moved) openPad(e, f, get, set, begin); d = null; }); e.addEventListener('pointercancel', () => { d = null; });
  e.addEventListener('keydown', v => { if (v.key === 'Enter') openPad(e, f, get, set, begin); else if (v.key === 'ArrowUp' || v.key === 'ArrowDown') { v.preventDefault(); begin?.(); set(fix(f, get() + (v.key === 'ArrowUp' ? 1 : -1) * (f.int ? 1 : f.step * 10))); show(); } });
  return e;
}
function openPad(e, f, get, set, begin) {
  closePad(); padFor = { e, s: '' }; e.classList.add('hot'); const p = $('pad'); p.textContent = ''; const out = el('output'); out.textContent = n2(get()); const g = el('div'); p.append(out, g);
  const key = k => { let s = padFor.s; if (k === '⌫') s = s.slice(0, -1); else if (k === '±') s = s[0] === '-' ? s.slice(1) : '-' + s; else if (k === 'ok') { const v = parseFloat(s); closePad(); if (Number.isFinite(v)) { begin?.(); set(fix(f, v)); e.show(); } return; } else if (k === '.' ? !s.includes('.') : s.length < 9) s += k; padFor.s = s; out.textContent = s || '0'; };
  padFor.key = key; for (const k of ['7', '8', '9', '⌫', '4', '5', '6', '±', '1', '2', '3', '.', '0', 'x', 'ok']) { const b = btn(k === 'ok' ? 'on' : '', k === 'ok' || k === 'x' ? icon(k) : k, () => k === 'x' ? closePad() : key(k), { '⌫': 'Backspace', '±': 'Change sign', x: 'Cancel', ok: 'Apply' }[k]); if (k === 'ok') b.style.gridColumn = 'span 2'; if (k === 'ok' || k === 'x') { b.style.display = 'grid'; b.style.placeItems = 'center'; } g.append(b); }
  p.hidden = false;
}
function closePad() { if (!padFor) return; padFor.e.classList.remove('hot'); padFor = null; $('pad').hidden = true; }

/* operator panel */
let opKey = '';
function syncOp() {
  if (!op && (boney() || doc.mode === 'weight')) return part().panel(); if (!op && doc.mode === 'vcol') return vpaint.panel(); if (!op && doc.mode === 'sculpt') return sculptPanel(); if (!op && doc.mode === 'paint') return paintPanel();
  const p = $('op'); if (!op) { p.hidden = true; opKey = ''; return; }
  const key = [op.type, knife.sig, mods.snap, snapOn, op.phase === 'done', op.p.radius > 0, undoStack.length].join(); p.hidden = false;
  if (key !== opKey || op !== p.op) {
    opKey = key; p.op = op; const mine = op; p.textContent = ''; const t = el('b'); t.textContent = op.def.name; p.append(t);
    if (op.phase !== 'done') { const h = el('p'); h.textContent = op.def.hint || 'Drag anywhere'; p.append(h); }
    if (op.def.axes) { const c = el('div', 'chips'); for (const k of op.def.axes) { const b = btn('', k === 'n' ? 'Normal' : k.toUpperCase(), () => setAxis(k)); b.dataset.a = k; if (AXC[k]) b.style.color = AXC[k]; c.append(b); } p.append(c); }
    if (op.phase === 'done' || op.type === 'loopcut' || op.def.armedFields) for (const f of op.def.fields) {
      if (f.when && !f.when(op)) continue;
      if (f.bool) { const b = btn('tog', f.name, () => { mine.p[f.k] = !mine.p[f.k]; b.classList.toggle('on', mine.p[f.k]); rerun(); }); b.classList.toggle('on', !!op.p[f.k]); p.append(b); }
      else p.append(numField(f, () => f.get ? f.get(mine.p) : mine.p[f.k], v => { f.set ? f.set(mine.p, v) : mine.p[f.k] = v; if (op === mine && op.phase === 'done') rerun(); }));
    }
    if (op.type === 'move' && op.phase !== 'done' && /^(object|edit)$/.test(doc.mode)) { const b = btn('tog' + (mods.snap ? ' on' : ''), 'Snap: ' + (mods.snap ? SNAPS[snapOn] : 'off'), () => openMenu([[mods.snap ? 'x' : 'ok', 'Off', () => { mods.snap = false; modBtns.snap.classList.remove('on'); opKey = ''; refresh(); }], ...snapMenu()], b)); p.append(b); }
    if (op.phase !== 'done' && op.def.solve && !op.def.draw) { const b = btn('tog' + (op.slow ? ' on' : ''), 'Slow', () => { mine.slow = !mine.slow; b.classList.toggle('on', mine.slow); b.setAttribute('aria-pressed', !!mine.slow); draw(); }, 'Ten times finer, the same as holding Shift'); p.append(b); }
    if (op.type === 'knife') { p.querySelector('p').id = 'kn-hint'; for (const [t, on, go, tip] of [['New cut', knife.chain, () => knife.end(), 'Ends this line of cuts, so the next tap starts a separate one'], ['Undo cut', knife.busy, () => knife.back(), 'Takes back the last point']]) { const b = btn('tog', t, go, tip); b.disabled = !on; p.append(b); } const ends = el('div', 'ends'); p.append(ends); ends.append(btn('ico', icon('x'), cancelOp, 'Cancel, drops the cuts'), btn('ico', icon('ok'), knifeDone, 'Make the cuts')); knifeHint(); return; }
    const ends = el('div', 'ends'); p.append(ends); ends.append(btn('ico', icon(/curveDraw/.test(op.type) ? 'ok' : 'x'), () => op.phase === 'done' ? undo() : cancelOp(), op.phase === 'done' ? 'Undo this' : /curveDraw/.test(op.type) ? 'Done' : 'Cancel')); if (op.phase === 'done') ends.append(btn('ico', icon('ok'), () => { op = null; refresh(); }, 'Done'));
  }
  for (const b of p.querySelectorAll('[data-a]')) { const on = b.dataset.a === op.p.axis; b.classList.toggle('on', on); } for (const n of p.querySelectorAll('.num')) n.show();
}

function knifeHint() { const h = $('kn-hint'); if (h && op?.type === 'knife') h.textContent = knife.chain ? 'Tap the next point' + (knife.count ? ', ' + knife.count + (knife.count > 1 ? ' cuts' : ' cut') + ' so far' : '') : knife.count ? knife.count + (knife.count > 1 ? ' cuts' : ' cut') + '. Tap or drag for another' : op.def.hint; }

/* side panel */
$('side-btn').addEventListener('click', () => layout.toggleDock());
let ptrScrub = false, propSig = ''; addEventListener('pointerdown', e => { if (e.target.closest?.('#props .num')) ptrScrub = true; }, true); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { ptrScrub = false; }, true);
function beginScrub() { settle(); undoStack.push(doc); redoStack = []; op = null; }
function syncProps(force) {
  const s = $('props'), o = active(); if (!layout.visible('props')) return; const sig = layout.tabNow === 'scene' ? 'scene' + JSON.stringify([rendered, { ...WORLD, ...doc.world }.sky, { ...WORLD, ...doc.world }.back, { ...WORLD, ...doc.world }.floor, shadeNow, shotCfg, !!downloads]) : o ? [rendered, o.lamp?.kind, !!o.eye, o.empty, cv.sig(o), doc.osel.size > 1, o.id, layout.tabNow, o.name, o.shade, o.color, !!o.img, o.img && o.quat.join(), o.depth, o.flip, o.only, o.locked, o.tex && o.tex.w + 'x' + o.tex.h, U.hasUV(o.mesh), rig.sig(o), !!downloads, !!o.wire, !!o.vc, doc.mode, doc.mode === 'edit' && doc.sel.set.size > 0, layout.tabNow === 'surface' && !bare(o) ? matTab.sig(o) : '', layout.tabNow === 'mods' ? modTab.sig(o) : '', layout.tabNow === 'layers' ? lays.sig(o) : ''].join('|') : ''; if (ptrScrub || (sig === propSig && !force)) { s.querySelectorAll('.num').forEach(n => n.show()); modTab.notes(o); lays?.thumbs(); return; }
  propSig = sig; const top = s.scrollTop; s.textContent = ''; const h = t => { const e = el('h2'); e.textContent = t; s.append(e); }; if (layout.tabNow === 'scene') { sceneTab(s, h); s.scrollTop = top; return; } if (!o) { const p = el('p', 'none'); p.textContent = 'Select an object to see its properties'; s.append(p); return; }
  const cur = () => active() || o, put = patch => { doc = autoKey(undoStack.at(-1) || doc, withObj(doc, o.id, patch)); changed(); }, set1 = patch => { settle(); commit(withObj(doc, o.id, patch)); }; const row = (label, ...kids) => { const r = el('div', 'row'); if (label) { const l = el('label'); l.textContent = label; r.append(l); } r.append(...kids); s.append(r); };
  const tab = layout.tabNow, chips = (opts, val, fn) => { const c = el('div', 'chips'); for (const [v, n] of opts) { const b = btn(v === val ? 'on' : '', n, () => fn(v)); c.append(b); } return c; };
  if (tab === 'mods') { modTab.draw(s, o); s.scrollTop = top; return; } if (tab === 'layers') { lays.draw(s, o); s.scrollTop = top; return; }
  if (tab === 'object') {
  const nm = el('input'); nm.type = 'text'; nm.id = 'obj-name'; nm.maxLength = 60; nm.value = o.name; nm.setAttribute('aria-label', 'Object name'); nm.addEventListener('change', () => { if (nm.value.trim()) set1({ name: nm.value.trim() }); }); s.append(nm); rig.bonesTab(s, h, o);
  if (o.curve) cv.tab(s, h, o); if (o.rig && boney()) rig.tab(s, h, o); h('Transform'); const eul = q => { const e = new T.Euler().setFromQuaternion(new T.Quaternion(...q), 'XYZ'); return [e.x, e.y, e.z].map(v => v * 180 / Math.PI); };
  const tri = (label, step, get, set, unit) => { row(label); s.lastChild.className += ' cap'; const r = el('div', 'row'); for (let i = 0; i < 3; i++) r.append(numField(F('', 'XYZ'[i], step, { unit }), () => get()[i], v => { const a = get().slice(); a[i] = v; set(a); }, beginScrub)); s.append(r); };
  tri('Location', .01, () => cur().pos, v => put({ pos: v })); let er = eul(o.quat), eq = o.quat; tri('Rotation', .5, () => { if (cur().quat !== eq) { eq = cur().quat; er = eul(eq); } return er; }, v => { er = v; eq = new T.Quaternion().setFromEuler(new T.Euler(...v.map(x => x * Math.PI / 180), 'XYZ')).toArray(); put({ quat: eq }); }, '°'); tri('Scale', .005, () => cur().scl, v => put({ scl: v.map(x => x || 1e-4) }));
  if (!bare(o)) {
    const span = () => { const q = cur(), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const p of evalObj(q).v) for (let i = 0; i < 3; i++) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; } return lo.map((x, i) => Number.isFinite(x) ? hi[i] - x : 0); }, dims = () => { const q = cur(), m = evalObj(q); if (span.m !== m) { span.m = m; span.s = span(); } return span.s.map((x, i) => x * Math.abs(q.scl[i])); };
    if (o.mesh.v.length) tri('Dimensions', .01, dims, v => { const q = cur(), s = (dims(), span.s); put({ scl: q.scl.map((x, i) => s[i] > 1e-9 ? Math.sign(x || 1) * Math.max(1e-4, v[i] / s[i]) : x) }); });
    if (doc.mode === 'edit' && doc.sel.set.size) { const mid = () => { const q = cur(), l = [...K.selVerts(q.mesh, doc.sel)]; return l.length ? K.mean(l.map(i => q.mesh.v[i])) : [0, 0, 0]; }; h('Selected'); tri('Middle, in the object', .01, mid, v => { const q = cur(), d = K.sub(v, mid()); put({ mesh: K.transformVerts(q.mesh, new Map([...K.selVerts(q.mesh, doc.sel)].map(i => [i, 1])), p => K.add(p, d), X.clipOf(q)) }); }); }
    h('Viewport'); row('Display', chips([[false, 'Solid'], [true, 'Wire']], !!o.wire, v => set1({ wire: v }))); }
  if (!(o.rig && boney())) rig.tab(s, h, o); s.scrollTop = top; return; }
  if (o.rig) { h('Colour'); swatches(); rig.tab(s, h, o); s.scrollTop = top; return; }
  if (o.img) { h('Image'); s.append(numField(F('', 'Opacity', .005, { min: .05, max: 1 }), () => cur().alpha ?? .6, v => put({ alpha: v }), beginScrub));
    h('Placement'); const face = v => set1({ quat: standQuat(v) }); row('Facing', chips([['Front', 'Front'], ['Right', 'Right'], ['Top', 'Top']], ['Front', 'Right', 'Top'].find(k => Math.abs(new T.Quaternion(...o.quat).dot(new T.Quaternion(...standQuat(k)))) > .99999), face)); row('', btn('wide', 'Turn to this view', () => face('me')), btn('wide', 'Look at it', () => { const n = K.norm(applyDir(matrixOf(active()), [0, -1, 0])), i = n.findIndex(x => Math.abs(x) > .999); if (i >= 0) axisView('xyz'[i], Math.sign(n[i])); else flyTo({ yaw: Math.atan2(n[0], -n[1]), pitch: Math.asin(clamp(n[2], -1, 1)), t: active().pos }); }));
    row('Depth', chips([['back', 'Behind'], ['mid', 'In place'], ['front', 'In front']], o.depth || 'back', v => set1({ depth: v }))); row('Show', chips([[false, 'Always'], [true, 'Straight on']], !!o.only, v => set1({ only: v }))); row('', btn('tog' + (o.flip ? ' on' : ''), 'Mirror', () => set1({ flip: !active().flip })), btn('tog' + (o.locked ? ' on' : ''), 'Lock', () => { const v = !active().locked; set1({ locked: v }); toast(v ? 'Locked. Taps go through it' : 'Unlocked'); })); s.scrollTop = top; return; }
  function swatches(now = o.color, pick = c => set1({ color: c })) { const sw = el('div', 'sw'); for (const c of COLORS) { const b = btn(c === now ? 'cur' : '', '', () => pick(c), 'Colour ' + c); b.style.background = c; sw.append(b); } const own = el('label', 'own' + (COLORS.includes(now) ? '' : ' cur')), ci = el('input'); ci.type = 'color'; ci.id = 'own-colour'; ci.value = now; ci.setAttribute('aria-label', 'Custom colour'); ci.addEventListener('change', () => pick(ci.value)); own.append(ci); sw.append(own); s.append(sw); }
  const field = (key, base, name, step, x) => numField(F('', name, step, x), () => ({ ...base, ...cur()[key] })[x.k], v => put({ [key]: { ...cur()[key], [x.k]: v } }), beginScrub), pair = (...l) => { const r = el('div', 'row'); r.append(...l); s.append(r); }, hint = () => { if (!rendered) s.append(btn('wide', 'Show in the Rendered view', () => setLook(true))); };
  if (o.eye) { h('Camera'); s.append(btn('wide on', 'Look through', () => lookThrough(active())), btn('wide', 'Move it to this view', () => { const { pos, quat, eye } = eyeNow(); set1({ pos, quat, eye }); toast('Camera moved'); })); s.scrollTop = top; return; }
  if (o.empty) { h('Empty'); for (const l of [Object.entries(EMPTIES).slice(0, 3), Object.entries(EMPTIES).slice(3)]) row('', chips(l, o.empty, k => set1({ empty: k, mesh: emptyMesh(k) }))); s.scrollTop = top; return; }
  if (o.lamp) {
    h('Light'); row('', chips(Object.entries(LAMPS).map(([k, q]) => [k, q.name.split(' ')[0]]), o.lamp.kind, k => set1({ lamp: { ...o.lamp, kind: k }, mesh: lampMesh(k) }))); pair(field('lamp', o.lamp, 'Power', .5, { k: 'power', min: 0, max: 1e5 }));
    if (o.lamp.kind === 'spot') pair(field('lamp', o.lamp, 'Angle', .3, { k: 'angle', min: 2, max: 170, unit: '°' }), field('lamp', o.lamp, 'Softness', .005, { k: 'soft', min: 0, max: 1 })); h('Colour'); swatches(); hint(); s.scrollTop = top; return;
  }
  h('Shading'); row('', chips([['flat', 'Flat'], ['auto', 'Auto'], ['smooth', 'Smooth']], o.shade, v => set1({ shade: v }))); h('Material'); matTab.slots(s); if (!o.tex || matTab.slot(o)) swatches(matTab.get(o).color, v => matTab.set({ color: v })); matTab.draw(s, h);
  h('Vertex colours'); row('', ...(doc.mode === 'vcol' ? [] : [btn('wide', o.vc ? 'Paint them' : 'Paint on the points', () => setMode('vcol'))]), ...(o.vc ? [btn('wide', 'Remove', () => set1({ vc: undefined }))] : [])); h('Texture'); { const e = active(), q = btn('wide', '', () => openMenu(texMenu(), q)); q.textContent = o.tex ? `${o.tex.w} × ${o.tex.h} px` : 'Add a texture'; if (o.tex) { const pic = el('div', 'thumb'); pic.append(texCanvas(o)); s.append(pic); } s.append(q); if (doc.mode !== 'paint') s.append(btn('wide', 'Paint on it', () => setMode('paint'))); s.append(btn('wide', o.lay ? 'Paint layers: ' + o.lay.list.length : 'Paint layers', () => layout.tab('layers'))); }
  if (doc.mode === 'object' && pickedObjs().length > 1) s.append(btn('wide', 'Copy to selected objects', () => { const a = active(); patchPicked(q => bare(q) ? {} : { color: a.color, mat: a.mat, ...(a.slots && !q.slots ? { slots: a.slots } : {}) }, 'Material copied'); })); hint(); s.scrollTop = top;
}

// Sky, sun, floor and pictures: settings of the scene, not of one object.
function sceneTab(s, h) {
  const W_ = () => ({ ...WORLD, ...doc.world }), w = W_(), put = p => { doc = { ...doc, world: { ...W_(), ...p } }; changed(); }, set1 = p => { settle(); commit({ ...doc, world: { ...W_(), ...p } }); }, row = (...k) => { const r = el('div', 'row'); r.append(...k); s.append(r); }, num = (n, k, step, x = {}) => numField(F('', n, step, x), () => W_()[k], v => put({ [k]: v }), beginScrub);
  const chips = (opts, val, fn) => { const c = el('div', 'chips'); for (const [v, n] of opts) c.append(btn(v === val ? 'on' : '', n, () => fn(v))); return c; };
  h('View'); row(chips([[false, 'Solid'], [true, 'Rendered']], rendered, setLook)); { const l = Object.entries(SHADES); if (!rendered) for (const q of [l.slice(0, 4), l.slice(4)]) row(chips(q, shadeNow, setShade)); }
  h('Sky'); row(chips(Object.entries(SKIES), w.sky, v => set1({ sky: v, ...{ studio: { sun: 2, high: 48, warm: .15 }, day: { sun: 3, high: 55, warm: .1 }, sunset: { sun: 2.6, high: 14, warm: .8 }, night: { sun: .7, high: 45, warm: -.3 } }[v] }))); row(num('Strength', 'fill', .01, { min: 0, max: 10 }), num('Turn', 'turn', .5, { unit: '°' }));
  h('Sun'); row(num('Strength', 'sun', .02, { min: 0, max: 50 }), num('Warmth', 'warm', .005, { min: -1, max: 1 })); row(num('Height', 'high', .3, { min: 2, max: 90, unit: '°' }), num('Direction', 'round', .5, { unit: '°' }));
  h('Backdrop'); row(chips(Object.entries(BACKS), w.back, v => set1({ back: v }))); row(chips([[true, 'Floor shadow'], [false, 'No floor']], w.floor, v => set1({ floor: v }))); row(num('Exposure', 'expo', .01, { min: .05, max: 8 }));
  h('Picture'); const again = () => { propSig = ''; syncProps(); }; row(chips([[1920, 'HD'], [3840, '4K']], shotCfg.size, v => { shotCfg.size = v; again(); }), chips([[false, 'Screen'], [true, 'Square']], shotCfg.square, v => { shotCfg.square = v; again(); }));
  if (downloads) s.append(btn('wide on', 'Save picture', savePicture)); else { const p = el('p', 'none'); p.textContent = 'Saving files is not available here. Take a screenshot instead'; s.append(p); }
}

/* panels that live in panels.js */
let matTab = null, spaces = null, camId = null; const eulOf = q => { const e = new T.Euler().setFromQuaternion(new T.Quaternion(...q), 'XYZ'); return [e.x, e.y, e.z].map(v => v * 180 / Math.PI); };
function seek(f, quick) { if (op && op.phase !== 'done') cancelOp(); op = null; doc = AN.docAt(doc, f); if (camId !== null) { const o = doc.objs.find(q => q.id === camId); if (o?.eye && (quick || timeline.playing)) { view.ortho = false; Object.assign(view, eyeView(o)); } } if (!quick) return refresh(); syncScene(); for (const n of $('props').querySelectorAll('.num')) n.show(); draw(); }
async function saveFrames() {
  const t = { ...AN.TIME, ...doc.time }, n = t.end - t.start + 1, was = doc; if (n > 600) return toast('That is ' + n + ' frames. Shorten the range to 600 or fewer'); const files = [], size = n > 200 ? 960 : 1280; toast('Drawing ' + n + ' frames');
  try { for (let i = 0; i < n; i++) { seek(t.start + i, true); if (camId !== null) syncCam(); const c = picture(size, shotCfg.square); files.push([`frame_${String(t.start + i).padStart(4, '0')}.png`, new Uint8Array(await (await new Promise(q => c.toBlob(q, 'image/png'))).arrayBuffer())]); if (i % 12 === 11) toast(`${i + 1} of ${n} frames`); await new Promise(q => setTimeout(q)); } } finally { doc = was; refresh(); }
  return saveFile('modler-frames.zip', IO.zip(files), 'Frames saved');
}
const knife = makeKnife({ T, get view() { return view; }, get PV() { return PV; }, get free() { return free; }, apply, applyDir, matrixOf, active, proj, rayAt, basis, editSpace, seen, rayMesh, faceOf, preview, toast, draw: () => draw(), through: () => through(), shift: () => mods.shift || shiftDown, angle: () => mods.snap, sync: () => { syncOp(); draw(); }, hint: () => {} });
const ctx = { shownMesh: o => shownMesh(o), get stroke() { return stroke; }, swap(next) { doc = next; changed(); }, dressed, fitMask, PC, keepPC, pickPic, texMenu: () => texMenu(), get canSave() { return !!downloads; }, toPNG, zip: l => IO.zip(l), openLayers: () => layout.tab('layers'),
  toolBtn, c3: () => c3of().slice(), get arranging() { return layout.arranging; }, T, withObj, newObj, freeName, matrixOf, anchor, world: o => freed(o), proj, rayAt, segDist, perPx, basis, view, posed, skinFor, flatOf, reach: (r, pr) => r * ({ z: 1, b: 1 }[SC.press] ? .35 + pr * 1.1 : 1), force, picked: () => pickedObjs(), startOp: (k, x) => startOp(k, x), syncTools: () => syncTools(), euler: eulOf, uneuler: v => new T.Quaternion().setFromEuler(new T.Euler(...v.map(x => x * Math.PI / 180), 'XYZ')).toArray(), get last() { return undoStack.at(-1) || doc; }, auto: (a, b) => autoKey(a, b), get op() { return op; }, get opKey() { return opKey; }, set opKey(v) { opKey = v; }, get look() { return rendered; }, setGizmo: k => { gizmoKind = k; }, commitRaw: (n, l) => commit(n, l, true), quick(next) { doc = next; if (stroke?.weight || stroke?.vpaint) { syncScene(); draw(); } else changed(); }, showBrush: () => { brushAt = { x: free.x + free.w / 2, y: midY(), still: true }; draw(); },
  uvArrange, panel: (k, v) => layout.panel(k, v), showPanel: (k, v) => k === 'uv' ? uved.show(v) : timeline.show(v), space: () => spaces.cur, ownSpace: () => spaces.own(), noteSpace: p => spaces.note(p), modeNames: MODES, setLook, setWires, enter,
  modesOf, layoutTab: k => layout.tab(k), get pen() { return penNow; }, bakePattern, fitVC, mapOf, paletteOf, apply, texToVC, vcToTex, density: () => [['sub', 'Subdivide the mesh', denser], 'Remesh evenly', ...remeshMenu()], get ink() { return PC.color; }, setInk: v => { PC.color = v; keepPC(); vpaint.panel(); }, usedInk: () => picker.used(PC.color), get picker() { return picker; },
  land, axisView, fly: flyTo, ball: wireBall, drawBall, pane: free, railPad: { l: 0, r: 0 }, turnPersp: () => perspB.click(), syncView: () => syncView(), syncStats: () => syncStats(), refit: () => layout.place(), syncCam, tightViews: () => { if (!views.many) return false; const r = views.rects()[0]; return r[2] < 570 && r[3] < 560; }, viewFit: () => views.fit?.(), viewLoad: s => views.load?.(s), viewState: () => views.state?.(), noteViews: () => layout.note('views', views.state()), eyes: () => doc.objs.filter(o => o.eye).map(o => [o.name, () => lookThrough(o)]),
  $, el, btn, icon, toast, clamp, store, numField, F, openMenu, closePops, hid, mods, get doc() { return doc; }, get W() { return W; }, get H() { return H; }, free: area, commit, settle, draw, frame, setMode, get mode() { return doc.mode; },
  quiet(next) { doc = next; changed(); }, newId: () => uid++, sync: () => { propSig = ''; syncProps(true); outliner.sync(true); }, rebuild: () => { buildRail(); syncTools(); }, duplicate: duplicateSel, removeObjs: () => remove(), addParts, finish: IO.finish, uvMenu, uvPack, texCanvas, evalObj, commitMesh: mesh => { settle(); commit(withObj(doc, doc.active, { mesh })); }, layoutPlace: () => layout.place(), redrawAll: () => { syncScene(); render(); }, like: K.like, exportParts, saveFile, addMod, setMod, setMods, applyMod, leansOn, bare, beginScrub, active, X, notesOf: o => memos.get(o.id)?.notes || {}, label: k => k[0] === '@' ? [VPAINTS[k.slice(1)].icon, VPAINTS[k.slice(1)].name] : k[0] === '%' ? [WEIGHTS[k.slice(1)].icon, WEIGHTS[k.slice(1)].name] : k[0] === '^' ? [PAINTS[k.slice(1)].icon, PAINTS[k.slice(1)].name] : BRUSHES[k.slice(1)] && k[0] === '~' ? [BRUSHES[k.slice(1)].icon, BRUSHES[k.slice(1)].name] : act[k] ? [act[k].i, act[k].n] : [OPI[k], SHORT[k] || OPS[k].name]
};
const parts = makeParts({ __proto__: ctx, act: active, get doc() { return doc; }, get sel() { return doc.sel; }, get carve() { return carve; }, commit, settle, toast, withObj, S, patchPicked, meshEdit, fitMask, freeName, newId: () => uid++, picked: () => pickedObjs(), openMenu, tools: () => $('tools'), setMode, setRegion, get region() { return region; }, brush: k => { SC.brush = k; keepSC(); syncTools(); syncOp(); }, matrixOf, apply, bare, separateSel, evalObj, mods, proj, draw: () => draw() });
lays = makeLayers(ctx); const outliner = makeOutliner(ctx), layout = makeLayout(ctx), importer = makeImport(ctx), modTab = makeModifiers(ctx), uved = makeUVEditor(ctx), matTab_ = matTab = makeMatTab(ctx), picker = makePicker(ctx), exporter = makeExport(ctx); ctx.uvResize = () => uved.resize(); ctx.timeResize = () => timeline?.resize(); cv = makeCurves(ctx); cursor = makeCursor(ctx); rig = makeRig(ctx); vpaint = makeVPaint(ctx); views = makeViews(ctx);
tctx = Object.assign(Object.create(ctx), { auto: false, loop: true, commit: (n, l) => commit(n, l, true), seek, setKeys: () => rig.key(), keyMenu: () => [['key', 'Location, rotation and scale', () => rig.key()], ['move', 'Location', () => rig.key(['pos'])], ['rotate', 'Rotation', () => rig.key(['quat'])], ['scale', 'Scale', () => rig.key(['scl'])]], timeMenu: () => downloads ? [['image', 'Save the frames as pictures', saveFrames]] : [], camOn: () => camId !== null, camToggle: () => { if (camId !== null) { camId = null; return toast('Free view'); } const o = active()?.eye ? active() : doc.objs.find(q => q.eye); if (!o) return toast('Add a camera first: Add, Camera from this view'); camId = o.id; lookThrough(o); toast('Playback follows ' + o.name); }, showTime: v => layout.panel('time', v), played() { if (!timeline.playing) camId === null || syncStats(); },
  dropAnim() { settle(); const o = active(), one = boney() && doc.mode !== 'curve' && doc.bsel?.size ? new Set(rig.ids()) : null, hit = q => doc.mode === 'object' ? doc.osel.has(q.id) : q === o; commit({ ...doc, objs: doc.objs.map(q => { if (!hit(q) || !q.anim) return q; return { ...q, anim: one ? AN.clean(Object.fromEntries(Object.entries(q.anim).filter(([k]) => !one.has(parseInt(k)) || !k.includes(':')))) : undefined }; }) }, 'Animation removed', true); }, pickRow(row, add) { settle(); if (row.bone) { if (doc.mode !== 'pose') return setMode('pose', row.chs[0][0]); const s = new Set(add ? doc.bsel : []); s.add(String(row.bone)); return commit({ ...doc, bsel: s, bact: row.bone }); } if (row.obj && doc.mode === 'object') commit({ ...doc, active: row.obj, osel: new Set([...(add ? doc.osel : []), row.obj]) }); } });
// Every tool by name. Tools of other modes are listed too, and switch the mode first.
const finder = makeFind({ __proto__: ctx, groups() {
  const m = doc.mode, N = { edit: 'Edit', object: 'Object', sculpt: 'Sculpt', paint: 'Paint' }, here = (k, l) => [k, l], rail = k => { const q = ctx.label(k), far = m => doc.mode !== m; return m => [q[0], q[1], () => { if (far(m)) { setMode(m); if (doc.mode !== m) return; } const n = k.slice(1); if (k[0] === '~') { SC.brush = n; keepSC(); syncTools(); syncOp(); } else if (k[0] === '^') setPaint(n); else if (act[k]) act[k].menu ? openMenu(act[k].menu(), $('tools')) : act[k].go(); else startOp(k); }]; }, l = [];
  const o = active(), solid = o && !bare(o); if (ALL[m] && !N[m]) l.push(here(MODES[m]?.[0] || 'Tools', ALL[m].filter(k => k && !/^[@%]/.test(k)).map(k => rail(k)(m))));
  if (m === 'edit') l.push(['Edit', ALL.edit.filter(Boolean).map(k => rail(k)('edit'))], ['Edit', Object.keys(OPS).filter(k => OPS[k].edit && k !== 'extrudeOpen').map(k => [OPI[k], OPS[k].name, () => startOp(k)])], ['Vertex', vertMenu()], ['Edge', edgeMenu()], ['Face', faceMenu()], ['Merge', mergeMenu()], ['Select', pickMenu()], ['UV', uvMenu()], ['Delete', act.del.menu()]);
  if (m === 'object') l.push(['Object', ALL.object.filter(Boolean).map(k => rail(k)('object'))], ['Objects', objMenu()], ['Origin', originMenu()], ['Curve', cv.menu()], ['Boolean', act.bool.menu()]);
  if (m === 'sculpt') l.push(['Brush', ALL.sculpt.filter(Boolean).map(k => rail(k)('sculpt'))], ['Filter', filterMenu()], ['Mask', parts.maskMenu()], ['Remesh', remeshMenu()]);
  if (m === 'paint') l.push(['Brush', ALL.paint.filter(Boolean).map(k => rail(k)('paint'))], ['Add layer', lays.adders?.() || []], ['Texture', texMenu()]);
  if (/object|edit|sculpt/.test(m) && solid) l.push(['Clean up', cleanMenu()], ['Symmetry', symMenu()], ['Split', parts.splitMenu()], ['Hide', parts.hideMenu()]); if (/object|edit/.test(m)) l.push(['Mirror', flipMenu()], ['Add shape', act.add.menu()], ['Cursor, pivot, snap', cursorMenu()], ['More', act.more.menu()]);
  if (solid && /object|edit/.test(m)) l.push(['Modifier', Object.entries(X.TYPES).map(([k, t]) => [t.icon, t.name, () => { layout.tab('mods', true); addMod(k); }])]);
  for (const k of Object.keys(N)) if (k !== m && solid) l.push([N[k] + ' mode', ALL[k].filter(q => q && !/^(more|favs)$/.test(q)).map(q => rail(q)(k))]);
  l.push(['Workspace', spaces.list.map(s => ['layout', s.name, () => spaces.go(s.id)])], ['View', [['persp', 'Perspective or orthographic', () => perspB.click()], ['frame', 'Frame selected', () => frame()], ['lines', 'Wireframe', () => wireB.click()], ['render', 'Rendered view', () => setLook(!rendered)], ...[['Front', 'y', -1], ['Back', 'y', 1], ['Right', 'x', 1], ['Left', 'x', -1], ['Top', 'z', 1], ['Bottom', 'z', -1]].map(([n, a, d]) => ['cube', n + ' view', () => axisView(a, d)]), ...views.kinds()]], ['File', fileMenu()]); return l;
} });
timeline = AN.makeTimeline(tctx); layout.grips(timeline.edge, uved.edge);

function syncStats() {
  const o = active(), l = [view.label + (view.ortho ? ' orthographic' : ' perspective')];
  if (doc.mode === 'curve' && o?.curve) l.push(o.name, cv.status(o)); else if (boney() && o?.rig) { const n = rig.ids().length; l.push(o.name, `${n} of ${o.rig.bones.length} bones`); } else if (doc.mode === 'weight' && o) l.push(o.name, rig.boneOf()?.name || ''); else if (doc.mode === 'vcol' && o) l.push(o.name, o.mesh.v.length.toLocaleString('en') + ' points'); else if (doc.mode === 'paint' && o) l.push(o.name, o.tex ? `${o.tex.w} × ${o.tex.h} px` : ''); else if (doc.mode === 'sculpt' && o) l.push(o.name, o.mesh.v.length.toLocaleString('en') + ' points');
  else if (doc.mode === 'edit' && o) { const n = doc.sel.set.size, m = o.mesh, t = { v: m.v.length, e: K.edgeMap(m).size, f: m.f.length }; l.push(o.name, `${n} of ${t[doc.sel.mode]} ${{ v: 'vertices', e: 'edges', f: 'faces' }[doc.sel.mode]}`); } else { const f = doc.objs.reduce((a, o) => a + (hid(o) || bare(o) ? 0 : evalObj(o).f.length), 0); l.push(`${doc.osel.size} of ${doc.objs.length} object${doc.objs.length === 1 ? '' : 's'}`, f + ' faces'); }
  if (o && (doc.mode === 'edit' || brushy()) && veiled(o.mesh)) l.push((o.mesh.f.length - visible(o.mesh).f.length).toLocaleString('en') + ' faces hidden'); $('stats').textContent = l.join('\n');
}
function refresh() {
  const moved = railMode !== doc.mode; if (moved) buildRail(); { const can = barOf(active()); document.querySelectorAll('#mode button').forEach(b => { b.classList.toggle('on', b.dataset.m === (doc.mode === 'curve' ? 'edit' : doc.mode)); b.hidden = !can.includes(b.dataset.m); }); { const b = document.querySelector('#mode button.on'), q = b?.parentNode; if (b && q.scrollWidth > q.clientWidth + 1 && q.seen !== doc.mode) { q.seen = doc.mode; const r = b.getBoundingClientRect(), s = q.getBoundingClientRect(); q.scrollLeft += r.left - s.left - (s.width - r.width) / 2; } } } $('smode').hidden = doc.mode !== 'edit'; for (const b of $('smode').children) b.classList.toggle('on', b.dataset.s === doc.sel.mode);
  modBtns.prop.hidden = doc.mode !== 'edit'; modBtns.inv.hidden = doc.mode !== 'sculpt' && doc.mode !== 'weight'; for (const k of ['snap', 'box', 'xray']) modBtns[k].hidden = brushy(); if (!brushy()) brushAt = null; syncOp(); syncTools(); syncScene(); syncStats(); syncProps(); outliner.sync(); uved.sync(); timeline.sync(); if (moved) fitRails(); draw();
}

const k0 = e => { if (e.key === 'Escape' && layout.arranging) { layout.arrange(false); return true; } return layout.arranging || !$('sheet').hidden; };
/* ================= hardware keyboard ================= */
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return; if (k0(e)) return; const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, stop = () => e.preventDefault();
  if (padFor) { if (/^[0-9.]$/.test(k)) return stop(), padFor.key(k); if (k === '-') return padFor.key('±'); if (k === 'backspace') return padFor.key('⌫'); if (k === 'enter') return stop(), padFor.key('ok'); if (k === 'escape') return closePad(); }
  if (k === 'f3') { stop(); return finder.open(); } if (k === 'q' && !c && !e.altKey && !(op && op.phase !== 'done')) { stop(); return openMenu(finder.menu(), $('file')); }
  if (k === 'escape') { if (!$('help').hidden) return closeHelp(); closePops(); return op?.type === 'knife' ? cancelOp() : settle(); } if (c && k === 'z') { stop(); return e.shiftKey ? redo() : undo(); }
  if (k === 'g' && !c && op?.type === 'move' && op.phase !== 'done' && doc.mode === 'edit') { stop(); cancelOp(); return startOp('slide', { hover: true }); }
  if (op?.type === 'knife' && !c) { if (k === ' ' || k === 'enter') { if (e.target.tagName === 'BUTTON') e.target.blur(); stop(); return knifeDone(); } if (k === 'e') { stop(); return knife.end(); } if (k === 'c') { stop(); knife.opt.through = !knife.opt.through; opKey = ''; return syncOp(); } if (k === 'm') { stop(); knife.opt.mid = !knife.opt.mid; opKey = ''; return syncOp(); } }
  if (op && op.phase !== 'done') { if (k === 'enter' && e.target.tagName !== 'BUTTON') return finishOp(); if ('xyz'.includes(k) && op.def.axes) return setAxis(k); if (op.type !== 'loopcut' && op.phase === 'drag' && (/^[0-9.-]$/.test(k) || k === 'backspace')) { stop(); return typeNum(k === 'backspace' ? '⌫' : k); } }
  if (e.shiftKey && k === 'z' && !c) { stop(); return wireB.click(); } if (c && e.altKey && k === 'q') { stop(); return views.set(views.k === '4' ? '1' : '4'); } if (c && k === ' ') { stop(); return views.big(); }
  if (parts.key(k, e, c)) return stop();
  if (k === ' ' && e.target.tagName !== 'BUTTON' && !(op && op.phase !== 'done')) { stop(); return timeline.play(); } if (timeline.open && (k === 'arrowleft' || k === 'arrowright') && !e.target.closest?.('.num')) { stop(); return timeline.seek(timeline.now + (k === 'arrowleft' ? -1 : 1)); } if (c && (k === 'pagedown' || k === 'pageup')) { stop(); return spaces.step(k === 'pagedown' ? 1 : -1); }
  if (c && k === 'tab') { stop(); return active()?.rig ? setMode(doc.mode === 'pose' ? 'object' : 'pose') : active()?.skin ? setMode(doc.mode === 'weight' ? 'object' : 'weight') : undefined; }
  if (brushy()) { const Z = doc.mode === 'paint' ? PC : doc.mode === 'weight' ? rig.WC : doc.mode === 'vcol' ? vpaint.VC : SC; if (Z === vpaint.VC && k === 's' && !c) return vpaint.setBrush('pick'); if (Z === PC && k === 's' && !c) return setPaint('pick'); if (Z === PC && !c) { const q = { k: 'fill', x: 0, l: 'line', d: 'draw', e: 'erase', c: 'clone', g: 'grad', m: 1 }[k]; if (q === 0) return swapInk(); if (q === 1) { const o = active(), L = o.lay?.list.find(z => z.id === o.lay.act), n = L?.masks?.find(z => !z.gen); return n ? lays.choose(L.id, o.lay.on ? null : n.id) : toast('This layer has no mask to paint on'); } if (q) return setPaint(q); } if (k === '[' || k === ']') { Z.r = clamp(Math.max(Z.r + (k === ']' ? 1 : -1), 0) && Math.round(k === ']' ? Math.max(Z.r + 1, Z.r * 1.15) : Math.min(Z.r - 1, Z.r / 1.15)), 1, 400); keepSC(); keepPC(); rig.keep(); vpaint.keep(); for (const n of $('op').querySelectorAll('.num')) n.show(); return draw(); } if (k === 'tab') { stop(); return setMode('object'); } if (!(k === '.' || k === 'home' || e.code.startsWith('Numpad'))) return; }
  const go = t => { stop(); startOp(t, { hover: true }); }, edit = doc.mode === 'edit';
  if (e.shiftKey && !c && k === 's') { stop(); return openMenu(cursorMenu(), $('tools')); } if (edit && !(op && op.phase !== 'done')) { if (c && e.shiftKey && k === 'b') return go('vbevel'); if (e.shiftKey && !c && k === 'v') return go('vslide'); if (e.altKey && k === 'v') { ripFill = true; return go('rip'); } if (!c && k === 'v') { ripFill = false; return go('rip'); } if (!c && !e.altKey && k === 'j') { stop(); return connectSel(); } if (c && k === 'v') { stop(); return openMenu(vertMenu(), $('tools')); } }
  if (edit && c && k === 'b') return go('bevel'); if (edit && c && k === 'r') return go('loopcut'); if (c) return; if (k === 'z' && !(op && op.phase !== 'done')) return setLook(!rendered); if (k === 'tab') { stop(); return setMode(doc.mode !== 'object' ? 'object' : active()?.rig ? 'bones' : 'edit'); } if (doc.mode === 'curve') { if (k === 'e') return go('curveExtrude'); if (e.altKey && k === 'c') return cv.cyclic(); if (k === 'v') return openMenu(cv.handleMenu(), $('tools')); } else if (boney()) { if (e.altKey && 'grs'.includes(k)) return stop(), rig.reset(); if (k === 'e' && doc.mode === 'bones') return go('boneExtrude'); if (k === 'i' && doc.mode === 'pose') return rig.key(); } if (doc.mode === 'object' && k === 'i') return rig.key(); if (doc.mode === 'object' && k === 'p') return openMenu(rig.parentMenu(), $('tools'));
  if (e.shiftKey && k === 'd') { duplicateSel(); if (op?.phase === 'armed') { op.hover = true; dragStart(mouse.x, mouse.y); } return; } if (e.shiftKey && k === 'a') return openMenu(act.add.menu(), $('file'));
  if (c && k === 'm' && (edit || doc.mode === 'object')) { stop(); return openMenu(flipMenu(), $('tools')); }
  if (edit && k === 'k') { stop(); return startOp('knife'); } if (edit && e.altKey && k === 's') return go('fatten'); if (k === 'g') return go('move'); if (k === 'r') return go('rotate'); if (k === 's') return go('scale'); if (k === 'a') return selectAll(); if (k === '.' || k === 'home') return frame(); if (k === 'x' || k === 'delete') return edit ? openMenu(act.del.menu(), $('tools')) : remove();
  if (e.code.startsWith('Numpad')) { const v = { Numpad1: ['y', -1], Numpad3: ['x', 1], Numpad7: ['z', 1] }[e.code]; if (v) return axisView(v[0], c ? -v[1] : v[1]); if (e.code === 'Numpad5') return perspB.click(); }
  if (edit) { if (k === 'u') return openMenu(uvMenu(), $('tools')); if (e.altKey && k === 'e') return openMenu(edgeMenu(), $('tools')); if (e.shiftKey && k === 'e') return go('crease'); if (k === 'e') return go('extrude'); if (k === 'i') return go('inset'); if (k === 'f') return act.fill.go(); if (k === 'm') return openMenu(mergeMenu(), $('tools')); if (k === 'p') return separateSel(); if ('123'.includes(k)) return setSelMode('vef'[k - 1]); }
});

/* ================= start ================= */
$('gest').innerHTML = [['One finger', 'Orbit. Two fingers pan and zoom'], ['Tap', 'Select. Double-tap an edge for its loop, or a face for everything connected'], ['Pull the yellow handle', 'Extrude the selected face'], ['Views', 'The split button by the wireframe one puts two, three or four views side by side. Each has its own ball, name menu, frame and Only this view. Drag the line between them'], ['Workspaces', 'The tabs on top. Each keeps its own panels, tools and mode. Hold a tab to rename, copy or move it, + makes your own'], ['Tool button', 'Tap it, then drag anywhere. Or slide straight off the button in one move'], ['After a drag', 'Fix the numbers in the bottom panel: drag a field, or tap it to type'], ['Hold a finger still', 'Pie menu. Slide to a tool and let go'], ['Hold Shift', 'Add to the selection. While a tool is dragging, everything goes ten times slower. Slow in the bottom panel does the same without holding'], ['Flatten', 'Scale, pick an axis, then drag to the middle: at 0 the points line up on that axis. S, X, 0 on a keyboard'], ['Crease', 'Edge crease (Shift E) keeps edges sharp under a Subdivision modifier'], ['Two-finger tap', 'Undo. Three fingers redo'], ['Outliner', 'Drag an icon to reorder or file it in a collection. Double-tap a name to rename, hold it for more'], ['Your layout', 'Menu, then Arrange layout. Drag rails, view ball and panels where you want them'], ['Find a tool', 'The magnifier on top, or F3, finds every tool by name, also those of other modes. Tap a star to keep it under Favorites, which Q opens'], ['Sculpt', 'Drag on the model to sculpt, beside it to orbit. Shift smooths, Invert pushes in. Edge sets how the brush fades, Auto smooth softens while you work, and Filters change the whole model at once'], ['Wireframe', 'The cage button by the view ball: over the surface, on its own, off. Works in every mode'], ['UVs', 'The UV tab has seams, paths and unwrapping beside the UV editor. Path selects the shortest way between two taps'], ['Paint', 'Drag on the model to paint, beside it to orbit. Shift softens, X swaps the two colors. Brush tips, Steady, Scatter and Only selected faces are at the bottom of the Layers tab'], ['Paint layers', 'The Layers tab stacks paint, fills, pictures, patterns, groups and adjustments. Each layer has its own blend mode, opacity, masks and effects, and can carry roughness, metal and bump as well as color. Drag a picture to reorder'], ['Layer masks', 'Add mask, then paint white to show and black to hide. Masks can also come from worn edges, dents, height, light, selected faces or the sculpt mask'], ['References', 'Add, then Reference image. It faces the view you are in. Placement is in Surface'], ['Rigging', 'Add, then Skeleton. Fit the joints, tap Bind, then turn bones in Pose. Weights paints what each bone pulls'], ['Weights', 'Always in the mode bar. Without bones it offers a skeleton first. Set gives an exact value, Gradient fades along a drag, Mirror X does both sides, and the lock beside a bone keeps its weights'], ['Vertex paint', 'Colours on the points of the mesh, no UVs needed. More points hold finer colour: Fills, Add points'], ['Animation', 'Set a key, move to another frame, change something, key again. Auto keys every change. Drag diamonds to retime'], ['Modifiers', 'Their own tab in the side panel. Drag an icon to reorder. Select cutters, then the object, then Boolean'], ['Curves', 'Curve on the right rail. Edit moves the points and handles, Draw follows the pen, and pressing harder makes it thicker. Thickness is in the Object tab'], ['Materials', 'The Surface tab has presets, shaders and patterns. Add a second material there, then assign it to faces picked in Edit'], ['Cursor', 'A mouse or hovering pen says what it will do. A small bar under the selection holds the tools that fit it. Hold on any point, edge or face for its own pie'], ['Auto mirror', 'Cuts the object in half and mirrors it live. Pick the axis and side in the bottom panel'], ['3D cursor', 'Cursor in Object mode: place it, turn around it, and choose what Snap catches'], ['Mirror clipping', 'With Clipping on in the Mirror modifier, points stop at the middle and stay there'], ['Rendered view', 'The ball button by the view cube, or Z. Materials are in Surface, sky and sun in Scene'], ['New shapes', 'Set size and segments in the bottom panel right after adding one'], ['Pen', 'Taps select and drags box select, while fingers move the view. Menu, then Pen buttons and settings has lasso, grab and a pen test'], ['Pen button', 'Click it for the pie menu, twice for undo, hold it and drag to orbit. Choose your own shortcuts under Menu, Pen buttons and settings'], ['Knife', 'Tap point to point for a connected cut, or drag a line. Tap the last point again, or New cut, to start a separate one. It holds on to points and edges. The tick makes all the cuts, Undo takes back one'], ['Hide', 'H hides the selected faces, Shift H the rest, Alt H brings them back. In Sculpt, Hide works with a box or a lasso'], ['Masks', 'In Sculpt, paint with Mask (M) and the brushes leave those parts alone. Mask ops has box, lasso, invert, grow, soften and copying the mask to a new object'], ['Split and separate', 'Y splits the selection off inside the mesh. P makes separate objects from the selection, loose parts or materials'], ['Spin and Bisect', 'Spin turns the selection around the 3D cursor, as a skin or as copies. Bisect cuts along a line you drag and can clear and close one side'], ['Clean up', 'In Edit mode: doubles, loose points, holes, bent faces and normals, all at once or one at a time'], ['Objects', 'In Object mode: clear, copy to others, randomize, space evenly, mirror and select alike'], ['Keyboard', 'G R S E I, Ctrl B, Ctrl R, X Y Z, Tab and 1 2 3 work as in Blender']].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
function closeHelp() { $('help').hidden = true; store.set('seen', '1'); }
$('go').addEventListener('click', closeHelp); $('help').addEventListener('click', e => { if (e.target === $('help')) closeHelp(); });
function resize() {
  W = Math.max(1, innerWidth); H = Math.max(1, innerHeight); DPR = Math.min(devicePixelRatio || 1, 2.5); coarse = false; renderer.setPixelRatio(DPR); renderer.setSize(W, H, false); ov.width = W * DPR; ov.height = H * DPR; res.value.set(W, H); dpr.value = DPR; fitRails(); render();
}
let begun = false; const saved = await kv('readonly', s => s.get('doc'));
function start(data) {
  if (begun) return; begun = true; let d = null; try { d = unpack(data?.doc) || unpack(saved) || unpack(JSON.parse(store.get('doc'))); } catch { d = null; } if (d) doc = d; if (data?.view) Object.assign(view, data.view);
  if (!store.get('seen')) $('help').hidden = false; $('boot').remove(); refresh(); resize(); ctx.sync(); new ResizeObserver(resize).observe(document.body); document.fonts?.ready.then(() => { fitRails(); draw(); });
}
spaces = makeSpaces(ctx, layout);
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ doc: pack(settled()), view: { ...view } }));
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
// For automated checks.
window.modler = { finder, MO, SC, get views() { return views; }, cv, VT, cursor, get c3() { return c3of(); }, setPivot, setSnap, startOp, get placing() { return placing; }, joinObjs, vpaint, fitVC, paletteOf, mapOf, spaces, timeline, layout, rig, RG, AN, PL, posed, tctx, seek, commit: (n, l) => commit(n, l), setMode, mods, get rendered() { return rendered; }, scene, picture, T, renderer, draw, U, K, PC, get lays() { return lays; }, get boards() { return lays.boards; }, get cloneAt() { return cloneAt; }, get stroke() { return stroke; }, shown, uved, exporter, exportParts, exportGLB: async () => toGLB(await exportParts({ lights: true })), openProject, project: projectText, get wires() { return wires; }, get carve() { return carve; }, SC, memos, evalObj, get doc() { return doc; }, get op() { return op; }, view, proj, handles: () => handles, matrixOf, apply };
