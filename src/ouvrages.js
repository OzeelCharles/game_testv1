// Gros ouvrages du génie et épaves civiles, modelés en code. Repère des ouvrages : +z face à l'ennemi, y vers le haut.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V, rng } from './core.js';

const xf = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1)));
const box = (w, h, d, ...t) => xf(new THREE.BoxGeometry(w, h, d), ...t), cyl = (a, b, h, n, ...t) => xf(new THREE.CylinderGeometry(a, b, h, n), ...t);
/** Réunit des géométries à facettes franches ; UV projetées en mètres (k répétitions par mètre). */
function masse(L, k = 0.5) {
  const g = mergeGeometries(L.map(q => { q = q.index ? q.toNonIndexed() : q; for (const n of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n); return q; })); g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)), c = Math.abs(n.getZ(i)); u.setXY(i, (a > b && a > c ? p.getZ(i) : p.getX(i)) * k, (b >= a && b >= c ? p.getZ(i) : p.getY(i)) * k); } return g;
}

/** Trois dents de dragon sur leur semelle. */
export const dentsGeo = () => masse([-1.5, 0, 1.5].flatMap((x, i) => [cyl(0.17, 0.66, 1, 4, x, 0.46, (i & 1) * 0.16 - 0.08, 0, 0.785 + (i - 1) * 0.06), box(1.04, 0.16, 1.04, x, 0, (i & 1) * 0.16 - 0.08)]), 0.45);
/** Mur en T : voile, pied large, anneaux de levage. */
export const tmurGeo = () => masse([-0.53, 0.53].flatMap(x => [box(1.03, 2.75, 0.2, x, 1.36, 0), box(1.03, 0.34, 0.95, x, 0.06, 0), box(1.03, 0.3, 0.42, x, 0.34, 0), ...[-0.25, 0.25].map(q => xf(new THREE.TorusGeometry(0.06, 0.014, 4, 8), x + q, 2.77, 0))]), 0.4);
/** Casemate : murs épais, créneau frontal, dalle débordante, entrée à l'arrière. */
export const casemateGeo = () => masse([box(3.1, 1.3, 0.5, 0, 0.57, 1.1), box(0.8, 0.62, 0.5, -1.15, 1.5, 1.1), box(0.8, 0.62, 0.5, 1.15, 1.5, 1.1), box(0.42, 2.0, 2.0, -1.34, 0.9, 0), box(0.42, 2.0, 2.0, 1.34, 0.9, 0), box(3.5, 0.34, 2.95, 0, 1.98, 0.05), box(2.9, 0.2, 2.3, 0, 2.24, 0.05), box(1.7, 0.08, 0.3, 0, 1.22, 1.42, 0.3)], 0.4);
/** Poste d'observation : quatre poteaux croisillonnés, plancher, garde-corps ; rondins. */
export const posteGeo = () => { const r = rng(8), o = []; for (const x of [-1, 1]) for (const z of [-1, 1]) o.push(cyl(0.09, 0.11, z > 0 ? 3.1 : 2.6, 7, x, z > 0 ? 1.35 : 1.1, z)); for (let i = 0; i < 9; i++) o.push(cyl(0.115, 0.12, 2.3 + r() * 0.15, 6, 0, 2.13, (i - 4) * 0.25, r() * 6, 0, 1.57)); for (const y of [2.4, 2.62, 2.84]) { o.push(cyl(0.1, 0.1, 2.3, 6, 0, y, 1.02, 0, 0, 1.57)); for (const x of [-1.05, 1.05]) o.push(cyl(0.085, 0.085, 1.9, 6, x, y - 0.1, 0.1, 1.57)); } for (const x of [-1, 1]) o.push(cyl(0.05, 0.05, 2.7, 5, x, 1.05, 0, 0.78), cyl(0.05, 0.05, 2.7, 5, 0, 1.05, x, 0, 0, 0.78 * x)); for (let i = 0; i < 4; i++) o.push(cyl(0.035, 0.035, 0.7, 5, 0, 0.45 + i * 0.45, -1.14, 0, 0, 1.57)); for (const x of [-0.33, 0.33]) o.push(cyl(0.045, 0.045, 2.3, 5, x, 1.05, -1.12)); return masse(o, 0.8); };

// ---------- Épaves civiles ----------
/** Tôle peinte puis rouillée : presque blanche, la teinte de l'instance donne la couleur de la carrosserie. */
function toleTex(seed) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = rng(seed); g.fillStyle = '#d8d4cc'; g.fillRect(0, 0, 512, 512);
  // Bruit fractal raccordable : la rouille suit des plaques irrégulières et des coulures, pas des pastilles
  const G = [4, 8, 16, 32, 64].map(n => [n, Float32Array.from({ length: n * n }, () => r())]), b1 = (k, x, y) => { const [n, a] = G[k], fx = x / 512 * n, fy = y / 512 * n, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), q = (p, w) => a[(w % n) * n + p % n]; return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; };
  const im = g.getImageData(0, 0, 512, 512), d = im.data, st = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const f = b1(0, x, y) * 0.34 + b1(1, x, y) * 0.28 + b1(2, x, y) * 0.18 + b1(3, x, y) * 0.12 + b1(4, x, y) * 0.08, c2 = b1(4, x, 0) * 0.6 + b1(3, x, 0) * 0.4, gr = r(), o = (y * 512 + x) * 4, use = 0.82 + (b1(1, y, x) - 0.5) * 0.3 + (c2 - 0.5) * 0.16 + (gr - 0.5) * 0.05, ro = st(0.54, 0.6, f + (b1(4, x, y) - 0.5) * 0.06), bo = st(0.5, 0.55, f) * 0.4, su = st(0.5, 0.75, b1(0, y, x)) * 0.45, R = [0.36 + gr * 0.1, 0.2 + gr * 0.05, 0.12]; for (let k = 0; k < 3; k++) { let v = use * [1, 0.985, 0.95][k]; v = v * (1 - bo) + v * [0.72, 0.58, 0.46][k] * bo; v = v * (1 - ro) + R[k] * (0.7 + f * 0.6) * ro; d[o + k] = 255 * v * (1 - su); } } g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let M; const mats = () => (M ||= { tole: new THREE.MeshStandardMaterial({ map: toleTex(5), roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide }), reste: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.15 }) });
const teint = (g, c) => { const q = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([q.r, q.g, q.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
/** Profil de carrosserie [z, y] percé des passages de roues, extrudé sur la largeur w. */
function caisse(pts, w, roues, R) {
  const s = new THREE.Shape(), bas = Math.min(...pts.map(p => p[1])); s.moveTo(...pts[0]); for (const p of pts.slice(1)) s.lineTo(...p); for (const z of [...roues].sort((a, b) => a - b)) { s.lineTo(z - R, bas); s.absarc(z, bas, R, Math.PI, 0, true); } s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w - 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 8 }); return g.translate(0, 0, -(w - 0.1) / 2).rotateY(-Math.PI / 2); // z du profil devient z du véhicule
}
const ROUE = (x, z, R, plat) => [[cyl(R, R, 0.19, 14, x, R * (plat ? 0.82 : 1), z, 0, 0, 1.57), 0x1b1a19], [cyl(R * 0.56, R * 0.56, 0.2, 10, x, R * (plat ? 0.82 : 1), z, 0, 0, 1.57), 0x54463a]];
const fini = (T, N) => [{ geo: masse(T, 0.42), mat: mats().tole }, { geo: mergeGeometries(N.map(([g, c]) => teint(masse([g], 1), c))), mat: mats().reste, neutre: true }];
/** Montant incliné entre deux points [x, y, z]. */
const montant = (a, b, e = 0.06) => { const p = V(...a), q = V(...b), d = q.clone().sub(p), g = new THREE.BoxGeometry(e, d.length(), e); return g.applyMatrix4(new THREE.Matrix4().compose(p.add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1))); };

/** Berline soviétique des années 70, vitres soufflées, une portière arrachée, pneus à plat. */
function berline() {
  const T = [caisse([[2.02, 0.3], [2.06, 0.62], [1.98, 0.86], [0.92, 0.95], [-1.18, 0.95], [-1.98, 0.9], [-2.04, 0.6], [-2.0, 0.3]].reverse(), 1.6, [-1.22, 1.24], 0.37)], h = 1.42;
  T.push(box(1.24, 0.05, 1.3, 0, h, -0.22, 0.02)); for (const s of [-1, 1]) T.push(montant([s * 0.74, 0.93, 0.92], [s * 0.6, h, 0.42]), montant([s * 0.75, 0.93, -0.12], [s * 0.61, h, -0.16], 0.07), montant([s * 0.74, 0.93, -1.22], [s * 0.6, h, -0.86], 0.09), box(0.05, 0.05, 1.3, s * 0.6, h - 0.02, -0.22)); T.push(box(1.36, 0.035, 0.95, 0, 1.12, 1.25, 0.34)); // capot entrouvert
  T.push(box(0.05, 0.62, 0.95, 1.16, 0.62, 0.62, 0, 0.95, 0)); // portière ouverte
  const N = [[box(1.44, 0.34, 1.9, 0, 0.84, -0.14), 0x1a1715], [box(0.5, 0.55, 0.14, -0.36, 1.1, -0.08, -0.2), 0x3a2e26], [box(0.5, 0.45, 0.14, 0.36, 1.02, -0.02, -0.5), 0x2c2420], [box(1.3, 0.5, 0.14, 0, 1.05, -0.86, -0.2), 0x33291f], [xf(new THREE.TorusGeometry(0.17, 0.014, 5, 14), -0.36, 1.06, 0.5, -0.5), 0x15130f], [box(1.3, 0.1, 0.16, 0, 1.0, 0.72), 0x1d1a17], [box(1.0, 0.3, 0.7, 0, 0.9, 1.35), 0x2a2420], [box(1.66, 0.11, 0.1, 0, 0.46, 2.08), 0x8a8680], [box(1.66, 0.11, 0.1, 0, 0.46, -2.06), 0x7c776e], [box(1.2, 0.2, 0.05, 0, 0.7, 2.07), 0x24211e]];
  for (const s of [-1, 1]) { N.push([cyl(0.1, 0.1, 0.06, 10, s * 0.62, 0.7, 2.08, 1.57), 0x9a948a], [box(0.26, 0.12, 0.04, s * 0.6, 0.72, -2.06), 0x5c1a14], [box(0.04, 0.05, 0.14, s * 0.81, 0.76, 0.1), 0x8a8680]); for (const z of [-1.22, 1.24]) N.push(...ROUE(s * 0.69, z, 0.31, s > 0 || z > 0)); } return fini(T, N);
}
/** Fourgon tout-terrain à face plate. */
function fourgon() {
  const T = [caisse([[2.0, 0.5], [2.08, 1.15], [1.86, 1.22], [-2.08, 1.22], [-2.1, 0.5]].reverse(), 1.86, [-1.2, 1.2], 0.45), box(1.72, 0.07, 3.7, 0, 2.02, -0.14), box(1.5, 0.05, 3.5, 0, 2.07, -0.14)];
  for (const s of [-1, 1]) { T.push(montant([s * 0.88, 1.2, 1.86], [s * 0.82, 2.0, 1.66], 0.08), montant([s * 0.9, 1.2, 0.62], [s * 0.84, 2.0, 0.62], 0.12), montant([s * 0.9, 1.2, -2.0], [s * 0.84, 2.0, -1.9], 0.1)); T.push(box(0.05, 0.84, s > 0 ? 1.1 : 2.5, s * 0.87, 1.6, s > 0 ? -1.4 : -0.7, 0, 0, s * 0.06)); } T.push(box(1.7, 0.84, 0.05, 0, 1.6, -1.98), montant([0, 1.2, 1.9], [0, 2.0, 1.7], 0.05), box(0.05, 1.3, 0.9, 1.25, 1.1, 0.1, 0, 0.8, 0));
  const N = [[box(1.72, 0.5, 3.8, 0, 0.94, -0.1), 0x1a1715], [box(0.55, 0.7, 0.14, -0.42, 1.45, 0.72, -0.15), 0x3a2e26], [box(0.55, 0.6, 0.14, 0.42, 1.4, 0.74, -0.3), 0x2c2420], [xf(new THREE.TorusGeometry(0.2, 0.015, 5, 14), -0.42, 1.38, 1.4, -0.9), 0x15130f], [box(1.9, 0.14, 0.1, 0, 0.5, 2.1), 0x5f5b54], [box(0.9, 0.24, 0.05, 0, 0.9, 2.07), 0x24211e]];
  for (const s of [-1, 1]) { N.push([cyl(0.12, 0.12, 0.07, 10, s * 0.66, 0.9, 2.08, 1.57), 0x9a948a]); for (const z of [-1.2, 1.2]) N.push(...ROUE(s * 0.8, z, 0.39, s < 0)); } return fini(T, N);
}
/** Décors fabriqués ici : nom -> pièces { geo, mat, neutre : sans teinte }. */
export const FABRIQUE = { berline, fourgon };
/** Carrosseries : rouge passé, bleu, crème, vert d'eau, ocre, gris ; et la rouille d'une voiture brûlée. */
export const PEINTURES = [0x8c5a4e, 0x6f8391, 0xcfc6b0, 0x83937f, 0xa8956c, 0x9a9a98, 0x7a5c4a];
