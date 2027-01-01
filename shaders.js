// Material shaders: the extra surface settings, procedural patterns and toon shading that are
// added to three.js materials, and the same patterns in plain numbers so they can be baked.
export const SHADERS = { pbr: 'Principled', toon: 'Toon', flat: 'Flat' };
export const PATTERNS = { none: 'None', noise: 'Noise', marble: 'Marble', wood: 'Wood', voronoi: 'Voronoi', cells: 'Cells', wave: 'Wave', brick: 'Bricks', checker: 'Checker', dots: 'Dots', grad: 'Gradient' };
export const PAT = { k: 'none', c: '#3b2f2a', s: 3, d: 3, w: .5, x: .3, b: 0, r: 0 }; // kind, second colour, scale, detail, warp, sharpness, bump, roughness
const KIND = Object.keys(PATTERNS);

/* ---------- the patterns in numbers ---------- */
const H = (x, y, z) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const fl = Math.floor, cl = x => x < 0 ? 0 : x > 1 ? 1 : x, fr = x => x - fl(x), st = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function vn(x, y, z) { const i = fl(x), j = fl(y), k = fl(z), f = t => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - i), v = f(y - j), w = f(z - k), m = (a, b, t) => a + (b - a) * t; return m(m(m(H(i, j, k), H(i + 1, j, k), u), m(H(i, j + 1, k), H(i + 1, j + 1, k), u), v), m(m(H(i, j, k + 1), H(i + 1, j, k + 1), u), m(H(i, j + 1, k + 1), H(i + 1, j + 1, k + 1), u), v), w); }
function fbm(x, y, z, d) { let a = 0, k = .5, s = 0; for (let i = 0; i < d; i++) { a += vn(x, y, z) * k; s += k; k *= .5; x = x * 2 + 17.1; y = y * 2 + 5.3; z = z * 2 + 9.7; } return a / s; }
function vor(x, y, z) { const i = fl(x), j = fl(y), k = fl(z); let d = 9, id = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const X = i + a, Y = j + b, Z = k + c, p = X + H(X, Y, Z) - x, q = Y + H(Y + 57, Z, X) - y, r = Z + H(Z + 113, X, Y) - z, l = p * p + q * q + r * r; if (l < d) { d = l; id = H(X + 31, Y + 7, Z + 91); } } return [Math.sqrt(d), id]; }
// 0 shows the object's own colour, 1 the second colour. n is the surface normal.
export function patternAt(q, p, n) {
  const e = { ...PAT, ...q }, s = e.s, D = Math.round(e.d); let x = p[0] * s + 1e-3, y = p[1] * s + 1e-3, z = p[2] * s + 1e-3, f = 0; const wob = e.w ? (fbm(x + 3.7, y + 1.3, z + 8.1, D) - .5) * e.w * 4 : 0;
  if (e.k === 'noise') f = st(.25, .75, fbm(x + wob, y + wob, z, D)); else if (e.k === 'marble') f = Math.abs(Math.sin((x + y * .5 + z * .3 + wob * 2.5) * 1.5)) ** .6; else if (e.k === 'wood') f = fr(Math.hypot(x, y) * 1.5 + wob * .35 + vn(x * .3, y * .3, z * .1) * .6); else if (e.k === 'voronoi') f = cl(vor(x + wob * .3, y + wob * .3, z + wob * .3)[0]); else if (e.k === 'cells') f = vor(x + wob * .3, y + wob * .3, z + wob * .3)[1];
  else if (e.k === 'wave') f = Math.sin((x + wob) * 6.2832) * .5 + .5; else if (e.k === 'checker') f = (fl(x) + fl(y) + fl(z)) & 1; else if (e.k === 'dots') f = 1 - st(.3, .32, Math.hypot(fr(x) - .5, fr(y) - .5, fr(z) - .5)); else if (e.k === 'grad') f = cl(p[2] * s * .25 + .5 + wob * .15);
  else if (e.k === 'brick') { const a = Math.abs(n[0]), b = Math.abs(n[1]), c = Math.abs(n[2]); let u = x, v = z; if (c > a && c > b) v = y; else if (a > b) u = y; u += wob * .05; v = v * 2.2 + wob * .05; const row = fl(v), t = fr(u + (row & 1) * .5), w = fr(v); f = 1 - st(.02, .045, Math.min(t, 1 - t)) * st(.044, .099, Math.min(w, 1 - w)); }
  const g = .5 - e.x * .499; return e.x > 0 && !/checker|dots|brick|cells/.test(e.k) ? st(.5 - g, .5 + g, f) : f;
}

/* ---------- the same on the graphics card ---------- */
const GLSL = `uniform vec3 pc2;uniform vec4 pA;uniform vec4 pB;varying vec3 vPat;varying vec3 vPatN;
float pH(ivec3 p){int h=(p.x*374761393)^(p.y*668265263)^(p.z*1440662683);uint u=uint(h);u=(u^(u>>13))*1274126177u;return float((u^(u>>16))>>8)/16777215.;}
float pN(vec3 q){vec3 i=floor(q),f=q-i;f=f*f*f*(f*(f*6.-15.)+10.);ivec3 a=ivec3(i);
 return mix(mix(mix(pH(a),pH(a+ivec3(1,0,0)),f.x),mix(pH(a+ivec3(0,1,0)),pH(a+ivec3(1,1,0)),f.x),f.y),mix(mix(pH(a+ivec3(0,0,1)),pH(a+ivec3(1,0,1)),f.x),mix(pH(a+ivec3(0,1,1)),pH(a+ivec3(1,1,1)),f.x),f.y),f.z);}
float pF(vec3 q){float a=0.,k=.5,s=0.;for(int i=0;i<8;i++){if(float(i)>=pA.y)break;a+=pN(q)*k;s+=k;k*=.5;q=q*2.+vec3(17.1,5.3,9.7);}return a/s;}
vec2 pV(vec3 q){ivec3 c=ivec3(floor(q));float d=9.,id=0.;for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){ivec3 a=c+ivec3(x,y,z);vec3 r=vec3(a)+vec3(pH(a),pH(ivec3(a.y+57,a.z,a.x)),pH(ivec3(a.z+113,a.x,a.y)))-q;float l=dot(r,r);if(l<d){d=l;id=pH(a+ivec3(31,7,91));}}return vec2(sqrt(d),id);}
float pat(vec3 p){vec3 q=p*pA.x+1e-3;float f=0.,w=pA.z>0.?(pF(q+vec3(3.7,1.3,8.1))-.5)*pA.z*4.:0.;
#if PKIND==1
 f=smoothstep(.25,.75,pF(q+vec3(w,w,0.)));
#elif PKIND==2
 f=pow(abs(sin((q.x+q.y*.5+q.z*.3+w*2.5)*1.5)),.6);
#elif PKIND==3
 f=fract(length(q.xy)*1.5+w*.35+pN(q*vec3(.3,.3,.1))*.6);
#elif PKIND==4
 f=min(pV(q+w*.3).x,1.);
#elif PKIND==5
 f=pV(q+w*.3).y;
#elif PKIND==6
 f=sin((q.x+w)*6.2832)*.5+.5;
#elif PKIND==7
 vec3 a=abs(vPatN);vec2 u=a.z>a.x&&a.z>a.y?q.xy:a.x>a.y?q.yz:q.xz;u.x+=w*.05;u.y=u.y*2.2+w*.05;float r=floor(u.y);float t=fract(u.x+mod(r,2.)*.5),v=fract(u.y);f=1.-smoothstep(.02,.045,min(t,1.-t))*smoothstep(.044,.099,min(v,1.-v));
#elif PKIND==8
 f=mod(floor(q.x)+floor(q.y)+floor(q.z),2.);
#elif PKIND==9
 f=1.-smoothstep(.3,.32,length(fract(q)-.5));
#elif PKIND==10
 f=clamp(p.z*pA.x*.25+.5+w*.15,0.,1.);
#endif
#if PKIND<5||PKIND==6||PKIND==10
 if(pA.w>0.){float g=.5-pA.w*.499;f=smoothstep(.5-g,.5+g,f);}
#endif
 return f;}
`;
const BUMP = `{float hk=pB.x*.12/pA.x;vec3 sX=dFdx(-vViewPosition),sY=dFdy(-vViewPosition),R1=cross(sY,normal),R2=cross(normal,sX);float dt=dot(sX,R1);vec3 gr=sign(dt)*((pat(vPat+dFdx(vPat))-patV)*hk*R1+(pat(vPat+dFdy(vPat))-patV)*hk*R2);normal=normalize(abs(dt)*normal-gr*faceDirection);}`;
const TOON = `{vec3 bc=max(diffuseColor.rgb,vec3(.002));vec3 W=vec3(.2126,.7152,.0722);float l=1.-exp(-dot(totalDiffuse,W)/max(dot(bc,W),.002)*1.35),q=l*tS.x,fw=max(fwidth(q),.0005);float z=(floor(q)+smoothstep(1.-min(fw*1.5,.9),1.,fract(q)))/tS.x;outgoingLight=bc*mix(.1,1.2,z)+totalEmissiveRadiance;float sp=dot(totalSpecular,W);outgoingLight+=smoothstep(.55,.55+max(fwidth(sp),.01),sp)*(1.-roughnessFactor)*.8;}`;
// Adds the pattern to any material, and toon, flat and rim light to the physical one.
// Bumps with a true height, so that they look the same from near and far. Three.js flattens them as you come closer.
const DEEP = `#ifdef USE_BUMPMAP
uniform sampler2D bumpMap;uniform float bumpScale;
vec2 dHdxy_fwd(){vec2 a=dFdx(vBumpMapUv),b=dFdy(vBumpMapUv),s=max(1./vec2(textureSize(bumpMap,0)),max(abs(a),abs(b))*.75);float u=(texture2D(bumpMap,vBumpMapUv+vec2(s.x,0.)).x-texture2D(bumpMap,vBumpMapUv-vec2(s.x,0.)).x)/(2.*s.x),v=(texture2D(bumpMap,vBumpMapUv+vec2(0.,s.y)).x-texture2D(bumpMap,vBumpMapUv-vec2(0.,s.y)).x)/(2.*s.y);return bumpScale*vec2(u*a.x+v*a.y,u*b.x+v*b.y);}
vec3 perturbNormalArb(vec3 p,vec3 n,vec2 h,float f){vec3 X=dFdx(p),Y=dFdy(p),A=cross(Y,n),B=cross(n,X);float d=dot(X,A)*f;vec3 g=sign(d)*(h.x*A+h.y*B);return normalize(abs(d)*n-g);}
#endif`;
export function dress(mat, q, T, physical, deep) {
  const e = { ...PAT, ...q?.pat }, sh = physical ? q?.shader || 'pbr' : 'pbr', rim = physical ? q?.rim || 0 : 0, k = KIND.indexOf(e.k), key = [k, sh, rim > 0, k > 0 && e.b !== 0, k > 0 && e.r !== 0, ...(deep ? [1] : [])].join(), U = mat.userData.U ||= { pc2: { value: new T.Color() }, pA: { value: new T.Vector4() }, pB: { value: new T.Vector4() }, tS: { value: new T.Vector4() }, tR: { value: new T.Color() } };
  U.pc2.value.set(e.c); U.pA.value.set(e.s, Math.round(e.d), e.w, e.x); U.pB.value.set(e.b, e.r, q?.glow || 0, 0); U.tS.value.set(q?.steps ?? 3, rim, 0, 0); U.tR.value.set(q?.rimc || '#ffffff');
  if (mat.userData.key === key) return; const plain = mat.userData.key === undefined && key === '0,pbr,false,false,false'; mat.userData.key = key; if (plain) return; mat.needsUpdate = true; mat.customProgramCacheKey = () => 'modler' + key;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); let f = s.fragmentShader; if (deep) f = f.replace('#include <bumpmap_pars_fragment>', DEEP); let extra = sh === 'toon' || rim > 0 ? 'uniform vec4 tS;uniform vec3 tR;\n' : '';
    if (k > 0) {
      s.vertexShader = 'varying vec3 vPat;varying vec3 vPatN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat=position;vPatN=normal;'); extra += `#define PKIND ${k}\n` + GLSL;
      f = f.replace('#include <color_fragment>', '#include <color_fragment>\nfloat patV=pat(vPat);diffuseColor.rgb=mix(diffuseColor.rgb,pc2,patV);'); if (physical) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance=mix(totalEmissiveRadiance,pc2*pB.z,patV);');
      if (physical && e.r) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+(patV-.5)*2.*pB.y,.02,1.);'); if (physical && e.b) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP);
    }
    if (sh === 'toon') f = f.replace('#include <opaque_fragment>', TOON + '\n#include <opaque_fragment>'); if (sh === 'flat') f = f.replace('#include <opaque_fragment>', 'outgoingLight=diffuseColor.rgb;\n#include <opaque_fragment>');
    if (rim > 0) f = f.replace('#include <opaque_fragment>', 'outgoingLight+=tR*tS.y*pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),' + (sh === 'toon' ? '6.)*1.5;outgoingLight=min(outgoingLight,vec3(4.));' : '3.);') + '\n#include <opaque_fragment>');
    s.fragmentShader = extra + f;
  };
}

/* ---------- viewport shades ---------- */
export const SHADES = { studio: 'Studio', clay: 'Clay', wax: 'Wax', chrome: 'Chrome', pearl: 'Pearl', jade: 'Jade', normal: 'Normals' };
const made = {};
export function shadeTexture(k, T) { // small pictures of a lit ball
  if (made[k]) return made[k]; const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), S = { clay: [[150, 104, 80], [255, 214, 184], 1.1, 0], wax: [[70, 8, 8], [226, 62, 50], .9, .9], chrome: [[20, 22, 26], [250, 252, 255], 1, 1], pearl: [[120, 112, 128], [255, 250, 244], .8, .5], jade: [[12, 62, 48], [130, 214, 170], .8, .8] }[k], L = [-.45, .6, .66], N = (v => v.map(x => x / Math.hypot(...v)))([-.4, .72, .9]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let a = (x + .5) / n * 2 - 1, b = 1 - (y + .5) / n * 2, r = Math.hypot(a, b); if (r > .995) { a *= .995 / r; b *= .995 / r; r = .995; } const z = Math.sqrt(1 - r * r), i = (y * n + x) * 4; let q;
    if (k === 'normal') q = [a, b, z].map(v => (v * .5 + .5) * 255); else { const d = cl(a * L[0] + b * L[1] + z * L[2]), h = cl(a * N[0] + b * N[1] + z * N[2]), sp = h ** 60 * S[3] * 255, e = (1 - z) ** 3; let t = k === 'chrome' ? st(-.15, .12, b + Math.sin(a * 5) * .05) * (.55 + .45 * b) + st(.1, -.6, b) * .25 + e * .3 : (d ** S[2]) * .85 + .08 + e * (k === 'wax' || k === 'jade' ? .28 : .12); t = cl(t); q = S[0].map((v, j) => v + (S[1][j] - v) * t + sp + (k === 'pearl' ? Math.sin(z * 7 + j * 2.1) * 13 : 0)); }
    im.data[i] = q[0]; im.data[i + 1] = q[1]; im.data[i + 2] = q[2]; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return made[k] = t;
}
