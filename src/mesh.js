// Maillages économes : lots d'instances, fusion par matériau, matériaux d'ombre partagés.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const M4 = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// ---------- Ombres ----------
const depth = {};
/** Fait projeter une ombre avec un matériau de profondeur par famille : Three n'a plus à changer de programme d'un objet à l'autre. */
export function caster(m, on = true) {
  m.castShadow = on; const a = Array.isArray(m.material) ? m.material : [m.material]; if (a.some(q => q.alphaTest > 0)) return m;
  const k = m.isSkinnedMesh ? 'S' : m.isInstancedMesh ? (m.instanceColor ? 'IC' : 'I') : 'M'; m.customDepthMaterial = depth[k] ||= new THREE.MeshDepthMaterial({ colorWrite: false }); return m;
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

/** Version lointaine d'un modèle qui partage ses sommets : seul l'index change, les sommets d'une même case (et d'un même groupe) n'en font plus qu'un. */
export function alleger(geo, taille, groupe = () => 0) {
  const p = geo.attributes.position, I = geo.index, by = new Map(), id = new Uint32Array(p.count), out = [], g = geo.clone(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) / taille) + ',' + Math.round(p.getY(i) / taille) + ',' + Math.round(p.getZ(i) / taille) + ',' + groupe(i); if (!by.has(k)) by.set(k, i); id[i] = by.get(k); }
  for (let t = 0, n = I ? I.count : p.count; t < n; t += 3) { const [a, b, c] = [0, 1, 2].map(q => id[I ? I.getX(t + q) : t + q]); if (a !== b && a !== c && b !== c) out.push(a, b, c); } g.setIndex(out); return g;
}

// ---------- Lots d'instances ----------
const C1 = new THREE.Color(), RANGS = 7, BORNES = [64, 196, 484, 1156, 2704, 6400]; // distances au carré entre deux rangs : 8, 14, 22, 34, 52 et 80 m
let rang = new Uint8Array(4096); const cpt = new Int32Array(2 * RANGS + 1);
/**
 * Lot d'instances avec recyclage. low : géométrie allégée au-delà de dist mètres ; sg : géométrie de la passe d'ombres ; trie : écarter aussi les instances hors champ sans version allégée.
 * Avec low, seules les instances dans le champ de la caméra sont dessinées, réparties entre deux maillages selon la distance ;
 * un troisième (sh) porte les ombres de celles que couvre la carte d'ombres. Avec trie, un seul maillage : d'abord les visibles, puis celles qui ne font que de l'ombre.
 * Dans tous les cas, les instances sont rangées de la plus proche à la plus lointaine : ce que cache le premier plan n'est pas ombré pour rien (voir sort).
 */
export class Batch {
  constructor(scene, geo, mat, cap, { shadow = true, low = null, dist = 24, sg = null, trie = false } = {}) {
    const mk = g => { const m = new THREE.InstancedMesh(g, mat, cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); m.receiveShadow = true; m.frustumCulled = false; m.count = 0; if (shadow && !low) { caster(m); if (sg || trie) shadowProxy(m, sg || g); if (trie) m.userData.sc = 0; } scene.add(m); return m; };
    if (cap > rang.length) rang = new Uint8Array(cap); this.m = mk(geo); this.n = 0; this.cap = cap; this.free = []; this.src = !!low || trie;
    if (this.src) { this.ombre = shadow; this.dist = dist; this.mx = new Float32Array(cap * 16); this.cl = new Float32Array(cap * 3).fill(1); this.at = [1e9, 0, 0, 0]; this.dirty = false; Batch.lods.push(this); }
    else if (cap >= 500) { this.slot = new Uint16Array(cap); this.mx = new Float32Array(cap * 16); this.cl = new Float32Array(cap * 3).fill(1); this.at = [1e9, 0]; Batch.rangs.push(this); }
    if (low) { this.far = mk(low); if (shadow) { const o = this.sh = new THREE.InstancedMesh(sg || low, ombre(mat.side, mat), cap); o.frustumCulled = false; o.count = 0; caster(o); scene.add(o); } }
  }
  /** add(position, rotation, échelle, teinte) ou add(matrice, teinte). */
  add(pos, quat, scale, tint) {
    let i = this.free.pop(); if (i === undefined) { if (this.n >= this.cap) return -1; i = this.n++; if (!this.src) { this.m.count = this.n; if (this.slot) this.slot[i] = i; } }
    if (pos.isMatrix4) { this.put(i, pos); this.tint(i, quat ?? 1); } else { this.put(i, M4.compose(pos, quat, scale)); this.tint(i, tint ?? 1); } return i;
  }
  put(i, M) { if (this.src) { M.toArray(this.mx, i * 16); this.dirty = true; return; } const a = this.m.instanceMatrix; if (this.slot) { M.toArray(this.mx, i * 16); i = this.slot[i]; } M.toArray(a.array, i * 16); a.addUpdateRange(i * 16, 16); a.needsUpdate = true; }
  set(i, pos, quat, scale) { if (i >= 0) this.put(i, M4.compose(pos, quat, scale)); }
  /** c : facteur gris ou THREE.Color. */
  tint(i, c) { if (i < 0) return; if (!c.isColor) c = C1.setRGB(c, c, c); if (this.src) { c.toArray(this.cl, i * 3); this.dirty = true; return; } const a = this.m.instanceColor; if (this.slot) { c.toArray(this.cl, i * 3); i = this.slot[i]; } c.toArray(a.array, i * 3); a.addUpdateRange(i * 3, 3); a.needsUpdate = true; }
  remove(i) { if (i < 0) return; this.put(i, ZERO); this.free.push(i); }
  /** Lots de blocs simples, toujours dessinés en entier : rangés du plus proche au plus lointain tous les six mètres. Renvoie vrai si le travail a été fait. */
  range(p) {
    const T = this.at; if (Math.abs(p.x - T[0]) + Math.abs(p.z - T[1]) < 6) return false; T[0] = p.x; T[1] = p.z; const X = this.mx, L = this.cl, A = this.m.instanceMatrix.array, B = this.m.instanceColor.array; cpt.fill(0);
    for (let i = 0; i < this.n; i++) { const dx = X[i * 16 + 12] - p.x, dz = X[i * 16 + 14] - p.z, w = dx * dx + dz * dz; let r = 0; while (r < RANGS - 1 && w > BORNES[r]) r++; rang[i] = r; cpt[r]++; }
    for (let r = 0, a = 0; r < RANGS; r++) { const n = cpt[r]; cpt[r] = a; a += n; }
    for (let i = 0; i < this.n; i++) { const o = i * 16, j = cpt[rang[i]]++, e = j * 16; this.slot[i] = j; for (let s = 0; s < 16; s++) A[e + s] = X[o + s]; B[j * 3] = L[i * 3]; B[j * 3 + 1] = L[i * 3 + 1]; B[j * 3 + 2] = L[i * 3 + 2]; } envoi(this.m, this.n); return true;
  }
  /**
   * Range les instances : détaillées ou allégées selon la distance à la caméra p, absentes hors du champ (vue : axe horizontal et demi-angle),
   * et à part celles que couvre la carte d'ombres sun. Ne travaille que si la caméra, le soleil ou le lot a bougé.
   */
  sort(p, k, sun, vue) {
    const T = this.at; if (!this.dirty && this.k === k && this.R === sun.R && this.V === vue.id && Math.abs(p.x - T[0]) + Math.abs(p.z - T[1]) < 2 && Math.abs(sun.a - T[2]) + Math.abs(sun.b - T[3]) < 3) return;
    this.dirty = false; this.V = vue.id; T[0] = p.x; T[1] = p.z; T[2] = sun.a; T[3] = sun.b; this.k = k; this.R = sun.R; const M = this.m, F = this.far, D = F ? (this.dist * k) ** 2 : Infinity, X = this.mx, L = this.cl, { x, y } = sun, R = sun.R + 11, S = this.sh, SA = S?.instanceMatrix.array, { fx, fz, c } = vue, seul = !F && this.ombre, om = S || seul; let ns = 0; cpt.fill(0);
    for (let i = 0; i < this.n; i++) {
      const o = i * 16; rang[i] = 255; if (X[o] === 0 && X[o + 2] === 0) continue; const px = X[o + 12], py = X[o + 13], pz = X[o + 14], dx = px - p.x, dz = pz - p.z, w = dx * dx + dz * dz;
      const so = om && Math.abs(px * x.x + py * x.y + pz * x.z - sun.a) < R && Math.abs(px * y.x + py * y.y + pz * y.z - sun.b) < R; if (so && S) { const q = ns++ * 16; for (let s = 0; s < 16; s++) SA[q + s] = X[o + s]; }
      if (dx * fx + dz * fz < c * Math.sqrt(w) - 7) { if (so && seul) { rang[i] = 2 * RANGS; ns++; } continue; }
      let r = w < D ? 0 : RANGS; for (let b = 0; b < RANGS - 1 && w > BORNES[b]; b++) r++; rang[i] = r; cpt[r]++;
    }
    let a = 0, b = 0; for (let r = 0; r < RANGS; r++) { const n = cpt[r]; cpt[r] = a; a += n; } for (let r = RANGS; r < 2 * RANGS; r++) { const n = cpt[r]; cpt[r] = b; b += n; } cpt[2 * RANGS] = a;
    for (let i = 0; i < this.n; i++) { const r = rang[i]; if (r === 255) continue; const q = r < RANGS || r === 2 * RANGS ? M : F, o = i * 16, j = cpt[r]++, e = j * 16, A = q.instanceMatrix.array, B = q.instanceColor.array; for (let s = 0; s < 16; s++) A[e + s] = X[o + s]; B[j * 3] = L[i * 3]; B[j * 3 + 1] = L[i * 3 + 1]; B[j * 3 + 2] = L[i * 3 + 2]; }
    M.count = a; if (seul) M.userData.sc = a + ns; envoi(M, seul ? a + ns : a); if (F) { F.count = b; envoi(F, b); } if (S) { S.count = ns; envoi(S, ns); }
  }
}
/** Envoie les n premières instances d'un maillage. */
function envoi(q, n) { const a = q.instanceMatrix, c = q.instanceColor; a.clearUpdateRanges(); if (n) { a.addUpdateRange(0, n * 16); a.needsUpdate = true; } if (c) { c.clearUpdateRanges(); if (n) { c.addUpdateRange(0, n * 3); c.needsUpdate = true; } } }
Batch.lods = []; Batch.rangs = []; Batch.all = false; // all : afficher aussi les lots vides (préchauffage)
