// Bâtiments : murs à pans irréguliers, charpentes, pignons, menuiseries, gravats. Méthodes ajoutées à World.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { A, surf } from './assets.js';
import { Terrain } from './terrain.js';
import { Batch, coarse, poudre } from './mesh.js';
import { G, V, BIG, rand, rng, fbm, vnoise, hyp, smooth, sat, lerp } from './core.js';

const UP = V(0, 1, 0), yawQ = y => new THREE.Quaternion().setFromAxisAngle(UP, y);
const RH = 0.75, FH = 3, TH = 0.32, SL = 0.72; // hauteur d'une assise, d'un étage, épaisseur, pente de toit
/** Parements : face extérieure, matière mise à nu dans la cassure et à l'intérieur. */
const STYLES = { crepi: ['damaged_plaster', 'broken_brick_wall', 0.36], brique: ['stacked_brick_wall', 'broken_brick_wall', 0.56], enduit: ['rough_plaster_broken', 'broken_brick_wall', 0.34], beton: ['cracked_concrete_wall', 'concrete_block_wall', 0.33] };
const HP = { wall: 150, floor: 90, step: 160, roof: 45, chem: 420, tole: 90, dalle: 260 };
const COLS = [0xffffff, 0xf1dfb8, 0xd9e2d6, 0xcfd8e2, 0xf0cfae, 0xe2dccb, 0xe8c9b8];

// ---------- Géométries unitaires (1 × 1 × 1) ----------
/** Prisme à contour libre ; les flancs gardent leur normale pour recevoir la matière intérieure. */
function prism(P, z0, z1) {
  const pos = [], nor = [], tri = THREE.ShapeUtils.triangulateShape(P.map(p => new THREE.Vector2(...p)), []), put = (a, n) => { pos.push(...a); nor.push(...n); };
  for (const [a, b, c] of tri) { for (const i of [a, b, c]) put([...P[i], z1], [0, 0, 1]); for (const i of [a, c, b]) put([...P[i], z0], [0, 0, -1]); }
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, n = [dy / l, -dx / l, 0]; for (const p of [[...a, z0], [...b, z0], [...b, z1], [...a, z0], [...b, z1], [...a, z1]]) put(p, n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); return g;
}
/** Pan de mur cassé : T en haut, L à gauche, R à droite. L'enduit est tombé plus bas que la maçonnerie. */
function broken(k, seed) {
  const r = rng(seed), line = e => {
    const P = [[-0.5, -0.5], [0.5, -0.5]], n = 7, top = [];
    if (k === 'T') { let y = r() * 0.2; for (let i = 0; i < n; i++) { const x = 0.5 - i / n, j = () => (r() - 0.5) * 0.05; top.push([x - (i ? 0.01 + r() * 0.04 : 0), 0.47 - e - y + j()], [x - 1 / n + (i < n - 1 ? 0.01 : 0), 0.47 - e - y + j()]); y = Math.max(0, Math.min(0.42, y + (r() < 0.5 ? -1 : 1) * (0.06 + r() * 0.13))); } }
    else { const s = []; let x = -0.5 + e * 0.6; for (let i = 0; i <= n; i++) { const t = i / n, y = -0.5 + t * (0.97 - e); if (i) s.push([x + (r() - 0.5) * 0.03, y - 0.02]); x = Math.max(-0.5 + e * 0.6, x + 0.02 + t * 0.09 + (r() - 0.45) * 0.12); s.push([x, y]); } top.push([0.5, 0.5 - e * 0.5]); for (let i = s.length - 1; i > 0; i--) top.push(s[i]); }
    return [...P, ...top].map(([x, y]) => [k === 'R' ? -x : x, y]);
  }, fix = P => (k === 'R' ? P.reverse() : P);
  const core = fix(line(0)), a = fix(line(0.13)), b = fix(line(0.1)); return mergeGeometries([prism(core, -0.4, 0.4), prism(a, 0.4, 0.5), prism(b, -0.5, -0.4)]);
}
/** Plaque de toit ou de tôle aux bords rongés (couchée : épaisseur en y). */
function ragged(seed, amp = 0.16) { const r = rng(seed), P = [], n = 5; for (const [ax, ay, dx, dy] of [[-0.5, -0.5, 1, 0], [0.5, -0.5, 0, 1], [0.5, 0.5, -1, 0], [-0.5, 0.5, 0, -1]]) for (let i = 0; i < n; i++) { const q = r() * amp; P.push([ax + dx * i / n - dy * q, ay + dy * i / n + dx * q]); } return prism(P, -0.5, 0.5).rotateX(-Math.PI / 2); }
const bx = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1))); return g; };
/** Tas de gravats : talus de poussière, briques entières ou cassées, blocs de maçonnerie et bois brisé. */
function heapGeo(seed, n, wood) {
  const r = rng(seed), o = [], col = (g, k, t, uv = 0.2) => { const P = g.attributes.position, U = g.attributes.uv, u0 = r(), v0 = r(), a = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { a.set([k * t[0], k * t[1], k * t[2]], i * 3); U.setXY(i, u0 + U.getX(i) * uv, v0 + U.getY(i) * uv); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); o.push(g); return g; };
  const bloc = (w, h, d, j) => { const g = new THREE.BoxGeometry(w, h, d), P = g.attributes.position, K = Array.from({ length: 8 }, () => [r() - 0.5, r() - 0.5, r() - 0.5]); for (let i = 0; i < P.count; i++) { const q = K[(P.getX(i) > 0 ? 1 : 0) + (P.getY(i) > 0 ? 2 : 0) + (P.getZ(i) > 0 ? 4 : 0)]; P.setXYZ(i, P.getX(i) + q[0] * w * j, P.getY(i) + q[1] * h * j, P.getZ(i) + q[2] * d * j); } g.computeVertexNormals(); return g; };
  for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.pow(r(), 0.65) * 1.35, h = 0.3 * Math.pow(Math.max(0, 1 - d / 1.4), 1.1), big = r() < 0.12, s = 0.85 + r() * 0.35, half = r() < 0.4 ? 0.55 : 1, t = r(); const g = big ? bloc(0.3 + r() * 0.24, 0.13 + r() * 0.09, 0.2 + r() * 0.16, 0.5) : bloc(0.23 * s * half, 0.07 * s, 0.112 * s, 0.2); g.applyMatrix4(new THREE.Matrix4().compose(V(Math.cos(a) * d, h * (0.45 + r() * 0.6) - 0.01, Math.sin(a) * d), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 1.1, r() * 6.28, (r() - 0.5) * 1.1)), V(1, 1, 1))); col(g, 0.55 + r() * 0.6, t < 0.3 ? [1.35, 1.5, 1.55] : t < 0.45 ? [0.95, 1.1, 1.15] : [1, 0.93, 0.88], big ? 0.5 : 0.2); }
  for (let i = 0; i < wood; i++) { const a = r() * 6.28; col(bx(0.06 + r() * 0.05, 0.035, 0.7 + r() * 1, Math.cos(a) * 0.45, 0.2 + r() * 0.12, Math.sin(a) * 0.45, (r() - 0.5) * 0.7, r() * 6.28, 0), 0.5, [1, 0.85, 0.7], 0.1); } return mergeGeometries(o.map(g => g.index ? g.toNonIndexed() : g));
}
/** Pierre de taille aux arêtes abattues. */
const pierreGeo = () => { const c = 0.07, g = prism([[-0.5 + c, -0.5], [0.5 - c, -0.5], [0.5, -0.5 + c], [0.5, 0.5 - c], [0.5 - c, 0.5], [-0.5 + c, 0.5], [-0.5, 0.5 - c], [-0.5, -0.5 + c]], -0.5, 0.5), P = g.attributes.position; for (let i = 0; i < P.count; i++) if (P.getZ(i) > 0.4 && g.attributes.normal.getZ(i) > 0.5) P.setZ(i, 0.5); return g; };
/** Corniche moulurée, longueur 1 selon x, adossée en z = 0. */
const cornicheGeo = () => prism([[0, -0.5], [0.35, -0.5], [0.4, -0.15], [0.62, -0.05], [0.7, 0.2], [1, 0.28], [1, 0.5], [0, 0.5]].reverse().map(([a, b]) => [-a, b]), -0.5, 0.5).rotateY(Math.PI / 2);

export const Bati = {
  /** Lots d'instances des bâtiments ; wuv : matériau en espace monde fourni par World. */
  batiBatches(wuv) {
    const S = this.scene, B = this.bt, cube = new THREE.BoxGeometry(1, 1, 1), cap = BIG ? 2 : 1;
    const tri = s => prism(s > 0 ? [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5]] : [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5]], -0.5, 0.5), GEO = { '': cube, T: broken('T', 3), L: broken('L', 8), R: broken('R', 8), A: tri(1), Z: tri(-1) };
    for (const s in STYLES) { const [a, b, k] = STYLES[s], m = wuv(surf(a), k, b, true); for (const v in GEO) B[s + v] = new Batch(S, GEO[v], m, cap * ({ '': 2700, A: 90, Z: 90 }[v] || 800), v && v !== 'A' && v !== 'Z' ? { sg: cube } : {}); }
    const slab = ragged(5), sheet = ragged(9, 0.1), tuile = wuv(surf('clay_roof_tiles_02', { color: 0xc8b4a8 }), 0.55, null, true), ardoise = wuv(surf('roof_slates_02', { color: 0x9a8f88 }), 0.5, null, true), tole = wuv(surf('corrugated_iron_02', { metalness: 0.35, color: 0xb0aca6 }), 0.42, null, true);
    for (const [k, m, g] of [['tuile', tuile, slab], ['ardoise', ardoise, slab], ['tole', tole, sheet]]) { B[k] = new Batch(S, cube, m, 700 * cap); B[k + 'X'] = new Batch(S, g, m, 500 * cap, { sg: cube }); }
    B.toleV = new Batch(S, ragged(14, 0.2).rotateX(Math.PI / 2), tole, 300 * cap, { sg: cube }); B.faite = new Batch(S, new THREE.CylinderGeometry(0.13, 0.13, 2, 8, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), surf('clay_roof_tiles_02', { color: 0xa08c80 }), 160 * cap);
    const wood = surf('old_planks_02', { color: 0xc0b4a4 }), frame = mergeGeometries([bx(0.08, 1.5, 0.14, -0.46, 0, 0), bx(0.08, 1.5, 0.14, 0.46, 0, 0), bx(1, 0.08, 0.14, 0, 0.71, 0), bx(1, 0.08, 0.14, 0, -0.71, 0), bx(0.05, 1.4, 0.06), bx(0.9, 0.04, 0.05, 0, 0.28, 0), bx(1.24, 0.06, 0.3, 0, -0.78, 0.12)]), shut = mergeGeometries([bx(0.5, 1.5, 0.035), ...[-0.5, 0, 0.5].map(y => bx(0.46, 0.09, 0.03, 0, y, 0.03)), bx(0.09, 1.2, 0.03, 0, 0, 0.032, 0, 0, 0.32)]);
    B.cadre = new Batch(S, frame, wood, 680 * cap, { sg: cube.clone().scale(1, 0.06, 0.1), dist: 40, low: mergeGeometries([bx(0.08, 1.5, 0.14, -0.46), bx(0.08, 1.5, 0.14, 0.46), bx(0.05, 1.4, 0.06), bx(1.24, 0.07, 0.3, 0, -0.78, 0.12)]) }); B.volet = new Batch(S, shut, wood, 620 * cap);
    // Ferme de charpente : portée et hauteur à l'échelle de l'instance
    const sl = Math.atan(1), L = Math.SQRT2 / 2; B.ferme = new Batch(S, mergeGeometries([bx(L + 0.06, 0.028, 0.13, -0.25, 0.25, 0, 0, 0, sl), bx(L + 0.06, 0.028, 0.13, 0.25, 0.25, 0, 0, 0, -sl), bx(1, 0.035, 0.14, 0, 0, 0), bx(0.018, 0.48, 0.1, 0, 0.24, 0), bx(0.3, 0.022, 0.1, -0.13, 0.13, 0, 0, 0, -0.6), bx(0.3, 0.022, 0.1, 0.13, 0.13, 0, 0, 0, 0.6)]), surf('old_planks_02', { color: 0x75675a }), 160 * cap);
    // Pierre, corniches, zinguerie, balcons et portes
    const cubeM = k => cube.clone().scale(...k), pm = wuv(surf('cracked_concrete_wall', { color: 0xe6dccb }), 0.4, null, true), rouille = surf('rusty_metal_02', { metalness: 0.5, color: 0x8c8078 });
    B.pierre = new Batch(S, pierreGeo(), pm, 5200 * cap, { low: cube, sg: cube, dist: 26 }); B.corniche = new Batch(S, cornicheGeo(), pm, 1500 * cap, { low: cubeM([1, 1, 0.8]).translate(0, 0, 0.4), sg: cubeM([1, 1, 0.8]).translate(0, 0, 0.4), dist: 30 });
    B.gout = new Batch(S, mergeGeometries([new THREE.CylinderGeometry(0.075, 0.075, 1, 9, 1, true, Math.PI * 0.5, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), new THREE.CylinderGeometry(0.068, 0.068, 1, 9, 1, true, Math.PI * 0.5, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 0.9, 1)]), Object.assign(rouille.clone(), { side: THREE.DoubleSide }), 420 * cap, { shadow: false, low: bx(1, 0.12, 0.13), dist: 30 });
    B.desc = new Batch(S, mergeGeometries([new THREE.CylinderGeometry(0.045, 0.045, 1, 8), new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8).translate(0, 0.35, 0)]), rouille, 420 * cap, { shadow: false, low: new THREE.CylinderGeometry(0.045, 0.045, 1, 4), dist: 26 });
    const barre = (n, f) => mergeGeometries([bx(1.9, 0.045, 0.05, 0, 0.95, 0.95), bx(1.9, 0.03, 0.03, 0, 0.12, 0.95), ...[-1, 1].flatMap(q => [bx(0.045, 0.045, 0.95, q * 0.93, 0.95, 0.475), bx(0.03, 0.03, 0.95, q * 0.93, 0.12, 0.475)]), ...Array.from({ length: n }, (_, i) => bx(f, 0.95, f, -0.93 + i * 1.86 / (n - 1), 0.5, 0.95)), ...[-1, 1].flatMap(q => Array.from({ length: n >> 1 }, (_, i) => bx(f, 0.95, f, q * 0.93, 0.5, 0.1 + i * 0.85 / (n >> 1))))]); B.rampe = new Batch(S, barre(13, 0.02), rouille, 160 * cap, { low: barre(5, 0.035), sg: barre(5, 0.035), dist: 18 });
    B.porte = new Batch(S, mergeGeometries([bx(1, 1, 0.04), ...[[-0.24, 0.24], [0.24, 0.24], [-0.24, -0.24], [0.24, -0.24]].flatMap(([x, y]) => [bx(0.34, 0.36, 0.06, x, y, 0)]), bx(0.05, 0.03, 0.13, 0.42, -0.02, 0)]), wood, 260 * cap, { low: bx(1, 1, 0.05), sg: cubeM([1, 1, 0.05]), dist: 24 });
    const hm = poudre(surf('stacked_brick_wall', { vertexColors: true, color: 0xd0c4ba })), hg = heapGeo(7, 74, 3); B.tas = new Batch(S, hg, hm, 1700 * cap, { low: heapGeo(7, 20, 1), sg: heapGeo(7, 7, 0), dist: 22 });
    void coarse;
  },

  // ---------- Plan de la carte ----------
  houses(r) {
    const H = (x, z, w, d, fl, yaw, keep, o) => this.house(r, x, z, w, d, fl, yaw, keep, o);
    // Village
    for (const d of [[-15, -13, 8, 7, 2, 0.12, 0.78, { st: 'crepi' }], [-4, -15, 7, 8, 1, -0.06, 0.95, { st: 'brique' }], [9, -14, 9, 7, 2, 0.05, 0.62, { st: 'enduit' }], [21, -13, 7, 7, 1, -0.2, 0.84, { st: 'crepi' }], [-20, 15, 7, 8, 1, -0.1, 0.66, { st: 'enduit' }], [15, 14.5, 8, 7, 2, 0.08, 0.86, { st: 'brique' }], [24, 26, 7, 7, 1, 0.3, 0.6, { st: 'crepi' }], [-13, 30, 8, 7, 2, 0.2, 0.8, { st: 'crepi' }], [-22, -29, 7, 6, 1, 0.5, 0.58, { st: 'brique' }], [12, -31, 7, 7, 1, -0.4, 0.8, { st: 'enduit' }]]) H(...d);
    H(-1.5, 25.5, 8, 15, 2, 0, 0.9, { church: true, st: 'crepi', col: 0 }); H(-1.5, 15.5, 5, 5, 4, 0, 1.1, { tower: true, st: 'crepi', col: 0 });
    // Abords : deux à deux, pour que chaque camp trouve le même terrain
    const two = (x, z, w, d, fl, yaw, keep, o) => { H(x, z, w, d, fl, yaw, keep, o); H(-x, -z, w, d, fl, yaw + Math.PI, keep, o); };
    two(-15, -53, 13, 9, 3, 0.1, 0.72, { st: 'beton', flat: true }); two(-20, -79, 12, 9, 5, 0.06, 0.92, { st: 'beton', flat: true }); two(-57, 78, 11, 8, 4, -0.05, 0.84, { st: 'beton', flat: true }); two(-26, 27, 10, 8, 4, 0.12, 0.8, { st: 'enduit', flat: true }); two(-7, 74, 8, 7, 2, -0.15, 0.8, { st: 'enduit' }); two(3.5, 48, 7, 6, 1, 0.2, 0.9, { st: 'brique' }); two(-22, 62, 6, 5, 1, 0.4, 0.7, { st: 'crepi' });
    two(-57, 47, 7, 7, 1, 0.1, 0.9, { st: 'crepi' }); two(-57, -49, 8, 7, 2, -0.12, 0.74, { st: 'enduit' }); two(-92, 46, 9, 15, 1, 0.06, 0.95, { st: 'tole', barn: true }); two(-91, -46, 8, 7, 1, 0.1, 0.96, { st: 'brique' }); two(-57, 18.5, 5, 4, 1, 1.5, 0.95, { st: 'brique', shed: true });
    // Murets de jardin, percés
    for (const [x, z, l, a, st] of [[-9.5, -9, 5, 0.1, 'brique'], [15, -8.6, 6, 0.05, 'crepi'], [-15, 9.8, 7, -0.08, 'brique'], [22, 20.5, 6, 0.3, 'crepi'], [-22, -21.5, 6, 0.5, 'brique'], [7.5, 8.4, 5, 0.05, 'enduit']]) this.garden(r, x, z, l, a, st);
    for (const [x, z, l, a] of [[-15, -44.5, 8, 0.1], [-57, 40, 6, 0.1], [-24, 54, 6, 1.5], [-85, -38, 7, 0.1]]) { this.garden(r, x, z, l, a, 'brique'); this.garden(r, -x, -z, l, a + Math.PI, 'brique'); }
    if (BIG) { // Deux hameaux au nord et au sud du front élargi
      two(0, 88, 12, 8, 5, 0.04, 0.88, { st: 'beton', flat: true }); two(-6, 112, 14, 9, 4, 0.05, 0.74, { st: 'beton', flat: true }); two(12, 121, 9, 7, 2, -0.1, 0.82, { st: 'crepi' }); two(-20, 124, 8, 7, 1, 0.2, 0.92, { st: 'enduit' }); two(13, 103, 7, 7, 1, 0.1, 0.8, { st: 'brique' }); two(-23, 104, 8, 7, 2, -0.2, 0.7, { st: 'crepi' }); two(4, 138, 9, 16, 1, 1.5, 0.95, { st: 'tole', barn: true }); two(-18, 143, 7, 6, 1, 0.1, 0.75, { st: 'brique' }); two(20, 139, 8, 7, 2, 0.3, 0.7, { st: 'enduit' });
      two(-57, 104, 8, 7, 2, 0.1, 0.8, { st: 'crepi' }); two(-57, 132, 7, 7, 1, -0.2, 0.9, { st: 'brique' }); two(-93, 104, 9, 15, 1, 0, 0.96, { st: 'tole', barn: true }); two(-92, 134, 8, 7, 1, 0.2, 0.9, { st: 'enduit' });
      for (const [x, z, l, a] of [[-6, 103.5, 8, 0.05], [12, 114, 6, -0.1], [-20, 117, 6, 0.2]]) { this.garden(r, x, z, l, a, 'brique'); this.garden(r, -x, -z, l, a + Math.PI, 'brique'); }
    }
    this.flags[1].x = 0; this.flags[1].z = 9; // à égale distance des deux bases
  },
  /** Aplanit le sol, sème les gravats. */
  pad(x0, z0, w, d, c, s, base, k0 = 1) { const T = G.terrain, R = hyp(w, d) / 2 + 4; T.each(x0 - R, z0 - R, x0 + R, z0 + R, (x, z, i) => { const dx = x - x0, dz = z - z0, q = Math.max(Math.abs(dx * c - dz * s) - w / 2, Math.abs(dx * s + dz * c) - d / 2); if (q < 3.8) { const k = (1 - smooth(0.7, 3.8, q)) * k0; T.h[i] = lerp(T.h[i], base, k); T.mix[i * 4 + 2] *= 1 - k; T.mix[i * 4 + 3] = Math.max(T.mix[i * 4 + 3], k * (150 + 90 * vnoise(x, z))); T.mix[i * 4 + 1] *= 1 - k * 0.7; } }); },

  /** Mur percé d'ouvertures franches, monté en assises décalées. Renvoie les pièces par assise. */
  wall(B, r, { side, len, off, ry, rows, keep, sd, open, kind = 'wall', gable = 0, hw = 1, rh = RH, th = TH, roofed = false, dx = 0, dz = 0, st = B.st, leger = false, cor = 0 }) {
    const c = Math.cos(ry), s = Math.sin(ry), rowsP = [], P = B.pieces, at = a => [a * c + off * s + dx, -a * s + off * c + dz], n = Math.ceil(gable / SL / rh - 0.01) || 0;
    for (let j = 0; j < rows; j++) {
      let seg = [[-len / 2, len / 2]]; for (const o of open) if (j >= o.j0 && j <= o.j1) seg = seg.flatMap(([a, b]) => (o.b <= a || o.a >= b ? [[a, b]] : [[a, o.a], [o.b, b]].filter(q => q[1] - q[0] > 0.12))); const row = [];
      for (const [a, b] of seg) {
        const L = b - a, k = Math.max(1, Math.round(L / hw)), u = L / k, cut = [a]; if (j & 1 && k > 1) { for (let i = 0; i < k; i++) cut.push(a + u * (i + 0.5)); } else for (let i = 1; i < k; i++) cut.push(a + u * i); cut.push(b);
        for (let i = 0; i + 1 < cut.length; i++) {
          const m = (cut[i] + cut[i + 1]) / 2, y = j * rh + rh / 2, end = Math.abs(cut[i] + len / 2) < 0.01 || Math.abs(cut[i + 1] - len / 2) < 0.01, [lx, lz] = at(m), noise = fbm(sd + side * 9 + m * 0.33, y * 0.22, 3), h1 = j === 0 || j === 1 && (end || r() < 0.55) || j === 2 && end && r() < 0.5;
          const gone = j > 1 && !(h1 && end) && (y > rows * rh * (keep + noise * 1.15) || fbm(sd + m * 0.42 + side * 5, y * 0.42, 2) > 0.47) || j === 1 && !h1 && r() < 0.18;
          const q = { kind, lx, ly: y, lz, hx: (cut[i + 1] - cut[i]) / 2, hy: rh / 2, hz: th / 2, ry, side, ground: j === 0, firm: h1 && side < 7, gone, a: cut[i], b: cut[i + 1], st, leger, U: [], roofed: roofed && j === rows - 1, last: j === rows - 1 }; row.push(q); if (i) { q.lf = row[row.length - 2]; q.lf.rt = q; } if (!gone) P.push(q);
        }
      }
      if (j) for (const q of rowsP[j - 1]) for (const u of row) if (u.a < q.b - 0.05 && u.b > q.a + 0.05) q.U.push(u); rowsP.push(row);
    }
    // Pignon : assises de plus en plus courtes, fermées par deux pans inclinés
    let w0 = len / 2; for (let j = 0; j < n; j++) { const w1 = Math.max(0, w0 - rh / SL), y = rows * rh + j * rh + rh / 2, row = [], prev = rowsP[rowsP.length - 1], add = (a, b, v) => { const m = (a + b) / 2, [lx, lz] = at(m), gone = y > (rows * rh + gable) * (keep + 0.12 + fbm(sd + side * 9 + m * 0.33, y * 0.22, 3) * 0.9), q = { kind, lx, ly: y, lz, hx: (b - a) / 2, hy: rh / 2, hz: th / 2, ry, side, gone, a, b, st: B.st, U: [], roofed: true, last: true, geo: v }; row.push(q); if (!gone) P.push(q); }; add(-w0, -w1, 'A'); if (w1 > 0.1) { const k = Math.max(1, Math.round(w1 * 2 / hw)); for (let i = 0; i < k; i++) { add(-w1 + i * w1 * 2 / k, -w1 + (i + 1) * w1 * 2 / k); const q = row[row.length - 1]; if (i) { q.lf = row[row.length - 2]; q.lf.rt = q; } } } add(w1, w0, 'Z'); for (const q of prev) for (const u of row) if (u.a < q.b - 0.05 && u.b > q.a + 0.05) { q.U.push(u); q.roofed = false; } rowsP.push(row); w0 = w1; if (w0 <= 0.1) break; }
    // Rien ne tient au-dessus du vide, sauf les linteaux
    for (let j = 1; j < rowsP.length; j++) for (const q of rowsP[j]) if (!q.gone) { const D = rowsP[j - 1].filter(u => u.a < q.b - 0.05 && u.b > q.a + 0.05); if (D.length && (D.every(u => u.gone) || q.geo && D.some(u => u.gone))) { q.gone = true; P.splice(P.indexOf(q), 1); } }
    for (const o of open) if (o.deco) { const m = (o.a + o.b) / 2, lo = rowsP[o.j0 - 1]?.find(q => q.a < m && q.b >= m), hi = rowsP[o.j1 + 1]?.filter(q => q.a < o.b && q.b > o.a), [lx, lz] = at(m), bord = (j, e) => rowsP[j]?.find(q => !q.gone && Math.abs(e < 0 ? q.b - o.a : q.a - o.b) < 0.05), jb = bord(o.j1, -1) || bord(o.j1, 1); if (lo && !lo.gone && o.win) { if (jb) B.deco.push({ host: [lo, jb], k: 'cadre', p: [lx, (o.j0 + 1) * rh, lz], ry, s: [o.b - o.a, 1, 1], t: o.paint }); if (o.sh) for (const e of [-1, 1]) if (r() < 0.72 && bord(o.j0, e) && bord(o.j1, e)) { const [x, z] = [(m + e * (o.b - o.a + 0.56) / 2) * c + (off + th / 2 + 0.08) * s, -(m + e * (o.b - o.a + 0.56) / 2) * s + (off + th / 2 + 0.08) * c]; B.deco.push({ host: [lo, bord(o.j1, e)], k: 'volet', p: [x, (o.j0 + 1) * rh, z], ry, tilt: r() < 0.25 ? (r() - 0.5) * 0.5 : 0, s: [1, 1, 1], t: o.paint }); } } if (hi?.length && hi.every(q => !q.gone)) B.deco.push({ host: hi, k: 'plank', p: [lx, (o.j1 + 1) * rh + 0.07, lz], ry, s: [o.b - o.a + 0.4, 0.15, th + 0.05], t: 0.5 }); }
    for (const q of rowsP.flat()) if (q.gone && r() < 0.3) { const e = (r() < 0.6 ? 1 : -1) * (0.3 + r() * 1.5); B.heaps.push([q.lx + s * e, q.lz + c * e, 0.7 + r() * 0.7]); }
    if (!B.low && side < 4 && kind === 'wall') this.parure(B, rowsP.flat().filter(q => !q.gone), open, rowsP, { at, c, s, ry, len, th, rh, rows, side, cor, gable });
    for (const o of open) if (o.porte) { const b = [-1, 1].map(e => [e, rowsP[o.j0 + 1]?.find(q => !q.gone && Math.abs(e < 0 ? q.b - o.a : q.a - o.b) < 0.05)]).find(q => q[1]); if (b) { const [e, q] = b, l = Math.min(0.95, o.b - o.a - 0.1), a = 1.9 + B.rz() * 0.5, m = e < 0 ? o.a : o.b, [x, z] = at(m), u = ry + (e < 0 ? a : Math.PI - a); B.deco.push({ host: [q], k: 'porte', p: [x + Math.cos(u) * l / 2, 0.06 + 1.02 + o.j0 * rh, z - Math.sin(u) * l / 2], ry: u, s: [l, 2, 1], t: o.porte }); } }
    return rowsP;
  },
  /** Habillage d'une façade : chaînes d'angle, encadrements, bandeaux, corniche, rives, gouttières. Chaque élément tombe avec le mur qui le porte. */
  parure(B, L, open, rowsP, { at, s, c, ry, len, th, rh, rows, side, cor, gable }) {
    const D = (host, k, a, y, e, sz, t, x = {}) => { const [lx, lz] = at(a), d = th / 2 + e; B.deco.push({ host, k, p: [lx + s * d, y, lz + c * d], ry, s: sz, t, ...x }); }, bord = (j, a, e) => rowsP[j]?.find(q => !q.gone && Math.abs(e < 0 ? q.b - a : q.a - a) < 0.05), flat = B.flat, tp = B.pierre, R = B.rz;
    for (const q of L) {
      const j = Math.round(q.ly / rh - 0.5), w = q.b - q.a, m = (q.a + q.b) / 2, g = q.a < -len / 2 + 0.02, d = q.b > len / 2 - 0.02, hors = q.geo || j >= rows;
      if (hors) { if (q.geo) D([q], 'plank', m, q.ly + 0.09, 0.05, [Math.hypot(w, rh) + 0.05, 0.19, 0.05], 0.55, { tilt: q.geo === 'A' ? 0.624 : -0.624 }); continue; }
      if (side < 2 && j > 0 && !flat) for (const [on, e] of [[g, -1], [d, 1]]) if (on && R() < 0.94) { const l = j & 1 ? 0.5 : 0.34, p = j & 1 ? 0.34 : 0.5; D([q], 'pierre', e * (len / 2 + 0.03 - l / 2), q.ly, 0.03 - p / 2, [l, rh - 0.025, p], tp * (0.9 + R() * 0.2)); }
      const lon = w + (g || d ? 0.1 : 0), cm = m + (g ? -0.05 : 0) + (d ? 0.05 : 0); if (j < rows - 1 && j % 4 === 3) D([q], 'corniche', cm, (j + 1) * rh - 0.06, -0.01, [lon, 0.13, flat ? 0.09 : 0.07], tp); if (j === rows - 1 && (flat || side > 1)) D([q], 'corniche', cm, (j + 1) * rh - 0.11, -0.01, [lon, 0.24, flat ? 0.3 : 0.17], tp);
      if (!flat && j === rows - 1 && side > 1 && q.roofed && B.toit && R() < 0.8) D([q], 'gout', m, rows * rh + 0.1, 0.27, [w, 1, 1], 0.9);
      if (j < rows && side > 1 && (flat ? g : d) && B.toit | flat && R() < 0.93) D([q], 'desc', flat ? -len / 2 + 0.4 : len / 2 - 0.3, q.ly, 0.06, [1, rh, 1], 0.85);
    }
    for (const o of open) if (o.deco) {
      const w = o.b - o.a, m = (o.a + o.b) / 2, H = (o.j1 - o.j0 + 1) * rh, y = o.j0 * rh, hi = rowsP[o.j1 + 1]?.filter(q => q.a < o.b && q.b > o.a), lo = rowsP[o.j0 - 1]?.find(q => q.a < m && q.b >= m);
      if (hi?.length && hi.every(q => !q.gone)) { D(hi, 'pierre', m, y + H + 0.1, 0.015, [w + 0.42, 0.24, 0.1], tp); if (!flat && o.j0 === 0) D(hi, 'pierre', m, y + H + 0.14, 0.05, [0.24, 0.36, 0.14], tp * 1.05); }
      if (lo && !lo.gone && !o.balc) D([lo], 'pierre', m, y - 0.045, 0.06, [w + 0.34, 0.1, 0.24], tp);
      for (const e of [-1, 1]) { const x = e < 0 ? o.a : o.b, h = []; for (let j = o.j0; j <= o.j1; j++) { const b = bord(j, x, e); if (b) h.push(b); } if (h.length > o.j1 - o.j0) D(h, 'pierre', x + e * 0.06, y + H / 2, 0.01, [0.16, H, 0.08], tp * 0.96); }
      if (o.balc && lo && !lo.gone) { D([lo], 'pierre', m, y - 0.07, 0.5, [2, 0.15, 1.04], tp * 0.9); for (const e of [-1, 1]) D([lo], 'pierre', m + e * 0.7, y - 0.27, 0.22, [0.14, 0.26, 0.44], tp * 0.85); D([lo], 'rampe', m, y, 0, [1, 1, 1], 0.9); }
    }
  },
  newB(cx, cz, w, d, yaw, st, col, r) { const c = Math.cos(yaw), s = Math.sin(yaw), base = Terrain.base(cx, cz) + 0.2, B = { cx, cz, yaw, c, s, base, pieces: [], deco: [], heaps: [], fur: [], st, R: hyp(w, d) / 2 + 2.6, w, d, tone: 0.86 + r() * 0.24, col: new THREE.Color(COLS[col]), rz: rng(((cx * 31 + cz * 17 + 4000) | 0) + 1) }; B.pierre = 0.78 + B.rz() * 0.22; B.pap = new THREE.Color([0xa9b3a0, 0xc2b08a, 0x9fb0b8, 0xb89a88, 0xb6ae9e][(B.rz() * 5) | 0]); this.pad(cx, cz, w, d, c, s, base); return B; },

  /** Dans les ruines, ne garde que les dalles à une travée au plus d'un mur resté debout dessous. */
  dalles(B) {
    const S = B.pieces.filter(q => q.kind === 'dalle'), W = B.pieces.filter(q => q.kind === 'wall' && !q.gone), ok = new Set(), near = (a, b, m) => Math.abs(a.lx - b.lx) < m && Math.abs(a.lz - b.lz) < m;
    for (const q of S) if (W.some(a => a.ly < q.ly && a.ly > q.ly - 1.1 && Math.abs(a.lx - q.lx) < q.hx + 0.75 && Math.abs(a.lz - q.lz) < q.hz + 0.75)) ok.add(q); const first = [...ok]; for (const q of S) if (!ok.has(q) && first.filter(a => a.ly === q.ly && near(a, q, 2.1) && (Math.abs(a.lx - q.lx) < 0.6 || Math.abs(a.lz - q.lz) < 0.6)).length > 1) ok.add(q);
    B.pieces = B.pieces.filter(q => q.kind !== 'dalle' || ok.has(q));
  },
  house(r, cx, cz, w, d, fl, yaw, keep, o = {}) {
    const B = this.newB(cx, cz, w, d, yaw, o.st, o.col ?? (r() * COLS.length) | 0, r), rows = o.barn ? 3 : fl * 4, sd = r() * 100, add = (kind, x, y, z, hx, hy, hz, ry, x2 = {}) => { const q = { kind, lx: x, ly: y, lz: z, hx, hy, hz, ry, U: [], ...x2 }; B.pieces.push(q); return q; };
    const doorSide = o.tower ? 5 : o.barn ? 0 : (r() * 4) | 0, roof = (o.barn || keep > 0.7) && !o.tower && !o.flat, paint = [0x8a9a96, 0xb0a890, 0x7d8f7a, 0xa0826a, 0x8c96a4][(r() * 5) | 0], ridge = w / 2 * SL; B.flat = !!o.flat; B.toit = roof; B.dalle = !o.low; B.parquet = !o.flat && !o.church && !o.barn && !o.tower; B.soc = 1;
    const walls = [[0, w + TH, d / 2, 0], [1, w + TH, d / 2, Math.PI], [2, d - TH, w / 2, Math.PI / 2], [3, d - TH, w / 2, -Math.PI / 2]];
    for (const [side, len, off, ry] of walls) {
      const open = [], isDoor = side === doorSide || side === (doorSide ^ 1) || o.tower && side < 2;
      if (o.barn) { if (side < 2) open.push({ a: -1.9, b: 1.9, j0: 0, j1: 1 }); else for (const a of [-3, 2.4]) open.push({ a, b: a + 1.2, j0: 1, j1: 1 }); } else if (o.church) { const n = Math.max(1, Math.floor(len / 3.4)); if (side > 1) for (let i = 0; i < n; i++) { const m = (i + 0.5 - n / 2) * len / n; open.push({ a: m - 0.6, b: m + 0.6, j0: 2, j1: 5 }); } if (isDoor || side === 1) open.push({ a: -1, b: 1, j0: 0, j1: 2, deco: 1 }); } else {
        const n = Math.max(1, Math.floor(len / 2.55)), db = isDoor ? (n > 1 ? 1 + ((r() * (n - 1)) | 0) : 0) : -1; for (let f = 0; f < fl; f++) for (let i = 0; i < n; i++) { const m = (i + 0.5 - n / 2) * (len - 0.3) / n; if (!f && i === db) { open.push({ a: m - 0.92, b: m + 0.92, j0: 0, j1: 2, deco: 1 }); continue; } if (o.tower && f < 3 || r() < 0.14) continue; const h = o.tower ? 0.62 : o.flat ? 0.68 : 0.5; open.push({ a: m - h, b: m + h, j0: f * 4 + 1, j1: f * 4 + 2, win: !o.tower, deco: 1, sh: !o.flat && !o.shed && r() < 0.8, paint }); } }
      for (const q of open) if (q.win && o.flat && q.j0 > 3 && B.rz() < 0.3) { q.j0--; q.win = false; q.balc = true; } else if (!q.j0 && q.deco && !o.church && B.rz() < 0.6) q.porte = paint;
      const barn = o.barn ? { kind: 'tole', hw: 2, rh: 1.5, th: 0.07 } : {}; this.wall(B, r, { side, len, off, ry, rows, keep, sd, open, gable: roof && side < 2 ? ridge : 0, roofed: roof, ...barn });
    }
    const H = o.barn ? 4.5 : rows * RH;
    if (o.barn) { for (const sx of [-1, 1]) for (let z = -d / 2; z <= d / 2 + 0.1; z += d / 4) add('step', sx * (w / 2 - 0.16), H / 2, z * 0.985, 0.09, H / 2, 0.09, 0, { ground: true, firm: true, post: true, side: sx > 0 ? 2 : 3 }); for (const [x, z, l, ry] of [[w / 2 - 0.02, 0, d, Math.PI / 2], [-w / 2 + 0.02, 0, d, -Math.PI / 2]]) for (let i = 0; i < 7; i++) add('wall', x, 0.37, (i - 3) * l / 7, l / 14, 0.37, 0.12, ry, { ground: true, firm: true, a: 0, b: 0, st: 'beton', plain: true }); }
    // Refend, planchers, escalier
    if (!o.church && !o.tower && !o.barn && !o.shed && w >= 8) { const m = w / 2 - 1.9; this.wall(B, r, { side: 7, st: B.st === 'beton' ? 'beton' : 'enduit', len: w - TH, off: 0.6, ry: 0, rows: fl * 4, keep: keep * 0.8, sd: sd + 40, open: Array.from({ length: fl }, (_, f) => ({ a: m - 0.95, b: m + 0.95, j0: f * 4, j1: f * 4 + 2, deco: 1 })).concat(fl > 1 ? [{ a: -w / 2, b: -w / 2 + 1.7, j0: 0, j1: fl * 4 }] : []) }); }
    // Cloisons légères : enduit sur lattis, elles cèdent aux premières rafales
    if (!o.church && !o.tower && !o.barn && !o.shed) { const gr = w >= 8, z0 = gr ? 0.6 : d / 2 - 2.9, L = z0 + d / 2 - TH / 2 - 0.08, clo = x => this.wall(B, B.rz, { side: 8, keep: Math.max(0.75, keep), sd: sd + 60, th: 0.13, st: 'enduit', leger: true, rows: fl * 4, ...x });
      if (!gr) clo({ len: w - TH, off: z0, ry: 0, open: Array.from({ length: fl }, (_, f) => ({ a: 0.2, b: 1.75, j0: f * 4, j1: f * 4 + 2, porte: f || B.rz() < 0.5 ? paint : 0 })).concat(fl > 1 ? [{ a: -w / 2, b: -w / 2 + 1.7, j0: 0, j1: fl * 4 }] : []) });
      if (L > 2.6) clo({ len: L, off: 0, ry: Math.PI / 2, dx: gr ? -0.3 : -0.9, dz: z0 - L / 2, open: Array.from({ length: fl }, (_, f) => ({ a: L / 2 - 1.95, b: L / 2 - 0.4, j0: f * 4, j1: f * 4 + 2, porte: B.rz() < 0.6 ? paint : 0 })) }); }
    const fk = o.flat ? 'dalle' : 'floor', fh = o.flat ? 0.11 : 0.09;
    if (!o.church && !o.barn) for (let f = 1; f <= fl - (o.tower || o.flat ? 0 : 1); f++) for (let x = -w / 2 + 1; x < w / 2; x += 2) for (let z = -d / 2 + 1; z < d / 2; z += 2) { const hx = Math.min(1, w / 2 - x), hz = Math.min(1, d / 2 - z); if (hx < 0.3 || hz < 0.3) continue; const stair = x < -w / 2 + 2 && z < d / 2 - 1 && f < fl; if (!o.tower && stair) continue; if (o.tower && f < fl) continue; if (vnoise(sd + x * 0.9, z * 0.9 + f * 4) > 0.42 * keep + 0.2) continue; add(fk, x + hx - 1, f * FH - fh, z + hz - 1, hx - 0.01, fh, hz - 0.01, 0); }
    if (!o.church && !o.tower && !o.barn && fl > 1) for (let f = 0; f < fl - 1; f++) for (let i = 0; i < 10; i++) add('step', -w / 2 + 0.85, f * FH + 0.15 + i * 0.3, (f & 1 ? 1 : -1) * (-i * 0.46 + d / 2 - 1.3), 0.5, 0.15, 0.26, 0, { ground: !f && i < 4, firm: !f && i < 3 });
    // Cheminée : tient encore debout quand le reste est tombé
    if (!o.church && !o.tower && !o.barn && !o.shed && !o.flat) { const n = Math.ceil((H + (roof ? ridge * 0.62 : 0) + 0.9) / RH), x = w * 0.2, z = -d / 2 + 0.62; for (let i = 0; i < n; i++) add('chem', x, i * RH + RH / 2, z, i < 3 ? 0.55 : 0.36, RH / 2, 0.36, 0, { ground: !i, firm: i < 2, a: 0, b: 0, st: 'brique', plain: true }); B.deco.push({ host: [B.pieces[B.pieces.length - 1]], k: 'pierre', p: [x, n * RH + 0.05, z], ry: 0, s: [0.94, 0.16, 0.94], t: B.pierre * 0.8 }); }
    // Toiture : plaques, faîtage, fermes
    if (roof) {
      const n = Math.ceil(w / 2), nz = Math.round(d / 2), dz = d / nz, R = {}, mat = o.barn ? 'tole' : o.church || r() < 0.3 ? 'ardoise' : 'tuile', lim = o.barn ? 0.34 : (keep - 0.7) * 1.7 - 0.06;
      for (const sg of [1, -1]) for (let i = 0; i < n; i++) for (let k = 0; k < nz; k++) { const x = sg * (w / 2 - 0.42 - i), z = -d / 2 + dz * (k + 0.5), gone = fbm(sd + x * 0.3 + 40, z * 0.3, 2) > lim; if (!gone) { const u = i ? 0 : 0.16, q = add('roof', x + sg * u * 0.81, H + 0.34 + i * SL - u * 0.585, z, 0.64 + u, 0.045, dz / 2 + 0.06 + (k && k < nz - 1 ? 0 : 0.1), 0, { roll: -sg * 0.624, mat }); R[sg + ',' + i + ',' + k] = q; if (i === n - 1 && sg > 0) q.top = true; } }
      for (const k in R) { const [s, i, z] = k.split(',').map(Number); R[k].N = [[s, i - 1, z], [s, i + 1, z], [s, i, z - 1], [s, i, z + 1]].filter(([, a, b]) => a >= 0 && a < n && b >= 0 && b < nz).map(a => R[a.join(',')] || null); if (R[k].top && mat !== 'tole') B.deco.push({ host: [R[k]], k: 'faite', p: [0, H + ridge + 0.05, R[k].lz], ry: 0, s: [1, 1, dz / 2], t: 0.8 }); }
      const tops = B.pieces.filter(q => q.last && !q.geo && Math.abs(Math.sin(q.ry)) > 0.5 && q.ly < H && q.ly > H - 1.6); for (let k = 0; k < nz; k++) { const z = -d / 2 + dz * (k + 0.5), a = tops.find(q => q.lx > 0 && Math.abs(q.lz - z) <= q.hx + 0.3), b = tops.find(q => q.lx < 0 && Math.abs(q.lz - z) <= q.hx + 0.3); if (a && b) B.deco.push({ host: [a, b], k: 'ferme', p: [0, H + 0.02, z], ry: 0, s: [w - 0.1, ridge * 2, 1], t: 0.8 }); }
    }
    if (o.tower) { const y0 = H; for (const sg of [0, 1, 2, 3]) for (let i = 0; i < 3; i++) add('roof', [1, -1, 0, 0][sg] * (2.1 - i * 0.7), y0 + 0.5 + i * 1.1, [0, 0, 1, -1][sg] * (2.1 - i * 0.7), 0.72, 0.05, 2.4 - i * 0.8, [0, Math.PI, -Math.PI / 2, Math.PI / 2][sg], { roll: -1.0, mat: 'ardoise' }); }
    // Mobilier : [modèle, x, z, orientation, demi-tailles]
    if (!o.church && !o.tower) { const F = o.barn ? [['wooden_military_crate', 2.6, -4, 0.2], ['Barrel_01', -2.9, 4.5, 0], ['Barrel_01', -2.2, 5, 0], ['old_tyre', 2.8, 5, 0]] : [['painted_wooden_table', 0.6, 1.9, 1.57], ['painted_wooden_chair_01', 1.5, 1.5, -1.2], ['painted_wooden_chair_01', -0.3, 2.4, 1.9], ['barrel_stove', w * 0.2 + 0.1, -d / 2 + 1.5, 0], ['old_bed_frame', w / 2 - 1, -d / 2 + 1.6, 0], ['painted_wooden_cabinet', w / 2 - 0.6, d / 2 - 1.5, -1.57], ['painted_wooden_shelves', -w / 2 + 2.3, d / 2 - 0.5, 3.14]]; for (const f of F) if (r() < (o.shed ? 0.3 : 0.68) && Math.abs(f[1]) < w / 2 - 0.5 && Math.abs(f[2]) < d / 2 - 0.4) B.fur.push(f); if (!o.barn && !o.shed) for (let f = 1; f < fl; f++) for (const q of [['old_bed_frame', w / 2 - 0.9, -d / 2 + 1.5, 0], ['painted_wooden_cabinet', w / 2 - 0.6, d / 2 - 1.6, -1.57], ['painted_wooden_table', 0.9, d / 2 - 1.3, 0], ['painted_wooden_chair_01', 1.6, d / 2 - 2.1, 2.2], ['painted_wooden_shelves', -w / 2 + 1.6, -d / 2 + 0.5, 0], ['painted_wooden_chair_01', -1.8, -d / 2 + 1.6, 0.6]]) if (B.rz() < 0.6) B.fur.push([...q, f]); }
    if (o.flat) this.dalles(B);
    for (let i = 0; i < 3 + fl * 2; i++) B.heaps.push([(r() - 0.5) * w * 0.9, (r() - 0.5) * d * 0.9, 0.6 + r() * 0.5]);
    this.buildings.push(B);
  },
  garden(r, x, z, len, yaw, st) { const B = this.newB(x, z, len, 0.4, yaw, st, 0, r); B.R = 3; B.low = true; this.wall(B, r, { side: 0, len, off: 0, ry: 0, rows: 2, keep: 0.95, sd: r() * 99, open: len > 6 ? [{ a: -0.9, b: 0.9, j0: 0, j1: 1 }] : [] }); this.buildings.push(B); },

  // ---------- Montage ----------
  finishBuilding(B) {
    const w = this; B.hurt = (b, dmg, p) => w.hurtPiece(B, b.piece, dmg, p); const wp = (x, y, z) => V(B.cx + x * B.c + z * B.s, B.base + y, B.cz - x * B.s + z * B.c);
    for (const q of B.pieces) {
      q.e = [q.a, q.b]; const p = wp(q.lx, q.ly, q.lz), yaw = B.yaw + q.ry, k = q.kind, hp = q.firm ? Infinity : q.leger ? 42 : HP[k], mat = q.leger ? 'wood' : k === 'wall' || k === 'chem' ? 'brick' : k === 'roof' ? (q.mat === 'tole' ? 'metal' : 'concrete') : k === 'dalle' ? 'concrete' : k === 'tole' ? 'metal' : 'wood';
      q.box = this.addBox({ x: p.x, y: p.y, z: p.z, hx: q.hx, hy: k === 'roof' ? 0.34 : q.hy, hz: q.hz, yaw, hp, mat, owner: B, crush: 1, lid: k === 'roof' || k === 'floor' || k === 'dalle' }); q.box.piece = q; q.alive = true;
      const Q = yawQ(yaw); if (q.roll) Q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), q.roll)); const t = B.tone * rand(0.92, 1.05); q.col = new THREE.Color(t, t, t); if (k === 'wall') q.col.multiply(q.side > 6 ? B.pap : B.col).multiplyScalar(q.side > 6 ? 1 : 0.8 + 0.2 * smooth(0.3, 2.4, q.ly)); else if (k === 'dalle') q.col.multiplyScalar(0.5); q.a = [p, Q, V(q.hx * 2, q.hy * 2, q.hz * 2), q.col];
    }
    // Graphe de support : pièces en contact
    const P = B.pieces, sw = q => Math.abs(Math.sin(q.ry)) > 0.5; for (const q of P) { q.nb = []; q.ex = sw(q) ? q.hz : q.hx; q.ez = sw(q) ? q.hx : q.hz; }
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j], ey = q => (q.kind === 'roof' ? 0.45 : q.hy); if (Math.abs(a.ly - b.ly) < ey(a) + ey(b) + 0.1 && Math.abs(a.lx - b.lx) < a.ex + b.ex + 0.22 && Math.abs(a.lz - b.lz) < a.ez + b.ez + 0.22) { a.nb.push(b); b.nb.push(a); } }
    for (const q of P) q.D = []; for (const q of P) for (const u of q.U) u.D?.push(q);
    while (this.support(B, true)); for (const q of P) { q.al0 = q.alive; q.dn = []; } for (const q of P) for (const u of q.U) u.dn?.push(q);
    for (const q of P) if (q.alive) { q.v0 = this.variant(q); this.show(q, q.v0); }
    for (const d of B.deco) { const Q = yawQ(B.yaw + d.ry); if (d.tilt) Q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), d.tilt)); const c = new THREE.Color(d.t > 9 ? d.t : 0xffffff); if (d.t <= 9) c.setScalar(d.t); d.B = this.bt[d.k]; d.a = [wp(...d.p), Q, V(...d.s), c]; d.on0 = d.on = d.host.every(q => q.alive); if (d.on) { d.i = d.B.add(...d.a); } for (const q of d.host) (q.deco ||= []).push(d); }
    // Soubassement et dalle : ils restent quand tout le reste est tombé
    for (const q of P) if (q.al0 && q.ground && q.kind === 'wall' && !q.plain && q.side < 4) { const p = q.a[0].clone(), bas = B.low || !B.soc; p.y = B.base + (bas ? 0.1 : 0.2); this.bt.pierre.add(p, q.a[1], V(q.hx * 2 + 0.02, bas ? 0.44 : 0.74, q.hz * 2 + (bas ? 0.07 : 0.14)), B.pierre * 0.62); }
    if (!B.low) { const Q = yawQ(B.yaw), n = this.socles.length % 4 * 0.008, hx = B.w / 2 + 0.3, hz = B.d / 2 + 0.3, top = B.base + 0.045 + n; this.bt.concrete.add(V(B.cx, top - 0.4, B.cz), Q, V(hx * 2, 0.8, hz * 2), 0.42); if (B.parquet) this.bt.plank.add(V(B.cx, top, B.cz), Q, V(B.w - TH, 0.05, B.d - TH), 0.5); const b = this.addBox({ x: B.cx, y: top - 0.4 + (B.parquet ? 0.025 : 0), z: B.cz, hx, hy: 0.4, hz, yaw: B.yaw, hp: Infinity, mat: 'concrete', owner: B, socle: true }); this.socles.push(b); G.terrain.durcit(B.cx, B.cz, B.c, B.s, hx - 0.1, hz - 0.1); }
    for (const [x, z, s] of B.heaps) { const p = wp(x, 0, z); this.heap(p.x, p.z, s); }
  },
  /** Aspect d'une pièce selon ce qui manque autour d'elle. */
  variant(q) {
    if (q.kind === 'wall' && !q.plain) { if (q.geo) return q.st + q.geo; const L = q.lf && !q.lf.alive, R = q.rt && !q.rt.alive, T = q.U.length ? q.U.some(u => !u.alive) : q.last && !q.roofed; return q.st + (L && !R ? 'L' : R && !L ? 'R' : T || L ? 'T' : ''); }
    if (q.kind === 'chem') return q.st; if (q.kind === 'wall') return q.st; if (q.kind === 'tole') return q.geo ? 'tole' : q.lf && !q.lf.alive || q.rt && !q.rt.alive || q.U.some(u => !u.alive) ? 'toleV' : 'tole'; if (q.kind === 'roof') return q.mat + (q.N?.some(n => !n?.alive) ? 'X' : ''); return q.kind === 'dalle' ? 'concrete' : 'plank';
  },
  show(q, v) { q.v = v; q.batch = this.bt[v]; q.i = q.batch.add(...q.a); },
  /** Met à jour l'aspect d'une pièce dont un voisin vient de tomber. */
  refresh(q) { if (!q?.alive) return; const v = this.variant(q); if (v === q.v) return; q.batch.remove(q.i); this.show(q, v); },
  /** Épaisseur de dalle au-dessus du relief en ce point. */
  socle(x, z) { for (const b of this.socles) { const dx = x - b.x, dz = z - b.z; if (Math.abs(dx * b.c - dz * b.s) < b.hx && Math.abs(dx * b.s + dz * b.c) < b.hz) return Math.max(0, b.y + b.hy - G.terrain.height(x, z)); } return 0; },
  /** Tas de gravats. live : tombé en jeu ; un tas voisin grossit au lieu d'en créer un autre, et aucun ne disparaît. */
  heap(x, z, s, live) {
    if (live) { let m = null, d = this.heapsL.length > 900 ? 1e9 : 0.6; for (const t of this.heapsL) { const q = hyp(t.x - x, t.z - z); if (q < d) { d = q; m = t; } } if (m) { const S = m.a[2]; S.x = S.z = Math.min(1.25, S.x + s * 0.07); S.y = Math.min(2, S.y + s * 0.18); this.bt.tas.set(m.i, V(m.x, G.terrain.height(m.x, m.z) + this.socle(m.x, m.z) - 0.04, m.z), m.a[1], S); return; } }
    const a = [V(x, G.terrain.height(x, z) + this.socle(x, z) - 0.04, z), yawQ(rand(6.28)), V(s, s * rand(0.7, 1.15), s), rand(0.75, 1.05)], t = { x, z, a, i: this.bt.tas.add(...a) }; (live ? this.heapsL : this.heaps).push(t);
  },
  renewBati() {
    for (const B of this.buildings) { B.queued = false; for (const q of B.pieces) if (q.al0) { this.revive(q.box); if (q.alive && q.v === q.v0) { q.batch.tint(q.i, q.a[3]); continue; } if (q.alive) q.batch.remove(q.i); q.alive = true; this.show(q, q.v0); } for (const d of B.deco) if (d.on0 && !d.on) { d.on = true; d.i = d.B.add(...d.a); } }
    for (const t of this.heapsL) this.bt.tas.remove(t.i); this.heapsL.length = 0; for (const t of this.heaps) this.bt.tas.set(t.i, ...t.a.slice(0, 3));
  },

  // ---------- Destruction ----------
  hurtPiece(B, q, dmg, p) { q.box.hp -= dmg; if (q.box.hp > 0) { q.batch.tint(q.i, _c.copy(q.col).multiplyScalar(0.55 + 0.45 * q.box.hp / q.box.max)); return; } this.breakPiece(B, q, p); if (!B.queued) { B.queued = true; this.pending.push({ t: 0.09, f: () => { B.queued = false; this.support(B); } }); } },
  breakPiece(B, q, p, fall) {
    if (!q.alive) return; q.alive = false; if (q.ground) G.hud?.mapTouch(q.box.x, q.box.z, 1.5); this.delBox(q.box); q.batch.remove(q.i); const c = V(q.box.x, q.box.y, q.box.z), wall = q.kind === 'wall' || q.kind === 'chem', k = wall ? (q.st === 'beton' ? 'concrete' : 'brick') : q.box.mat;
    for (const n of [q.lf, q.rt, ...(q.dn || [])]) this.refresh(n); if (q.N) for (const n of q.N) this.refresh(n);
    for (const d of q.deco || []) if (d.on) { d.on = false; d.B.remove(d.i); const pi = d.k === 'pierre' || d.k === 'corniche', me = d.k === 'gout' || d.k === 'desc' || d.k === 'rampe'; G.fx.debris(pi ? 'concrete' : me ? 'metal' : 'wood', d.a[0], d.k === 'ferme' ? 7 : pi || me ? 1 : 3, 3, pi ? 0.13 : 0.2); if (d.k === 'ferme' || d.k === 'porte' || d.k === 'volet') G.fx.planches(d.a[0], d.k === 'ferme' ? 4 : 2, d.k === 'ferme' ? 1.9 : 1); }
    for (const m of q.meubles || []) m.casse?.();
    // Ce qui est tombé reste au sol : pans, planches, plaques, puis un tas de gravats
    const big = fall ? 1 : 0.6, v = () => (fall ? V(rand(-0.9, 0.9), rand(-1, 0.4), rand(-0.9, 0.9)) : V(rand(-2.5, 2.5), rand(0.5, 3.2), rand(-2.5, 2.5))), F = G.fx;
    if (q.leger) { F.reste('mur', c, q.hx * 1.5, q.hy * 1.5, 0.13, q.a[1], v(), _c.setRGB(1.3, 1.45, 1.5)); F.planches(c, 1, 0.9); }
    else if (wall) { F.slab(k, c, q.hx * 2 * big * rand(0.7, 1), q.hy * 2 * big * rand(0.75, 1.05), q.hz * 2 * rand(0.8, 1), q.a[1], v()); if (!fall || Math.random() < 0.4) F.slab(k, c, q.hx * rand(0.55, 0.95), q.hy * rand(0.7, 1.1), q.hz * rand(0.6, 1), q.a[1], v()); }
    else if (q.kind === 'roof' || q.kind === 'tole') F.reste('toit', c, q.hx * 1.8 * big, q.kind === 'tole' ? 0.04 : 0.09, (q.kind === 'tole' ? q.hy : q.hz) * 1.8 * big, q.a[1], v(), q.mat === 'tole' || q.kind === 'tole' ? _c.setRGB(0.55, 0.72, 0.85) : q.mat === 'ardoise' ? _c.setRGB(0.5, 0.65, 0.8) : 1);
    else if (q.kind === 'dalle') { F.slab('concrete', c, q.hx * 1.7 * big, q.hz * 1.5 * big, 0.22, _q.copy(q.a[1]).multiply(COUCHE), v()); F.reveil(c.x, c.z, 1.7); } else { F.planches(c, q.kind === 'floor' ? 4 : 2, q.kind === 'floor' ? 1.8 : 1); if (q.kind === 'floor') F.reveil(c.x, c.z, 1.7); }
    F.debris(k, c, fall ? 2 : wall ? 9 : 5, fall ? 2.5 : 4.5, wall ? 0.13 : 0.18); if (!fall || Math.random() < 0.4) F.splashDust(c, 0.75, fall ? 2 : 4, wall ? [0.46, 0.41, 0.36] : undefined);
    if (wall && !q.leger || q.kind === 'dalle') this.pending.push({ t: fall ? 0.5 + q.ly * 0.08 : 0.4, f: () => { const x = c.x + rand(-0.6, 0.6), z = c.z + rand(-0.6, 0.6); G.terrain.rubble(x, z, 1.5, 0.13); this.heap(x, z, rand(0.6, 1), true); } });
  },
  /**
   * Descente de charges. Un mur porte s'il repose sur des assises encore debout, ou s'il est tenu par un voisin proche (linteau).
   * Un plancher tient s'il s'appuie sur des murs d'au moins deux côtés ; sur un seul, il ne reste que la travée scellée.
   * Un toit exige deux murs opposés ou trois côtés. Renvoie le nombre de pièces tombées.
   */
  support(B, silent) {
    const P = B.pieces.filter(q => q.alive), masse = q => q.kind === 'wall' || q.kind === 'tole' || q.kind === 'chem' || q.post, plat = q => q.kind === 'floor' || q.kind === 'dalle'; for (const q of P) q.d = 1e9;
    const W = P.filter(masse).sort((a, b) => a.ly - b.ly), pose = q => { if (q.kind === 'chem') return q.nb.some(n => n.alive && n.kind === 'chem' && n.ly < q.ly - 0.2 && n.d < 9); let c = 0; for (const u of q.D || []) if (u.alive && u.d < 9) c += Math.min(u.e[1], q.e[1]) - Math.max(u.e[0], q.e[0]); return c > (q.e[1] - q.e[0]) * 0.4; };
    for (let k = 0, ch = true; ch && k < 40; k++) { ch = false; for (const q of W) { if (q.d === 0) continue; if (q.ground || pose(q)) { q.d = 0; ch = true; continue; } if (q.kind === 'chem') continue; for (const n of [q.lf, q.rt]) if (n?.alive && n.d + 1 < q.d && n.d < 1) { q.d = n.d + 1; ch = true; } } }
    const nappe = (L, lien, test) => { const vu = new Set(); for (const a of L) { if (vu.has(a)) continue; const C = [a]; vu.add(a); for (let i = 0; i < C.length; i++) for (const n of C[i].nb) if (n.alive && !vu.has(n) && lien(C[i], n)) { vu.add(n); C.push(n); } const S = new Set(), F = []; for (const q of C) { let t = false; for (const n of q.nb) if (n.alive && masse(n) && n.d < 9 && n.side !== undefined && n.ly < q.ly + (plat(q) ? 0.1 : 0.3)) { S.add(n.side); t = true; } if (t) { q.d = 0; F.push(q); } } const max = test(S); if (max < 0) { for (const q of F) q.d = 1e9; continue; } for (let i = 0; i < F.length; i++) for (const n of F[i].nb) if (n.alive && lien(F[i], n) && n.d > F[i].d + 1 && F[i].d < max) { n.d = F[i].d + 1; F.push(n); } } };
    nappe(P.filter(plat), (a, b) => plat(b) && Math.abs(a.ly - b.ly) < 0.1 && (Math.abs(a.lx - b.lx) < 0.5 || Math.abs(a.lz - b.lz) < 0.5), S => (S.size > 1 ? 3 : 0));
    nappe(P.filter(q => q.kind === 'roof'), (a, b) => b.kind === 'roof', S => (S.has(0) && S.has(1) || S.has(2) && S.has(3) || S.size > 2 ? 4 : -1));
    for (let k = 0; k < 12; k++) for (const q of P) if (q.kind === 'step' && !q.post && q.d > 9 && (q.ground || q.nb.some(n => n.alive && n.d < 9 && (n.kind === 'step' ? true : plat(n) && n.ly < q.ly)))) q.d = 1;
    let n = 0; for (const q of P) if (q.d > 9) { n++; if (silent) { q.alive = false; this.delBox(q.box); } else if (!q.chute) { q.chute = true; this.pending.push({ t: 0.08 + rand(0.35) + q.ly * 0.05, f: () => { q.chute = false; if (!q.alive) return; this.breakPiece(B, q, null, true); this.ecrase(B, q); } }); } }
    if (n > 5 && !silent) { const p = V(B.cx, B.base + 1, B.cz); G.fx.splashDust(p, 3.5, 20); G.audio.collapse(p, n); G.shake?.(p, 0.4 + n * 0.01, 40); } return n;
  },
  /** Ce qui tombe enfonce le plancher du dessous, d'où des effondrements en chaîne. */
  ecrase(B, q) { if (q.ly < 2.5 || q.kind === 'step') return; let t = null; for (const o of B.pieces) if (o.alive && (o.kind === 'floor' || o.kind === 'dalle') && o.ly < q.ly - 1 && Math.abs(o.lx - q.lx) < o.hx + 0.3 && Math.abs(o.lz - q.lz) < o.hz + 0.3 && (!t || o.ly > t.ly)) t = o; if (t && t.box.hp !== Infinity) this.pending.push({ t: 0.35, f: () => { if (t.alive) this.hurtPiece(B, t, q.kind === 'dalle' ? 170 : q.kind === 'wall' ? 60 : 25); } }); },
};
const _c = new THREE.Color(), _q = new THREE.Quaternion(), COUCHE = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2); void sat;
/** Pan de mur brisé pour les chutes (effets). */
export const slabGeo = () => {
  const r = rng(21), n = 13, P = Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), m = 0.5 / Math.max(Math.abs(c), Math.abs(q)), k = m * (0.66 + r() * 0.36); return [c * k, q * k]; }), g = prism(P, -0.5, 0.5), p = g.attributes.position, N = g.attributes.normal, u = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = z > 0 ? 0.8 + 0.16 * Math.sin(x * 9 + y * 5) : 1; p.setXYZ(i, x * k, y * k, z * (0.86 + 0.14 * Math.sin(x * 7 - y * 11))); Math.abs(N.getZ(i)) > 0.5 ? u.setXY(i, x * 0.55, y * 0.45) : u.setXY(i, z * 0.16, (Math.abs(N.getX(i)) > 0.7 ? y : x) * 0.5); } g.computeVertexNormals(); return g;
};
/** Planche cassée aux deux bouts et plaque de couverture ébréchée, pour les débris qui restent au sol. */
export const boisGeo = () => prism([[-0.5, -0.5], [0.47, -0.5], [0.5, -0.2], [0.42, 0.05], [0.49, 0.3], [0.4, 0.5], [-0.46, 0.5], [-0.41, 0.2], [-0.5, 0.05]], -0.5, 0.5).rotateX(-Math.PI / 2);
export const toitGeo = () => { const g = ragged(23, 0.3), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) * 0.6, p.getZ(i) * 0.6); return g; };
