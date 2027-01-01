// Maillages économes : lots d'instances, fusion par matériau, matériaux d'ombre partagés.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const M4 = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// ---------- Ombres ----------
const depth = {};
/** Fait projeter une ombre avec un matériau de profondeur par famille : Three n'a plus à changer de programme d'un objet à l'autre. */
export function caster(m, on = true) {
  m.castShadow = on; const a = Array.isArray(m.material) ? m.material : [m.material]; if (a.some(q => q.alphaTest > 0)) return m;
  const k = m.isSkinnedMesh ? 'S' : m.isInstancedMesh ? (m.instanceColor ? 'IC' : 'I') : 'M'; m.customDepthMaterial = depth[k] ||= new THREE.MeshDepthMaterial(); return m;
}
/** Maillages dont la passe d'ombres utilise une géométrie allégée (échange fait par le moteur de rendu). */
export const proxies = [];
export function shadowProxy(m, geo) { m.userData.sg = geo; proxies.push(m); }

/** Matière des maillages dessinés seulement dans la carte d'ombres : invisible le reste du temps (bascule faite par le moteur de rendu). */
export const ombres = {};
export const ombre = (side, m) => { const t = m?.alphaTest ? m : null, k = side + (t ? t.uuid : ''); return (ombres[k] ||= Object.assign(new THREE.MeshBasicMaterial({ side, ...(t && { map: t.map, alphaMap: t.alphaMap, alphaTest: t.alphaTest }) }), { visible: false })); };

/** Matière de gravats : couleurs passées et poussière claire sur les faces tournées vers le ciel. */
export function poudre(m) {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vUp;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vUp=vec2(normalize((instanceMatrix*vec4(normal/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)),0.)).xyz).y,fract(dot(instanceMatrix[3].xz,vec2(.37,.71))));
      #else
      vUp=vec2(normal.y,0.);
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vUp;').replace('#include <color_fragment>', `#include <color_fragment>
      { float l=dot(diffuseColor.rgb,vec3(.3,.59,.11)); diffuseColor.rgb=mix(vec3(l),diffuseColor.rgb,.58); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.275,.24)*(.55+1.3*l),smoothstep(.35,.95,vUp.x)*(.45+.3*vUp.y)); }`);
  }; m.customProgramCacheKey = () => 'poudre'; return m;
}

// ---------- Fusion ----------
function plain(g) { // position, normale, uv en flottants, sans index
  const o = new THREE.BufferGeometry(); g = g.index ? g.toNonIndexed() : g;
  for (const [n, k] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = g.attributes[n], c = a.count, d = new Float32Array(c * k); for (let i = 0; i < c; i++) { d[i * k] = a.getX(i); d[i * k + 1] = a.getY(i); if (k > 2) d[i * k + 2] = a.getZ(i); } o.setAttribute(n, new THREE.BufferAttribute(d, k)); }
  return o;
}
/** Regroupe les maillages d'un modèle par matériau, dans le repère de sa racine : [{ geo, mat, meshes }]. */
export function fuse(root, keep = () => true) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map();
  root.traverse(o => { if (!o.isMesh || o.isInstancedMesh || !keep(o)) return; const e = by.get(o.material) || { l: [], meshes: [] }; by.set(o.material, e); e.l.push(plain(o.geometry).applyMatrix4(M4.multiplyMatrices(inv, o.matrixWorld))); e.meshes.push(o); });
  return [...by].map(([mat, e]) => ({ geo: mergeGeometries(e.l), mat, meshes: e.meshes }));
}

/** Copie simplifiée d'un modèle : les sommets d'une même case (taille / n) sont réunis, les triangles aplatis disparaissent. */
export function coarse(geo, n = 22) {
  const g = plain(geo), P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array; g.computeBoundingBox(); const s = g.boundingBox.getSize(new THREE.Vector3()), c = Math.max(s.x, s.y, s.z) / n, by = new Map(), id = [], o = [[], [], []];
  for (let i = 0; i < P.length; i += 3) { const k = Math.round(P[i] / c) + ',' + Math.round(P[i + 1] / c) + ',' + Math.round(P[i + 2] / c); let e = by.get(k); if (!e) by.set(k, e = [0, 0, 0, 0]); e[0] += P[i]; e[1] += P[i + 1]; e[2] += P[i + 2]; e[3]++; id.push(e); }
  for (let t = 0; t < id.length; t += 3) { if (id[t] === id[t + 1] || id[t] === id[t + 2] || id[t + 1] === id[t + 2]) continue; for (let i = t; i < t + 3; i++) { const e = id[i]; o[0].push(e[0] / e[3], e[1] / e[3], e[2] / e[3]); o[1].push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); o[2].push(U[i * 2], U[i * 2 + 1]); } }
  const r = new THREE.BufferGeometry(); ['position', 'normal', 'uv'].forEach((k, i) => r.setAttribute(k, new THREE.Float32BufferAttribute(o[i], i < 2 ? 3 : 2))); return r;
}

// ---------- Lots d'instances ----------
const C1 = new THREE.Color();
/**
 * Lot d'instances avec recyclage. low : géométrie allégée au-delà de dist mètres ; sg : géométrie de la passe d'ombres.
 * Avec low, seules les instances dans le champ de la caméra sont dessinées, réparties entre deux maillages selon la distance ;
 * un troisième (sh) porte les ombres de celles que couvre la carte d'ombres (voir sort).
 */
export class Batch {
  constructor(scene, geo, mat, cap, { shadow = true, low = null, dist = 24, sg = null } = {}) {
    const mk = g => { const m = new THREE.InstancedMesh(g, mat, cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); m.receiveShadow = true; m.frustumCulled = false; m.count = 0; if (shadow && !low) { caster(m); if (sg) shadowProxy(m, sg); } scene.add(m); return m; };
    this.m = mk(geo); this.n = 0; this.cap = cap; this.free = [];
    if (low) { this.far = mk(low); this.dist = dist; this.mx = new Float32Array(cap * 16); this.cl = new Float32Array(cap * 3).fill(1); this.at = [1e9, 0, 0, 0]; this.dirty = false; if (shadow) { const o = this.sh = new THREE.InstancedMesh(sg || low, ombre(mat.side, mat), cap); o.frustumCulled = false; o.count = 0; caster(o); scene.add(o); } Batch.lods.push(this); }
  }
  /** add(position, rotation, échelle, teinte) ou add(matrice, teinte). */
  add(pos, quat, scale, tint) {
    let i = this.free.pop(); if (i === undefined) { if (this.n >= this.cap) return -1; i = this.n++; if (!this.far) this.m.count = this.n; }
    if (pos.isMatrix4) { this.put(i, pos); this.tint(i, quat ?? 1); } else { this.put(i, M4.compose(pos, quat, scale)); this.tint(i, tint ?? 1); } return i;
  }
  put(i, M) { if (this.far) { M.toArray(this.mx, i * 16); this.dirty = true; return; } const a = this.m.instanceMatrix; M.toArray(a.array, i * 16); a.addUpdateRange(i * 16, 16); a.needsUpdate = true; }
  set(i, pos, quat, scale) { if (i >= 0) this.put(i, M4.compose(pos, quat, scale)); }
  /** c : facteur gris ou THREE.Color. */
  tint(i, c) { if (i < 0) return; if (!c.isColor) c = C1.setRGB(c, c, c); if (this.far) { c.toArray(this.cl, i * 3); this.dirty = true; return; } const a = this.m.instanceColor; c.toArray(a.array, i * 3); a.addUpdateRange(i * 3, 3); a.needsUpdate = true; }
  remove(i) { if (i < 0) return; this.put(i, ZERO); this.free.push(i); }
  /**
   * Range les instances : détaillées ou allégées selon la distance à la caméra p, absentes hors du champ (vue : axe horizontal et demi-angle),
   * et à part celles que couvre la carte d'ombres sun. Ne travaille que si la caméra, le soleil ou le lot a bougé.
   */
  sort(p, k, sun, vue) {
    const T = this.at; if (!this.dirty && this.k === k && this.R === sun.R && this.V === vue.id && Math.abs(p.x - T[0]) + Math.abs(p.z - T[1]) < 2 && Math.abs(sun.a - T[2]) + Math.abs(sun.b - T[3]) < 3) return;
    this.dirty = false; this.V = vue.id; T[0] = p.x; T[1] = p.z; T[2] = sun.a; T[3] = sun.b; this.k = k; this.R = sun.R; const D = (this.dist * k) ** 2, X = this.mx, L = this.cl, { x, y } = sun, R = sun.R + 11, S = this.sh, SA = S?.instanceMatrix.array, { fx, fz, c } = vue; let ns = 0, a = 0, b = 0; const M = this.m, F = this.far;
    for (let i = 0; i < this.n; i++) {
      const o = i * 16; if (X[o] === 0 && X[o + 2] === 0) continue; const px = X[o + 12], py = X[o + 13], pz = X[o + 14], dx = px - p.x, dz = pz - p.z, w = dx * dx + dz * dz;
      if (S && Math.abs(px * x.x + py * x.y + pz * x.z - sun.a) < R && Math.abs(px * y.x + py * y.y + pz * y.z - sun.b) < R) { const q = ns++ * 16; for (let s = 0; s < 16; s++) SA[q + s] = X[o + s]; }
      if (dx * fx + dz * fz < c * Math.sqrt(w) - 7) continue;
      const near = w < D, q = near ? M : F, j = near ? a++ : b++, A = q.instanceMatrix.array, B = q.instanceColor.array; for (let s = 0; s < 16; s++) A[j * 16 + s] = X[o + s]; B[j * 3] = L[i * 3]; B[j * 3 + 1] = L[i * 3 + 1]; B[j * 3 + 2] = L[i * 3 + 2];
    }
    for (const [q, n] of [[M, a], [F, b], [S, ns]]) if (q) { q.count = n; for (const [t, s] of [[q.instanceMatrix, 16], [q.instanceColor, 3]]) if (t) { t.clearUpdateRanges(); t.addUpdateRange(0, n * s); t.needsUpdate = n > 0; } }
  }
}
Batch.lods = []; Batch.all = false; // all : afficher aussi les lots vides (préchauffage)
