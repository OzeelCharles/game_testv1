// Soldats : corps skinné procédural, animation par cinématique inverse, ragdoll, déplacement.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { A } from './assets.js';
import { RELIEF } from './textures.js';
import { W, TORSE, gunFar, CLASSES, GADGET, SIDES, NADES, chiffres, cle } from './weapons.js';
import { Crowd, skinShader } from './crowd.js';
import { Assaut } from './assaut.js';
import { G, V, TEAM, clamp, lerp, rand, sat, damp, hyp, smooth, wrapPi, pick, PLAY_X, PLAY_Z, settings } from './core.js';

const JN = ['P', 'C', 'N', 'D', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hipL', 'hipR', 'knL', 'knR', 'anL', 'anR', 'toL', 'toR'];
const REST = { P: [0, 0.95, 0], C: [0, 1.18, 0.0], N: [0, 1.47, 0.01], D: [0, 1.7, 0], shL: [-0.19, 1.42, 0.01], shR: [0.19, 1.42, 0.01], elL: [-0.22, 1.14, 0.01], elR: [0.22, 1.14, 0.01], haL: [-0.23, 0.88, 0], haR: [0.23, 0.88, 0], hipL: [-0.1, 0.92, 0], hipR: [0.1, 0.92, 0], knL: [-0.105, 0.5, 0], knR: [0.105, 0.5, 0], anL: [-0.105, 0.09, 0.02], anR: [0.105, 0.09, 0.02], toL: [-0.11, 0.045, -0.16], toR: [0.11, 0.045, -0.16] };
const BONES = [['P', 'C', 'hipL', 'hipR'], ['C', 'N', 'shL', 'shR'], ['N', 'D', 'shL', 'shR'], ['shL', 'elL'], ['elL', 'haL'], ['shR', 'elR'], ['elR', 'haR'], ['hipL', 'knL'], ['knL', 'anL'], ['hipR', 'knR'], ['knR', 'anR'], ['anL', 'toL'], ['anR', 'toR']];
const L_UA = 0.285, L_FA = 0.262, L_TH = 0.425, L_SH = 0.415;

const _x = V(), _y = V(), _z = V(), _r = V();
function boneMatrix(out, J, b, i, right) {
  const a = J[b[0]], c = J[b[1]]; _y.subVectors(c, a).normalize(); if (i === 2 && J.hr) _r.copy(J.hr); else if (b[2]) _r.subVectors(J[b[3]], J[b[2]]).normalize(); else _r.copy(right);
  _z.crossVectors(_r, _y); if (_z.lengthSq() < 0.02) _z.set(-right.z, 0.001, right.x); _z.normalize(); _x.crossVectors(_y, _z).normalize(); out.makeBasis(_x, _y, _z); out.setPosition(a); return out;
}
const restJ = {}; for (const k of JN) restJ[k] = V(...REST[k]);
const INV = BONES.map((b, i) => boneMatrix(new THREE.Matrix4(), restJ, b, i, V(1, 0, 0)).invert());

// ---------- Géométrie du corps ----------
function skin(g, w) { // w(x,y,z) -> [[os, poids], ...]
  g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) w(p.getX(i), p.getY(i), p.getZ(i)).slice(0, 4).forEach(([b, k], j) => { si[i * 4 + j] = b; sw[i * 4 + j] = k; }); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g;
}
function tint(g, c) { const n = g.attributes.position.count, a = new Float32Array(n * 3), q = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = q.r; a[i * 3 + 1] = q.g; a[i * 3 + 2] = q.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
let lite = false; // vrai pendant la construction du corps allégé (loin et ombres)
function loft(rings, seg = 10, u = 3) { // anneaux [x,y,z,rx,rz]
  if (lite) seg = Math.max(6, Math.round(seg * 0.6));
  const pos = [], uv = [], idx = [], n = rings.length; rings.forEach(([x, y, z, rx, rz], j) => { for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); const f = 1 + 0.035 * Math.sin(y * 60 + a * 2) * (j && j < n - 1 ? 1 : 0); pos.push(x + c * rx * f, y, z + s * rz * f); uv.push(i / seg * u * Math.max(0.35, (rx + rz) * 2.4), y * 2.1); } });
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; if (rings[0][1] < rings[n - 1][1]) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function rbox(w, h, d, r, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const k = lite ? 1 : 4, g = new THREE.BoxGeometry(w, h, d, k, k, k), p = g.attributes.position, n = g.attributes.normal, v = V(), c = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.set(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), clamp(v.z, -d / 2 + r, d / 2 - r)); v.sub(c); if (v.lengthSq() > 1e-9) { v.normalize(); n.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r); } p.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z); } g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1))); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 4, p.getY(i) * 4); return g; }
const one = b => () => [[b, 1]], two = (a, b, y0, y1) => (x, y) => { const k = smooth(y0, y1, y); return [[a, 1 - k], [b, k]]; };

const bodyGeo = [null, null, null, null];
/** Équipement de classe et de saison. Pièces : 7 chapeau de brousse, 8 bonnet, 9 lunettes sur le casque, 10 grand sac et pelle, 11 filasse, 12 roquettes, 13 chèche, 14 sacoches de munitions, 15 genouillères, 16 chapka. */
function tenues(e, team, gear, dark, pouch) {
  const T = [0, 1.63, 0.012], [hx, hy, hz] = T, seg = lite ? 8 : 16, r = (() => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647; })(), laine = team ? 0x3c3a36 : 0x3a4032, toile = team ? 0x7a6a4c : 0x5f6844;
  const calotte = (rx, ry, rz, y0, a) => new THREE.SphereGeometry(1, seg, lite ? 5 : 9, 0, 6.2832, 0, a).scale(rx, ry, rz).translate(hx, hy + y0, hz);
  e(calotte(0.116, 0.143, 0.133, 0.055, 1.62), one(2), toile, 7); e(loft([[hx, hy + 0.05, hz, 0.185, 0.198], [hx, hy + 0.064, hz, 0.15, 0.165], [hx, hy + 0.078, hz, 0.109, 0.125]], seg), one(2), toile, 7); e(loft([[hx, hy + 0.074, hz, 0.111, 0.127], [hx, hy + 0.1, hz, 0.11, 0.126]], seg), one(2), dark, 7);
  e(calotte(0.117, 0.15, 0.134, 0.05, 1.6), one(2), laine, 8); e(loft([[hx, hy + 0.03, hz, 0.114, 0.13], [hx, hy + 0.05, hz, 0.118, 0.134], [hx, hy + 0.08, hz, 0.116, 0.132], [hx, hy + 0.09, hz, 0.108, 0.124]], seg), one(2), laine, 8);
  for (const s of [-1, 1]) e(rbox(0.056, 0.04, 0.022, 0.009, hx + s * 0.031, hy + 0.118, hz - 0.15 + 0.004, -0.3, s * 0.18), one(2), 0x15181a, 9); e(loft([[hx, hy + 0.098, hz, 0.127, 0.145], [hx, hy + 0.12, hz, 0.123, 0.141]], seg), one(2), dark, 9);
  e(rbox(0.34, 0.44, 0.19, 0.06, 0, 1.3, 0.27), one(1), pouch, 10); e(rbox(0.29, 0.1, 0.2, 0.04, 0, 1.53, 0.27, 0.1), one(1), gear, 10); for (const s of [-1, 1]) e(rbox(0.07, 0.24, 0.13, 0.03, 0.19 * s, 1.24, 0.27), one(1), gear, 10); e(rbox(0.16, 0.2, 0.02, 0.008, 0.03, 1.28, 0.375), one(1), 0x3a3d33, 10); e(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6).translate(0.03, 1.48, 0.378), one(1), 0x7a5a38, 10);
  const brin = lite ? 60 : 230; for (let i = 0; i < brin; i++) { const a = r() * 6.28, y = 1.2 + r() * 0.34, k = 0.19 + (1.54 - y) * 0.12, L = 0.07 + r() * 0.13, g = new THREE.PlaneGeometry(0.011 + r() * 0.014, L).rotateZ((r() - 0.5) * 0.9).translate(0, -L / 2, 0).rotateX(-0.2 - r() * 0.5).rotateY(a + 1.57).translate(Math.cos(a) * k * 1.05, y, 0.03 - Math.sin(a) * k * 0.9); e(g, one(1), [0x6a6238, 0x4e4a2a, 0x7c7048, 0x3f4426][i & 3], 11); } for (let i = 0; i < (lite ? 30 : 110); i++) { const a = r() * 6.28, L = 0.05 + r() * 0.08, y = hy + 0.08 + r() * 0.1, g = new THREE.PlaneGeometry(0.014, L).rotateZ((r() - 0.5) * 0.9).translate(0, -L / 2, 0).rotateX(-0.5).rotateY(a + 1.57).translate(hx + Math.cos(a) * 0.12, y, hz - Math.sin(a) * 0.135); if (Math.sin(a) > 0.55) continue; e(g, one(2), [0x6a6238, 0x4e4a2a, 0x7c7048][i % 3], 11); }
  for (const s of [-1, 0, 1]) { e(new THREE.CylinderGeometry(0.036, 0.036, 0.42, lite ? 6 : 10).translate(s * 0.09, 1.3, 0.25), one(1), 0x4f5638, 12); e(new THREE.CylinderGeometry(0.006, 0.046, 0.15, lite ? 6 : 10).translate(s * 0.09, 1.58, 0.25), one(1), 0x5d6440, 12); } e(rbox(0.3, 0.22, 0.12, 0.03, 0, 1.18, 0.25), one(1), pouch, 12);
  e(loft([[0, 1.45, 0.0, 0.135, 0.13], [0, 1.49, -0.005, 0.128, 0.13], [0, 1.535, 0, 0.098, 0.108], [0, 1.555, 0, 0.082, 0.092]], seg), one(1), team ? 0x6b5a44 : 0x6d7350, 13); e(rbox(0.13, 0.15, 0.03, 0.012, 0.02, 1.41, -0.15, 0.25), one(1), team ? 0x625240 : 0x646a48, 13);
  for (const s of [-1, 1]) e(rbox(0.1, 0.17, 0.11, 0.02, 0.2 * s, 0.99, -0.02), one(0), pouch, 14); e(rbox(0.19, 0.13, 0.07, 0.02, 0, 1.06, -0.17), one(0), gear, 14);
  for (const [s, o] of [[-1, 8], [1, 10]]) e(rbox(0.105, 0.14, 0.05, 0.02, 0.105 * s, 0.5, -0.062), one(o), dark, 15);
  e(calotte(0.118, 0.142, 0.135, 0.06, 1.62), one(2), 0x54503f, 16); e(loft([[hx, hy + 0.04, hz, 0.128, 0.142], [hx, hy + 0.06, hz, 0.137, 0.15], [hx, hy + 0.11, hz, 0.134, 0.148], [hx, hy + 0.125, hz, 0.112, 0.127]], seg), one(2), 0x463c30, 16);
}
/** Tenue d'un soldat, stable d'une vie à l'autre : [pièces portées, teinte du treillis, peau, teinte du matériel]. */
export function tenue(team, cls, n) {
  let s = (n + 1) * 7919 + team * 104729; const r = () => (s = s * 16807 % 2147483647) / 2147483647, P = [0]; r(); r(); const k = r();
  if (cls === 'eclaireur') { P.push(k < 0.5 ? 7 : k < 0.75 ? 8 : 5); if (r() < 0.72) P.push(11); if (r() < 0.5) P.push(3); } else if (cls !== 'assaut' && k < 0.16) P.push(r() < 0.5 ? 8 : team ? 16 : 7); else { P.push(5); if (r() < (cls === 'assaut' ? 0.55 : 0.25)) P.push(9); }
  if (cls === 'soutien') { P.push(10, 14); } else if (cls === 'genie') { P.push(r() < 0.75 ? 12 : 1); if (r() < 0.6) P.push(15); } else if (cls === 'assaut') { if (r() < 0.5) P.push(1, ...(r() < 0.5 ? [2] : [])); if (r() < 0.55) P.push(15); if (r() < 0.5) P.push(14); } else if (!P.includes(11) && r() < 0.5) P.push(1);
  P.push(6); if (r() < 0.4) P.push(13); if (cls !== 'eclaireur' && r() < 0.45) P.push(3); return [P.reduce((a, p) => a + 2 ** p, 0), (r() * 4) | 0, r(), (r() * 4) | 0];
}
export function bodyGeometry(team, low = false) {
  const id = team + (low ? 2 : 0); if (bodyGeo[id]) return bodyGeo[id]; lite = low; const E = [], e = (g, w, c, p = part) => E.push([tint(skin(g, w), c), p]), gear = team ? 0x5a4c36 : 0x434a32, dark = 0x1d1c19, strap = team ? 0x40372a : 0x353b2b, pouch = team ? 0x4e4230 : 0x3b422d;
  let part = 0;
  // Corps, treillis, gilet, casque et bottes : modèle préparé hors ligne (README). Pièces : veste, pantalon, gilet, casque, bottes, gants, visage, cagoule, yeux
  const M = A.soldat[low ? 1 : 0], n = M.n, pos = [], nor = [], uv = [], col = [], si = [], sw = [], kind = [], pc = [], idx = [...M.idx], KIND = [0, 0, 2, 3, 2, 1, 2, 1, 1], TINT = [0xffffff, 0xffffff, team ? 0x9a8260 : 0x77805a, team ? 0x8f7c5e : 0x6f7853, 0xa08a74, 0x38352c, 0x857a72, 0x35342c, 0xb8b0a6].map(c => new THREE.Color(c)), iris = new THREE.Color(0x1c1712);
  for (let i = 0; i < n; i++) {
    const o = i * 8, p = M.ao[i * 2 + 1], k = KIND[p], c = p === 8 && M.v[o + 5] < -0.965 ? iris : TINT[p], a = 0.28 + 0.72 * Math.pow(M.ao[i * 2] / 255, 0.8), u = k ? 1 : p ? 3.2 : 6; pos.push(M.v[o], M.v[o + 1], M.v[o + 2]); nor.push(M.v[o + 3], M.v[o + 4], M.v[o + 5]); uv.push(M.v[o + 6] * u, M.v[o + 7] * u); col.push(c.r * a, c.g * a, c.b * a); kind.push(k); pc.push(p === 3 ? 5 : p === 7 ? 6 : 0); for (let j = 0; j < 4; j++) { si.push(M.si[i * 4 + j]); sw.push(M.sw[i * 4 + j] / 255); }
  }
  // Paquetage : sac à rabat, tapis roulé, radio et antenne, étui, trousse. Chaque élément porte un numéro de pièce : la tenue du soldat dit lesquels il porte
  part = 1; e(rbox(0.27, 0.3, 0.13, 0.04, 0, 1.27, 0.235), one(1), pouch); e(rbox(0.28, 0.07, 0.15, 0.03, 0, 1.425, 0.235, 0.1), one(1), gear); for (const s of [-1, 1]) { e(rbox(0.022, 0.25, 0.012, 0.005, 0.07 * s, 1.29, 0.303), one(1), strap); e(rbox(0.055, 0.15, 0.09, 0.02, 0.158 * s, 1.21, 0.235), one(1), gear); } e(rbox(0.17, 0.12, 0.05, 0.02, 0, 1.2, 0.315), one(1), gear); part = 2; e(new THREE.CylinderGeometry(0.056, 0.056, 0.34, lite ? 7 : 14).rotateZ(1.57).translate(0, 1.07, 0.245), one(1), team ? 0x6a5f4a : 0x59604a); for (const x of [-0.1, 0.1]) e(new THREE.CylinderGeometry(0.0585, 0.0585, 0.018, lite ? 7 : 14).rotateZ(1.57).translate(x, 1.07, 0.245), one(1), dark);
  part = 3; e(rbox(0.055, 0.12, 0.042, 0.012, 0.115, 1.36, -0.165, -0.12), one(1), dark); e(new THREE.CylinderGeometry(0.004, 0.006, 0.24, 5).translate(0.13, 1.52, -0.14), one(1), dark); part = 0; e(rbox(0.055, 0.19, 0.1, 0.02, 0.215, 0.76, 0), one(9), pouch); e(rbox(0.03, 0.09, 0.034, 0.01, 0.228, 0.87, -0.012), one(9), dark);
  tenues(e, team, gear, dark, pouch);
  const q = mergeGeometries(E.map(([o]) => { o = o.index ? o.toNonIndexed() : o; for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'].includes(k)) o.deleteAttribute(k); return o; })), at = q.attributes, push = (d, a) => { for (const v of a.array) d.push(v); }, m = at.position.count; push(pos, at.position); push(nor, at.normal); push(uv, at.uv); push(col, at.color); push(si, at.skinIndex); push(sw, at.skinWeight); for (const [o, k] of E) for (let i = 0, z = (o.index || o.attributes.position).count; i < z; i++) pc.push(k); for (let i = 0; i < m; i++) { kind.push(1); idx.push(n + i); }
  const g = new THREE.BufferGeometry(); for (const [k, d, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['skinWeight', sw, 4], ['aB', kind, 1], ['aP', pc, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(d, s)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(V(0, 1, 0), 1.6); lite = false; return (bodyGeo[id] = g);
}
/** Treillis par camp : neuf, délavé, sombre, autre motif de saison ; et quatre usures de matériel. */
const PAL = [[[1, 1, 1], [1.35, 1.3, 1.12], [0.72, 0.8, 0.7], [1.3, 1.12, 0.82]], [[1, 1, 1], [1.28, 1.22, 1.08], [0.72, 0.74, 0.66], [0.86, 1.02, 0.84]]], MATE = [[1, 1, 1], [1.3, 1.2, 1], [0.72, 0.76, 0.72], [1.1, 1, 0.78]];
const mats = [];
function bodyMat(team) {
  if (mats[team]) return mats[team]; const m = (mats[team] = new THREE.MeshStandardMaterial({ map: A.tex['camo' + team], normalMap: A.tex.burlapN, vertexColors: true, side: THREE.DoubleSide }));
  // aB : 0 = tissu camouflé, 1 = couleur par sommet, 2 = atlas (gilet, bottes, visage), 3 = casque. Brassards et bande de casque : seul repère de camp
  const band = new THREE.Color(TEAM[team].hex).lerp(new THREE.Color(0x4a463e), 0.3);
  m.onBeforeCompile = s => {
    skinShader(s); Object.assign(s.uniforms, { sDiff: { value: A.tex.soldat_diff }, sNor: { value: A.tex.soldat_nor }, band: { value: band }, pal: { value: PAL[team].map(c => new THREE.Vector3(...c)) }, mate: { value: MATE.map(c => new THREE.Vector3(...c)) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aB; varying float vB; varying vec3 vR,vT; uniform vec3 pal[4],mate[4];').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=aB; vR=position; { vec4 k=tenue(); vT=aB<.5?pal[int(k.y+.5)]:aB<1.5&&aP<.5?vec3(1.):mate[int(k.w+.5)]; if(aB>1.5&&aB<2.5&&position.y>1.5) vT=aP>5.5?(k.z<.4?vec3(1.):k.z<.6?vec3(3.2,3.,2.2):k.z<.8?vec3(1.5,1.9,1.1):vec3(2.5,2.5,2.6)):mix(vec3(.34,.38,.42),vec3(.62,.74,.86),fract(k.z*7.)); }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vB; varying vec3 vR,vT; uniform sampler2D sDiff,sNor; uniform vec3 band;' + RELIEF).replace('#include <map_fragment>', `vec3 cm=texture2D(map,vMapUv).rgb; cm=mix(vec3(dot(cm,vec3(.34))),cm,.78)*.95; vec3 at=texture2D(sDiff,vMapUv).rgb*1.5; diffuseColor.rgb*=(vB<.5?cm:vB<1.5?vec3(1.):at)*vT;
      float bd=vB<.5?step(.15,abs(vR.x))*step(1.245,vR.y)*step(vR.y,1.325):vB>2.5?step(1.688,vR.y)*step(vR.y,1.712):0.; diffuseColor.rgb=mix(diffuseColor.rgb,band*(.55+.9*cm.g*2.),bd);
      float md=smoothstep(.62,.02,vR.y+(cm.g-.12)*1.6)*.8; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.09,.062),md);`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vB<.5?.95:vB>2.5?.62:.84;').replace('#include <normal_fragment_maps>', 'vec3 mapN=rz(vB<1.5?texture2D(normalMap,vNormalMapUv*(vB<.5?4.:1.)):texture2D(sNor,vNormalMapUv)); mapN.xy*=vB<1.5?.35:.9; normal=normalize(tbn*mapN);');
  }; m.customProgramCacheKey = () => 'soldat'; return m;
}

/** Matrice de l'os i, pose de repos retirée. */
const bone = (b, i, out) => boneMatrix(out, b.J, BONES[i], i, b.right).multiply(INV[i]);

export class Body {
  constructor(team, scene, look = tenue(team, 'assaut', 0)) {
    this.look = look; this.scene = scene; this.team = team; this.dead = false; this.J = {}; for (const k of JN) this.J[k] = V(...REST[k]); this.J.chest = V(); this.J.hr = V(1, 0, 0);
    this.mesh = { visible: true }; this.gun = null; this.gunId = null; this.right = V(1, 0, 0); if (!Crowd.groups) Crowd.init(scene, bodyGeometry, bodyMat, id => gunFar(id).parts, bone); Crowd.bodies.add(this); // dessin groupé : crowd.js
  }
  setGun(id) { if (this.gunId === id) return; this.gunId = id; this.gun = id ? new THREE.Object3D() : null; if (this.gun) { this.gun.userData = gunFar(id).info; this.gun.visible = this.mesh.visible; } }
  show(v) { this.mesh.visible = v; if (this.gun) this.gun.visible = v; }
  dispose() { Crowd.bodies.delete(this); }
}

/** IK à deux segments : place l'articulation m entre a et c. */
function ik(a, c, l1, l2, pole, m) { const d = _x.subVectors(c, a); let L = d.length(); const mx = (l1 + l2) * 0.995; if (L > mx) { c.copy(a).addScaledVector(d, mx / L); L = mx; d.subVectors(c, a); } d.divideScalar(L || 1); const k = clamp((l1 * l1 - l2 * l2 + L * L) / (2 * L || 1), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)); _y.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); m.copy(a).addScaledVector(d, k).addScaledVector(_y, h); }

const STICKS = []; const stick = (...p) => { for (let i = 0; i < p.length; i += 2) STICKS.push([p[i], p[i + 1], restJ[p[i]].distanceTo(restJ[p[i + 1]])]); };
stick('P', 'C', 'C', 'N', 'N', 'D', 'P', 'N', 'C', 'D', 'shL', 'shR', 'N', 'shL', 'N', 'shR', 'C', 'shL', 'C', 'shR', 'P', 'shL', 'P', 'shR', 'shL', 'elL', 'elL', 'haL', 'shR', 'elR', 'elR', 'haR', 'hipL', 'hipR', 'P', 'hipL', 'P', 'hipR', 'C', 'hipL', 'C', 'hipR', 'shL', 'hipR', 'shR', 'hipL', 'hipL', 'knL', 'knL', 'anL', 'hipR', 'knR', 'knR', 'anR', 'anL', 'toL', 'anR', 'toR', 'D', 'shL', 'D', 'shR');

// Coup de pelle, en repère du soldat [droite, haut, avant] : [instant, poignée, fer]
const DIG = [[0, [0.2, 1.02, 0.08], [0.02, 0.5, 0.85]], [0.34, [0.16, 1.04, 0.26], [0.02, 0.1, 0.72]], [0.5, [0.14, 0.82, 0.32], [0, -0.12, 0.82]], [0.7, [0.22, 0.86, 0.04], [-0.04, 0.5, 0.9]], [0.86, [0.16, 1.04, 0.12], [-0.72, 0.98, 0.6]], [1, [0.2, 1.02, 0.08], [0.02, 0.5, 0.85]]];
const _b = V(), _b0 = V(0, 0, -1);
/** Interpole une suite d'images clés [t, ...valeurs]. */
export function keys(K, t) { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], k = smooth(0, 1, (t - a[0]) / (b[0] - a[0])); return a.slice(1).map((v, j) => Array.isArray(v) ? v.map((q, n) => lerp(q, b[j + 1][n], k)) : lerp(v, b[j + 1], k)); }
const shovelAt = t => keys(DIG, t);

export const EYE = [1.64, 1.1, 0.42];
let nid = 0;
const NOREZ = new Set(['arti', 'tank', 'véhicule', 'écrasé', 'repli', 'incendie']); // blessures sans retour
export class Soldier {
  constructor(team, name, R) {
    this.id = nid++; this.team = team; this.name = name; this.R = R; this.pos = V(); this.vel = V(); this.yaw = 0; this.pitch = 0; this.stance = 0; this.sk = 0; this.pk = 0; this.wish = V(); this.sprint = false; this.alive = false; this.hp = 100; this.k = 0; this.d = 0; this.score = 0; this.caps = 0; this.built = 0; this.eye = V(); this.phase = rand(6); this.cls = 'assaut'; this.slots = []; this.cur = 0; this.ads = 0; this.aiming = false; this.ground = true; this.vy = 0; this.body = null; this.leg = 0; this.lastHit = 0; this.recoil = 0; this.throwT = 0; this.corpses = [];
  }
  get J() { return this.body?.J; }
  get w() { return this.slots[this.cur]; }
  /** Chiffres de l'arme en main, accessoires compris. */
  get W() { const w = this.w; return this.chif(w); }
  chif(w) { return w.mods ? chiffres(w.id, W[w.id], w.mods) : W[w.id]; }
  /** mods : accessoires par arme ; grenade : type choisi, au hasard pour un bot. */
  loadout(cls, prim, side, mods, grenade) { this.cls = cls; const C = CLASSES[cls], mk = id => { const m = mods?.[id], w = { id, mods: m && cle(m) !== '...' ? { ...m } : null }; w.ammo = this.chif(w).mag; w.res = W[id].res; return w; }; this.nade = grenade || pick(['frag', 'frag', 'frag', 'impact', 'impact', 'molotov']); this.slots = [mk(prim || pick(C.prim)), mk(side || pick(SIDES))]; if (C.g1 === 'rpg') this.slots.push(mk('rpg')); this.cur = 0; this.g = { [C.g1]: GADGET[C.g1].n, [C.g2]: GADGET[C.g2].n }; if (C.g3) this.g[C.g3] = GADGET[C.g3].n; this.smk = 'smoke' in this.g ? 0 : 1; this.mSh = 12; this.nades = NADES[this.nade].n; this.supplies = 10; }
  spawn(x, z, yaw) {
    this.safe = false;
    if (this.body) { G.corpses.push(this.body); if (G.corpses.length > 14) G.corpses.shift().dispose(); } this.body = new Body(this.team, this.R.scene, tenue(this.team, this.cls, this.id));
    this.pos.set(x, G.terrain.height(x, z), z); this.vel.set(0, 0, 0); this.vy = 0; this.yaw = yaw; this.pitch = 0; this.hp = 100; this.alive = true; this.rag = null; this.rez = false; this.rezBy = null; this.wake = null; this.climb = this.digK = 0; this.healing = this.building = false; this.stance = 0; this.sk = this.pk = 0; this.reloadT = 0; this.fireT = 0.4; this.mantle = null; this.vehicle = null; this.lastHit = -99; this.hitters = {}; this.swapT = 0; this.spawnT = G.time; this.setSlot(0); this.pose(0.016);
  }
  setSlot(i) { if (!this.slots[i]) return; if (i !== this.cur) { this.cur = i; this.reloadT = 0; this.swapT = 0.45; } this.body?.setGun(this.w.id); }

  /** Tente de tirer ; renvoie true si un coup est parti. */
  tryFire(o, d, spread, own, mzOverride) {
    const s = this.w, w = this.W; if (this.fireT > 0 || this.reloadT > 0 && !w.shell || this.swapT > 0 || this.mantle || !this.alive) return false; if (s.ammo <= 0) { this.reload(); return false; }
    this.reloadT = 0; this.fireT = 60 / w.rpm; s.ammo--; this.recoil = Math.min(1, this.recoil + 0.5); const mz = mzOverride || this.muzzle(); G.combat.fire(this, s.id, o, d, spread, mz, own); if (!w.sil) { this.shotT = G.time; if (this.bot || own) G.noise?.(this); } return true;
  }
  muzzle() { const g = this.body?.gun; if (!g) return this.eye.clone(); const m = g.userData.muzzle; return V(0, m[1], -m[0]).applyQuaternion(g.quaternion).add(g.position); }
  reload() { const s = this.w, w = this.W; if (this.reloadT > 0 || s.ammo >= w.mag || s.res <= 0 || this.swapT > 0) return false; this.reloadT = w.reload; this.reloadMax = w.reload; this.rlV = s.ammo === 0; G.audio.at('clack', this.pos, 0.35, { range: 20 }); return true; }
  tickWeapon(dt) {
    this.fireT -= dt; this.swapT = Math.max(0, this.swapT - dt); this.recoil = damp(this.recoil, 0, 14, dt); if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { const s = this.w, w = this.W, n = Math.min(w.shell ? 1 : w.mag - s.ammo, s.res); s.ammo += n; s.res -= n; this.reloadT = 0; G.audio.at('click', this.pos, 0.4, { range: 20 }); if (w.shell && s.ammo < w.mag && s.res > 0) this.reload(); } }
  }

  move(dt) {
    const wd = G.world, T = G.terrain, p = this.pos; if (this.mantle) { const m = this.mantle; m.t += dt / m.dur; const k = Math.min(1, m.t), u = smooth(0, 0.62, k), f = smooth(0.35, 1, k); p.set(lerp(m.a.x, m.b.x, m.out ? k : f), m.out ? lerp(m.a.y, m.b.y, k * k) + Math.sin(k * Math.PI) * 0.35 : lerp(m.a.y, m.b.y, u), lerp(m.a.z, m.b.z, m.out ? k : f)); this.vel.set(0, 0, 0); if (m.t >= 1) { this.mantle = null; this.vy = 0; } return; }
    const wet = T.mixAt(p.x, p.z, 1); let max = [this.sprint ? 6.1 : 4.05, 2.2, 0.95][this.stance] * (this.W?.move || 1) * (1 - wet * 0.14) * (this.aiming ? 0.55 : 1); let wire = false; wd.near(p.x, p.z, 0.3, b => { if (b.wire && Math.abs(b.y - p.y) < 1) { const dx = p.x - b.x, dz = p.z - b.z; if (Math.abs(dx * b.c - dz * b.s) < b.hx && Math.abs(dx * b.s + dz * b.c) < b.hz + 0.1) wire = true; } });
    if (wire) { max *= 0.26; this.wireT = (this.wireT || 0) + dt; if (this.wireT > 0.6 && this.vel.lengthSq() > 0.2) { this.wireT = 0; this.damage(4, null, 'barbelés', V(0, 0, 0)); G.audio.at('metal', p, 0.3, { range: 20 }); if (!this.alive) return; } }
    const ac = this.ground ? 11 : 1.6; this.vel.x = damp(this.vel.x, this.wish.x * max, ac, dt); this.vel.z = damp(this.vel.z, this.wish.z * max, ac, dt);
    const sp = hyp(this.vel.x, this.vel.z); this.blocked = false;
    if (sp > 0.02) {
      const steps = Math.max(1, Math.ceil(sp * dt / 0.14)); for (let i = 0; i < steps; i++) { const sx = this.vel.x * dt / steps, sz = this.vel.z * dt / steps, ux = this.vel.x / sp, uz = this.vel.z / sp; const ok = (x, z, ux2, uz2) => { const rise = T.height(x + ux2 * 0.32, z + uz2 * 0.32) - T.height(x, z); return !(rise > 0.46 && T.height(x + ux2 * 0.32, z + uz2 * 0.32) > p.y + 0.34); };
        if (ok(p.x + sx, p.z + sz, ux, uz)) { p.x += sx; p.z += sz; } else { this.blocked = true; if (Math.abs(sx) > 1e-4 && ok(p.x + sx, p.z, Math.sign(sx), 0)) p.x += sx; else if (Math.abs(sz) > 1e-4 && ok(p.x, p.z + sz, 0, Math.sign(sz))) p.z += sz; }
        const h = wd.pushOut(p, 0.3, [1.75, 1.2, 0.6][this.stance]); if (h) this.blocked = true; }
      for (const v of G.vehicles) if (v.pos.distanceToSquared(p) < 36 && v !== this.vehicle) v.pushOut(p, 0.35, this);
    }
    p.x = clamp(p.x, -PLAY_X, PLAY_X); p.z = clamp(p.z, -PLAY_Z, PLAY_Z);
    const g = wd.ground(p.x, p.z, p.y); if (p.y > g + 0.05 && !(this.ground && this.vy <= 0 && p.y - g < 0.42)) { this.vy -= 15.5 * dt; p.y += this.vy * dt; this.ground = false; if (p.y <= g) { this.land(g); } } else { if (!this.ground) this.land(g); if (this.vy > 0) { p.y += this.vy * dt; this.vy -= 15.5 * dt; this.ground = false; } else { p.y = p.y < g ? Math.min(g, p.y + Math.max(dt * 7, (g - p.y) * dt * 16)) : damp(p.y, g, 22, dt); this.ground = true; this.vy = 0; } }
    if (this.ground && sp > 0.6) { this.stepD = (this.stepD || 0) + sp * dt; if (this.stepD > (this.sprint ? 2.05 : 1.45)) { this.stepD = 0; const own = this === G.player?.s; G.audio.at('step' + ((Math.random() * 4) | 0), p, (this.stance ? 0.16 : this.sprint ? 0.62 : 0.4) * (own ? 0.6 : 1), { range: 26, wet: 0.1 }); if (this.sprint) for (let i = 0; i < 2; i++) G.fx.add(p.x, p.y + 0.05, p.z, { vx: rand(-0.8, 0.8), vy: rand(0.7, 2), vz: rand(-0.8, 0.8), s0: 0.03, s1: 0.1, r: 0.08, g: 0.06, b: 0.04, a: 0.8, life: 0.4, grav: -8, soft: 0.05 }); } }
  }
  land(g) { this.pos.y = g; if (this.vy < -3) G.audio.at('thud', this.pos, clamp(-this.vy * 0.05, 0.1, 0.6), { range: 25 }); if (this.vy < -10.5) this.damage((-this.vy - 10.5) * 13, null, 'chute', V(0, 0, 0)); this.landV = this.vy; this.vy = 0; this.ground = true; }
  /** Saut, ou escalade si un rebord franchissable est devant (paroi de tranchée, sacs, muret). */
  jump(dx, dz) {
    if (this.mantle || !this.ground || !this.alive) return false; if (this.stance === 2) { this.stance = 0; return false; } const p = this.pos;
    if (dx || dz) for (const r of [0.5, 0.75, 1.05, 1.4, 1.75]) { // 0.5 : bourrelet de terre trop mince pour les pas plus longs
      const x = p.x + dx * r, z = p.z + dz * r, g = G.world.ground(x, z, p.y + 1.95, 0.12), dy = g - p.y; if (dy > 0.55 && dy < 2.45) { let free = true; G.world.near(x, z, 0.2, b => { if (!b.solid || b.y + b.hy < g + 0.1 || b.y - b.hy > g + 1.1) return; const ex = x - b.x, ez = z - b.z; if (Math.abs(ex * b.c - ez * b.s) < b.hx + 0.15 && Math.abs(ex * b.s + ez * b.c) < b.hz + 0.15) free = false; }); const n = G.terrain.height(x + dx * 0.25, z + dz * 0.25) - g; if (!free || n > 0.5) continue; this.mantle = { t: 0, a: p.clone(), b: V(x, g, z), dur: 0.36 + dy * 0.24 }; this.stance = 0; G.audio.at('wood', p, 0.18, { range: 15 }); return true; } }
    this.vy = 5; this.ground = false; return true;
  }

  damage(dmg, by, w, dir, head, from) {
    if (!this.alive || (G.time - this.spawnT < 1.2 && by)) return; if (this.safe && ((by && by !== this && by.team !== this.team) || w === 'artillerie')) return G.shielded?.(by); if (by && by.team !== this.team && Assaut.intouchable(by.team)) return; if (by && by.team !== this.team) by.hurtT = G.time; if (this === G.player?.s) dmg *= [0.55, 0.8, 1.1][G.diff ?? 1]; this.hp -= dmg; this.lastHit = G.time; if (by) this.hitters[by.id] = (this.hitters[by.id] || 0) + dmg;
    if (by && by === G.player?.s && by !== this) G.hud.hit(this.hp <= 0, head); if (this === G.player?.s) G.player.onHurt(dmg, by, from); if (this.bot && by) this.bot.onHurt(by); if (this.hp <= 0) this.die(by, w, dir, head); else if (Math.random() < 0.25) G.audio.at('shout' + ((Math.random() * 3) | 0), this.pos, 0.5, { range: 45 });
  }
  die(by, w, dir, head) {
    this.rez = !this.vehicle && !NOREZ.has(w) && !this.arr; this.rezBy = null; this.healing = this.building = false; this.climb = 0; this.digK = 0; this.wake = null; this.alive = false; this.hp = 0; this.d++; this.deadT = 0; const ve = this.vehicle; if (ve?.driver === this) { ve.driver = ve.board = null; ve.thr = ve.ste = 0; ve.dep = false; } this.vehicle = null; if (this.body.mesh.visible === false) { this.body.show(true); this.pose(0.016); } if (Math.random() < 0.6) G.audio.at('shout' + ((Math.random() * 3) | 0), this.pos, 0.7, { range: 60, rate: 0.85 });
    this.startRag(dir || V(0, 0, 0), head); if (settings.blood) G.fx.decal(V(this.pos.x, G.terrain.height(this.pos.x, this.pos.z), this.pos.z), G.terrain.normal(this.pos.x, this.pos.z, V()), rand(0.8, 1.3), null, true); G.onKill(this, by, w, head);
  }
  startRag(dir, head) { const J = this.J, pr = {}; const f = V(dir.x, dir.y, dir.z); if (f.length() > 6.5) f.setLength(6.5); const k = f.length() > 2 ? 1 : 1.6; for (const n of JN) { const h = (J[n].y - this.pos.y) / 1.7; pr[n] = J[n].clone().sub(V((this.vel.x * 0.8 + f.x * k * (head ? (n === 'D' ? 3 : 0.7) : 0.35 + h) + rand(-0.3, 0.3)), this.vy * 0.6 + f.y * k + (f.length() > 2 ? rand(1, 2.4) : 0), (this.vel.z * 0.8 + f.z * k * (head ? (n === 'D' ? 3 : 0.7) : 0.35 + h) + rand(-0.3, 0.3))).multiplyScalar(1 / 60)); } this.rag = { pr, t: 0, acc: 0 }; }
  push(p, r) { if (!this.rag) return; const d = this.J.C.distanceTo(p); if (d > r) return; const k = 7 * (1 - d / r) / 60; this.rag.t = 0; for (const n of JN) { const v = V().subVectors(this.J[n], p).normalize(); this.rag.pr[n].addScaledVector(v, -k); this.rag.pr[n].y -= k * 0.6; } }
  ragdoll(dt) {
    const R = this.rag, J = this.J; R.t += dt; if (R.t > 5) return; R.acc = Math.min(R.acc + dt, 0.07); const wd = G.world; const fl = wd.ground(J.P.x, J.P.z, J.P.y + 0.1, 0.1), th = G.terrain.height(J.P.x, J.P.z), extra = fl > th + 0.1 ? fl : -1e9;
    while (R.acc >= 1 / 60) { R.acc -= 1 / 60; const fr = R.t > 1.5 ? 0.9 : 0.985; for (const n of JN) { const a = J[n], b = R.pr[n], x = a.x, y = a.y, z = a.z; a.x += (a.x - b.x) * fr; a.y += (a.y - b.y) * fr - 9.8 / 3600; a.z += (a.z - b.z) * fr; b.set(x, y, z); }
      for (let i = 0; i < 6; i++) { for (const [p, q, l] of STICKS) { const a = J[p], b = J[q], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4, k = (d - l) / d * 0.5; a.x += dx * k; a.y += dy * k; a.z += dz * k; b.x -= dx * k; b.y -= dy * k; b.z -= dz * k; }
        for (const [a, b, m] of [['hipL', 'anL', 0.5], ['hipR', 'anR', 0.5], ['shL', 'haL', 0.26], ['shR', 'haR', 0.26], ['knL', 'knR', 0.15]]) { const p = J[a], q = J[b], dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4; if (d < m) { const k = (d - m) / d * 0.5; p.x += dx * k; p.y += dy * k; p.z += dz * k; q.x -= dx * k; q.y -= dy * k; q.z -= dz * k; } } }
      for (const n of JN) { const a = J[n], h = Math.max(G.terrain.height(a.x, a.z), extra) + (n === 'D' ? 0.1 : n === 'P' || n === 'C' || n === 'N' ? 0.13 : 0.06); if (a.y < h) { const b = R.pr[n]; a.y = h; b.x = lerp(b.x, a.x, 0.42); b.z = lerp(b.z, a.z, 0.42); b.y = a.y; } } }
    J.hr.subVectors(J.shR, J.shL).normalize(); this.body.right.copy(J.hr); J.chest.lerpVectors(J.C, J.N, 0.5); const g = this.body.gun; if (g) { const f = V().subVectors(J.haR, J.elR).normalize(); g.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), V(f.x, f.y * 0.2, f.z).normalize()), 0.12); g.position.copy(J.haR); const m = G.terrain.height(g.position.x, g.position.z) + 0.05; if (g.position.y < m) g.position.y = m; }
  }

  /** À terre mais encore récupérable par un camarade. */
  get down() { return !this.alive && !!this.rez && !!this.rag && this.deadT < 15; }
  /** Relevé par un camarade : repart couché, blessé, là où il est tombé. */
  revive(by) {
    if (!this.down) return false; const J = this.J, x = clamp(J.P.x, -PLAY_X, PLAY_X), z = clamp(J.P.z, -PLAY_Z, PLAY_Z); this.wake = { t: 0, J: Object.fromEntries(JN.map(n => [n, J[n].clone()])) };
    this.pos.set(x, G.world.ground(x, z, J.P.y + 0.6), z); this.vel.set(0, 0, 0); this.vy = 0; this.alive = true; this.hp = 45; this.rag = null; this.rez = false; this.rezBy = null; this.stance = 2; this.pk = 1; this.sk = 0; this.reloadT = this.swapT = 0; this.fireT = 0.4; this.mantle = null; this.lastHit = G.time; this.hitters = {}; this.spawnT = G.time + 0.3; this.pitch = 0; this.setSlot(0); this.body.show(true); G.audio.at('build', this.pos, 0.5, { range: 25 }); if (this.bot) { const T = this.bot.supp; this.bot.reset(); this.bot.supp = T; this.bot.duck = 1.2; } G.onRevive?.(this, by); return true;
  }

  /** Calcule la posture complète en coordonnées monde. */
  pose(dt) {
    const J = this.J, p = this.pos, T = G.terrain, s = Math.sin(this.yaw), c = Math.cos(this.yaw), F = V(-s, 0, -c), Rr = V(c, 0, -s), at = (o, r, u, f) => o.set(p.x + Rr.x * r + F.x * f, p.y + u, p.z + Rr.z * r + F.z * f);
    this.sk = damp(this.sk, this.stance === 1 ? 1 : 0, 9, dt); this.pk = damp(this.pk, this.stance === 2 ? 1 : 0, 6.5, dt); const K = this.sk, Pk = this.pk; const sp = this.ground ? hyp(this.vel.x, this.vel.z) : 1.5; this.phase += dt * (sp < 0.15 ? 0 : 2.6 + sp * 1.52); const run = sat(sp / 5.5), spr = (this.spr = damp(this.spr || 0, this.sprint && sp > 3.6 ? 1 : 0, 9, dt)); this.ads = damp(this.ads, this.aiming ? 1 : 0, 12, dt); const mv = sp > 0.15 ? V(this.vel.x / sp, 0, this.vel.z / sp) : F, mf = mv.dot(F), mr = mv.dot(Rr), mt = this.climb ? Math.sin(this.climb * Math.PI) * 0.8 : this.mantle ? Math.sin(Math.min(1, this.mantle.t) * Math.PI) : 0, dig = this.body.gunId === 'shovel' ? this.digK || 0 : -1;
    const bob = Math.abs(Math.sin(this.phase)) * 0.045 * run, lean = lerp(0.07 + run * 0.13 + spr * 0.22 + K * 0.34 + mt * 0.5 + (dig >= 0 ? 0.22 + 0.4 * Math.sin(sat(dig / 0.7) * Math.PI) : 0) + (this.healing ? 0.3 : 0), 1.42, Pk), ph = lerp(lerp(0.93, 0.56, K) - bob - run * 0.03, 0.17, Pk), sway = Math.sin(this.phase) * 0.022 * run; at(J.P, sway, ph, -0.06 * K - 0.1 * Pk);
    const br = Math.sin(G.time * 1.7 + this.id) * 0.005, cl = Math.cos(lean), sl = Math.sin(lean), up = (o, b, l, lk = 1) => o.copy(b).addScaledVector(F, l * sl * lk).setY(b.y + l * cl); up(J.C, J.P, 0.23); up(J.N, J.C, 0.29, 1); J.N.y += br + Pk * 0.09; const hp = lerp(0, this.pitch * 0.5, 1 - Pk); J.D.copy(J.N).addScaledVector(F, 0.23 * lerp(Math.sin(lean * 0.3 - hp), 0.35, Pk)).setY(J.N.y + 0.23 * Math.cos(lean * 0.3 - hp)); if (this.recoil > 0.05) J.D.addScaledVector(F, -0.012 * this.recoil);
    const tw = Math.sin(this.phase) * 0.06 * run * (1 - this.ads), aim = 0.09; J.shR.copy(J.N).addScaledVector(Rr, 0.185).addScaledVector(F, -aim + tw); J.shR.y -= 0.05; J.shL.copy(J.N).addScaledVector(Rr, -0.175).addScaledVector(F, aim - tw); J.shL.y -= 0.05; J.hr.copy(Rr);
    // Jambes
    const hx = lerp(0.1, 0.12, K); for (const sd of [-1, 1]) {
      const L = sd < 0, hip = L ? J.hipL : J.hipR, kn = L ? J.knL : J.knR, an = L ? J.anL : J.anR, to = L ? J.toL : J.toR; hip.copy(J.P).addScaledVector(Rr, hx * sd); hip.y -= 0.03; const a = this.phase + (L ? Math.PI : 0), amp = Math.min(0.46, sp * 0.105) * (1 - 0.35 * K), sw = Math.sin(a) * amp, lift = Math.max(0, Math.cos(a)) * (0.06 + run * 0.2 + spr * 0.1);
      const ox = sd * (0.11 + K * 0.05) + mr * sw, of = mf * sw + (sp < 0.15 ? (L ? 0.13 + K * 0.17 : -0.1 - K * 0.24) : 0) - 0.02; if (Pk > 0.6) { at(an, sd * 0.2, 0.09, -0.9 + sw * 0.6); at(kn, sd * (0.16 + Math.max(0, sw) * 0.5), 0.1, -0.5 + sw * 0.4); an.y = T.height(an.x, an.z) + 0.1; an.y = Math.max(an.y, p.y - 0.25); to.copy(an).addScaledVector(F, -0.1).addScaledVector(Rr, sd * 0.1); to.y -= 0.03; ik(hip, an, L_TH, L_SH, V(Rr.x * sd, 0.1, Rr.z * sd), kn); continue; }
      at(an, ox, 0, of); let gy = this.ground ? T.height(an.x, an.z) : p.y - 0.05; if (Math.abs(gy - p.y) > 0.42) gy = p.y; an.y = gy + 0.09 + (sp > 0.15 ? lift : 0) + (this.ground ? 0 : 0.16 + sd * 0.1) + mt * (L ? 0.5 : 0.15); const pt = sp > 0.15 ? Math.max(0, -Math.sin(a + 0.6)) * 0.55 * run : 0; const pole = V(F.x + Rr.x * sd * (0.18 + K * 0.25), 0.15, F.z + Rr.z * sd * (0.18 + K * 0.25)); ik(hip, an, L_TH, L_SH, pole, kn); to.copy(an).addScaledVector(F, 0.18 * Math.cos(pt)); to.y -= 0.045 + 0.18 * Math.sin(pt) * 0.8;
    }
    // Arme et bras
    const g = this.body.gun, rl = this.reloadT > 0 ? Math.sin(sat(1 - this.reloadT / (this.reloadMax || 1)) * Math.PI) : 0, low = Math.max(spr, mt, this.swapT > 0 ? 0.7 : 0), pit = lerp(this.pitch, -0.45, low) - rl * 0.25, ya = this.yaw + low * 0.95 + (1 - this.ads) * 0.05, cp = Math.cos(pit), D = V(-Math.sin(ya) * cp, Math.sin(pit), -Math.cos(ya) * cp); const side = this.W?.side, rpg = this.w?.id === 'rpg', o = V().copy(J.shR).addScaledVector(D, side ? 0.46 : rpg ? 0.16 : 0.27).addScaledVector(Rr, side ? -0.13 : rpg ? 0 : -0.05); o.y += (side ? 0.03 : rpg ? 0.06 : 0.0) + this.ads * 0.04 - low * 0.2 - (1 - this.ads) * (1 - Pk) * 0.045; if (low) o.addScaledVector(Rr, -0.1 * low).addScaledVector(F, 0.06 * low); o.addScaledVector(D, -0.03 * this.recoil);
    if (g) { g.position.copy(o); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pit + this.recoil * 0.035, ya, rl * 0.35 + low * 0.25, 'YXZ')); g.quaternion.copy(q); J.haR.set(0, -0.05, 0.055).applyQuaternion(q).add(o); const m = g.userData.grip2; J.haL.set(-0.012, m[1] - 0.045, -m[0] + 0.075).applyQuaternion(q).add(o); if (rl > 0.02) { const t = sat(1 - this.reloadT / (this.reloadMax || 1)), a = g.userData.mag || m, mg = _b.set(-0.01, a[1] - 0.07, -a[0] + 0.03).applyQuaternion(q).add(o).clone(), po = smooth(0.24, 0.42, t) * (1 - smooth(0.5, 0.68, t)); J.haL.lerp(mg, smooth(0.02, 0.16, t) * (1 - smooth(0.8, 0.98, t))); J.haL.lerp(at(_b, -0.19, ph + 0.06, 0.14), po); if (t > 0.72 && t < 0.9) J.haL.y += Math.sin((t - 0.72) / 0.18 * Math.PI) * 0.06; } if (this.throwT > 0) { const k = this.throwT; J.haL.copy(J.shL).addScaledVector(F, 0.45 * Math.cos(k * 5)).setY(J.shL.y + 0.35 * Math.sin(k * 6)); } } if (dig >= 0 && g) { const [H, B] = shovelAt(dig); at(J.haR, ...H); at(_b, ...B); _b.sub(J.haR).normalize(); g.quaternion.setFromUnitVectors(_b0, _b); g.position.copy(J.haR).addScaledVector(_b, 0.5); J.haL.copy(J.haR).addScaledVector(_b, 0.42); }
    if (this.healing) { const k = 0.5 + 0.5 * Math.sin(G.time * 9); at(J.haR, 0.05, lerp(0.38, 0.27, k), 0.56); at(J.haL, -0.05, lerp(0.4, 0.29, k), 0.5); if (g) { g.position.copy(J.C).addScaledVector(F, -0.24); g.quaternion.setFromEuler(new THREE.Euler(0.9, this.yaw + 1.57, 0.4, 'YXZ')); } } if (this.climb) { const k = Math.sin(this.climb * 22) * 0.14; at(J.haR, 0.2, 1.62 + k, 0.42); at(J.haL, -0.2, 1.62 - k, 0.42); }
    if (this.building) { const k = Math.abs(Math.sin(G.time * 7)); at(J.haR, 0.16, lerp(1.25, 0.5, k) * lerp(1, 0.7, K), 0.5); at(J.haL, -0.14, 0.62, 0.45); }
    if (this.serve) { J.haR.copy(this.serve[0]); J.haL.copy(this.serve[1]); }
    ik(J.shR, J.haR, L_UA, L_FA, V(Rr.x * 0.75 - F.x * 0.2, -1, Rr.z * 0.75 - F.z * 0.2), J.elR); ik(J.shL, J.haL, L_UA, L_FA, V(-Rr.x * 0.5, -1, -Rr.z * 0.5), J.elL); J.chest.lerpVectors(J.C, J.N, 0.5); this.body.right.copy(Rr); this.throwT = Math.max(0, this.throwT - dt);
    if (this.wake) { const w = this.wake, k = smooth(0, 1, (w.t += dt) / 0.7); for (const n of JN) J[n].lerpVectors(w.J[n], _b.copy(J[n]), k); if (w.t > 0.7) this.wake = null; }
    const eh = lerp(lerp(EYE[0], EYE[1], K), EYE[2], Pk); this.eye.set(p.x, p.y + eh, p.z);
  }
  /** Conducteur ou servant assis : corps masqué. */
  update(dt) {
    if (!this.alive) { this.deadT += dt; if (this.rag && this.rag.t < 5) { this.ragdoll(dt); } if (this.body) this.body.dead = true; return; }
    if (this.vehicle?.board?.s === this) { this.vehicle.climb(dt); return; }
    if (this.vehicle?.D.open) return; if (this.vehicle) { this.pos.copy(this.vehicle.pos); this.eye.copy(this.vehicle.pos).setY(this.vehicle.pos.y + 2.2); this.J.chest.copy(this.eye); return; } this.tickWeapon(dt); this.move(dt); if (!this.alive) return; if (G.time - this.lastHit > 6 && this.hp < 100) this.hp = Math.min(100, this.hp + 9 * dt); this.pose(dt); this.body.dead = false;
  }
  hitTest(o, d, max) {
    const J = this.J, c = J.C, t0 = (c.x - o.x) * d.x + (c.y - o.y) * d.y + (c.z - o.z) * d.z, tc = clamp(t0, 0, max), ex = o.x + d.x * tc - c.x, ey = o.y + d.y * tc - c.y, ez = o.z + d.z * tc - c.z; if (ex * ex + ey * ey + ez * ez > 1.7) return null; let best = null;
    const cap = (a, b, r, mul, part) => { const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z, B = d.x * ux + d.y * uy + d.z * uz, C = ux * ux + uy * uy + uz * uz, D = d.x * wx + d.y * wy + d.z * wz, E = ux * wx + uy * wy + uz * wz, den = C - B * B; let s = den > 1e-6 ? clamp((E - B * D) / den, 0, 1) : 0; const t = B * s - D; const px = wx + d.x * t - ux * s, py = wy + d.y * t - uy * s, pz = wz + d.z * t - uz * s, q = px * px + py * py + pz * pz; if (q > r * r) return; const h = t - Math.sqrt(r * r - q); if (h < -r * 2 || h > max) return; if (!best || h < best.t) best = { t: Math.max(0, h), mul, part }; };
    const hd = V().lerpVectors(J.N, J.D, 0.78); cap(V().lerpVectors(J.N, J.D, 0.6), hd, 0.125, 2.6, 'head'); cap(J.P, J.N, 0.2, TORSE, 'torso'); cap(J.hipL, J.knL, 0.095, 0.72, 'leg'); cap(J.knL, J.anL, 0.075, 0.6, 'leg'); cap(J.hipR, J.knR, 0.095, 0.72, 'leg'); cap(J.knR, J.anR, 0.075, 0.6, 'leg'); cap(J.shL, J.elL, 0.07, 0.7, 'arm'); cap(J.shR, J.elR, 0.07, 0.7, 'arm'); return best;
  }
  aimDir() { const c = Math.cos(this.pitch); return V(-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c); }
}

