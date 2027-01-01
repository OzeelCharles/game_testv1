// Monde : obstacles, tranchées, bâtiments destructibles, fortifications, végétation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { A, surf } from './assets.js';
import { Terrain } from './terrain.js';
import { Batch, fuse, caster, coarse } from './mesh.js';
import { Bati } from './bati.js';
import { Camp } from './base.js';
import { G, V, BIG, WORLD, HALF, PLAY_X, PLAY_Z, BASE_X, BASE_Z, inBase, clamp, lerp, rand, rng, fbm, vnoise, segDist, hyp, smooth, sat } from './core.js';

const CG = WORLD / 4, CM = CG - 1; // grille d'obstacles : cases de 4 m
const M4 = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), UP = V(0, 1, 0), ONE = V(1, 1, 1);

const yawQ = y => new THREE.Quaternion().setFromAxisAngle(UP, y);

/** UV en espace monde pour que les blocs voisins se raccordent. second : matière des faces intérieures et des cassures ; dirt : coulures et suie. */
function worldUV(mat, scale, second, dirt) {
  const m = mat.clone();
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vOut;').replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_INSTANCING
      { vec3 X=normalize(instanceMatrix[0].xyz),Y=normalize(instanceMatrix[1].xyz),Z=normalize(instanceMatrix[2].xyz),w=(instanceMatrix*vec4(position,1.)).xyz;
        vec2 u=abs(normal.x)>.5?vec2(dot(w,Z),dot(w,Y)):abs(normal.y)>.5?vec2(dot(w,X),dot(w,Z)):vec2(dot(w,X),dot(w,Y)); u*=${scale.toFixed(3)};
        vMapUv=u; vNormalMapUv=u; vRoughnessMapUv=u; vMetalnessMapUv=u; vOut=step(.5,normal.z)*step(.45,position.z)-step(.5,-normal.z)*step(.45,-position.z); }
      #endif`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vOut; uniform sampler2D map2,nor2; float dh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float dn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(dh(i),dh(i+vec2(1,0)),f.x),mix(dh(i+vec2(0,1)),dh(i+vec2(1,1)),f.x),f.y);}`), col = '#include <map_fragment>';
    if (second) {
      s.uniforms.map2 = { value: A.tex[second + '_diff'] }; s.uniforms.nor2 = { value: A.tex[second + '_nor'] }; col = 'vec4 sc=vOut>.5?texture2D(map,vMapUv):texture2D(map2,vMapUv*1.4); diffuseColor*=sc; if(vOut<-.5){ vec2 q=vMapUv*'+(1/scale).toFixed(3)+'; float a=dn(q*.7)*.4+dn(q*2.3)*.27+dn(q*7.)*.19+dn(q*21.)*.14, pl=smoothstep(.375,.392,a), g=.34+.4*dn(q*vec2(2.1,.5))+.2*dn(q*.9+3.)+.14*dn(q*23.); diffuseColor.rgb=mix(diffuseColor.rgb*(.72-.3*smoothstep(.3,.375,a)),mix(vec3(.3,.27,.22),vec3(.42,.41,.36),g)*(.55+.55*g),pl); }';
      f = f.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', '(vOut>.5?texture2D(normalMap,vNormalMapUv):texture2D(nor2,vNormalMapUv*1.4)*(vOut<-.5?vec4(.25,.25,1.,1.):vec4(1.))+(vOut<-.5?vec4(.375,.375,0.,0.):vec4(0.)))'));
    }
    if (dirt) col += `\n{ vec2 q=vMapUv*${(1 / scale).toFixed(3)}; float a=dn(q*.55)*.6+dn(q*vec2(3.1,.5))*.4, b=dn(q*.31+7.); diffuseColor.rgb*=mix(.66,1.14,a); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.3,.28,.27),smoothstep(.66,.86,b)*.85); diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11))),diffuseColor.rgb,.66)*.86; }`;
    s.fragmentShader = f.replace('#include <map_fragment>', col);
  };
  m.customProgramCacheKey = () => 'wuv' + scale + (second || '') + (dirt ? 'd' : ''); return m;
}

// ---------- Géométries ----------
const xf = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1))); return g; };
const box = (w, h, d, ...t) => xf(new THREE.BoxGeometry(w, h, d), ...t);
const cyl = (a, b, h, n, ...t) => xf(new THREE.CylinderGeometry(a, b, h, n), ...t);

// Finesse des sacs : détaillée de près, allégée au loin, minimale dans la passe d'ombres
const BAG = [10, 7], BAG_FAR = [6, 4], BAG_SH = [6, 3];
function bag(r, fin) {
  const g = new THREE.SphereGeometry(1, ...fin), p = g.attributes.position, s = r() * 9;
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const q = v => Math.sign(v) * Math.pow(Math.abs(v), 0.55); x = q(x); y = q(y); z = q(z); const n = 1 + 0.07 * Math.sin(x * 5 + s) * Math.cos(z * 6 + s); p.setXYZ(i, x * 0.3 * n, (y * 0.105 - Math.abs(x) * 0.012) * n, z * 0.175 * n); }
  // Toile de jute : chaque sac a sa teinte, plus sombre au ras du sac voisin
  g.computeVertexNormals(); const u = g.attributes.uv, a = r(), b = r(), k = 0.72 + r() * 0.42, w = r() * 0.12, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { u.setXY(i, u.getX(i) * 1.6 + a, u.getY(i) * 0.5 + b); const q = k * (0.62 + 0.38 * sat(0.5 + p.getY(i) * 5.5)); c[i * 3] = q; c[i * 3 + 1] = q * (1 - w * 0.5); c[i * 3 + 2] = q * (1 - w); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
function bagWall(len, rows, depth, seed, gap, fin = BAG) {
  const r = rng(seed), out = [], n = Math.round(len / 0.54);
  for (let j = 0; j < rows; j++) for (let k = 0; k < depth; k++) for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2 + (j & 1 ? 0.25 : -0.25) * (n > 1 ? 1 : 0)) * 0.54; if (gap && gap(x, j)) continue;
    out.push(xf(bag(r, fin), x + r() * 0.03, 0.09 + j * 0.178, (k - (depth - 1) / 2) * 0.31 + (r() - 0.5) * 0.05, (r() - 0.5) * 0.12, (r() - 0.5) * 0.16, (r() - 0.5) * 0.1));
  }
  return mergeGeometries(out);
}
function wireGeo(seg = 260, barbs = 60) {
  const pts = []; for (let i = 0; i <= 170; i++) { const t = i / 170, a = t * Math.PI * 2 * 9; pts.push(V((t - 0.5) * 3.1, 0.45 + Math.sin(a) * 0.42, Math.cos(a) * 0.42)); }
  const out = [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, 0.011, 3)];
  for (let i = 0; i < barbs; i++) { const p = pts[Math.floor(i * 2.8)]; out.push(box(0.075, 0.008, 0.008, p.x, p.y, p.z, i, i * 2, 0)); }
  for (const x of [-1.5, 0, 1.5]) out.push(cyl(0.028, 0.035, 1.25, 5, x, 0.5, 0, 0.1 * x, 0, 0.08)); return mergeGeometries(out.map(g => g.index ? g.toNonIndexed() : g));
}
function hedgehogGeo() {
  const beam = () => mergeGeometries([box(0.17, 1.9, 0.025), box(0.025, 1.9, 0.17, -0.075, 0, 0.075)]), o = [];
  o.push(xf(beam(), 0, 0.66, 0, 0.62, 0, 0.78), xf(beam(), 0, 0.66, 0, 0.62, 2.09, 0.78), xf(beam(), 0, 0.66, 0, 0.62, 4.18, 0.78)); return mergeGeometries(o);
}
function logWallGeo() { const r = rng(4), o = []; for (let i = 0; i < 9; i++) o.push(cyl(0.12, 0.13, 2.1 + r() * 0.25, 7, (i - 4) * 0.235, 1, (r() - 0.5) * 0.05, 0, r() * 6, (r() - 0.5) * 0.04)); o.push(cyl(0.07, 0.07, 2.1, 6, 0, 0.6, -0.17, 0, 0, 1.57), cyl(0.07, 0.07, 2.1, 6, 0, 1.6, -0.17, 0, 0, 1.57), cyl(0.07, 0.07, 1.9, 6, 0.6, 0.8, -0.6, 0.62, 0, 0), cyl(0.07, 0.07, 1.9, 6, -0.6, 0.8, -0.6, 0.62, 0, 0)); return mergeGeometries(o); }
function hescoGeo() { const g = new THREE.BoxGeometry(1.5, 1.45, 1.2, 12, 6, 10), p = g.attributes.position, nn = g.attributes.normal, u = g.attributes.uv, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const top = nn.getY(i) > 0.5, k = top ? 0.42 : 0.66 + 0.4 * (p.getY(i) / 1.45 + 0.5); c.set(top ? [k, k * 0.8, k * 0.6] : [k, k, k], i * 3); u.setXY(i, u.getX(i) * 1.5, u.getY(i) * 1.5); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), b = 1 + 0.06 * Math.cos(y * 2) + 0.025 * Math.cos((Math.abs(x) > 0.74 ? z : x) * 10.5) + 0.018 * Math.sin(x * 9 + z * 7 + y * 5); p.setXYZ(i, x * b, y + 0.72 + (y > 0.7 ? 0.1 * Math.cos(x * 1.8) * Math.cos(z * 2) + 0.03 * Math.sin(x * 13 + z * 9) : 0), z * b); } g.computeVertexNormals(); return g; }

const log = (r, l, n, ...t) => { const g = new THREE.CylinderGeometry(r, r * 1.06, l, n), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 0.7, u.getY(i) * l * 0.6); return xf(g, ...t); };
/** Revêtement de tranchée : rondins couchés derrière deux pieux, face +z vers le passage. */
function liningGeo(n) { const r = rng(12), o = []; for (let i = 0; i < 8; i++) o.push(log(0.112 + r() * 0.014, 2.1, n, (r() - 0.5) * 0.06, 0.1 + i * 0.232, (r() - 0.5) * 0.04, r() * 6, 0, 1.5708 + (r() - 0.5) * 0.012)); for (const x of [-0.72, 0.72]) o.push(log(0.065, 2.15, Math.max(3, n - 2), x, 1, 0.17, 0.03, 0, (r() - 0.5) * 0.06)); return mergeGeometries(o); }
/** Parapet : rondins empilés, calés par des pieux. */
function parapetGeo(n) { const r = rng(6), o = []; for (let i = 0; i < 4; i++) o.push(log(0.125 + r() * 0.015, 2.2 + r() * 0.2, n, (r() - 0.5) * 0.12, 0.11 + i * 0.235, (r() - 0.5) * 0.04, r() * 6, 0, 1.5708 + (r() - 0.5) * 0.015)); for (let i = 0; i < 2; i++) o.push(log(0.12, 2.1, n, (r() - 0.5) * 0.2, 0.11 + i * 0.2, 0.25, r() * 6, 0, 1.5708)); for (const [x, z] of [[-0.8, -0.19], [0.75, -0.19], [-0.45, 0.42], [0.5, 0.42]]) o.push(log(0.05, z > 0 ? 0.75 : 1.25, Math.max(3, n - 2), x, z > 0 ? 0.28 : 0.5, z, z > 0 ? -0.15 : 0.06, 0, (r() - 0.5) * 0.08)); return mergeGeometries(o); }
/** Mortier de 82 mm : tube, bipied, plaque, caisse d'obus. */
function mortarGeo() { const o = [cyl(0.052, 0.062, 1.25, 12, 0, 0.62, -0.12, -0.42), cyl(0.06, 0.06, 0.07, 12, 0, 1.16, -0.37, -0.42), cyl(0.25, 0.28, 0.06, 14, 0, 0.03, 0.2), cyl(0.02, 0.02, 1.02, 6, 0.2, 0.44, -0.44, -0.2, 0, 0.42), cyl(0.02, 0.02, 1.02, 6, -0.2, 0.44, -0.44, -0.2, 0, -0.42), cyl(0.018, 0.018, 0.46, 6, 0, 0.5, -0.45, 0, 0, 1.5708), box(0.1, 0.1, 0.08, 0.02, 0.86, -0.3), box(0.62, 0.2, 0.3, 0.72, 0.1, 0.25, 0, 0.3)]; for (let i = 0; i < 4; i++) o.push(cyl(0.042, 0.042, 0.3, 8, 0.56 + i * 0.1, 0.24, 0.2 + i * 0.035, 1.5708, 0.3)); return mergeGeometries(o.map(g => (g.index ? g.toNonIndexed() : g))).rotateY(Math.PI); }
/** Butte de terre sur un abri. */
function moundGeo() { const g = new THREE.PlaneGeometry(2, 2, 14, 14).rotateX(-Math.PI / 2), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), e = Math.max(Math.abs(x), Math.abs(z)), k = 1 - smooth(0.45, 1, e), n = vnoise(x * 3.1 + 5, z * 3.1); p.setXYZ(i, x * (1 + n * 0.05 * e), k * (0.85 + n * 0.3) - (e > 0.99 ? 0.25 : 0), z * (1 + n * 0.05 * e)); u.setXY(i, x * 1.1, z * 1.1); } g.computeVertexNormals(); return g; }

/** Carte de feuillage : u0-u1 dans la planche, pied au point p, dressée selon yaw puis couchée de tilt. */
function carte(u0, u1, w, h, p, yaw, tilt, up = 0.75) { const g = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u0 + u.getX(i) * (u1 - u0)); g.rotateX(tilt).rotateY(yaw); const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const v = V(Math.sin(yaw) * 0.6, up, Math.cos(yaw) * 0.6).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g.translate(p.x, p.y, p.z); }
function tronc(h, a, b) { const g = new THREE.CylinderGeometry(a, b, h, 7).translate(0, h / 2 - 0.3, 0), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 0.005 + u.getX(i) * 0.04); return g; }
/** Sapin : verticilles de branches tombantes, plus clairsemé vers le bas. */
function sapin(seed, n) { const r = rng(seed), H = 7.5, out = [tronc(H, 0.03, 0.19)]; for (let i = 0; i < n; i++) { const k = i / (n - 1), y = 1.3 + k * (H - 2), L = lerp(2.5, 0.75, k); for (let j = 0; j < 6; j++) { if (r() < 0.14) continue; const a = (j + (i & 1) * 0.5) / 6 * 6.28 + r() * 0.3; out.push(carte(0.07, 0.37, L * 0.85, L * (0.85 + r() * 0.3), V(0, y, 0), a, 1.45 + r() * 0.35 - k * 0.55)); } } for (const a of [0, 1.57]) out.push(carte(0.07, 0.37, 0.9, 1.5, V(0, H - 1.5, 0), a, 0)); return mergeGeometries(out); }
/** Feuillu d'arrière-saison : branches nues, bouquets roussis. */
function feuillu(seed) { const r = rng(seed), out = [tronc(3.4, 0.09, 0.2)]; for (let i = 0; i < 17; i++) { const a = r() * 6.28, y = 1.9 + r() * 2.1, L = 1.7 + r() * 1.1; out.push(carte(0.385, 0.66, L, L, V(Math.cos(a) * 0.1, Math.min(y, 3), Math.sin(a) * 0.1), a, 0.15 + r() * 0.8)); } return mergeGeometries(out); }
/** Buisson : t = 2 feuillage, 3 ronces sèches. */
function buisson(seed, t, n) { const r = rng(seed), [a, b] = t === 2 ? [0.385, 0.66] : [0.685, 0.99]; return mergeGeometries(Array.from({ length: n }, (_, i) => { const y = i / n * 3.14 + r() * 0.3, s = 1.1 + r() * 0.5; return carte(a, b, s * 1.25, s, V((r() - 0.5) * 0.35, 0, (r() - 0.5) * 0.35), y, (r() - 0.5) * 0.5); })); }
/** far : branches à trois pans, pour les arbres lointains ; même silhouette. */
function treeGeo(seed, broken, far) {
  const r = rng(seed), out = [];
  const br = (p, d, l, t, lv) => {
    const e = p.clone().addScaledVector(d, l), g = new THREE.CylinderGeometry(t * 0.7, t, l, far ? (lv ? 3 : 6) : lv > 2 ? 4 : lv > 0 ? 5 : 8, 1, lv > 2 || (far && lv > 0)); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * l * 0.5);
    g.applyMatrix4(new THREE.Matrix4().compose(p.clone().lerp(e, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, d), V(1, 1, 1))); out.push(g);
    if (lv >= (far ? 5 : 6) || t < (far ? 0.009 : 0.0055)) return; if (broken && lv > 0 && r() < 0.6) return; const n = lv > 4 ? 2 : lv ? 2 + (r() < 0.45) : 1;
    for (let i = 0; i < n; i++) { const nd = d.clone().add(V(r() - 0.5, r() * 0.35 - 0.05, r() - 0.5).multiplyScalar(lv ? 1.25 : 0.24)).normalize(); br(e, nd, l * (0.62 + r() * 0.25), t * (lv ? 0.57 : 0.8), lv + 1); }
    if (lv === 0 || lv === 1) for (let i = 0; i < 3; i++) { const q = p.clone().lerp(e, 0.4 + r() * 0.55); br(q, V(r() - 0.5, 0.25 + r() * 0.3, r() - 0.5).normalize(), l * 0.55, t * 0.36, 3); }
  };
  br(V(0, -0.3, 0), V((r() - 0.5) * 0.12, 1, (r() - 0.5) * 0.12).normalize(), broken ? 2 : 2.6, 0.18, 0); return mergeGeometries(out);
}

/** Catalogue des fortifications. boxes : [x,y,z,demi-tailles]. */
export const FORTS = {
  bags: { name: 'Sacs de sable', hp: 300, cost: 1, time: 1.1, mat: 'bag', boxes: [[0, 0.48, 0, 1.05, 0.5, 0.32]], crush: 1 },
  slit: { name: 'Meurtrière', hp: 420, cost: 2, time: 2, mat: 'bag', boxes: [[0, 0.62, 0, 1.05, 0.62, 0.32], [-0.75, 1.5, 0, 0.32, 0.3, 0.32], [0.75, 1.5, 0, 0.32, 0.3, 0.32], [0, 1.88, 0, 1.05, 0.1, 0.32]], crush: 1 },
  parapet: { name: 'Parapet de rondins', hp: 340, cost: 1, time: 1.2, mat: 'wood', boxes: [[0, 0.47, 0.05, 1.08, 0.5, 0.2]], crush: 1 },
  wire: { name: 'Barbelés', hp: 110, cost: 1, time: 1.2, mat: 'metal', wire: true, boxes: [[0, 0.45, 0, 1.55, 0.45, 0.42]], crush: 1 },
  hedgehog: { name: 'Hérisson tchèque', hp: 1100, cost: 2, time: 2, mat: 'metal', boxes: [[0, 0.6, 0, 0.55, 0.6, 0.55]], crush: 0, see: true },
  logs: { name: 'Palissade', hp: 260, cost: 1, time: 1.4, mat: 'wood', boxes: [[0, 1, 0, 1.06, 1.05, 0.14]], crush: 1 },
  hesco: { name: 'Bastion', hp: 1400, cost: 3, time: 2.8, mat: 'bag', boxes: [[0, 0.74, 0, 0.78, 0.76, 0.63]], crush: 0 },
  mg: { name: 'Nid de mitrailleuse', hp: 450, cost: 4, time: 3.2, mat: 'bag', boxes: [[0, 0.44, 0.55, 1.05, 0.46, 0.32], [-0.95, 0.44, -0.25, 0.3, 0.46, 0.62], [0.95, 0.44, -0.25, 0.3, 0.46, 0.62]], crush: 1 },
  mortar: { name: 'Mortier', hp: 220, cost: 5, time: 2.6, mat: 'metal', boxes: [[0, 0.4, 0, 0.3, 0.42, 0.42]], crush: 1, see: true },
  supply: { name: 'Caisse de ravitaillement', hp: 160, cost: 3, time: 1.6, mat: 'wood', boxes: [[0, 0.25, 0, 0.5, 0.25, 0.28]], crush: 1 },
};
export const FORT_KEYS = Object.keys(FORTS);
/** Bois jouables [x, z, rayon, arbres], répétés par symétrie centrale. */
const FORETS = [[-103, 72, 16, 34], [-82, 84, 13, 24], [-102, -76, 16, 34], [-80, -84, 12, 22], [-57, 48, 11, 16], [-57, -48, 11, 16], [-17, 76, 13, 26], [-16, -62, 11, 18], [-58, 80, 11, 18], [-102, 46, 11, 18]];
export const roadZ = x => Math.sin(x * 0.028) * 5;

/** Demi-largeur et profondeur des tranchées. */
const DEMI = 1.1, CREUX = 1.8;
/** Pièce dressée à la verticale mais dont la base suit la pente (kx le long, kz en travers). */
const pente = (x, y, z, yaw, sx, sy, sz, kx = 0, kz = 0) => { const c = Math.cos(yaw), s = Math.sin(yaw); return new THREE.Matrix4().set(c * sx, 0, s * sz, x, kx * sx, sy, kz * sz, y, -s * sx, 0, c * sz, z, 0, 0, 0, 1); };
/** Emprise au sol d'un ouvrage. */
const emprise = D => (D.foot ||= D.boxes.reduce((a, [x, , z, hx, , hz]) => [Math.max(a[0], Math.abs(x) + hx), Math.max(a[1], Math.abs(z) + hz)], [0, 0]));

export class World {
  constructor(R) { this.R = R; this.scene = R.scene; this.cells = new Array(CG * CG).fill(0).map(() => []); this.stamp = 0; this.forts = []; this.ghosts = []; this.trees = []; this.props = []; this.buildings = []; this.falling = []; this.grass = []; this.trenches = []; this.navL = []; this.pending = []; this.supplies = []; this.mortars = []; this.mines = []; this.covers = []; this.props2 = []; this.heaps = []; this.heapsL = []; this.socles = []; this.pits = []; this.clods = []; this.cables = []; this.wrecks = []; }

  // ---------- Obstacles ----------
  cellRange(b, f) { const r = Math.abs(b.hx * b.c) + Math.abs(b.hz * b.s), q = Math.abs(b.hx * b.s) + Math.abs(b.hz * b.c); const x0 = clamp((b.x - r + HALF) >> 2, 0, CM), x1 = clamp((b.x + r + HALF) >> 2, 0, CM), z0 = clamp((b.z - q + HALF) >> 2, 0, CM), z1 = clamp((b.z + q + HALF) >> 2, 0, CM); for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) f(this.cells[j * CG + i]); }
  addBox(o) { const b = { yaw: 0, hp: 100, max: o.hp || 100, mat: 'concrete', alive: true, solid: true, see: false, crush: 1, st: 0, ...o }; b.c = Math.cos(b.yaw); b.s = Math.sin(b.yaw); this.cellRange(b, c => c.push(b)); this.navTouch(b.x, b.z, Math.max(b.hx, b.hz) + 1); return b; }
  delBox(b) { b.alive = false; if (b.lid) this.lidL?.(b); this.cellRange(b, c => { const i = c.indexOf(b); if (i >= 0) c.splice(i, 1); }); this.navTouch(b.x, b.z, Math.max(b.hx, b.hz) + 1); }
  /** Remet en place un obstacle, détruit ou abîmé. */
  revive(b) { b.hp = b.max; if (b.alive) return; b.alive = true; if (b.lid) this.lidL?.(b); this.cellRange(b, c => c.push(b)); }
  navTouch(x, z, r) { for (const f of this.navL) f(x, z, r); }
  near(x, z, r, f) {
    const s = ++this.stamp, x0 = clamp((x - r + HALF) >> 2, 0, CM), x1 = clamp((x + r + HALF) >> 2, 0, CM), z0 = clamp((z - r + HALF) >> 2, 0, CM), z1 = clamp((z + r + HALF) >> 2, 0, CM);
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const c = this.cells[j * CG + i]; for (let k = c.length - 1; k >= 0; k--) { const b = c[k]; if (b && b.st !== s) { b.st = s; f(b); } } }
  }
  static rayBox(o, d, b, max) {
    const px = o.x - b.x, py = o.y - b.y, pz = o.z - b.z, ox = px * b.c - pz * b.s, oz = px * b.s + pz * b.c, dx = d.x * b.c - d.z * b.s, dz = d.x * b.s + d.z * b.c;
    let t0 = 0, t1 = max, ax = -1, sg = 0, k, a, c, s; // axes déroulés : appelé des milliers de fois par image, aucune allocation avant un impact
    if (Math.abs(dx) < 1e-7) { if (Math.abs(ox) > b.hx) return null; } else { k = 1 / dx; a = (-b.hx - ox) * k; c = (b.hx - ox) * k; s = -1; if (a > c) { const t = a; a = c; c = t; s = 1; } if (a > t0) { t0 = a; ax = 0; sg = s; } if (c < t1) t1 = c; if (t0 > t1) return null; }
    if (Math.abs(d.y) < 1e-7) { if (Math.abs(py) > b.hy) return null; } else { k = 1 / d.y; a = (-b.hy - py) * k; c = (b.hy - py) * k; s = -1; if (a > c) { const t = a; a = c; c = t; s = 1; } if (a > t0) { t0 = a; ax = 1; sg = s; } if (c < t1) t1 = c; if (t0 > t1) return null; }
    if (Math.abs(dz) < 1e-7) { if (Math.abs(oz) > b.hz) return null; } else { k = 1 / dz; a = (-b.hz - oz) * k; c = (b.hz - oz) * k; s = -1; if (a > c) { const t = a; a = c; c = t; s = 1; } if (a > t0) { t0 = a; ax = 2; sg = s; } if (c < t1) t1 = c; if (t0 > t1) return null; }
    return { t: ax < 0 ? 0 : t0, n: ax < 0 || ax === 1 ? V(0, ax < 0 ? 1 : sg, 0) : ax === 0 ? V(b.c * sg, 0, -b.s * sg) : V(b.s * sg, 0, b.c * sg) };
  }
  /** Rayon contre relief + obstacles, case par case. sight : ignore ce qui ne masque pas la vue ; any : s'arrête au premier obstacle trouvé et renvoie true. */
  raycast(o, d, max, sight = false, any = false) {
    let best = null; const tt = G.terrain.raycast(o, d, max); if (tt >= 0) { if (any) return true; max = tt; best = { t: tt, mat: 'dirt', box: null, n: null }; }
    const s = ++this.stamp, ux = (o.x + HALF) / 4, uz = (o.z + HALF) / 4, sx = d.x < 0 ? -1 : 1, sz = d.z < 0 ? -1 : 1, ex = 4 / Math.abs(d.x), ez = 4 / Math.abs(d.z); let cx = Math.floor(ux), cz = Math.floor(uz), tx = (sx > 0 ? cx + 1 - ux : ux - cx) * ex, tz = (sz > 0 ? cz + 1 - uz : uz - cz) * ez;
    if (!(tx >= 0)) tx = Infinity; if (!(tz >= 0)) tz = Infinity;
    for (let n = 0; n < 2 * CG; n++) {
      const L = this.cells[clamp(cz, 0, CM) * CG + clamp(cx, 0, CM)]; if (!L) break; for (let k = 0; k < L.length; k++) { const b = L[k]; if (b.st === s) continue; b.st = s; if (sight && b.see) continue; const h = World.rayBox(o, d, b, max); if (h && h.t < max) { if (any) return true; max = h.t; best = { t: h.t, n: h.n, box: b, mat: b.mat }; } }
      let t; if (tx < tz) { t = tx; tx += ex; cx += sx; } else { t = tz; tz += ez; cz += sz; } if (!(t < max)) break; // couvre aussi une longueur invalide
    }
    if (best) { best.p = V(o.x + d.x * best.t, o.y + d.y * best.t, o.z + d.z * best.t); if (!best.n) best.n = G.terrain.normal(best.p.x, best.p.z, V()); }
    return best;
  }
  /** Vue dégagée entre deux points (relief, murs, fumée). */
  los(a, b) { const d = V().subVectors(b, a), l = d.length(); if (l < 0.01) return true; d.divideScalar(l); if (G.fx.blocked(a, b)) return false; return !this.raycast(a, d, l - 0.25, true, true); }

  /** Hauteur de marche : relief ou dessus d'obstacle accessible depuis y. */
  ground(x, z, y, r = 0.22) {
    let h = G.terrain.height(x, z);
    this.near(x, z, r, b => { if (!b.solid) return; const top = b.y + b.hy; if (top > y + 0.58 || top <= h) return; const dx = x - b.x, dz = z - b.z; if (Math.abs(dx * b.c - dz * b.s) < b.hx + r && Math.abs(dx * b.s + dz * b.c) < b.hz + r) h = top; });
    return h;
  }
  /** Repousse un cylindre hors des obstacles. Renvoie l'obstacle heurté. */
  pushOut(p, r, h, ignore) {
    let hit = null;
    this.near(p.x, p.z, r + 0.1, b => {
      if (!b.solid || b === ignore || b.y + b.hy <= p.y + 0.5 || b.y - b.hy >= p.y + h) return; const dx = p.x - b.x, dz = p.z - b.z, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      const cx = clamp(lx, -b.hx, b.hx), cz = clamp(lz, -b.hz, b.hz); let ox = lx - cx, oz = lz - cz; const q = ox * ox + oz * oz; if (q >= r * r) return; let nx, nz;
      if (q > 1e-8) { const l = Math.sqrt(q), k = (r - l) / l; nx = lx + ox * k; nz = lz + oz * k; } else { const ex = b.hx + r - Math.abs(lx), ez = b.hz + r - Math.abs(lz); if (ex < ez) { nx = lx + Math.sign(lx || 1) * ex; nz = lz; } else { nx = lx; nz = lz + Math.sign(lz || 1) * ez; } }
      p.x = b.x + nx * b.c + nz * b.s; p.z = b.z - nx * b.s + nz * b.c; hit = b;
    });
    return hit;
  }

  damageBox(b, dmg, p, src) { if (!b.alive || b.hp === Infinity) return; if (b.owner) b.owner.hurt(b, dmg, p, src); }
  /** Dégâts de zone sur le décor. */
  blast(p, r, dmg) {
    const hits = []; this.near(p.x, p.z, r, b => { const dx = p.x - b.x, dz = p.z - b.z, lx = Math.max(0, Math.abs(dx * b.c - dz * b.s) - b.hx), lz = Math.max(0, Math.abs(dx * b.s + dz * b.c) - b.hz), ly = Math.max(0, Math.abs(p.y - b.y) - b.hy), d = Math.sqrt(lx * lx + lz * lz + ly * ly); if (d < r) hits.push([b, dmg * (1 - (d / r) * 0.8)]); });
    for (const [b, k] of hits) this.damageBox(b, k * (b.mat === 'metal' ? 0.55 : b.mat === 'bag' ? 0.75 : 1), p);
  }

  // ---------- Génération ----------
  generate() {
    const T = G.terrain, r = rng(20240224), H = T.h;
    T.each(-HALF, -HALF, HALF, HALF, (x, z, o) => {
      const e = smooth(HALF - 14, HALF - 1, Math.max(Math.abs(x), Math.abs(z))), b = Terrain.base(x, z); H[o] = lerp(b + fbm(x * 0.33, z * 0.33, 3) * 0.32, b, e);
      const front = 1 - smooth(8, 46, Math.abs(x)); T.mix[o * 4 + 2] = clamp(255 * (0.62 + fbm(x * 0.045 + 9, z * 0.045, 3) * 1.1 - front * 0.42), 0, 255); T.mix[o * 4 + 1] = clamp(255 * (0.34 + fbm(x * 0.03, z * 0.03 + 60, 3) * 0.9), 0, 255);
    });
    // Cratères d'artillerie
    for (let i = 0; i < (BIG ? 540 : 330); i++) { const f = r() < 0.72, x = f ? r.range(-62, 62) : r.range(-116, 116), z = r.range(-PLAY_Z - 8, PLAY_Z + 8); if (Math.abs(x) > 80 && Math.abs(z) < 40) continue; const R = 0.8 + Math.pow(r(), 2.6) * 4.6; T.crater(x, z, R, R * 0.42, { scorch: r() * 0.95, live: false }); }
    // Cour des bases : boue tassée et gravier
    for (const s of [1, -1]) T.each(s > 0 ? BASE_X - 2 : -HALF, -BASE_Z, s > 0 ? HALF : 2 - BASE_X, BASE_Z, (x, z, o) => { T.mix[o * 4 + 2] *= 0.12; T.mix[o * 4 + 3] = Math.max(0, 62 + vnoise(x * 0.3, z * 0.3) * 90); T.mix[o * 4 + 1] = clamp(70 + vnoise(x * 0.12, z * 0.12 + 9) * 130, 0, 255); });
    // Route défoncée
    T.each(-HALF, -16, HALF, 16, (x, z, o) => { const d = Math.abs(z - roadZ(x)); if (d > 5.5) return; const k = 1 - smooth(2.4, 5.5, d), b = Terrain.base(x, roadZ(x)) + 0.12; const rut = Math.exp(-Math.pow((Math.abs(d) - 1.25) * 2.6, 2)) * -0.16; H[o] = lerp(H[o], b + rut + vnoise(x * 0.7, z * 0.7) * 0.07, k * 0.93); T.mix[o * 4 + 2] *= 1 - k; T.mix[o * 4] *= 1 - k * 0.7; T.mix[o * 4 + 1] = lerp(T.mix[o * 4 + 1], 96 + rut * -620, k); });
    this.flags = [{ id: 'A', name: 'Tranchée Ouest', x: -42, z: 31 }, { id: 'B', name: 'Église', x: 0, z: 17 }, { id: 'C', name: 'Tranchée Est', x: 42, z: -31 }, ...(BIG ? [{ id: 'D', name: 'Hameau Nord', x: -5, z: -106 }, { id: 'E', name: 'Hameau Sud', x: 5, z: 106 }] : [])];
    // Tranchées : [points], côté ennemi (+1 est, -1 ouest, 0 aucun)
    const line = (x, z0, z1, amp, s) => { const p = []; let k = 0; for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / Math.round((z1 - z0) / 8.5)) p.push([x + (k++ & 1 ? amp : -amp) + r.range(-0.8, 0.8), z]); return { p, s }; };
    const tr = [];
    for (const s of [1, -1]) { const m = q => ({ p: q.p.map(([x, z]) => [x * s, z * s]), s: q.s * s });
      tr.push(m(line(-42, 7.5, 86, 2.2, 1)), m(line(-42, -86, -8.5, 2.2, 1)), m(line(-72, 12, 74, 1.8, 1)), m(line(-72, -74, -12, 1.8, 1)));
      if (BIG) tr.push(m(line(-42, 95, 150, 2.2, 1)), m(line(-42, -150, -95, 2.2, 1)), m(line(-72, 84, 146, 1.8, 1)), m(line(-72, -146, -84, 1.8, 1)));
      for (const [x0, z0, x1, z1] of [...(BIG ? [[-71, 92, -43, 96], [-71, 118, -43, 115], [-71, -90, -43, -96], [-71, -118, -43, -116], [-41, 110, -31, 111], [-41, -106, -22, -112]] : []), [-71, 31, -43, 28], [-71, 60, -43, 64], [-71, -36, -43, -34], [-71, -62, -43, -66], [-41, 48, -19, 44], [-41, -28, -22, -36], [-41, -62, -20, -60]]) { const p = [], n = 5; for (let i = 0; i <= n; i++) p.push([lerp(x0, x1, i / n), lerp(z0, z1, i / n) + (i % n ? (i & 1 ? 1.9 : -1.9) : 0)]); tr.push(m({ p, s: 0 })); } }
    this.trenches = tr; this.trenchMask = new Uint8Array(WORLD * WORLD);
    this.carve(tr); this.houses(r); this.digPits(); T.snap(this.sd);
    T.build(); T.listeners.push((x, z, R) => this.onTerrain(x, z, R));
    this.batches(); for (const b of this.buildings) this.finishBuilding(b);
    this.camp(); this.dressTrenches(r); this.plant(r); this.scatter(r); this.dressPits(r); this.grow(r); this.decors();
    this.forts0 = this.forts.map(f => [f.type, f.x, f.z, f.yaw, { y: f.y, kx: f.kx, kz: f.kz }]); this.props0 = [...this.props];
  }

  /** Remise à neuf complète entre deux parties : relief, bâtiments, ouvrages, abris, planches, arbres, accessoires, herbe. */
  renew() {
    G.terrain.restore(); this.pending.length = 0; for (const f of this.falling) this.scene.remove(f.m); this.falling.length = 0;
    this.renewBati(); this.clearClods(); for (const b of this.shrubs) if (!b.on) { b.i = b.B.add(...b.a); b.on = true; } for (const c of this.cables) c.m.visible = true;
    for (const f of [...this.forts]) this.killFort(f, true); for (const f of this.ghosts) if (f.ghost) this.scene.remove(f.ghost); this.ghosts.length = 0; for (const a of this.forts0) this.addFort(...a);
    for (const b of this.covers) { if (!b.alive) for (const q of b.parts) q.i = q.B.add(...q.a); this.revive(b); }
    const kept = new Set(this.props); for (const p of this.props0) if (!kept.has(p)) p.i = p.B.add(...p.a); this.props = [...this.props0];
    for (const t of this.trees) { if (!t.alive) { t.alive = true; t.i = t.B.add(...t.a); this.bt.stump.remove(t.stump); } t.hp = 130; this.revive(t.box); } for (const p of this.props2) p.renew();
    for (const g of this.grass) { g.L = [...g.L0]; const a = g.im.instanceMatrix; a.array.set(g.m0); a.clearUpdateRanges(); a.needsUpdate = true; }
  }

  /** Creuse tout le réseau d'un coup. sd : distance signée au bord le plus proche (négative dans la tranchée), d'où viennent relief, parois et boisage. */
  carve(tr) {
    const T = G.terrain, sd = (this.sd = new Float32Array(T.h.length).fill(9)), cell = (x, z) => (Math.floor(z) + HALF) * WORLD + Math.floor(x) + HALF;
    for (const { p: P } of tr) for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1]; T.each(Math.min(ax, bx) - 4.5, Math.min(az, bz) - 4.5, Math.max(ax, bx) + 4.5, Math.max(az, bz) + 4.5, (x, z, o) => { const d = segDist(x, z, ax, az, bx, bz).d - DEMI; if (d < sd[o]) sd[o] = d; }); }
    T.each(-HALF, -HALF, HALF - 0.5, HALF - 0.5, (x, z, o) => {
      const d = sd[o]; if (d > 2.6) return; const b = Terrain.base(x, z), m = o * 4;
      if (d < 0) { T.h[o] = b - CREUX; T.mix[m + 2] = 0; T.mix[m] *= 0.5; T.mix[m + 1] = d < -0.3 ? 165 : 90; if (d < -0.1) this.trenchMask[cell(x, z)] = 1; }
      else { const h = b + 0.34 * Math.sin(Math.min(1, d / 2.4) * Math.PI) * (0.8 + 0.5 * vnoise(x, z)), k = 1 - smooth(1.3, 2.6, d); T.h[o] = lerp(T.h[o], Math.max(h, Math.min(T.h[o], h + 0.25)), k); T.mix[m + 2] *= smooth(0.9, 2.6, d); }
    });
  }
  sdAt(x, z) { const n = WORLD * 2, i = clamp(Math.round((x + HALF) * 2), 0, n), j = clamp(Math.round((z + HALF) * 2), 0, n); return this.sd[j * (n + 1) + i]; }
  /** Contours fermés du réseau, simplifiés en arêtes droites : [[x, z], ...]. */
  contours() {
    const n = WORLD * 2, S = n + 1, D = this.sd, L = new Map(), P = new Map(), lk = (a, b) => { for (const [u, v] of [[a, b], [b, a]]) { const q = L.get(u); if (q) q.push(v); else L.set(u, [v]); } };
    const hz = (i, j) => { const o = j * S + i, k = o * 2; if (!P.has(k)) { const t = D[o] / (D[o] - D[o + 1]); P.set(k, [(i + t) / 2 - HALF, j / 2 - HALF]); } return k; }, vt = (i, j) => { const o = j * S + i, k = o * 2 + 1; if (!P.has(k)) { const t = D[o] / (D[o] - D[o + S]); P.set(k, [i / 2 - HALF, (j + t) / 2 - HALF]); } return k; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * S + i, a = D[o] < 0, b = D[o + 1] < 0, c = D[o + S] < 0, d = D[o + S + 1] < 0; if (a === b && b === c && c === d) continue; const E = []; if (a !== b) E.push(hz(i, j)); if (b !== d) E.push(vt(i + 1, j)); if (c !== d) E.push(hz(i, j + 1)); if (a !== c) E.push(vt(i, j)); if (E.length === 2) lk(E[0], E[1]); else if (a) { lk(E[0], E[1]); lk(E[2], E[3]); } else { lk(E[0], E[3]); lk(E[1], E[2]); } }
    const out = [], vu = new Set(); for (const s of L.keys()) { if (vu.has(s)) continue; const C = []; let q = s; while (q !== undefined) { vu.add(q); C.push(P.get(q)); q = L.get(q).find(k => !vu.has(k)); } if (C.length < 6) continue;
      let far = 0, fd = 0; C.forEach((p, i) => { const d = hyp(p[0] - C[0][0], p[1] - C[0][1]); if (d > fd) { fd = d; far = i; } }); const keep = new Set([0, far]), dp = (a, b) => { const A = C[a], B = C[b % C.length]; let m = -1, md = 0.13; for (let i = a + 1; i < b; i++) { const d = segDist(C[i][0], C[i][1], A[0], A[1], B[0], B[1]).d; if (d > md) { md = d; m = i; } } if (m > 0) { keep.add(m); dp(a, m); dp(m, b); } }; dp(0, far); dp(far, C.length); out.push([...keep].sort((a, b) => a - b).map(i => C[i])); }
    return out;
  }
  /** Pose un rectangle (demi-côtés hx, hz) sur le sol : hauteur et pentes telles qu'aucun point du dessous ne flotte. */
  fit(x, z, yaw, hx, hz, lim = 0.6) {
    const T = G.terrain, c = Math.cos(yaw), s = Math.sin(yaw), P = []; let m = 0, xx = 0, zz = 0, xh = 0, zh = 0; for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) { const a = i / 4 * hx, b = j / 2 * hz, h = T.height(x + a * c + b * s, z - a * s + b * c); P.push([a, b, h]); m += h / 45; xx += a * a; zz += b * b; xh += a * h; zh += b * h; }
    const kx = clamp(xh / xx, -lim, lim), kz = clamp(zh / zz, -lim, lim); let y = 1e9, hi = -1e9; for (const [a, b, h] of P) { const q = h - a * kx - b * kz; if (q < y) y = q; if (q > hi) hi = q; } return { y: y - 0.02, kx, kz, gap: hi - y, m };
  }

  // ---------- Lots d'instances ----------
  batches() {
    const S = this.scene, bx = new THREE.BoxGeometry(1, 1, 1), bagM = new THREE.MeshStandardMaterial({ map: A.tex.hessian_230_diff, normalMap: A.tex.hessian_230_nor, roughness: 1, vertexColors: true, color: 0xf0dcb8 }), bark = surf('bark_brown_02', { color: 0x9a8f84 }), rust = surf('rusty_metal_02', { metalness: 0.7, color: 0x8a7a70 });
    const lod = (f, dist = 24) => [f(BAG), { low: f(BAG_FAR), sg: f(BAG_SH), dist }], mgG = q => mergeGeometries([xf(bagWall(2.1, 5, 2, 21, null, q), 0, 0, 0.55), xf(bagWall(1.2, 5, 2, 22, null, q), -0.95, 0, -0.25, 0, 1.57, 0), xf(bagWall(1.2, 5, 2, 23, null, q), 0.95, 0, -0.25, 0, 1.57, 0)]), LB = (cap, f) => { const [g, o] = lod(f); return new Batch(S, g, bagM, cap, o); };
    const crate = fuse((() => { const m = A.models.old_military_crate.clone(); m.position.set(0.62, 0, 0); m.scale.setScalar(1.25); const g = new THREE.Group(); g.add(m); return g; })(), o => /_a$/.test(o.name))[0];
    const hes = new THREE.MeshStandardMaterial({ map: A.tex.hesco, normalMap: A.tex.burlapN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.95, vertexColors: true, color: 0xd8ccb0 });
    const crateLow = coarse(crate.geo), rond = surf('bark_brown_02', { color: 0xc4b6a4 });
    this.bt = {
      plank: new Batch(S, bx, worldUV(surf('old_planks_02', { color: 0xb0a090 }), 0.55), BIG ? 7400 : 4600),
      concrete: new Batch(S, bx, worldUV(surf('cracked_concrete_wall'), 0.4, null, true), BIG ? 4200 : 2400), lining: new Batch(S, liningGeo(7), rond, BIG ? 2400 : 1500, { low: liningGeo(4), sg: liningGeo(3), dist: 16 }), rondin: new Batch(S, log(0.14, 1, 7, 0, 0, 0, 0, 0, 1.5708), rond, BIG ? 3000 : 1900), butte: new Batch(S, moundGeo(), surf('brown_mud_03', { color: 0xb8a48c }), 60), motte: new Batch(S, new THREE.DodecahedronGeometry(0.13, 0).scale(1.2, 0.75, 1), surf('brown_mud_03', { color: 0x8a7460 }), 260), lampe: new Batch(S, mergeGeometries([cyl(0.045, 0.05, 0.13, 8), cyl(0.06, 0.05, 0.03, 8, 0, 0.09, 0)]), new THREE.MeshStandardMaterial({ color: 0x201408, emissive: 0xffa040, emissiveIntensity: 5 }), 40, { shadow: false }),
      parapet: new Batch(S, parapetGeo(7), rond, BIG ? 420 : 260, { low: parapetGeo(4), sg: parapetGeo(3), dist: 20 }), mortar: new Batch(S, mortarGeo(), new THREE.MeshStandardMaterial({ color: 0x3c4232, metalness: 0.55, roughness: 0.55 }), 30), bags: LB(BIG ? 700 : 420, q => bagWall(2.1, 5, 2, 1, null, q)), bags2: LB(BIG ? 700 : 420, q => bagWall(2.1, 3, 2, 7, null, q)),
      slit: LB(90, q => bagWall(2.1, 11, 2, 3, (x, j) => j >= 7 && j <= 9 && Math.abs(x) < 0.5, q)), wire: new Batch(S, wireGeo(), new THREE.MeshStandardMaterial({ color: 0x55504a, metalness: 0.85, roughness: 0.55 }), BIG ? 280 : 160, { low: wireGeo(120, 20), sg: wireGeo(120, 0), dist: 20 }), hedgehog: new Batch(S, hedgehogGeo(), rust, 90), logs: new Batch(S, logWallGeo(), bark, 90), hesco: new Batch(S, hescoGeo(), hes, 90),
      mg: LB(30, mgG), supply: new Batch(S, crate.geo, crate.mat, 120, { low: crateLow, sg: crateLow, dist: 11 }),
      stump: new Batch(S, cyl(0.17, 0.24, 0.9, 7, 0, 0.35, 0), bark, 200),
    };
    this.treeB = [[11, 0], [23, 0], [31, 0], [5, 1], [17, 1]].map(([s, b]) => new Batch(S, treeGeo(s, b), bark, BIG ? 260 : 170, { low: treeGeo(s, b, true), sg: treeGeo(s, b), dist: 34 })); this.bark = bark;
    const fl = this.floreM = new THREE.MeshStandardMaterial({ map: A.tex.flore, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1, color: 0xd8d4c8 }); fl.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
    for (const [g, low] of [[sapin(3, 9), sapin(3, 6)], [sapin(8, 7), sapin(8, 5)], [feuillu(4), feuillu(4)]]) this.treeB.push(new Batch(S, g, fl, BIG ? 900 : 560, { low, sg: low, dist: 42 })); this.shrubB = [buisson(2, 2, 5), buisson(5, 3, 6), buisson(9, 3, 4)].map(g => new Batch(S, g, fl, BIG ? 760 : 460, { shadow: false, low: g, dist: 40 })); this.shrubs = []; this.batiBatches(worldUV);
    const pole = mergeGeometries([cyl(0.1, 0.14, 7.5, 7, 0, 3.4, 0), box(1.7, 0.12, 0.12, 0, 6.5, 0), cyl(0.04, 0.04, 0.2, 5, 0.7, 6.65, 0), cyl(0.04, 0.04, 0.2, 5, -0.7, 6.65, 0)]); this.poleB = new Batch(S, pole, surf('old_planks_02', { color: 0x8a8078 }), 24);
    // Fantômes des ouvrages détruits
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.24, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  }

  // ---------- Fortifications ----------
  addFort(type, x, z, yaw, o = {}) {
    const D = FORTS[type]; if (this.sd && !G.nav && o.y === undefined && this.fit(x, z, yaw, ...emprise(D)).gap > 0.3) { // à la génération : sol trop accidenté, on glisse vers une place plus saine
      let best = null, bg = 1e9; for (let k = 0; k < 40; k++) { const a = k * 2.4, r = 0.35 + k * 0.09, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r, g = this.fit(u, v, yaw, ...emprise(D)).gap + r * 0.05; if (g < bg && this.sdAt(u, v) > Math.max(...emprise(D)) * 0.6 + 0.3 && !this.forts.some(q => hyp(q.x - u, q.z - v) < 1.9)) { bg = g; best = [u, v]; } } if (best) [x, z] = best; if (bg > 0.55) return null; }
    const p = o.y === undefined ? this.fit(x, z, yaw, ...emprise(D)) : o, f = { type, D, x, z, yaw, y: p.y, kx: p.kx || 0, kz: p.kz || 0, team: o.team ?? -1, hp: D.hp, alive: true, boxes: [], q: yawQ(yaw), prog: 1 };
    f.hurt = (b, dmg, p) => this.hurtFort(f, dmg, p); this.raise(f); this.forts.push(f); if (o.built) { f.prog = 0.05; this.scaleFort(f); G.fx.splashDust(V(x, f.y + 0.3, z), 0.6, 4); } return f;
  }
  /** Place d'un ouvrage : il reste droit, sa base épouse la pente. */
  fortM(f, k = 1) { return pente(f.x, f.y, f.z, f.yaw, 1, k, 1, f.kx, f.kz); }
  raise(f) {
    f.alive = true; f.hp = f.D.hp; f.stage = 0; const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    f.boxes = f.D.boxes.map(([x, y, z, hx, hy, hz]) => this.addBox({ x: f.x + x * c + z * s, y: f.y + y + f.kx * x + f.kz * z, z: f.z - x * s + z * c, hx, hy, hz, yaw: f.yaw, hp: f.D.hp, mat: f.D.mat, owner: f, solid: !f.D.wire, wire: f.D.wire, see: f.D.wire || f.D.see, crush: f.D.crush }));
    if (f.type === 'supply') this.supplies.push(f); f.i = this.bt[f.type].add(this.fortM(f), f.type === 'supply' ? 1 : rand(0.82, 1.05));
    if (f.type === 'mg') G.onEmplacement?.(f); if (f.type === 'mortar') { f.shells = 12; f.n = 0; f.user = null; f.cool = 0; this.mortars.push(f); }
  }
  scaleFort(f) { const k = Math.max(0.08, f.prog); this.bt[f.stage && f.type === 'bags' ? 'bags2' : f.type].put(f.i, this.fortM(f, k)); }
  hurtFort(f, dmg, p) {
    if (!f.alive) return; f.hp -= dmg;
    if (f.hp <= 0) { this.killFort(f); return; }
    if (f.type === 'bags' && !f.stage && f.hp < f.D.hp * 0.5) { f.stage = 1; this.bt.bags.remove(f.i); f.i = this.bt.bags2.add(this.fortM(f), 0.9); for (const b of f.boxes) this.delBox(b); f.boxes = [this.addBox({ x: f.x, y: f.y + 0.28, z: f.z, hx: 1.05, hy: 0.29, hz: 0.32, yaw: f.yaw, hp: 150, mat: 'bag', owner: f })]; G.fx.debris('bag', V(f.x, f.y + 0.7, f.z), 6, 3.5, 0.16); }
  }
  killFort(f, silent) {
    if (!f.alive) return; f.alive = false; for (const b of f.boxes) this.delBox(b); f.boxes = [];
    if (f.type === 'supply') this.supplies.splice(this.supplies.indexOf(f), 1); this.bt[f.stage && f.type === 'bags' ? 'bags2' : f.type].remove(f.i);
    if (f.type === 'mg') G.onEmplacementLost?.(f); if (f.type === 'mortar') { f.user = null; this.mortars.splice(this.mortars.indexOf(f), 1); }
    if (!silent) { const p = V(f.x, f.y + 0.4, f.z); G.fx.debris(f.D.mat, p, 9, 4.5, 0.17); G.fx.splashDust(p, 0.9, 5); }
    this.forts.splice(this.forts.indexOf(f), 1); f.prog = 0; this.ghosts.push(f); if (this.ghosts.length > 140) { const g = this.ghosts.shift(); if (g.ghost) this.scene.remove(g.ghost); }
  }
  /** Avance la reconstruction d'un ouvrage détruit. Renvoie true si terminé. */
  rebuild(f, dt, team) {
    f.prog += dt / f.D.time; if (f.prog < 1) return false; const i = this.ghosts.indexOf(f); if (i >= 0) this.ghosts.splice(i, 1); if (f.ghost) { this.scene.remove(f.ghost); f.ghost = null; }
    this.sit(f); f.team = team; f.prog = 0.05; this.raise(f); this.forts.push(f); this.scaleFort(f); return true;
  }
  sit(f) { const p = this.fit(f.x, f.z, f.yaw, ...emprise(f.D)); f.y = p.y; f.kx = p.kx; f.kz = p.kz; return f; }
  ghostMesh(type) { const geo = type === 'supply' ? (this.supG ||= box(1, 0.5, 0.56, 0, 0.25, 0)) : this.bt[type].m.geometry; return new THREE.Mesh(geo, this.ghostMat); }
  showGhosts(p) { for (const f of this.ghosts) { const n = p && hyp(f.x - p.x, f.z - p.z) < 26; if (n && !f.ghost) { f.ghost = this.ghostMesh(f.type); f.ghost.matrixAutoUpdate = false; f.ghost.matrix.copy(this.fortM(this.sit(f))); this.scene.add(f.ghost); } else if (!n && f.ghost) { this.scene.remove(f.ghost); f.ghost = null; } } }
  /** Emplacement libre pour un ouvrage ? */
  canPlace(type, x, z, yaw) {
    if (Math.abs(x) > PLAY_X || Math.abs(z) > PLAY_Z) return false; const [, , , hx, , hz] = FORTS[type].boxes[0], T = G.terrain, y = T.height(x, z), c = Math.cos(yaw), s = Math.sin(yaw); let ok = true;
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const h = T.height(x + a * hx * c + b * hz * s, z - a * hx * s + b * hz * c); if (Math.abs(h - y) > 1.05) return false; }
    this.near(x, z, hx, b => { if (!ok || b.y - b.hy > y + 1.6 || b.y + b.hy < y - 0.2) return; const dx = x - b.x, dz = z - b.z; if (Math.abs(dx * b.c - dz * b.s) < b.hx + 0.25 && Math.abs(dx * b.s + dz * b.c) < b.hz + 0.25) ok = false; });
    if (ok) for (const v of G.vehicles) if (v.alive && hyp(v.pos.x - x, v.pos.z - z) < 4) return false; return ok;
  }

  // ---------- Habillage ----------
  dressTrenches(r) {
    const T = G.terrain, B = this.bt.plank, L1 = this.bt.lining, Q = this.bt.rondin;
    // Emplacement des abris couverts : rien d'autre ne s'y pose
    const abris = []; for (const [wx, wz] of [[-42, 40], [-42, 20], [-72, 40], [-72, -40], [-42, -50], [-42, 70], [-42, -22], ...(BIG ? [[-42, 104], [-42, 128], [-42, -104], [-42, -134], [-72, 104], [-72, -126]] : [])]) for (const s of [1, -1]) { let best = 8, a = null; for (const t of this.trenches) for (let i = 0; i + 1 < t.p.length; i++) { const [ax, az] = t.p[i], [cx, cz] = t.p[i + 1], q = segDist(wx * s, wz * s, ax, az, cx, cz); if (q.d < best) { best = q.d; const k = clamp(q.t, 0.35, 0.65); a = { x: lerp(ax, cx, k), z: lerp(az, cz, k), yaw: Math.atan2(-(cz - az), cx - ax) }; } } if (!a || this.inPit(a.x, a.z, 3)) continue; const c = Math.cos(a.yaw), n = Math.sin(a.yaw); let ok = true; for (const u of [-2, 0, 2]) for (const v of [-1.7, 1.7]) if (this.sdAt(a.x + u * c + v * n, a.z - u * n + v * c) < 0.25) ok = false; if (ok) abris.push(a); }
    const sous = (x, z, m) => abris.some(a => { const dx = x - a.x, dz = z - a.z, c = Math.cos(a.yaw), s = Math.sin(a.yaw); return Math.abs(dx * c - dz * s) < 2.1 + m && Math.abs(dx * s + dz * c) < 2.6; });
    // Boisage : des panneaux bout à bout le long du contour réel, un poteau à chaque angle
    for (const C of this.contours()) { const n = C.length, nr = []; for (let i = 0; i < n; i++) { const [ax, az] = C[i], [bx, bz] = C[(i + 1) % n], L = hyp(bx - ax, bz - az) || 1, tx = (bx - ax) / L, tz = (bz - az) / L, mx = (ax + bx) / 2, mz = (az + bz) / 2, g = (k) => this.sdAt(mx - tz * k, mz + tx * k), sg = g(0.6) < g(-0.6) ? 1 : -1; nr.push([-tz * sg, tx * sg, tx, tz, L]); }
      for (let i = 0; i < n; i++) {
        const [ax, az] = C[i], [nx, nz, tx, tz, L] = nr[i], m = nr[(i + n - 1) % n], pit = this.inPit(ax + nx * 0.5, az + nz * 0.5, 0.2), tn = k => pit ? new THREE.Color(k * 0.9, k * 0.7, k * 0.5) : k, yaw = Math.atan2(nx, nz), c = Math.cos(yaw), s = Math.sin(yaw), dir = tx * c - tz * s > 0 ? 1 : -1;
        const sol = (x, z) => [T.height(x + nx * 0.6, z + nz * 0.6), T.height(x - nx * 0.55, z - nz * 0.55)], k = Math.max(1, Math.round(L / 2.1)), l = L / k, logs = r() < 0.76 && L > 0.7;
        { const px = nx + m[0], pz = nz + m[1], q = hyp(px, pz) || 1, x = ax + px / q * 0.17, z = az + pz / q * 0.17, f = T.height(x + px / q * 0.45, z + pz / q * 0.45), g = T.height(ax - px / q * 0.55, az - pz / q * 0.55), H = g - f; if (H > 0.6 && Math.acos(clamp(nx * m[0] + nz * m[1], -1, 1)) > 0.12) this.prop(Q, V(x, f + H / 2 + 0.06, z), new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 1.5708), V(H + 0.2, 0.68, 0.68), tn(0.5 + r() * 0.25)); }
        for (let j = 0; j < k; j++) { const a = (j + 0.5) * l, x = ax + tx * a, z = az + tz * a, [f0, g0] = sol(x - tx * l * 0.45, z - tz * l * 0.45), [f1, g1] = sol(x + tx * l * 0.45, z + tz * l * 0.45), H = (g0 + g1 - f0 - f1) / 2, kx = clamp((f1 - f0) / (l * 0.9) * dir, -0.6, 0.6), f = (f0 + f1) / 2; if (Math.min(g0 - f0, g1 - f1) < 0.5) continue;
          if (logs) this.prop(L1, pente(x + nx * 0.15, f - 0.06, z + nz * 0.15, yaw, l / 2.1 * 1.01, (H + 0.12) / 1.86, 1, kx), tn(0.62 + r() * 0.42));
          else { const w = Math.max(1, Math.round(l / 0.5)), q = l / w; for (let u = 0; u < w; u++) { const o = ((u + 0.5) * q - l / 2) * dir, h = H + 0.06 + r() * 0.14; this.prop(B, pente(x + nx * 0.1 + c * o, f - 0.05 + h / 2 + kx * o, z + nz * 0.1 - s * o, yaw, q * 0.97, h, 0.05, kx), tn(0.36 + r() * 0.34)); } if (l > 0.6) this.prop(B, pente(x + nx * 0.155, f + H * 0.72, z + nz * 0.155, yaw, l, 0.11, 0.06, kx), tn(0.4 + r() * 0.2)); } } } }
    // Caillebotis, banquettes de tir et parapets
    const pris = []; for (const t of this.trenches) for (let i = 0; i + 1 < t.p.length; i++) {
      const [ax, az] = t.p[i], [bx, bz] = t.p[i + 1], L = hyp(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, yaw = Math.atan2(-tz, tx), sg = -tz * t.s > 0 ? 1 : -1, ox = -tz * sg, oz = tx * sg; let ban = false;
      if (t.s && r() < 0.72) for (const a of [L / 2 - 1.05, L / 2 + 1.05]) { const x = ax + tx * a + ox * 0.56, z = az + tz * a + oz * 0.56; if (this.inPit(x, z, 0.5) || [-1, 0, 1].some(k => this.sdAt(ax + tx * (a + k) + ox * 1.75, az + tz * (a + k) + oz * 1.75) < 0.2)) continue; ban = true; const p = this.fit(x, z, yaw, 0.95, 0.2), y = p.y + 0.44, M = []; for (const o of [-0.13, 0.13]) M.push([B, pente(x + ox * o, y, z + oz * o, yaw, 2.02, 0.055, 0.25, p.kx), 0.5 + r() * 0.3]); M.push([B, pente(x - ox * 0.22, y - 0.24, z - oz * 0.22, yaw, 2, 0.44, 0.045, p.kx), 0.36 + r() * 0.2]); this.banquette(x, y - 0.22, z, 1.01, 0.25, 0.26, yaw, M); }
      const n = Math.floor((L - 0.7) / 1.03), de = ban ? -0.2 : 0; for (let k = 0; k < n; k++) { const a = L / 2 + (k - (n - 1) / 2) * 1.03, x = ax + tx * a + ox * de, z = az + tz * a + oz * de; if (r() > 0.92 || pris.some(p => hyp(p[0] - x, p[1] - z) < 1.02)) continue; const p = this.fit(x, z, yaw, 0.46, 0.4); if (p.gap > 0.25) continue; pris.push([x, z]); this.prop(B, pente(x, p.m + 0.02, z, yaw, 0.95, 0.05, 1 - (ban ? 0.1 : 0), p.kx, p.kz), 0.5 + r() * 0.28); }
      if (t.s) for (let a = 1.1; a < L - 0.6; a += 2.14) { const libre = (x, z) => !sous(x, z, 1) && [-1, 0, 1].every(k => this.sdAt(x + tx * k, z + tz * k) > 0.35) && !this.forts.some(f => hyp(f.x - x, f.z - z) < 2), k = r(), x = ax + tx * a, z = az + tz * a; if (r() < 0.86 && libre(x + ox * 1.95, z + oz * 1.95)) this.addFort(k < 0.13 ? 'slit' : k < 0.55 ? 'parapet' : 'bags', x + ox * 1.95, z + oz * 1.95, yaw + (sg > 0 ? 0 : Math.PI)); if (r() < 0.22 && !this.inPit(x - ox * 2, z - oz * 2, 1) && libre(x - ox * 1.95, z - oz * 1.95)) this.addFort('bags', x - ox * 1.95, z - oz * 1.95, yaw); }
    }
    // Abris couverts : rondins posés d'un talus à l'autre
    for (const { x, z, yaw } of abris) { const c = Math.cos(yaw), s = Math.sin(yaw), h = (u, v) => T.height(x + u * c + v * s, z - u * s + v * c), K = [[-1.8, -1.55], [1.8, -1.55], [-1.8, 1.55], [1.8, 1.55], [0, -1.55], [0, 1.55]].map(([u, v]) => [u, v, h(u, v)]), kx = (K[1][2] + K[3][2] - K[0][2] - K[2][2]) / 7.2, kz = (K[2][2] + K[3][2] - K[0][2] - K[1][2]) / 6.2, y = Math.max(...K.map(([u, v, q]) => q - u * kx - v * kz)) + 0.1, parts = []; for (let i = 0; i < 14; i++) { const u = (i - 6.5) * 0.285; parts.push([Q, pente(x + u * c, y + u * kx + (i & 1) * 0.02, z - u * s, yaw - Math.PI / 2, 4.1 + r() * 0.4, 1, 1, kz), 0.6 + r() * 0.3]); } this.roof(x, y, z, 1.95, 0.16, 2.1, yaw, 720, parts); }
  }
  /** Marche de tir en bois, au pied de la paroi côté ennemi. */
  banquette(x, y, z, hx, hy, hz, yaw, parts) {
    const O = { hurt: (b, d) => { b.hp -= d; if (b.hp > 0 || !b.alive) return; this.delBox(b); for (const q of b.parts) q.B.remove(q.i); G.fx.debris('wood', V(x, y, z), 5, 3, 0.2); } }, b = this.addBox({ x, y, z, hx, hy, hz, yaw, hp: 260, mat: 'wood', owner: O }); b.marche = true; b.parts = parts.map(([B, ...a]) => ({ B, a, i: B.add(...a) })); this.covers.push(b);
  }
  /** Toit ou couverture d'un seul tenant : une boîte, plusieurs pièces. */
  roof(x, y, z, hx, hy, hz, yaw, hp, parts) {
    const O = { hurt: (b, d) => { b.hp -= d; if (b.hp > 0 || !b.alive) return; this.delBox(b); for (const q of b.parts) q.B.remove(q.i); const p = V(x, y, z); G.fx.debris('wood', p, 16, 5, 0.3); G.fx.debris('dirt', p, 12, 4, 0.16); G.fx.splashDust(p, 1.8, 12); G.audio.at('wood', p, 1.1); } };
    const b = this.addBox({ x, y, z, hx, hy, hz, yaw, hp, mat: 'wood', owner: O, lid: true }); b.parts = parts.map(([B, ...a]) => ({ B, a, i: B.add(...a) })); this.covers.push(b); return b;
  }
  // ---------- Abris enterrés ----------
  /** Creuse, à l'arrière des tranchées, des salles reliées par un boyau. */
  digPits() {
    const T = G.terrain, want = [[-42, 54], [-42, 13], [-42, -30], [-42, -66], [-72, 22], [-72, 52], [-72, -24], [-72, -52], ...(BIG ? [[-42, 112], [-42, 138], [-42, -108], [-42, -140], [-72, 130], [-72, -106]] : [])];
    for (const s of [1, -1]) for (const [wx, wz] of want) {
      let best = null; for (const t of this.trenches) { if (!t.s) continue; for (let i = 0; i + 1 < t.p.length; i++) { const [ax, az] = t.p[i], [bx, bz] = t.p[i + 1], q = segDist(wx * s, wz * s, ax, az, bx, bz); if (q.d > 16) continue; const L = hyp(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, sg = tz * t.s > 0 ? 1 : -1, nx = -tz * sg, nz = tx * sg; for (const k of [0.5, 0.4, 0.6]) { const x = lerp(ax, bx, k), z = lerp(az, bz, k), d = hyp(x - wx * s, z - wz * s); if (best && d > best.d) continue; let ok = true; for (let l = 2.6; l < 8 && ok; l += 1) for (let a = -4; a <= 4; a += 1) { const px = x + nx * l + tx * a, pz = z + nz * l + tz * a; if (this.trenchMask[(Math.floor(pz) + HALF) * WORLD + Math.floor(px) + HALF]) ok = false; } const cx = x + nx * 4.5, cz = z + nz * 4.5; if (this.buildings.some(b => hyp(b.cx - cx, b.cz - cz) < b.R + 4) || this.pits.some(p => hyp(p.x - cx, p.z - cz) < 12) || Math.abs(cz - roadZ(cx)) < 8) ok = false; if (ok) best = { d, x0: x, z0: z, x: cx, z: cz, nx, nz, tx, tz }; } } }
      if (!best) continue; const p = best; p.y = Terrain.base(p.x, p.z); p.f = p.y - 2.05; p.yaw = Math.atan2(-p.tz, p.tx); this.pits.push(p);
      T.each(p.x - 7, p.z - 7, p.x + 7, p.z + 7, (x, z, o) => { const dx = x - p.x0, dz = z - p.z0, l = dx * p.nx + dz * p.nz, a = Math.abs(dx * p.tx + dz * p.tz), room = Math.max(a - 2.05, 2.75 - l, l - 6.3), hall = Math.max(a - 0.8, -l, l - 3); const q = Math.min(room, hall) - 0.3, m = o * 4; if (q >= 0) { if (q < this.sd[o]) this.sd[o] = q; if (this.sd[o] < 0) return; if (Math.max(a - 2.05, 2.75 - l, l - 6.3) < 2.6 && l > 1.5) { T.h[o] = Math.max(T.h[o], p.y - 0.02); T.mix[m + 2] *= 0.4; } return; } this.sd[o] = Math.min(this.sd[o], q); T.h[o] = lerp(Terrain.base(x, z) - CREUX, p.f, smooth(0.9, 2.6, l)); T.mix[m] = Math.max(T.mix[m], 190); T.mix[m + 1] = 60; T.mix[m + 2] = 0; if (q < -0.1) this.trenchMask[(Math.floor(z) + HALF) * WORLD + Math.floor(x) + HALF] = 1; });
    }
  }
  inPit(x, z, e = 0) { return this.pits.some(p => { const dx = x - p.x0, dz = z - p.z0, l = dx * p.nx + dz * p.nz, a = Math.abs(dx * p.tx + dz * p.tz); return l > 0 && (a < 1 + e && l < 3 || a < 2.3 + e && l > 2.4 - e && l < 6.6 + e); }); }
  dressPits(r) {
    const B = this.bt, warm = k => new THREE.Color(k * 1.05, k * 0.8, k * 0.58);
    for (const p of this.pits) {
      const at = (a, l, y) => V(p.x0 + p.tx * a + p.nx * l, y, p.z0 + p.tz * a + p.nz * l), yn = Math.atan2(p.nx, p.nz), parts = [], top = p.y + 0.12;
      for (let i = 0; i < 17; i++) parts.push([B.rondin, at((i - 8) * 0.29, 4.5, top + (i & 1) * 0.02), yawQ(yn + Math.PI / 2), V(4.3 + r() * 0.3, 1, 1), warm(0.5 + r() * 0.2)]);
      parts.push([B.butte, at(0, 4.75, top + 0.02), yawQ(yn), V(2.95, 0.72, 2.55), 0.9]); for (const a of [-1.5, 0.6]) parts.push([B.bags2, at(a + r() * 0.3, 2.62, top + 0.14), yawQ(yn + (r() - 0.5) * 0.1), V(0.95, 0.9, 1), 0.8]);
      this.roof(p.x0 + p.nx * 4.5, top, p.z0 + p.nz * 4.5, 2.1, 0.17, 2.45, yn + Math.PI / 2, 1600, parts);
      const put = (b, ...a) => this.prop(B[b], ...a);
      put('rondin', at(0, 2.5, p.y - 0.06), yawQ(p.yaw), V(2.5, 1.05, 1.05), 0.8); for (const s of [-1, 1]) put('rondin', at(s * 0.95, 2.5, p.y - 1.05), new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 1.5708), V(2.15, 0.9, 0.9), 0.75);
      put('lampe', at(-1.2, 5.6, p.y - 0.26), yawQ(0), ONE, 1); for (let l = 3; l < 6; l += 1.02) put('plank', at(0, l, p.f + 0.03), yawQ(p.yaw), V(2.4, 0.05, 0.9), warm(0.55));
      for (const [n, a, l, s, H] of [['old_bed_frame', 1.35, 5.2, 0.9, null], ['painted_wooden_table', -1.3, 5.5, 0.62, null], ['wooden_military_crate', -1.5, 3.5, 0.9, [0.55, 0.22, 0.26, 120, 'wood']], ['ammo_box', 1.5, 3.3, 1.4, null], ['barrel_stove', 0.2, 5.9, 0.8, null]]) if (r() < 0.8) { const q = at(a, l, 0); this.put(n, q.x, q.z, s, 0, 0, H, undefined, n === 'old_bed_frame' ? yn : p.yaw); }
    }
  }
  prop(B, ...a) { const M = a[0].isMatrix4 ? a[0].elements : null; this.props.push({ i: B.add(...a), B, a, x: M ? M[12] : a[0].x, z: M ? M[14] : a[0].z, r: B === this.bt.lining ? 0.7 : 0.15 }); }

  plant(r) {
    const T = G.terrain, ok = (x, z, R) => { if (inBase(0, x, z, 3) || inBase(1, x, z, 3)) return false; if (Math.abs(z - roadZ(x)) < R + 2.5) return false; for (const b of this.buildings) if (hyp(b.cx - x, b.cz - z) < b.R + R + 0.6) return false; if (this.inPit(x, z, 2)) return false; for (const t of this.trenches) for (let i = 0; i + 1 < t.p.length; i++) if (segDist(x, z, ...t.p[i], ...t.p[i + 1]).d < R + 2) return false; return true; };
    for (let i = 0; i < (BIG ? 400 : 230); i++) { const cl = r() < (BIG ? 0.35 : 0.6), k = (r() * 6) | 0, x = cl ? [-92, 92, -56, 56, -28, 30][k] + r.range(-11, 11) : r.range(-116, 116), z = cl ? [50, -50, -52, 50, 72, -70][k] + r.range(-16, 16) : r.range(-PLAY_Z - 4, PLAY_Z + 4); if (!ok(x, z, 0.4) || (Math.abs(x) < 60 && r() < 0.35)) continue; const front = Math.abs(x) < 50, v = front ? (r() < 0.65 ? 3 + ((r() * 2) | 0) : (r() * 3) | 0) : r() < 0.42 ? 5 + ((r() * 3) | 0) : (r() * 3) | 0; this.addTree(this.treeB[v], x, z, r() * 6.28, 0.8 + r() * 0.7, 0.21, 4); }
    const seul = (x, z, d) => !this.trees.some(t => hyp(t.x - x, t.z - z) < d);
    // Lisières : une forêt épaisse ferme la carte au nord et au sud, hors de la zone de combat
    for (const s of [1, -1]) for (let k = 0; k < (BIG ? 400 : 330); k++) { const u = r(), z = s * (PLAY_Z + 2.5 + u * u * (HALF - PLAY_Z - 5)), x = r.range(-HALF + 3, HALF - 3); if (!seul(x, z, 2.6)) continue; const v = r() < 0.8 ? 5 + ((r() * 2) | 0) : r() < 0.6 ? 7 : (r() * 3) | 0; this.addTree(this.treeB[v], x, z, r() * 6.28, 0.85 + r() * 0.65, 0.2, 4); if (r() < 0.3) this.addShrub((r() * 3) | 0, x + r.range(-2, 2), z + r.range(-2, 2), r() * 6.28, 0.7 + r() * 0.6); }
    // Bosquets des hauteurs et broussailles : deux à deux, pour que chaque camp ait les mêmes couverts
    for (const [x0, z0, R, n] of [[-88, 66, 13, 16], [-91, -67, 14, 18], [-60, 88, 10, 8], [-29, -74, 9, 7], [-31, 49, 8, 6], [-108, 50, 10, 10], ...(BIG ? [[-92, 120, 14, 18], [-94, -112, 15, 18], [-32, 92, 8, 7], [-30, -130, 10, 9], [-62, 148, 10, 9], [-104, 88, 12, 12], ...[[-100, 106, 15, 30], [-102, -94, 15, 30], [-56, 108, 11, 18], [-57, -108, 11, 18], [-17, 130, 13, 24], [-19, -126, 13, 22], [-84, 140, 14, 24], [-86, -140, 14, 24]]] : []), ...FORETS]) for (let i = 0; i < n; i++) { const a = r() * 6.28, q = R * Math.sqrt(r()), x = x0 + Math.cos(a) * q, z = z0 + Math.sin(a) * q, v = r() < 0.72 ? 5 + ((r() * 2) | 0) : r() < 0.5 ? 7 : (r() * 3) | 0, y = r() * 6.28, k = 0.75 + r() * 0.6; if (Math.abs(z) < PLAY_Z + 4 && Math.abs(x) < 120) for (const s of [1, -1]) if (ok(x * s, z * s, 0.5) && seul(x * s, z * s, 2.3)) this.addTree(this.treeB[v], x * s, z * s, y, k, 0.2, 4); }
    for (let i = 0; i < (BIG ? 560 : 310); i++) { const x = r.range(-117, -3), z = r.range(-PLAY_Z - 3, PLAY_Z + 3), v = fbm(x * 0.06 + 3, z * 0.06, 2) + r() * 0.3, w = r() < 0.45 ? 2 : (r() * 2) | 0, k = 0.65 + r() * 0.6, y = r() * 6.28; if (v < 0.02) continue; for (const s of [1, -1]) if (ok(x * s, z * s, 0.1)) this.addShrub(w, x * s, z * s, y, k); }
    for (let x = -110; x <= 110; x += 20) if (r() < 0.9 && Math.abs(x) < 85) this.addTree(this.poleB, x, roadZ(x) + 5.6, r.range(-0.2, 0.2) + 1.57, 1, 0.16, 6, r.range(-0.13, 0.13));
    // Barbelés et hérissons du no man's land
    for (const s of [1, -1]) { for (let z = 8 - PLAY_Z; z < PLAY_Z - 8; z += 3.25) { const x = -31 + Math.sin(z * 0.13) * 2.6; if (Math.abs(z * s - roadZ(x * s)) < 5 || r() < 0.24 || !ok(x * s, z * s, 0.2)) continue; this.addFort('wire', x * s, z * s, 1.57 + Math.cos(z * 0.13) * 0.33 + r.range(-0.15, 0.15)); }
      for (const [x, z] of [[-34, -7.6], [-33, 5.8], [-29, -5.8], [-46, 9], [-60, -7.5], [-28, 12]]) this.addFort('hedgehog', x * s, z * s, r() * 6); for (const [x, z] of [[-82, 9.5], [-82, -13], [-82, 15], [-82, -18], [-50, 11.4], [-52, -11]]) this.addFort('hesco', x * s, z * s, 1.57 + r.range(-0.1, 0.1));
      for (const [x, z] of [[-46.8, 26], [-76, 20], [-98, 14], ...(BIG ? [[-47, 112], [-47, -112], [-77, 100], [-77, -100]] : [])]) this.addFort('supply', x * s, z * s, r() * 6); this.addFort('mg', -37.2 * s, 13 * s, s * 1.57); this.addFort('mg', -37 * s, -41 * s, s * 1.57); if (BIG) for (const z of [122, -122]) this.addFort('mg', -37.4 * s, z * s, s * 1.57); for (const [x, z] of [[-80, 30], ...(BIG ? [[-80, 110], [-80, -110]] : [])]) if (!this.inPit(x * s, z * s, 2)) this.addFort('mortar', x * s, z * s, s * 1.57); }
    for (const [x, z, y] of [[-9, 7, 0.4], [8, -7.4, 0.1], [-6, -7.8, -0.2], [11, 7.8, 0.1], [2, 7.2, 1.57], [17, 6.6, 0.8]]) this.addFort('bags', x, z, y); this.addFort('logs', -11, -6.6, 0.2); this.addFort('logs', 13.5, 8, 0.1); this.addFort('hedgehog', 3, -6.2, 0.4); this.addFort('hedgehog', -4, 6.6, 1.4);
  }
  addShrub(v, x, z, yaw, k) { const B = this.shrubB[v], b = { B, x, z, on: true, a: [V(x, Math.min(...[[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].map(([a, b]) => G.terrain.height(x + a * k, z + b * k))) - 0.03, z), yawQ(yaw), V(k, k * 1.05, k), 0.72 + (Math.abs(Math.sin(x * 7 + z)) * 0.3)] }; b.i = B.add(...b.a); this.shrubs.push(b); }
  addTree(B, x, z, yaw, s, rad, h, tilt = 0) {
    const R = rad * s + 0.08, y = Math.min(...[[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]].map(([a, b]) => G.terrain.height(x + a, z + b))) - 0.07, q = yawQ(yaw); if (tilt) q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), tilt)); const t = { B, x, y, z, s, q, alive: true, hp: 130, a: [V(x, y, z), q, V(s, s, s), rand(0.7, 1)] }; t.i = B.add(...t.a); t.box = this.addBox({ x, y: y + h * s / 2, z, hx: rad * s, hy: h * s / 2, hz: rad * s, hp: 130, mat: 'wood', owner: t, see: true, crush: 2 }); t.hurt = (b, d, p) => { t.hp -= d; if (t.hp <= 0) this.fell(t, p); }; this.trees.push(t); return t;
  }
  fell(t, p) {
    if (!t.alive) return; t.alive = false; for (const c of this.cables) if (c.a === t || c.b === t) c.m.visible = false; this.delBox(t.box); t.B.remove(t.i); t.stump = this.bt.stump.add(V(t.x, t.y, t.z), t.q, V(t.s, t.s * rand(0.6, 1.3), t.s)); const d = p ? V(t.x - p.x, 0, t.z - p.z).normalize() : V(rand(-1, 1), 0, rand(-1, 1)).normalize();
    const m = new THREE.Mesh(t.B.m.geometry, t.B.m.material); caster(m); m.position.set(t.x, t.y + 0.6 * t.s, t.z); m.quaternion.copy(t.q); m.scale.setScalar(t.s); this.scene.add(m); this.falling.push({ m, ax: V(d.z, 0, -d.x), a: 0, w: 0.25, q0: t.q.clone(), t: 0 }); G.audio.at('wood', V(t.x, t.y + 1, t.z), 0.8); G.fx.debris('wood', V(t.x, t.y + 0.6, t.z), 8, 4, 0.12);
  }

  scatter(r) {
    const T = G.terrain, kits = {}, put = this.put = (n, x, z, s, rx = 0, yo = 0, H = null, tint = n.startsWith('painted') ? new THREE.Color(0.42, 0.36, 0.3) : undefined, yw) => {
      const kit = (kits[n] ||= fuse(A.models[n]).map(({ geo, mat }) => { const low = coarse(geo); return new Batch(this.scene, geo, mat, BIG ? 260 : 150, { low, sg: low, dist: n === 'covered_car' ? 22 : n === 'rock_09' ? 30 : 11 }); })), ang = yw ?? r() * 6.28, e = new THREE.Euler(rx, ang, rx ? 0 : (r() - 0.5) * 0.06), q0 = new THREE.Quaternion().setFromEuler(e), q = q0.clone(), bb = (kit.bb ||= kit.reduce((a, b) => { const g = b.m.geometry; g.computeBoundingBox(); const { min, max } = g.boundingBox; return [Math.max(a[0], -min.x, max.x), Math.max(a[1], -min.z, max.z)]; }, [0.1, 0.1])), sol = () => { const f = this.fit(x, z, ang, bb[0] * s * 0.85, bb[1] * s * 0.85); if (f.gap > 0.6 || rx) { q.copy(q0); return T.height(x, z); } const c = Math.cos(ang), n = Math.sin(ang); q.setFromUnitVectors(UP, V(-f.kx * c - f.kz * n, 1, f.kx * n - f.kz * c).normalize()).multiply(q0); return f.y + 0.02; }, y = sol(), p = { x, z, yo, y: y + yo }, sc = V(s, s, s), col = tint === undefined ? 1 : new THREE.Color(tint);
      p.move = y2 => { p.y = (y2 ?? sol()) + yo; kit.forEach((b, k) => b.set(p.i[k], V(x, p.y, z), q, sc)); }; const place = () => { p.on = true; p.i = kit.map(b => b.add(V(x, p.y, z), q, sc, col)); }; place(); p.y0 = y;
      if (H) { const O = { hurt: (b, d) => { b.hp -= d; if (b.hp <= 0 && b.alive) { this.delBox(b); p.on = false; kit.forEach((k, j) => k.remove(p.i[j])); G.fx.debris(b.mat, V(x, p.y + 0.5, z), 10, 4, 0.18); if (b.mat === 'wood') G.fx.planches(V(x, p.y + 0.45, z), 3, 0.7); if (n === 'Barrel_01') { G.combat.explode(V(x, y + 0.5, z), { r: 4.5, dmg: 90, vis: 2.6, crater: 1.3 }); } } } }; p.box = this.addBox({ x, y: p.y + H[1], z, hx: H[0], hy: H[1], hz: H[2], yaw: e.y, hp: H[3], mat: H[4], owner: O, crush: 1, see: !!H[5] }); p.casse = () => p.on && O.hurt(p.box, 1e9); }
      p.renew = () => { p.y = y + yo; if (p.box) this.revive(p.box); p.y = sol() + yo; if (p.on) p.move(); else place(); }; this.props2.push(p); return p;
    };
    for (const s of [1, -1]) { for (let i = 0; i < 3; i++) { put('Barrel_01', s * (-96 + i * 0.9), s * (-17 + (i % 2) * 0.7), 1, 0, 0, [0.28, 0.44, 0.28, 60, 'metal'], 0x6a7058); } for (const [x, z] of [[-78, 28], [-44.6, 33.5], [-46, -37], [-97, 9]]) put('ammo_box', s * x, s * z, 1.5); for (const [x, z] of [[-47, 24], [-90, 14]]) put('metal_jerrycan_green', s * x, s * z, 1); }
    for (const [x, z] of [[6, 9.5], [-7, -7], [19, -6], [-26, 6], [28, -7]]) put('old_tyre', x, z, 1.25, 1.57, 0.07); for (const [x, z] of [[-24, 6.3], [25, -6.8], [-12, 7.6], [6.5, -7.2], [18.5, 7.8]]) put('concrete_road_barrier_02', x, z, 1.05, 0, 0, [0.78, 0.55, 0.2, 700, 'concrete']); put('Barrel_01', 10.5, 9, 1, 0, 0, [0.28, 0.44, 0.28, 60, 'metal'], 0x8a5a48); put('Barrel_01', -8.5, -8.6, 1, 0, 0, [0.28, 0.44, 0.28, 60, 'metal'], 0x5a6470);
    this.cover(r, put);
    const DIM = { painted_wooden_table: [1.15, 0.4, 0.5, 70, 'wood'], painted_wooden_chair_01: [0.22, 0.42, 0.22, 25, 'wood', 1], barrel_stove: [0.28, 0.42, 0.28, 300, 'metal'], old_bed_frame: [0.45, 0.35, 0.95, 90, 'metal'], painted_wooden_cabinet: [0.55, 0.55, 0.28, 90, 'wood'], painted_wooden_shelves: [0.45, 0.5, 0.18, 45, 'wood', 1], wooden_military_crate: [0.68, 0.25, 0.3, 120, 'wood'], Barrel_01: [0.28, 0.44, 0.28, 60, 'metal'], old_tyre: null };
    for (const B of this.buildings) for (const [n, x, z, a, f = 0] of B.fur) {
      const sol = f ? B.pieces.find(q => q.alive && (q.kind === 'floor' || q.kind === 'dalle') && Math.abs(q.ly - f * 3) < 0.4 && Math.abs(q.lx - x) < q.hx - 0.1 && Math.abs(q.lz - z) < q.hz - 0.1) : null; if (f && !sol) continue;
      const p = put(n, B.cx + x * B.c + z * B.s, B.cz - x * B.s + z * B.c, n === 'old_tyre' ? 1.25 : n === 'painted_wooden_table' ? 0.8 : 1, n === 'old_tyre' ? 1.57 : 0, (n === 'old_tyre' ? 0.07 : 0) + (f ? f * 3 : B.low ? 0 : 0.07), DIM[n], n.startsWith('painted') ? new THREE.Color(0.42, 0.36, 0.3) : undefined, B.yaw + a); if (sol) (sol.meubles ||= []).push(p);
    }
  }

  /** Couverts et débris du no man's land, posés deux à deux pour que chaque camp trouve le même terrain. */
  cover(r, put) {
    const free = (x, z, R) => { if (Math.abs(z - roadZ(x)) < R + 3.4) return false; for (const b of this.buildings) if (hyp(b.cx - x, b.cz - z) < b.R + R) return false; if (this.inPit(x, z, 1.5)) return false; for (const t of this.trenches) for (let i = 0; i + 1 < t.p.length; i++) if (segDist(x, z, ...t.p[i], ...t.p[i + 1]).d < R + 2.2) return false; let ok = true; this.near(x, z, R + 0.6, b => { if (hyp(b.x - x, b.z - z) < R + Math.max(b.hx, b.hz)) ok = false; }); return ok; };
    const pair = (n, x0, x1, z0, z1, R, f) => { for (let i = 0, k = 0; i < n && k < n * 14; k++) { const x = r.range(x0, x1), z = r.range(z0, z1); if (!free(x, z, R) || !free(-x, -z, R)) continue; i++; f(x, z); f(-x, -z); } };
    for (const s of [1, -1]) { for (const [x, z] of [[-28.5, -10.2], [-56, 2.6], [-24, 40]]) put('covered_car', s * x, s * z, 1.12, 0, -0.12, [0.98, 0.72, 2.3, 520, 'metal'], 0x9a8f80); for (const [x, z] of [[-79, 25.6], [-47.5, -40], [-93, -15]]) put('wooden_military_crate', s * x, s * z, 1.1, 0, 0, [0.68, 0.25, 0.3, 120, 'wood']);
      for (const [x, z] of [[-10.5, 9.8], [-27, -14.5]]) for (let i = 0; i < 6; i++) put('cement_bag', s * x + ((i % 3) - 1) * 0.5, s * z + (i > 2 ? 0.12 : 0), 1.15, 0, i > 2 ? 0.19 : 0); }
    pair(9, -30, -3, 4 - PLAY_Z, -34, 1.6, (x, z) => put('rock_09', x, z, 16 + r() * 7, 0, -0.1, [0.65, 0.42, 1.0, 1500, 'concrete'], 0xb0a698)); pair(7, -30, -3, 38, PLAY_Z - 4, 1.6, (x, z) => put('rock_09', x, z, 16 + r() * 7, 0, -0.1, [0.65, 0.42, 1.0, 1500, 'concrete'], 0xb0a698));
    pair(9, -66, -6, 4 - PLAY_Z, PLAY_Z - 4, 0.8, (x, z) => put('tree_stump_01', x, z, 0.8 + r() * 0.4, 0, 0.06)); pair(13, -96, -4, 4 - PLAY_Z, PLAY_Z - 4, 0.8, (x, z) => put('dry_branches_medium_01', x, z, 1.2 + r() * 0.9, 0, 0));
    // Appuis de fortune : de quoi traverser par bonds d'une tranchée à l'autre
    for (const s of [1, -1]) for (const [t, x, z, a] of [...(BIG ? [['bags', -25, 98, 1.57], ['parapet', -29, 120, 1.5], ['hesco', -27, 133, 1.57], ['bags', -24, -98, 1.57], ['parapet', -28, -124, 1.6], ['hesco', -30, -136, 1.57], ['logs', -58, 112, 1.57], ['bags', -58, -112, 1.57]] : []), ['bags', -24, 52, 1.57], ['logs', -15, 60, 1.5], ['bags', -8, 47, 1.7], ['bags', -23, -47, 1.5], ['hesco', -15, -56, 1.57], ['bags', -9, -44, 1.4], ['bags', -24, 74, 1.6], ['logs', -10, 80, 1.6], ['bags', -20, -76, 1.57], ['bags', -57, 38, 1.57], ['hesco', -58, 16, 1.57], ['bags', -57, -48, 1.57], ['logs', -58, -22, 1.57]]) if (free(s * x, s * z, 0.7)) this.addFort(t, s * x, s * z, a + (s < 0 ? Math.PI : 0));
    // L'église est plus près de A que de C (47 m contre 54) et l'approche de C plus nue : couverts en plus de ce côté seulement
    for (const [t, x, z, a] of [['hesco', 14, -4, 1.9], ['logs', 18, -12, 1.8], ['hesco', 23, -19, 1.9], ['bags', 20, -25, 1.7], ['hesco', 27, -27, 1.75], ['logs', 26, -11, 1.9], ['bags', 15, -18, 1.8], ['hesco', 30.5, -19, 1.8], ['hesco', 29, -37, 1.57], ['logs', 22, -33, 1.6]]) if (free(x, z, 0.5)) this.addFort(t, x, z, a + Math.PI);
  }

  grow(r) {
    const T = G.terrain, dens = this.R ? 1 : 1, g = mergeGeometries([0, 1.05, 2.1].map(a => { const q = new THREE.PlaneGeometry(1.25, 0.56); q.translate(0, 0.25, 0); q.rotateY(a); const n = q.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return q; }));
    const m = new THREE.MeshStandardMaterial({ map: A.tex.grass, alphaTest: 0.26, side: THREE.DoubleSide, roughness: 1, color: 0xd2bd92 }); this.windU = { value: 0 };
    m.onBeforeCompile = s => { s.uniforms.wt = this.windU; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float wt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ww=instanceMatrix[3][0]*.35+instanceMatrix[3][2]*.22; transformed.x+=(sin(wt*1.9+ww)*.09+sin(wt*4.7+ww*3.)*.03)*position.y;'); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
    const gc = WORLD / 64; for (let cz = -gc; cz < gc; cz++) for (let cx = -gc; cx < gc; cx++) {
      const L = []; for (let i = 0; i < 1500; i++) { const x = (cx + r()) * 32, z = (cz + r()) * 32, k = T.mixAt(x, z, 2); if (r() > (k - 0.45) * 2.4 || T.mixAt(x, z, 0) > 0.4) continue; const s = 0.5 + r() * 0.75; L.push([x, z, s, r() * 6.28]); }
      if (!L.length) continue; const im = new THREE.InstancedMesh(g, m, L.length); im.receiveShadow = true; L.forEach(([x, z, s, a], i) => { im.setMatrixAt(i, M4.compose(V(x, Math.min(T.height(x, z), T.height(x + 0.3 * s, z), T.height(x - 0.3 * s, z), T.height(x, z + 0.3 * s), T.height(x, z - 0.3 * s)) - 0.02, z), yawQ(a), V(s, s * (0.7 + r() * 0.5) * (1 + 1.3 * smooth(0.06, 0.3, fbm(x * 0.07 + 20, z * 0.07, 2))), s))); im.setColorAt(i, new THREE.Color().setScalar(0.7 + r() * 0.5)); }); im.computeBoundingSphere(); im.matrixAutoUpdate = false; this.scene.add(im); this.grass.push({ im, L, cx, cz, L0: [...L], m0: im.instanceMatrix.array.slice() });
    }
    // Rideau d'arbres à l'horizon
    const tm = new THREE.MeshBasicMaterial({ map: A.tex.treeline, alphaTest: 0.25, side: THREE.DoubleSide, fog: false, color: 0x8a94a4 }); for (const [R, h, y, k] of [[215, 15, 1, 2.1], [330, 24, 6, 3]]) { const mt = tm.clone(); mt.color.multiplyScalar(k); const c = new THREE.CylinderGeometry(R, R, h, 48, 1, true), uv = c.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Math.round(R / 9)); const q = new THREE.Mesh(c, mt); q.position.y = y + h / 2 - 1; this.scene.add(q); }
  }
  setGrass(k) { for (const g of this.grass) g.im.count = Math.floor(g.L.length * k); }

  /** Mottes de terre rejetées par la pelle ; les plus anciennes disparaissent. */
  clod(x, z, s) { const a = [V(x, G.terrain.height(x, z) + 0.03 * s, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(6), rand(6), rand(6))), V(s, s, s), rand(0.7, 1.1)]; this.clods.push({ x, z, a, i: this.bt.motte.add(...a) }); if (this.clods.length > 240) this.bt.motte.remove(this.clods.shift().i); }
  clearClods() { for (const c of this.clods) this.bt.motte.remove(c.i); this.clods.length = 0; }
  /** Le sol a bougé : on réajuste ou détruit ce qui reposait dessus. */
  onTerrain(x, z, r) {
    const T = G.terrain; this.navTouch(x, z, r + 1);
    for (let i = this.props.length - 1; i >= 0; i--) { const p = this.props[i]; if (hyp(p.x - x, p.z - z) < r * 0.62 + p.r) { p.B.remove(p.i); this.props.splice(i, 1); if (Math.random() < 0.35) G.fx.debris('wood', V(p.x, T.height(p.x, p.z) + 0.5, p.z), 1, 5, 0.22); } }
    for (const f of [...this.forts]) if (hyp(f.x - x, f.z - z) < r + 1.2) { const p = this.fit(f.x, f.z, f.yaw, ...emprise(f.D)), y = p.y; if (Math.abs(y - f.y) > 0.9 || p.gap > 0.95) this.killFort(f); else if (Math.abs(y - f.y) + Math.abs(p.kx - f.kx) + Math.abs(p.kz - f.kz) > 0.02) { const d = y - f.y; f.y = y; f.kx = p.kx; f.kz = p.kz; for (const b of f.boxes) b.y += d; this.scaleFort(f); } }
    for (const b of this.covers) if (b.marche && b.alive && hyp(b.x - x, b.z - z) < r * 0.62 + 0.6) b.owner.hurt(b, 1e9);
    for (const t of this.trees) if (t.alive && hyp(t.x - x, t.z - z) < r * 0.8 && Math.abs(T.height(t.x, t.z) - 0.1 - t.y) > 0.7) this.fell(t, { x, z });
    for (const g of this.grass) { if (hyp((g.cx + 0.5) * 32 - x, (g.cz + 0.5) * 32 - z) > r + 24) continue; let ch = false; g.L.forEach((l, i) => { if (l && hyp(l[0] - x, l[1] - z) < r * 0.85) { g.im.setMatrixAt(i, ZERO); g.im.instanceMatrix.addUpdateRange(i * 16, 16); g.L[i] = null; ch = true; } }); if (ch) g.im.instanceMatrix.needsUpdate = true; }
    G.fx.reveil(x, z, r); for (const L of [this.heaps, this.heapsL]) for (const t of L) if (hyp(t.x - x, t.z - z) < r) this.bt.tas.set(t.i, V(t.x, T.height(t.x, t.z) + this.socle(t.x, t.z) - 0.04, t.z), t.a[1], t.a[2]);
    for (const b of this.shrubs) if (b.on && hyp(b.x - x, b.z - z) < r * 0.8) { b.on = false; b.B.remove(b.i); }
    for (const c of this.clods) if (hyp(c.x - x, c.z - z) < r) this.bt.motte.set(c.i, V(c.x, T.height(c.x, c.z) + 0.03, c.z), c.a[1], c.a[2]);
    for (const p of this.props2) if (p.on && hyp(p.x - x, p.z - z) < r + 0.5) p.move();
  }

  update(dt) {
    this.windU.value = G.time; this.flock(); const L = this.pending, t0 = performance.now(); for (let i = 0, n = L.length; i < n;) { const p = L[i]; p.t -= dt; if (p.t <= 0 && performance.now() - t0 < 2) { L.splice(i, 1); n--; p.f(); } else i++; } // un gros éboulement s'étale sur quelques images
    for (const f of this.forts) if (f.prog < 1) { f.prog = Math.min(1, f.prog + dt * 3); this.scaleFort(f); }
    for (let i = this.falling.length - 1; i >= 0; i--) { const f = this.falling[i]; f.t += dt; if (f.a < 1.5) { f.w += dt * 1.6 * Math.sin(f.a + 0.12); f.a = Math.min(1.5, f.a + f.w * dt); f.m.quaternion.setFromAxisAngle(f.ax, f.a).multiply(f.q0); if (f.a >= 1.5) { G.fx.splashDust(f.m.position.clone().add(V(-f.ax.z * -2.5, 0, -f.ax.x * 2.5)), 1.4, 6); G.audio.at('thud', f.m.position, 0.7); f.t = 0; } } else { f.m.position.y -= Math.max(0, f.t - 14) * dt * 0.12; if (f.t > 24) { this.scene.remove(f.m); this.falling.splice(i, 1); } } }
  }
}
Object.assign(World.prototype, Bati, Camp);
