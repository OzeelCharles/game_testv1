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
 * Avec low, les instances sont réparties entre deux maillages selon la distance à la caméra (voir sort).
 */
export class Batch {
  constructor(scene, geo, mat, cap, { shadow = true, low = null, dist = 24, sg = null } = {}) {
    const mk = g => { const m = new THREE.InstancedMesh(g, mat, cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); m.receiveShadow = true; m.frustumCulled = false; m.count = 0; if (shadow) caster(m); if (sg || low) shadowProxy(m, sg || g); scene.add(m); return m; };
    this.m = mk(geo); this.n = 0; this.cap = cap; this.free = [];
    if (low) { this.far = mk(low); this.dist = dist; this.mx = new Float32Array(cap * 16); this.cl = new Float32Array(cap * 3).fill(1); this.at = [1e9, 0, 0, 0]; this.dirty = false; Batch.lods.push(this); }
  }
  add(pos, quat, scale, tint) {
    let i = this.free.pop(); if (i === undefined) { if (this.n >= this.cap) return -1; i = this.n++; if (!this.far) this.m.count = this.n; }
    this.put(i, M4.compose(pos, quat, scale)); this.tint(i, tint ?? 1); return i;
  }
  put(i, M) { if (this.far) { M.toArray(this.mx, i * 16); this.dirty = true; return; } const a = this.m.instanceMatrix; M.toArray(a.array, i * 16); a.addUpdateRange(i * 16, 16); a.needsUpdate = true; }
  set(i, pos, quat, scale) { if (i >= 0) this.put(i, M4.compose(pos, quat, scale)); }
  /** c : facteur gris ou THREE.Color. */
  tint(i, c) { if (i < 0) return; if (!c.isColor) c = C1.setRGB(c, c, c); if (this.far) { c.toArray(this.cl, i * 3); this.dirty = true; return; } const a = this.m.instanceColor; c.toArray(a.array, i * 3); a.addUpdateRange(i * 3, 3); a.needsUpdate = true; }
  remove(i) { if (i < 0) return; this.put(i, ZERO); this.free.push(i); }
  /**
   * Range les instances : détaillées ou allégées selon la distance à la caméra p, et en tête de liste celles que la carte d'ombres sun couvre
   * (le moteur ne dessine que celles-là dans la passe d'ombres). Ne travaille que si la caméra, le soleil ou le lot a bougé.
   */
  sort(p, k, sun) {
    const T = this.at; if (!this.dirty && this.k === k && this.R === sun.R && Math.abs(p.x - T[0]) + Math.abs(p.z - T[1]) < 2 && Math.abs(sun.a - T[2]) + Math.abs(sun.b - T[3]) < 3) return;
    this.dirty = false; T[0] = p.x; T[1] = p.z; T[2] = sun.a; T[3] = sun.b; this.k = k; this.R = sun.R; const D = this.dist * k, X = this.mx, L = this.cl, n = [0, 0], { x, y } = sun, R = sun.R + 11;
    for (let g = 0; g < 2; g++) {
      for (let i = 0; i < this.n; i++) {
        const o = i * 16; if (X[o] === 0 && X[o + 2] === 0) continue; const px = X[o + 12], py = X[o + 13], pz = X[o + 14], out = Math.abs(px * x.x + py * x.y + pz * x.z - sun.a) > R || Math.abs(px * y.x + py * y.y + pz * y.z - sun.b) > R ? 1 : 0; if (out !== g) continue;
        const dx = px - p.x, dz = pz - p.z, w = dx * dx + dz * dz < D * D ? 0 : 1, q = w ? this.far : this.m, j = n[w]++, A = q.instanceMatrix.array, B = q.instanceColor.array; for (let s = 0; s < 16; s++) A[j * 16 + s] = X[o + s]; for (let s = 0; s < 3; s++) B[j * 3 + s] = L[i * 3 + s];
      }
      if (!g) { this.m.userData.sc = n[0]; this.far.userData.sc = n[1]; }
    }
    for (let w = 0; w < 2; w++) { const q = w ? this.far : this.m; q.count = n[w]; for (const [t, s] of [[q.instanceMatrix, 16], [q.instanceColor, 3]]) { t.clearUpdateRanges(); t.addUpdateRange(0, n[w] * s); t.needsUpdate = n[w] > 0; } }
  }
}
Batch.lods = []; Batch.all = false; // all : afficher aussi les lots vides (préchauffage)
