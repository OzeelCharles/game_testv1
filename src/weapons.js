// Arsenal : statistiques, modèles 3D et combat (balles, roquettes, grenades, explosions).
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { A } from './assets.js';
import { fuse, caster } from './mesh.js';
import { Membres, arrache } from './membres.js';
import { G, V, rand, clamp, lerp, hyp, sat } from './core.js';

// dmg : dégâts torse ; rpm ; mag ; res : réserve ; vel m/s ; spread degrés [visée, hanche] ; rec recul [vertical, horizontal]
export const W = {
  ak74: { name: 'AKM', cls: "Fusil d'assaut", dmg: 30, rpm: 620, mag: 30, res: 180, vel: 880, spread: [0.14, 2.1], rec: [0.62, 0.3], ads: 0.2, zoom: 1.35, reload: 2.5, auto: true, snd: 'rifle', move: 0.96, range: 95 },
  m4: { name: 'M4A1', cls: "Fusil d'assaut", dmg: 25, rpm: 760, mag: 30, res: 180, vel: 900, spread: [0.11, 2.0], rec: [0.5, 0.34], ads: 0.18, zoom: 1.6, reload: 2.2, auto: true, snd: 'rifle2', move: 0.97, range: 50, optic: true },
  fal: { name: 'G3A3', cls: 'Fusil de combat', dmg: 40, rpm: 400, mag: 20, res: 120, vel: 840, spread: [0.09, 2.8], rec: [1.15, 0.45], ads: 0.26, zoom: 1.6, reload: 2.7, auto: true, snd: 'heavy', move: 0.93, range: 130 },
  smg: { name: 'PP-19 Vityaz', cls: 'Pistolet-mitrailleur', dmg: 26, rpm: 820, mag: 30, res: 210, vel: 420, spread: [0.24, 1.3], rec: [0.36, 0.26], ads: 0.14, zoom: 1.25, reload: 2.0, auto: true, snd: 'smg', move: 1.03, range: 26 },
  shotgun: { name: 'Remington 870', cls: 'Fusil à pompe', dmg: 16, pellets: 9, rpm: 78, mag: 7, res: 42, vel: 390, spread: [1.5, 2.4], rec: [2.8, 0.8], ads: 0.2, zoom: 1.2, reload: 0.55, shell: true, snd: 'shotgun', pump: true, move: 0.98, range: 22 },
  rpk: { name: 'RPK', cls: 'Fusil-mitrailleur', dmg: 30, rpm: 600, mag: 60, res: 240, vel: 960, spread: [0.16, 3.0], rec: [0.42, 0.28], ads: 0.28, zoom: 1.4, reload: 3.5, auto: true, snd: 'rifle', move: 0.9, range: 110 },
  pkm: { name: 'PKM', cls: 'Mitrailleuse', dmg: 34, rpm: 600, mag: 100, res: 300, vel: 825, spread: [0.34, 4.2], rec: [0.78, 0.58], ads: 0.42, zoom: 1.3, reload: 5.4, auto: true, snd: 'heavy', move: 0.82, range: 130 },
  svd: { name: 'SVD Dragunov', cls: 'Fusil de précision', dmg: 60, rpm: 210, mag: 10, res: 60, vel: 830, spread: [0.03, 4], rec: [1.9, 0.5], ads: 0.3, zoom: 4.2, reload: 2.9, snd: 'sniper', scope: true, move: 0.92, range: 300 },
  mosin: { name: 'Mosin PU', cls: 'Fusil à verrou', dmg: 105, rpm: 46, mag: 5, res: 40, vel: 865, spread: [0.015, 4.5], rec: [3.2, 0.5], ads: 0.32, zoom: 4.8, reload: 3.2, snd: 'sniper', scope: true, bolt: true, move: 0.94, range: 400 },
  p38: { name: 'P38', cls: 'Pistolet', dmg: 34, rpm: 330, mag: 8, res: 48, vel: 365, spread: [0.3, 1.4], rec: [1.3, 0.4], ads: 0.12, zoom: 1.15, reload: 1.6, snd: 'pistol', side: true, move: 1.05, range: 32 },
  glock: { name: 'Glock 17', cls: 'Pistolet', dmg: 25, rpm: 430, mag: 17, res: 68, vel: 375, spread: [0.32, 1.25], rec: [0.9, 0.35], ads: 0.12, zoom: 1.15, reload: 1.5, snd: 'pistol', side: true, move: 1.05, range: 32 },
  rpg: { name: 'RPG-7', cls: 'Lance-roquettes', dmg: 430, rpm: 30, mag: 1, res: 3, vel: 92, spread: [0.25, 2.2], rec: [3.5, 1], ads: 0.42, zoom: 1.5, reload: 3.9, snd: 'rocket', rocket: true, move: 0.85, range: 150 },
};
/** Munitions : calibre, puis ce qu'elle fait vraiment en jeu (les chiffres sont calculés à partir de W, voir ammoInfo). */
export const AMMO = {
  ak74: ['7,62 × 39 mm', 'Balle intermédiaire lourde : frappe fort à moyenne distance, recul marqué.'], m4: ['5,56 × 45 mm', "Balle légère et très rapide : trajectoire tendue, mais elle perd vite de sa force au-delà de 40 m."], fal: ['7,62 × 51 mm', 'Balle de combat puissante : trois touches suffisent, et elle porte loin.'],
  smg: ['9 × 19 mm Parabellum', 'Balle de pistolet, lente : redoutable dans une tranchée, faible au-delà de 20 m.'], shotgun: ['Calibre 12, chevrotine', 'Neuf plombs par cartouche qui s’écartent : mortel à bout portant, presque inutile après 20 m. Ne traverse pas le bois. Se recharge cartouche par cartouche.'],
  rpk: ['7,62 × 39 mm', 'La balle de l’AKM dans un canon long : même force, plus de portée, chargeur de 60.'], pkm: ['7,62 × 54 mm R, en bande', 'Cartouche longue de mitrailleuse : cent coups sans recharger, pour clouer l’ennemi au sol.'],
  svd: ['7,62 × 54 mm R, précision', 'Balle de précision : deux touches au torse, une à la tête. Visez un peu plus haut au-delà de 100 m.'], mosin: ['7,62 × 54 mm R, précision', 'Tir au verrou : une seule balle au torse suffit à bonne portée.'],
  p38: ['9 × 19 mm Parabellum', 'Balle de pistolet : trois touches de près. Huit coups seulement.'], glock: ['9 × 19 mm Parabellum', 'Balle de pistolet : quatre touches de près, mais dix-sept coups et une cadence rapide.'],
  rpg: ['PG-7, charge creuse', 'Roquette antichar : perce le flanc et l’arrière des blindés, bien moins leur face avant. Souffle mortel à 5 m. Elle retombe avec la distance.'],
};
/** Grenades, obus et gadgets. */
export const ENGINS = [['Grenade à fragmentation', 'Explose 3,4 s après le lancer. Éclats jusqu’à 7 m ; un mur ou un bord de tranchée protège.'], ['Grenade fumigène', 'Un rideau opaque en moins de 2 s : les tireurs et les bots ne voient plus à travers.'], ['Mine antichar', 'Ne saute que sous un blindé ennemi : gros dégâts et chenille brisée. Un homme à pied ne la déclenche pas.'], ['Drone FPV', 'Charge creuse pilotée : blindé touché durement, souffle à 5,6 m. Peut être abattu en vol.'], ['Obus de mortier 82 mm', 'Tir courbe par-dessus les couverts, souffle à 7 m. Un toit l’arrête, et il faut le ciel libre au-dessus du tube.'], ['Canon de char 125 mm', 'Obus explosif : souffle large, abat les murs et perce les blindés.'], ['Canon de 30 mm', 'Petits obus explosifs en rafale : bon contre l’infanterie, les murs et les blindés légers.'], ['Caisse de munitions', 'Posée au sol, elle rend cartouches, grenades, matériaux et un peu de santé à moins de 3 m.']];
/** Fiche chiffrée : touches pour tuer au torse, portée à pleine puissance, chargeur et réserve. */
export function ammoInfo(id) {
  const w = W[id], [cal, txt] = AMMO[id], n = d => Math.ceil(100 / d); if (w.rocket) return { cal, txt, L: [['Coups', `${w.mag} + ${w.res} en réserve`], ['Recharge', `${w.reload} s`]] };
  const d = w.dmg * (w.pellets || 1), full = Math.round(w.range * 0.76); return { cal, txt, L: [['Pour tuer (torse)', w.pellets ? '1 cartouche de près' : `${n(d)} balle${n(d) > 1 ? 's' : ''} de près, ${n(d * 0.42)} de très loin`], ['Pleine force', `jusqu'à ${full} m`], ['Chargeur', `${w.mag} + ${w.res} en réserve`], ['Vitesse', `${w.vel} m/s`], ['Traverse', w.dmg > 24 && !w.pellets ? 'planches et barbelés (40 % de force en moins)' : 'rien'], ['Blindés', w.dmg > 30 && !w.pellets ? 'presque sans effet' : 'sans effet']] };
}
export const CLASSES = {
  assaut: { name: 'Assaut', prim: ['ak74', 'm4', 'fal'], g1: 'smoke', g2: 'med', desc: 'Fer de lance. Fumigènes et soins rapides.' },
  soutien: { name: 'Soutien', prim: ['rpk', 'pkm', 'shotgun'], g1: 'ammo', g2: 'med', g3: 'mortar', desc: 'Puissance de feu. Fortifie deux fois plus vite, ravitaille, porte un mortier.' },
  genie: { name: 'Génie', prim: ['smg', 'shotgun', 'ak74'], g1: 'rpg', g2: 'mine', desc: 'Antichar. RPG-7, mines et réparation des blindés.' },
  eclaireur: { name: 'Éclaireur', prim: ['svd', 'mosin', 'm4'], g1: 'drone', g2: 'smoke', desc: 'Tir de précision et drone FPV explosif.' },
};
export const GADGET = { smoke: { name: 'Fumigène', n: 3 }, mortar: { name: 'Mortier', n: 1 }, med: { name: 'Trousse de soin', n: 3 }, ammo: { name: 'Munitions', n: 3 }, rpg: { name: 'RPG-7', n: 1 }, mine: { name: 'Mine antichar', n: 2 }, drone: { name: 'Drone FPV', n: 2 } };

// ---------- Modèles : silhouettes extrudées, x vers l'avant, y vers le haut ----------
const ext = (pts, w, b = 0.0035) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, w - b * 2), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 6 }); g.translate(0, 0, -(w - b * 2) / 2); return g.toNonIndexed ? (g.index ? g.toNonIndexed() : g) : g; };
const tube = (r, x0, x1, y, z = 0, n = 14, r2 = r) => { const g = new THREE.CylinderGeometry(r2, r, x1 - x0, n); g.rotateZ(-Math.PI / 2); g.translate((x0 + x1) / 2, y, z); return g.toNonIndexed(); };
const blk = (x0, x1, y0, y1, w, z = 0) => { const g = ext([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], w, Math.min(0.0025, w * 0.2)); g.translate(0, 0, z); return g; };
const curveMag = (x, y, len, w, dep, bend) => { const a = [], b = []; for (let i = 0; i <= 8; i++) { const t = i / 8, yy = y - len * t, off = bend * t * t; a.push([x + w / 2 + off, yy + off * 0.25]); b.push([x - w / 2 + off, yy - off * 0.12]); } return ext([...a, ...b.reverse()], dep, 0.003); };
const rail = (x0, x1, y) => { const o = [blk(x0, x1, y, y + 0.006, 0.02)]; for (let x = x0 + 0.005; x < x1; x += 0.01) o.push(blk(x, x + 0.005, y + 0.006, y + 0.0095, 0.021)); return o; };

function parts(id) {
  const M = [], P = [], K = [], G2 = []; // métal, plastique/poignée, chargeur, bois
  let muzzle = [0.6, 0.03], sight = 0.08, grip2 = [0.28, 0.0], ej = [0.06, 0.03], mag = [0.1, -0.05];
  const gripS = [[-0.028, -0.012], [0.02, -0.012], [0.012, -0.05], [0.0, -0.105], [-0.045, -0.105], [-0.036, -0.06]];
  const guard = x => [ext([[x, -0.012], [x + 0.055, -0.012], [x + 0.055, -0.042], [x + 0.045, -0.05], [x + 0.008, -0.05], [x + 0.005, -0.046], [x + 0.043, -0.046], [x + 0.051, -0.04], [x + 0.051, -0.014], [x, -0.014]], 0.01, 0.001), ext([[x + 0.022, -0.014], [x + 0.028, -0.014], [x + 0.031, -0.032], [x + 0.027, -0.034]], 0.007, 0.001)];
  if (id === 'smg') {
    M.push(ext([[-0.06, -0.012], [0.17, -0.012], [0.17, 0.03], [-0.06, 0.028]], 0.034), tube(0.0165, -0.055, 0.16, 0.039, 0, 20), ...guard(0.018), ...rail(-0.03, 0.15, 0.055), tube(0.0085, 0.33, 0.41, 0.024), tube(0.0125, 0.4, 0.45, 0.024), blk(0.33, 0.35, 0.014, 0.06, 0.018), blk(0.337, 0.343, 0.06, 0.088, 0.004), blk(0.03, 0.1, 0.034, 0.041, 0.006, 0.018), blk(-0.02, -0.005, 0.064, 0.0785, 0.018)); for (const y of [0.026, -0.05]) M.push(tube(0.005, -0.255, -0.055, y * 0.4 + 0.008, 0, 8)); M.push(ext([[-0.268, 0.03], [-0.255, 0.03], [-0.255, -0.075], [-0.268, -0.075]], 0.03, 0.004));
    P.push(ext([[0.17, 0.002], [0.33, 0.006], [0.33, 0.05], [0.17, 0.05]], 0.042, 0.009), ext(gripS, 0.03, 0.006)); K.push(curveMag(0.11, -0.01, 0.195, 0.036, 0.022, 0.02)); muzzle = [0.45, 0.024]; sight = 0.0865; grip2 = [0.25, 0.004]; mag = [0.11, -0.1];
  } else if (id === 'pkm') {
    M.push(ext([[-0.08, -0.018], [0.24, -0.018], [0.24, 0.04], [-0.08, 0.034]], 0.05, 0.005), ext([[-0.06, 0.038], [0.18, 0.042], [0.18, 0.066], [0.15, 0.072], [-0.05, 0.062]], 0.056, 0.007), ...guard(0.012), tube(0.0125, 0.24, 0.72, 0.03), tube(0.01, 0.24, 0.52, 0.0), tube(0.017, 0.71, 0.78, 0.03, 0, 14, 0.013), blk(0.66, 0.68, 0.03, 0.062, 0.012), blk(0.667, 0.673, 0.062, 0.1, 0.004), blk(0.12, 0.16, 0.07, 0.093, 0.016), tube(0.008, 0.31, 0.41, 0.098, 0, 10), blk(0.3, 0.31, 0.04, 0.1, 0.012), blk(0.41, 0.42, 0.04, 0.1, 0.012)); for (const z of [-1, 1]) M.push(tube(0.0055, 0.3, 0.52, -0.025, z * 0.02, 7)); for (let i = 0; i < 6; i++) M.push(blk(0.27 + i * 0.03, 0.283 + i * 0.03, 0.042, 0.045, 0.02));
    G2.push(ext([[-0.08, 0.034], [-0.08, -0.012], [-0.17, -0.03], [-0.33, -0.08], [-0.345, -0.075], [-0.345, 0.028], [-0.33, 0.036]], 0.036, 0.008)); P.push(ext(gripS, 0.032, 0.006)); K.push(blk(0.02, 0.19, -0.155, -0.022, 0.075, -0.018)); for (let i = 0; i < 7; i++) K.push(tube(0.0052, 0.04, 0.115, 0.018 + Math.sin(i * 0.6) * 0.012, -0.036 - i * 0.0115, 7)); muzzle = [0.78, 0.03]; sight = 0.0985; grip2 = [0.3, -0.02]; mag = [0.1, -0.09];
  } else if (id === 'glock') {
    M.push(ext([[-0.045, 0.002], [0.14, 0.002], [0.142, 0.006], [0.142, 0.03], [-0.045, 0.031]], 0.025, 0.003), blk(-0.037, -0.03, 0.03, 0.036, 0.016), blk(0.128, 0.132, 0.03, 0.036, 0.004), tube(0.0065, 0.135, 0.146, 0.018)); for (let i = 0; i < 6; i++) M.push(blk(-0.036 + i * 0.006, -0.033 + i * 0.006, 0.006, 0.027, 0.0262)); P.push(ext([[-0.046, 0.002], [0.135, 0.002], [0.135, -0.014], [0.055, -0.016], [0.022, -0.02], [0.008, -0.105], [-0.042, -0.105], [-0.036, -0.06], [-0.034, -0.02], [-0.05, -0.008]], 0.026, 0.005), ...guard(0.02)); K.push(blk(-0.044, 0.01, -0.113, -0.105, 0.025)); muzzle = [0.146, 0.018]; sight = 0.0365; grip2 = [0.0, -0.05]; mag = [-0.018, -0.1];
  }
  return { M, P, K, G2, muzzle, sight, grip2, ej, mag };
}

let mats;
export function gunMats() {
  if (mats) return mats; const T = A.tex;
  const b = (c, r, m, x = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...x }); const uvs = (t, k) => { const q = t.clone(); q.repeat.set(k, k); q.needsUpdate = true; return q; };
  return (mats = { M: b(0x2a2927, 0.72, 0.5, { roughnessMap: uvs(T.green_metal_rust_arm, 5), normalMap: uvs(T.green_metal_rust_nor, 5), normalScale: new THREE.Vector2(0.3, 0.3) }), P: b(0x1d1e1d, 0.74, 0.04, { normalMap: uvs(T.burlapN, 9), normalScale: new THREE.Vector2(0.14, 0.14) }), K: b(0x24221f, 0.58, 0.45, { roughnessMap: uvs(T.green_metal_rust_arm, 5) }), G2: b(0xa0683c, 0.55, 0.0, { map: uvs(T.old_planks_02_diff, 3), normalMap: uvs(T.old_planks_02_nor, 3), normalScale: new THREE.Vector2(0.35, 0.35) }), V: b(0x474b37, 0.72, 0.03, { normalMap: uvs(T.burlapN, 9), normalScale: new THREE.Vector2(0.12, 0.12) }) });
}
// Armes modélisées (glTF CC0, voir README) : pièces B_ (corps) et K_ (chargeur, pompe, roquette) ; far_ : version allégée des soldats et des armes au sol.
const FILES = {
  ak74: { f: 'akm', muzzle: [0.62, 0.02], sight: 0.0655, grip2: [0.34, 0.004], mag: [0.17, -0.09], ej: [0.12, 0.04] }, rpk: { f: 'akm', muzzle: [0.78, 0.02], sight: 0.0655, grip2: [0.34, 0.004], mag: [0.17, -0.11], ej: [0.12, 0.04], long: 0.16 },
  m4: { f: 'm4', muzzle: [0.59, 0.05], sight: 0.0975, grip2: [0.28, 0.018], mag: [0.12, -0.07], ej: [0.1, 0.04] }, fal: { f: 'g3', muzzle: [0.68, 0.05], sight: 0.108, grip2: [0.34, 0.01], mag: [0.15, -0.05], ej: [0.1, 0.05] },
  svd: { f: 'svd', muzzle: [0.92, 0.03], sight: 0.097, grip2: [0.34, 0.012], mag: [0.17, -0.05], ej: [0.1, 0.04] }, shotgun: { f: 'shotgun', muzzle: [0.78, 0.05], sight: 0.075, grip2: [0.36, 0.004], mag: [0.12, -0.01], ej: [0.12, 0.04] },
  rpg: { f: 'rpg', muzzle: [0.6, 0.03], sight: 0.105, grip2: [-0.12, -0.03], mag: [0.42, 0.03], ej: [0.06, 0.03] },
};
const boxUV = geo => { const uv = geo.attributes.uv, ps = geo.attributes.position, nn = geo.attributes.normal; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getZ(i) * 1.5, Math.abs(nn.getX(i)) > 0.5 ? ps.getY(i) * 1.5 : ps.getX(i) * 1.5); return geo; };
/** Pièces d'une arme modélisée : [{ k: 'B' | 'K', geo, mat }], -Z vers l'avant. */
function modelParts(id, low) {
  const F = FILES[id], m = gunMats(), o = [];
  A.models[F.f].updateMatrixWorld(true); A.models[F.f].traverse(q => {
    const n = q.name.split('_'), l = n[0] === 'far'; if (!q.isMesh || l !== !!low) return; if (l) n.shift(); const own = n[1] === 'own'; let geo = q.geometry.clone();
    if (F.long) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) if (n[0] === 'K') p.setXY(i, p.getX(i) + Math.max(0, -p.getY(i)) * 0.14, p.getY(i) * 1.28); else p.setX(i, p.getX(i) + F.long * clamp((p.getX(i) - 0.497) / 0.06, 0, 1)); }
    if (!own) geo = toCreasedNormals(geo, 0.6); geo.rotateY(Math.PI / 2); if (!own) boxUV(geo); if (own) { q.material.envMapIntensity = 0.9; if (F.f === 'akm') q.material.color.set(0xffdcb4); for (const t of [q.material.map, q.material.normalMap, q.material.roughnessMap]) if (t) t.anisotropy = 8; } o.push({ k: n[0], geo, mat: own ? q.material : m[n[1]] });
  });
  if (F.long) for (const z of [-1, 1]) { const g = boxUV(new THREE.CylinderGeometry(0.0045, 0.0055, 0.2, 7).rotateX(Math.PI / 2 - 0.06).translate(z * 0.013, 0.0, -0.6)); o.push({ k: 'B', geo: g, mat: m.M }); } // bipied replié
  return o;
}

const cache = {};
/** Construit une arme : groupe orienté -Z vers l'avant, origine à la poignée. */
export function buildGun(id) {
  if (!cache[id]) {
    const m = gunMats(), g = new THREE.Group(), info = {};
    if (id === 'mosin' || id === 'p38') {
      const src = A.models[id === 'mosin' ? 'bolt_action_rifle_7_62' : 'service_pistol'].clone(true), keep = new THREE.Group(), inner = new THREE.Group();
      for (const o of [...src.children]) { if (/wrap|bullet|_b$|empty/.test(o.name) && !/bolt_b/.test(o.name)) continue; if (/magazine_loaded/.test(o.name)) o.position.set(-0.02, 0.0, 0); inner.add(o); }
      keep.add(inner); if (id === 'mosin') { inner.position.set(0.31, 0.0, 0); Object.assign(info, { muzzle: [0.91, 0.048], sight: 0.072, grip2: [0.34, -0.02], mag: [0.11, -0.05], ej: [0.08, 0.06] }); } else { inner.position.set(0.02, -0.04, 0); Object.assign(info, { muzzle: [0.2, 0.026], sight: 0.0435, grip2: [0, -0.05], mag: [-0.01, -0.08], ej: [0.03, 0.03] }); } keep.rotation.y = Math.PI / 2; g.add(keep);
    } else if (FILES[id]) {
      const { muzzle, sight, grip2, mag, ej } = FILES[id]; Object.assign(info, { muzzle, sight, grip2, mag, ej }); const K = new THREE.Group(); K.name = 'K'; g.add(K); for (const p of modelParts(id)) (p.k === 'K' ? K : g).add(new THREE.Mesh(p.geo, p.mat));
    } else {
      const p = parts(id); Object.assign(info, { muzzle: p.muzzle, sight: p.sight, grip2: p.grip2, mag: p.mag, ej: p.ej });
      for (const k of ['M', 'P', 'K', 'G2']) { if (!p[k].length) continue; let geo = mergeGeometries(p[k].map(q => { const h = q.index ? q.toNonIndexed() : q; for (const n of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(n)) h.deleteAttribute(n); return h; })); geo = toCreasedNormals(geo, 0.75); boxUV(geo.rotateY(Math.PI / 2)); const o = new THREE.Mesh(geo, m[k]); o.name = k; g.add(o); }
    }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.userData = info; cache[id] = g;
  }
  const c = cache[id].clone(true); c.userData = cache[id].userData; return c;
}

// Arme portée par un soldat ou posée : même aspect, mais un seul maillage. aK par sommet : rugosité, métal, relief, matière.
const far = {}, KIND = { M: [0.58, 0.62, 0.3, 0, 5], P: [0.74, 0.04, 0.14, 1, 9], K: [0.58, 0.45, 0, 2, 5], G2: [0.55, 0, 0.35, 3, 3], V: [0.72, 0.03, 0.12, 1, 9] };
let farMat;
function gunFarMat() {
  if (farMat) return farMat; const T = A.tex, m = (farMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: T.old_planks_02_diff, normalMap: T.green_metal_rust_nor, roughnessMap: T.green_metal_rust_arm }));
  m.onBeforeCompile = s => {
    s.uniforms.tBu = { value: T.burlapN }; s.uniforms.tWo = { value: T.old_planks_02_nor }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aK; varying vec4 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=aK;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vK; uniform sampler2D tBu,tWo; float kd(float k){return step(abs(vK.w-k),.4);}')
      .replace('#include <map_fragment>', 'diffuseColor.rgb*=mix(vec3(1.),texture2D(map,vMapUv).rgb,kd(3.));').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vK.x*mix(1.,texture2D(roughnessMap,vRoughnessMapUv).g,kd(0.)+kd(2.));').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vK.y;')
      .replace('#include <normal_fragment_maps>', 'vec3 mapN=(texture2D(normalMap,vNormalMapUv).xyz*(1.-kd(1.)-kd(3.))+texture2D(tBu,vNormalMapUv).xyz*kd(1.)+texture2D(tWo,vNormalMapUv).xyz*kd(3.))*2.-1.; mapN.xy*=vK.z; normal=normalize(tbn*mapN);');
  }; m.customProgramCacheKey = () => 'arme'; return m;
}
/** Arme vue de loin : pièces [géométrie, matière] et repères de tenue. */
export function gunFar(id) {
  if (id === 'shovel') far[id] ||= { parts: spade().map(({ geo, mat }) => [geo, mat]), info: { muzzle: [0.5, 0], grip2: [0, 0], sight: 0 } };
  if (!far[id]) {
    const src = buildGun(id), m = gunMats(), P = fuse(FILES[id] ? new THREE.Group().add(...modelParts(id, true).map(p => new THREE.Mesh(p.geo, p.mat))) : src), own = P.filter(p => !Object.values(m).includes(p.mat)); let parts;
    if (own.length) parts = P.map(({ geo, mat }) => [geo, mat]);
    else {
      const G2 = P.map(({ geo, mat }) => { const k = Object.keys(KIND).find(q => m[q] === mat), K = KIND[k], n = geo.attributes.position.count, a = new Float32Array(n * 4), c = new Float32Array(n * 3), u = geo.attributes.uv; for (let i = 0; i < n; i++) { a.set(K.slice(0, 4), i * 4); mat.color.toArray(c, i * 3); u.setXY(i, u.getX(i) * K[4], u.getY(i) * K[4]); } geo.setAttribute('aK', new THREE.BufferAttribute(a, 4)); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; });
      parts = [[mergeGeometries(G2), gunFarMat()]];
    } far[id] = { parts, info: src.userData };
  }
  return far[id];
}
export function buildGunFar(id) {
  const { parts, info } = gunFar(id), L = parts.map(([g, m]) => caster(new THREE.Mesh(g, m))), o = L.length > 1 ? new THREE.Group().add(...L) : L[0]; o.userData = info; o.meshes = L; return o;
}

// ---------- Outils ----------
/** Marteau (dressé) ou pelle (fer vers -Z, motte de terre nommée « clod »). */
export function makeTool(kind) {
  const m = gunMats(), g = new THREE.Group(), add = (geo, mat, x = 0, y = 0, z = 0, rx = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
  if (kind === 'hammer') { add(new THREE.CylinderGeometry(0.011, 0.014, 0.34, 10), m.G2, 0, 0.07, 0); add(new THREE.CylinderGeometry(0.019, 0.019, 0.1, 14), m.M, 0, 0.24, -0.015, Math.PI / 2); add(new THREE.CylinderGeometry(0.004, 0.017, 0.06, 4), m.M, 0, 0.24, 0.06, Math.PI / 2); return g; }
  const [{ geo, mat }] = spade(); add(geo, mat); const c = new THREE.IcosahedronGeometry(0.075, 1), p = c.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.25 * Math.sin(x * 90 + z * 60) * Math.cos(y * 80); p.setXYZ(i, x * k, y * k * 0.6, z * k * 1.25); } c.computeVertexNormals(); clodM ||= new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1, normalMap: A.tex.burlapN }); const o = add(c, clodM, 0, 0.035, -0.43); o.name = 'clod'; return g;
}
let sp, clodM;
const spade = () => (sp ||= fuse(A.models.rusted_spade_01).map(p => { p.geo.rotateX(Math.PI / 2); return p; }));

// ---------- Combat ----------
const VOL = { smg: 0.8, pistol: 0.75, rifle: 1.05, rifle2: 1.05, heavy: 1.2, sniper: 1.4, shotgun: 1.25, rocket: 1.2 };
const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _E = new THREE.Euler(), _1 = V(1, 1, 1);
export class Combat {
  constructor(R) { this.R = R; G.bullets = []; this.rockets = []; this.nades = []; this.shells = []; this.delayed = []; this.rm = new THREE.MeshStandardMaterial({ color: 0x3d4430, roughness: 0.6, metalness: 0.4 });
    this.nadeG = mergeGeometries([new THREE.SphereGeometry(0.035, 10, 8).scale(1, 1.25, 1), new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8).translate(0, 0.05, 0)]); this.rocketG = mergeGeometries([new THREE.CylinderGeometry(0.012, 0.043, 0.13, 14).rotateX(-Math.PI / 2).translate(0, 0, -0.25), new THREE.CylinderGeometry(0.043, 0.02, 0.12, 14).rotateX(-Math.PI / 2).translate(0, 0, -0.12), new THREE.CylinderGeometry(0.014, 0.014, 0.4, 8).rotateX(Math.PI / 2).translate(0, 0, 0.14)]); this.mineG = new THREE.CylinderGeometry(0.17, 0.18, 0.09, 20);
    this.brass = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0045, 0.005, 0.034, 7), new THREE.MeshStandardMaterial({ color: 0xc9963c, metalness: 0.95, roughness: 0.32 }), 90); this.brass.frustumCulled = false; this.brOn = 0; this.br = []; const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 90; i++) { this.br.push({ t: 0, p: V(), v: V(), r: 0 }); this.brass.setMatrixAt(i, z); } this.bi = 0; R.scene.add(this.brass); }

  /** Retire tout projectile, mine et tir en attente (nouvelle partie). */
  clear() { G.bullets.length = this.delayed.length = 0; for (const L of [this.rockets, this.nades, G.world.mines]) { for (const o of L) this.R.scene.remove(o.m); L.length = 0; } for (const c of this.br) c.t = Math.min(c.t, 0.001); }

  /** Tir d'une arme d'infanterie. */
  fire(s, id, o, d, spread, mz, own) {
    const w = W[id]; if (w.rocket) { this.rocket(s, o, d, spread); G.fx.muzzle(mz, d, 3); G.fx.splashDust(V(mz.x - d.x * 1.6, mz.y - d.y, mz.z - d.z * 1.6), 0.9, 8); G.audio.gun('rocket', mz, 1.2, own); return; }
    for (let i = 0; i < (w.pellets || 1); i++) { const q = this.cone(d, spread); this.bullet({ s, team: s.team, o, d: q, vel: w.vel, dmg: w.dmg, range: w.range, w: id, tracer: w.pellets ? (i % 3 ? 0 : 3) : (s.shots = (s.shots | 0) + 1) % 3 === 0 || w.scope ? 7 : 0, mz, own }); }
    G.fx.muzzle(mz, d, id === 'shotgun' ? 1.7 : w.side ? 0.7 : w.scope || id === 'pkm' ? 1.35 : 1); G.audio.gun(w.snd, mz, VOL[w.snd] || 1, own, id === 'glock' ? 1.12 : id === 'm4' ? 1.05 : 1);
    if (this.R.camera.position.distanceToSquared(mz) < 144 && !w.pump && !w.bolt) this.eject(s, own);
  }
  eject(s, own) { const c = this.br[this.bi], cam = this.R.camera; if (own && G.player && !G.player.third) { const r = V(1, 0, 0).applyQuaternion(cam.quaternion), f = V(0, 0, -1).applyQuaternion(cam.quaternion); c.p.copy(cam.position).addScaledVector(r, 0.1).addScaledVector(f, 0.32); c.p.y -= 0.07; c.v.copy(r).multiplyScalar(rand(1.8, 2.8)); c.v.y += rand(1.2, 2); } else { if (!s.J) return; c.p.copy(s.J.haR); c.p.y += 0.06; c.v.set(rand(-1.5, 1.5), rand(1.5, 2.6), rand(-1.5, 1.5)); } c.t = 3; this.brOn = 3.1; this.bi = (this.bi + 1) % 90; }
  cone(d, deg) { if (!deg) return d.clone(); const a = rand(6.283), r = Math.tan(deg * Math.PI / 180) * Math.sqrt(Math.random()), u = Math.abs(d.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0), x = V().crossVectors(d, u).normalize(), y = V().crossVectors(x, d); return d.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r).normalize(); }
  bullet(b) { b.p = b.o.clone(); b.v = b.d.clone().multiplyScalar(b.vel); b.age = 0; b.dist = 0; b.heard = false; G.bullets.push(b); return b; }

  updateBullets(dt) {
    const B = G.bullets, L = G.ears; let w = 0;
    for (let i = 0; i < B.length; i++) {
      const b = B[i]; b.age += dt; b.v.y -= 9.81 * dt; b.v.multiplyScalar(1 - 0.16 * dt); const sp = b.v.length(); b.d.copy(b.v).divideScalar(sp); let st = sp * dt; b.dist += st;
      if (b.dist > 520 || Math.abs(b.p.x) > 200 || Math.abs(b.p.z) > 240) continue;
      const h = G.world.raycast(b.p, b.d, st); let mt = h ? h.t : st, hs = null, hv = null;
      for (const s of G.soldiers) { if (!s.alive || s === b.s || s.vehicle && (!s.vehicle.D.open || s.vehicle.board)) continue; if (s.team === b.team) continue; const q = s.hitTest(b.p, b.d, mt); if (q) { mt = q.t; hs = q; hs.s = s; hv = null; } else if (!s.bot && !b.near) { const c = V().subVectors(s.eye, b.p), t = clamp(c.dot(b.d), 0, mt), dd = b.p.distanceToSquared(s.eye) - t * t; void dd; if (V().copy(b.p).addScaledVector(b.d, t).distanceToSquared(s.eye) < 6) { b.near = true; s.suppress?.(b.boom ? 0.5 : 0.17); } } else if (s.bot && !b.near) { const t = clamp(V().subVectors(s.eye, b.p).dot(b.d), 0, mt); if (V().copy(b.p).addScaledVector(b.d, t).distanceToSquared(s.eye) < 3) s.bot.supp = Math.min(1, s.bot.supp + 0.13); } }
      for (const v of G.vehicles) { if (!v.alive || v === b.veh) continue; const q = v.hitTest(b.p, b.d, mt); if (q) { mt = q.t; hv = q; hv.v = v; hs = null; } }
      for (const D of G.drones) if (D.team !== b.team && D.alive) { const c = V().subVectors(D.p, b.p), t = clamp(c.dot(b.d), 0, mt); if (V().copy(b.p).addScaledVector(b.d, t).distanceToSquared(D.p) < 0.13) { D.shot(b.s); mt = t; hs = hv = null; b.dead = true; break; } }
      if (L && !b.heard && b.s !== G.player?.s && !b.own) { const t = clamp(V().subVectors(L.p, b.p).dot(b.d), 0, mt), q = V().copy(b.p).addScaledVector(b.d, t); if (q.distanceToSquared(L.p) < 25) { b.heard = true; G.audio.at(b.vel > 500 ? 'crack' : 'whiz', q, 0.85, { delay: false, range: 40 }); if (Math.random() < 0.4) G.audio.at('whiz', q, 0.6, { delay: false, range: 40 }); } }
      if (b.dead) continue; const p = V().copy(b.p).addScaledVector(b.d, mt);
      if (b.boom && (hs || hv || (h && mt === h.t))) { if (hv) hv.v.damage(b.dmg * hv.mul, b.s, p, b.w, hv); this.explode(p, { ...b.boom, s: b.s, w: b.w, skipV: hv?.v }); continue; }
      if (hs) { const f = b.range ? clamp(1.12 - Math.max(0, b.dist - b.range * 0.5) / (b.range * 2.2), 0.42, 1) : 1; hs.s.damage(b.dmg * hs.mul * f, b.s, b.w, b.d, hs.part === 'head'); G.fx.blood(p, b.d); G.audio.at('flesh', p, 0.6); continue; }
      if (hv) { G.fx.impact(p, hv.n, 'metal'); G.audio.at(Math.random() < 0.4 ? 'rico' : 'metal', p, 0.7); if (hv.v.D.balle) hv.v.damage(b.dmg * hv.v.D.balle, b.s, p, b.w); else if (b.dmg > 30) hv.v.damage(b.dmg * 0.012, b.s, p, b.w, hv); continue; }
      if (h && mt === h.t) { G.fx.impact(h.p, h.n, h.mat, h.box); G.audio.at(h.mat === 'metal' ? (Math.random() < 0.5 ? 'rico' : 'metal') : h.mat === 'wood' ? 'wood' : 'dirt', h.p, 0.5); if (h.box) { G.world.damageBox(h.box, b.dmg * (h.mat === 'wood' ? 0.42 : h.mat === 'bag' ? 0.16 : 0.26), h.p); if ((h.mat === 'wood' || h.box.wire) && !b.pen && b.dmg > 24) { b.pen = true; b.dmg *= 0.6; b.p.copy(h.p).addScaledVector(b.d, 0.4); B[w++] = b; } } else if (Math.random() < 0.06) G.audio.at('rico', h.p, 0.4); continue; }
      b.p.copy(p); B[w++] = b;
    }
    B.length = w;
  }

  rocket(s, o, d, spread, veh) { const m = new THREE.Mesh(this.rocketG, this.rm); this.R.scene.add(m); const q = this.cone(d, spread || 0); this.rockets.push({ s, team: s.team, p: o.clone(), v: q.multiplyScalar(62), m, t: 0, veh, acc: 0 }); }
  throwNade(s, o, v, type) { const m = caster(new THREE.Mesh(this.nadeG, this.rm)); this.R.scene.add(m); this.nades.push({ s, team: s.team, p: o.clone(), v: v.clone(), t: type === 'smoke' ? 1.7 : 3.4, type, m, b: 0 }); }
  placeMine(s, p) { const m = new THREE.Mesh(this.mineG, this.rm), y = G.terrain.height(p.x, p.z); m.position.set(p.x, y + 0.02, p.z); this.R.scene.add(m); G.world.mines.push({ s, team: s.team, p: m.position, m, arm: 1.5 }); }
  after(t, f) { this.delayed.push({ t, f }); }

  /**
   * Explosion complète : souffle, éclats, cratère, destruction.
   * r rayon de dégâts, vis rayon visuel, crater rayon du cratère.
   */
  explode(p, { r, dmg, vis, crater, s = null, w = 'explosion', skipV = null, box = dmg * 1.6, veh = 0.35 }) {
    const g = G.terrain.height(p.x, p.z), hi = p.y - g; G.fx.explosion(p, vis, hi > vis * 0.9 ? 'air' : 'dirt'); G.audio.explosion(p, vis); G.shake?.(p, clamp(vis * 0.2, 0.15, 1.3), 14 + vis * 11); G.player?.sonner(p, r);
    if (crater && hi < crater * 0.8) G.terrain.crater(p.x, p.z, crater, crater * 0.42 * clamp(1 - hi / crater, 0.25, 1));
    G.world.blast(p, r * 0.85, box);
    for (const q of G.soldiers) {
      if (!q.alive || q.vehicle && !q.vehicle.D.open) { if (q.J && q.rag) q.push(p, r); continue; } if (s && q.team === s.team && q !== s) continue; const c = V().copy(q.J.chest), d = c.distanceTo(p); if (d > r) { if (d < r * 2.4) { if (q.bot) q.bot.supp = 1; else q.suppress?.(0.55 * (1 - d / (r * 2.4))); } continue; }
      const from = V(p.x, p.y + 0.45, p.z); let k = 1 - Math.pow(d / r, 1.5) * 0.85; if (!G.world.los(from, c) && !G.world.los(from, q.eye)) k *= d < 1.2 ? 0.6 : 0.14; const dir = V().subVectors(c, p).normalize(); q.arr = !q.vehicle && arrache(k, dmg, d, r); q.damage(dmg * k, s, w, dir.multiplyScalar(6 * k), false, p); if (q.arr && !q.alive) Membres.coupe(q, p, k); q.arr = false;
    }
    for (const v of G.vehicles) { if (!v.alive || v === skipV) continue; const d = v.pos.distanceTo(p); if (d < r + 2.4) v.damage(dmg * veh * clamp(1.4 - d / (r + 2.4), 0, 1), s, p, w); }
    for (const m of [...G.world.mines]) if (m.p.distanceTo(p) < r * 0.6 && m.arm <= 0) this.trip(m);
  }
  trip(m) { const i = G.world.mines.indexOf(m); if (i < 0) return; G.world.mines.splice(i, 1); this.R.scene.remove(m.m); this.after(0.02, () => this.explode(V(m.p.x, m.p.y + 0.2, m.p.z), { r: 5, dmg: 130, vis: 3.2, crater: 1.8, s: m.s, w: 'mine', veh: 0 })); }

  /** Obus d'artillerie avec sifflement d'avertissement. */
  shell(x, z, delay = 0) { this.after(delay, () => { const p = V(x, G.terrain.height(x, z), z); G.audio.at('whistle', p, 1.5, { range: 170, delay: false, wet: 0.3 }); this.after(2, () => this.explode(V(x, G.terrain.height(x, z) + 0.2, z), { r: 9, dmg: 165, vis: 5, crater: 2.9, w: 'artillerie', box: 420, veh: 0.7 })); }); }

  /** Une balle de mitrailleuse fixe ; l'arme chauffe et vide sa bande. */
  mgShot(s, f, o, d, own, spread = 0.35) {
    f.t = 0.075; f.ammo--; f.heat += 0.026; if (f.heat >= 1) f.over = true; const mz = f.gun.localToWorld(V(0, 0.03, -0.8)); f.n = (f.n | 0) + 1; s.shotT = G.time; f.rec = 0.05;
    this.bullet({ s, team: s.team, o, d: this.cone(d, spread), vel: 825, dmg: 36, range: 150, w: 'mg', tracer: f.n % 2 ? 0 : 8, own }); G.fx.muzzle(mz, d, 1.5); G.audio.gun('heavy', mz, 1.15, own);
  }
  /** Coup de mortier : départ, trajectoire courbe, sifflement, impact sur le toit ou le sol. */
  mortar(s, f, x, z, own) {
    if (f.cool > 0 || f.shells <= 0) return 0; f.shells--; f.cool = 2.8; s.shotT = G.time; const d = hyp(x - f.x, z - f.z), T = 2.3 + d * 0.02, e = 0.8 + d * 0.022, a = rand(6.28), k = Math.sqrt(Math.random()) * e, tx = x + Math.cos(a) * k, tz = z + Math.sin(a) * k, dx = (x - f.x) / (d || 1), dz = (z - f.z) / (d || 1), m = V(f.x + dx * 0.4, f.y + 1.25, f.z + dz * 0.4), u = V(dx * 0.42, 0.9, dz * 0.42);
    G.fx.muzzle(m, u, 3); G.fx.splashDust(V(f.x, f.y + 0.2, f.z), 0.8, 6); G.audio.gun('cannon', m, 0.6, own, 1.7); if (own) G.shake?.(m, 0.3, 12); G.fx.add(m.x, m.y, m.z, { vx: u.x * 70, vy: u.y * 70, vz: u.z * 70, s0: 0.05, s1: 0.03, r: 9, g: 5, b: 2, life: 0.5, m: 4, e: 1, st: 0.03, fin: 0, drag: 0 });
    const top = () => G.world.raycast(V(tx, 70, tz), V(0, -1, 0), 90)?.p.y ?? G.terrain.height(tx, tz); this.after(T - 1.5, () => G.audio.at('whistle', V(tx, top(), tz), 1.2, { range: 120, delay: false, rate: 1.35, wet: 0.3 })); this.after(T, () => this.explode(V(tx, top() + 0.15, tz), { r: 7, dmg: 135, vis: 3.3, crater: 1.7, s, w: 'mortier', box: 260, veh: 0.3 })); return T;
  }

  update(dt) {
    for (const f of G.world.mortars) { f.cool -= dt; if (f.user && !f.user.alive) f.user = null; } for (const f of G.emplacements) { f.t = (f.t || 0) - dt; f.heat = Math.max(0, f.heat - dt * 0.28); if (f.over && f.heat < 0.15) f.over = false; if (f.user && !f.user.alive) f.user = null; }
    for (let i = this.delayed.length - 1; i >= 0; i--) { const d = this.delayed[i]; d.t -= dt; if (d.t <= 0) { this.delayed.splice(i, 1); d.f(); } }
    this.updateBullets(dt);
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.t += dt; const sp0 = r.v.length(); if (r.t < 0.7) r.v.multiplyScalar(1 + dt * 1.5); r.v.y -= (r.t < 0.7 ? 1.2 : 5) * dt; const sp = r.v.length(), d = r.v.clone().divideScalar(sp || sp0), st = sp * dt; const h = G.world.raycast(r.p, d, st); let t = h ? h.t : st, hit = !!h, hv = null;
      for (const v of G.vehicles) { if (!v.alive || v === r.veh) continue; const q = v.hitTest(r.p, d, t); if (q) { t = q.t; hv = q; hv.v = v; hit = true; } } for (const s of G.soldiers) if (s.alive && !(s.vehicle && !s.vehicle.D.open) && s.team !== r.team) { const q = s.hitTest(r.p, d, t); if (q) { t = q.t; hit = true; hv = null; } }
      r.p.addScaledVector(d, t); r.m.position.copy(r.p); r.m.quaternion.setFromUnitVectors(V(0, 0, -1), d); r.acc += dt * 95; while (r.acc > 1) { r.acc--; const k = Math.random() * t; G.fx.add(r.p.x - d.x * k, r.p.y - d.y * k, r.p.z - d.z * k, { vx: rand(-0.5, 0.5), vy: rand(-0.3, 0.5), vz: rand(-0.5, 0.5), s0: 0.1, s1: 0.75, r: 0.55, g: 0.54, b: 0.52, a: 0.42, life: rand(0.8, 2), drag: 2 }); } G.fx.add(r.p.x, r.p.y, r.p.z, { s0: 0.35, s1: 0.1, r: 14, g: 7, b: 2.4, life: 0.05, m: 5, e: 1, fin: 0 });
      if (hit || r.t > 5) { this.rockets.splice(i, 1); this.R.scene.remove(r.m); if (hv) hv.v.damage(W.rpg.dmg * hv.mul, r.s, r.p, 'rpg', hv); this.explode(r.p.clone().addScaledVector(d, -0.15), { r: 5.2, dmg: 125, vis: 2.9, crater: 1.5, s: r.s, w: 'rpg', skipV: hv?.v, box: 330, veh: 0.3 }); }
    }
    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i]; n.t -= dt; n.v.y -= 9.81 * dt; const sp = n.v.length(), st = sp * dt; if (sp > 0.05) { const d = n.v.clone().divideScalar(sp), h = G.world.raycast(n.p, d, st + 0.05); if (h) { n.p.copy(h.p).addScaledVector(h.n, 0.06); const k = n.v.dot(h.n); n.v.addScaledVector(h.n, -1.45 * k).multiplyScalar(h.box ? 0.5 : 0.42); if (n.b++ < 4 && sp > 1.5) G.audio.at('dirt', n.p, 0.6); if (n.v.lengthSq() < 0.35) n.v.set(0, 0, 0); } else n.p.addScaledVector(d, st); } const g = G.terrain.height(n.p.x, n.p.z) + 0.04; if (n.p.y < g) n.p.y = g; n.m.position.copy(n.p); n.m.rotation.x += sp * dt * 3; n.m.rotation.z += sp * dt * 2;
      if (n.t <= 0) { this.nades.splice(i, 1); this.R.scene.remove(n.m); if (n.type === 'smoke') G.fx.smokeGrenade(n.p); else this.explode(V(n.p.x, n.p.y + 0.1, n.p.z), { r: 7, dmg: 140, vis: 2.1, crater: 1.05, s: n.s, w: 'grenade', box: 150, veh: 0.16 }); }
    }
    for (const m of [...G.world.mines]) { m.arm -= dt; if (m.arm > 0) continue; m.p.y = G.terrain.height(m.p.x, m.p.z) + 0.02; for (const v of G.vehicles) if (v.alive && v.team !== m.team && hyp(v.pos.x - m.p.x, v.pos.z - m.p.z) < v.D.len * 0.45 && Math.abs(v.speed) > 0.2) { v.damage(620, m.s, m.p, 'mine'); v.breakTrack(); this.trip(m); break; } }
    if (this.brOn <= 0) return; this.brOn -= dt; const M = _M, q = _Q; for (let i = 0; i < 90; i++) { const c = this.br[i]; if (c.t <= 0) continue; c.t -= dt; if (c.t <= 0) M.makeScale(0, 0, 0); else { c.v.y -= 9.8 * dt; c.p.addScaledVector(c.v, dt); c.r += dt * 18; const g = G.terrain.height(c.p.x, c.p.z) + 0.01; if (c.p.y < g) { c.p.y = g; c.v.multiplyScalar(0.2); c.v.y = 0; c.r -= dt * 18; } M.compose(c.p, q.setFromEuler(_E.set(c.r, c.r * 0.7, 1.57)), _1); } this.brass.setMatrixAt(i, M); } this.brass.instanceMatrix.needsUpdate = true;
  }
}
