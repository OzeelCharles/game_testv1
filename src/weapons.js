// Arsenal : statistiques, modèles 3D et combat (balles, roquettes, grenades, explosions).
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { A } from './assets.js';
import { RELIEF } from './textures.js';
import { fuse, caster } from './mesh.js';
import { Membres, arrache } from './membres.js';
import { parts, accessoire } from './pieces.js';
import { MONT, NADES, chiffres, cle, permis } from './mods.js';
import { G, V, rand, clamp, lerp, hyp, sat } from './core.js';

// dmg : dégâts torse ; rpm ; mag ; res : réserve ; vel m/s ; spread degrés [visée, hanche] ; rec recul [vertical, horizontal]
export { MONT, NADES, chiffres, cle, permis, MODS, PLACES } from './mods.js';
export const W = {
  ak74: { name: 'AKM', cls: "Fusil d'assaut", dmg: 30, rpm: 620, mag: 30, res: 180, vel: 880, spread: [0.14, 2.1], rec: [0.62, 0.3], ads: 0.2, zoom: 1.35, reload: 2.5, auto: true, snd: 'rifle', move: 0.96, range: 95 },
  m4: { name: 'M4A1', cls: "Fusil d'assaut", dmg: 25, rpm: 760, mag: 30, res: 180, vel: 900, spread: [0.11, 2.0], rec: [0.5, 0.34], ads: 0.18, zoom: 1.6, reload: 2.2, auto: true, snd: 'rifle2', move: 0.97, range: 50, optic: true },
  fal: { name: 'G3A3', cls: 'Fusil de combat', dmg: 40, rpm: 400, mag: 20, res: 120, vel: 840, spread: [0.09, 2.8], rec: [1.15, 0.45], ads: 0.26, zoom: 1.6, reload: 2.7, auto: true, snd: 'heavy', move: 0.93, range: 130 },
  smg: { name: 'PP-19 Vityaz', cls: 'Pistolet-mitrailleur', dmg: 26, rpm: 820, mag: 30, res: 210, vel: 420, spread: [0.24, 1.3], rec: [0.36, 0.26], ads: 0.14, zoom: 1.25, reload: 2.0, auto: true, snd: 'smg', move: 1.03, range: 26 },
  l85: { name: 'L85A1', cls: "Fusil d'assaut", dmg: 26, rpm: 650, mag: 30, res: 180, vel: 940, spread: [0.08, 2.5], rec: [0.44, 0.24], ads: 0.24, zoom: 2.2, reload: 2.9, auto: true, snd: 'rifle2', move: 0.95, range: 72, optic: true },
  mp5: { name: 'MP5A3', cls: 'Pistolet-mitrailleur', dmg: 25, rpm: 800, mag: 30, res: 210, vel: 400, spread: [0.2, 1.25], rec: [0.32, 0.18], ads: 0.14, zoom: 1.25, reload: 2.3, auto: true, snd: 'smg', move: 1.03, range: 28 },
  benelli: { name: 'Benelli M1', cls: 'Fusil semi-automatique', dmg: 13, pellets: 9, rpm: 190, mag: 7, res: 42, vel: 390, spread: [1.9, 2.8], rec: [2.3, 0.9], ads: 0.2, zoom: 1.2, reload: 0.58, shell: true, snd: 'shotgun', move: 0.97, range: 19 },
  vss: { name: 'VSS Vintorez', cls: 'Fusil silencieux', dmg: 46, rpm: 560, mag: 10, res: 90, vel: 290, spread: [0.05, 3], rec: [0.85, 0.35], ads: 0.26, zoom: 3.4, reload: 2.4, auto: true, snd: 'smg', scope: true, sil: true, flash: 0, move: 0.98, range: 120 },
  m1911: { name: 'M1911', cls: 'Pistolet', dmg: 40, rpm: 340, mag: 7, res: 49, vel: 253, spread: [0.28, 1.5], rec: [1.55, 0.45], ads: 0.13, zoom: 1.15, reload: 1.6, snd: 'pistol', side: true, move: 1.05, range: 26 },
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
export const TORSE = 1.3; // multiplicateur d'une balle au torse
export const AMMO = {
  ak74: ['7,62 × 39 mm', 'Balle intermédiaire lourde : frappe fort à moyenne distance, recul marqué.'], m4: ['5,56 × 45 mm', "Balle légère et très rapide : trajectoire tendue, mais elle perd vite de sa force au-delà de 40 m."], fal: ['7,62 × 51 mm', 'Balle de combat puissante : deux touches suffisent de près, et elle porte loin.'],
  smg: ['9 × 19 mm Parabellum', 'Balle de pistolet, lente : redoutable dans une tranchée, faible au-delà de 20 m.'], shotgun: ['Calibre 12, chevrotine', 'Neuf plombs par cartouche qui s’écartent : mortel à bout portant, presque inutile après 20 m. Ne traverse pas le bois. Se recharge cartouche par cartouche.'],
  rpk: ['7,62 × 39 mm', 'La balle de l’AKM dans un canon long : même force, plus de portée, chargeur de 60.'], pkm: ['7,62 × 54 mm R, en bande', 'Cartouche longue de mitrailleuse : cent coups sans recharger, pour clouer l’ennemi au sol.'],
  svd: ['7,62 × 54 mm R, précision', 'Balle de précision : deux touches au torse, une à la tête. Visez un peu plus haut au-delà de 100 m.'], mosin: ['7,62 × 54 mm R, précision', 'Tir au verrou : une seule balle au torse suffit à bonne portée.'],
  l85: ['5,56 × 45 mm', 'La balle légère du M4 dans un canon plus long logé dans la crosse : portée et précision meilleures, maniement plus lent.'], mp5: ['9 × 19 mm Parabellum', 'Balle de pistolet, arme très stable : la plus facile à tenir en rafale, faible au-delà de 20 m.'], benelli: ['Calibre 12, chevrotine', 'Mêmes plombs que le Remington, un peu moins groupés, mais le coup suivant part sans pomper.'],
  vss: ['9 × 39 mm SP-5', 'Balle lourde subsonique, silencieux intégré : l’ennemi ne vous voit pas sur sa carte. Elle retombe vite : visez haut dès 60 m.'], m1911: ['.45 ACP', 'Grosse balle lente : deux touches de près, recul franc, sept coups.'],
  p38: ['9 × 19 mm Parabellum', 'Balle de pistolet : trois touches de près. Huit coups seulement.'], glock: ['9 × 19 mm Parabellum', 'Balle de pistolet : trois touches de près, mais dix-sept coups et une cadence rapide.'],
  rpg: ['PG-7, charge creuse', 'Roquette antichar : perce le flanc et l’arrière des blindés, bien moins leur face avant. Souffle mortel à 5 m. Elle retombe avec la distance.'],
};
/** Grenades, obus et gadgets. */
export const ENGINS = [...Object.values(NADES).map(n => ['Grenade : ' + n.name.toLowerCase().replace('rkg', 'RKG').replace('molotov', 'Molotov'), n.d]), ['Grenade fumigène', 'Un rideau opaque en moins de 2 s : les tireurs et les bots ne voient plus à travers.'], ['Mine antichar', 'Ne saute que sous un blindé ennemi : gros dégâts et chenille brisée. Un homme à pied ne la déclenche pas.'], ['Drone FPV', 'Charge creuse pilotée : blindé touché durement, souffle à 5,6 m. Peut être abattu en vol.'], ['Obus de mortier 82 mm', 'Tir courbe par-dessus les couverts, souffle à 7 m. Un toit l’arrête, et il faut le ciel libre au-dessus du tube.'], ['Canon de char 125 mm', 'Obus explosif : souffle large, abat les murs et perce les blindés.'], ['Canon de 30 mm', 'Petits obus explosifs en rafale : bon contre l’infanterie, les murs et les blindés légers.'], ['Caisse de munitions', 'Posée au sol, elle rend cartouches, grenades, matériaux et un peu de santé à moins de 3 m.']];
/** Fiche chiffrée : touches pour tuer au torse, portée à pleine puissance, chargeur et réserve. */
export function ammoInfo(id, w = W[id]) {
  const [cal, txt] = AMMO[id], n = d => Math.ceil(100 / d); if (w.rocket) return { cal, txt, L: [['Coups', `${w.mag} + ${w.res} en réserve`], ['Recharge', `${w.reload.toFixed(1)} s`]] };
  const d = w.dmg * (w.pellets || 1) * TORSE * 1.12, full = Math.round(w.range * 0.5); return { cal, txt, L: [['Pour tuer (torse)', w.pellets ? '1 cartouche de près' : `${n(d)} balle${n(d) > 1 ? 's' : ''} de près, ${n(d * 0.375)} de très loin`], ['À la tête', w.pellets ? 'mortel sous 18 m' : 'mortel'], ['Pleine force', `jusqu'à ${full} m`], ['Chargeur', `${w.mag} + ${w.res} en réserve`], ['Recharge', `${w.reload.toFixed(1)} s`], ['Vitesse', `${Math.round(w.vel)} m/s`], ['Traverse', w.dmg > 24 && !w.pellets ? 'planches et barbelés (40 % de force en moins)' : 'rien'], ['Blindés', w.dmg > 30 && !w.pellets ? 'presque sans effet' : 'sans effet']] };
}
/** Une balle dans la tête tue. Exceptions : le plomb de chasse au-delà de 18 m, et le casque du joueur en difficulté Recrue. */
const mortelle = (b, s) => !(W[b.w]?.pellets && b.dist > 18) && !(s === G.player?.s && (G.diff ?? 1) === 0);
export const CLASSES = {
  assaut: { name: 'Assaut', prim: ['ak74', 'm4', 'l85', 'fal'], g1: 'smoke', g2: 'med', desc: 'Fer de lance. Fumigènes et soins rapides.' },
  soutien: { name: 'Soutien', prim: ['rpk', 'pkm', 'shotgun', 'benelli'], g1: 'ammo', g2: 'med', g3: 'mortar', desc: 'Puissance de feu. Fortifie deux fois plus vite, ravitaille, porte un mortier.' },
  genie: { name: 'Génie', prim: ['smg', 'mp5', 'shotgun', 'ak74'], g1: 'rpg', g2: 'mine', desc: 'Antichar. RPG-7, mines et réparation des blindés.' },
  eclaireur: { name: 'Éclaireur', prim: ['svd', 'vss', 'mosin', 'm4'], g1: 'drone', g2: 'smoke', desc: 'Tir de précision et drone FPV explosif.' },
};
export const SIDES = ['p38', 'glock', 'm1911'];
export const GADGET = { smoke: { name: 'Fumigène', n: 3 }, mortar: { name: 'Mortier', n: 1 }, med: { name: 'Trousse de soin', n: 3 }, ammo: { name: 'Munitions', n: 3 }, rpg: { name: 'RPG-7', n: 1 }, mine: { name: 'Mine antichar', n: 2 }, drone: { name: 'Drone FPV', n: 2 } };

// ---------- Modèles ----------
let mats;
export function gunMats() {
  if (mats) return mats; const T = A.tex;
  const b = (c, r, m, x = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...x }); const uvs = (t, k) => { const q = t.clone(); q.repeat.set(k, k); q.needsUpdate = true; return q; };
  return (mats = { M: b(0x2a2927, 0.72, 0.5, { roughnessMap: uvs(T.green_metal_rust_arm, 5), normalMap: uvs(T.green_metal_rust_nor, 5), normalScale: new THREE.Vector2(0.3, 0.3) }), P: b(0x1d1e1d, 0.74, 0.04, { normalMap: uvs(T.burlapN, 9), normalScale: new THREE.Vector2(0.14, 0.14) }), K: b(0x24221f, 0.58, 0.45, { roughnessMap: uvs(T.green_metal_rust_arm, 5) }), G2: b(0xa0683c, 0.55, 0.0, { map: uvs(T.old_planks_02_diff, 3), normalMap: uvs(T.old_planks_02_nor, 3), normalScale: new THREE.Vector2(0.35, 0.35) }), L: b(0xb08a42, 0.38, 0.85), V: b(0x474b37, 0.72, 0.03, { normalMap: uvs(T.burlapN, 9), normalScale: new THREE.Vector2(0.12, 0.12) }) });
}
// Armes modélisées (glTF CC0, voir README) : pièces B_ (corps) et K_ (chargeur, pompe, roquette) ; far_ : version allégée des soldats et des armes au sol.
const FILES = {
  ak74: { f: 'akm', muzzle: [0.62, 0.02], sight: 0.0655, grip2: [0.34, 0.004], mag: [0.17, -0.09], ej: [0.12, 0.04] }, rpk: { f: 'akm', muzzle: [0.78, 0.02], sight: 0.0655, grip2: [0.34, 0.004], mag: [0.17, -0.11], ej: [0.12, 0.04], long: 0.16 },
  m4: { f: 'm4', muzzle: [0.59, 0.05], sight: 0.0975, grip2: [0.28, 0.018], mag: [0.12, -0.07], ej: [0.1, 0.04] }, fal: { f: 'g3', muzzle: [0.68, 0.05], sight: 0.108, grip2: [0.34, 0.01], mag: [0.15, -0.05], ej: [0.1, 0.05] },
  svd: { f: 'svd', muzzle: [0.92, 0.03], sight: 0.097, grip2: [0.34, 0.012], mag: [0.17, -0.05], ej: [0.1, 0.04] }, shotgun: { f: 'shotgun', muzzle: [0.78, 0.05], sight: 0.075, grip2: [0.36, 0.004], mag: [0.12, -0.01], ej: [0.12, 0.04] },
  l85: { f: 'l85', muzzle: [0.428, 0.029], sight: 0.1235, grip2: [0.18, 0.0], mag: [-0.13, -0.09], ej: [-0.11, 0.045] }, benelli: { f: 'benelli', muzzle: [0.713, 0.048], sight: 0.066, grip2: [0.33, 0.008], mag: [0.12, -0.01], ej: [0.13, 0.05] },
  vss: { f: 'vss', muzzle: [0.591, 0.029], sight: 0.1, grip2: [0.2, 0.0], mag: [0.145, -0.05], ej: [0.1, 0.04] }, m1911: { f: 'm1911', muzzle: [0.168, 0.026], sight: 0.0425, grip2: [0, -0.05], mag: [-0.01, -0.08], ej: [0.03, 0.03] },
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
export function buildGun(id, mods = null) {
  if (!cache[id]) {
    const m = gunMats(), g = new THREE.Group(), info = {};
    if (id === 'mosin' || id === 'p38') {
      const src = A.models[id === 'mosin' ? 'bolt_action_rifle_7_62' : 'service_pistol'].clone(true), keep = new THREE.Group(), inner = new THREE.Group();
      for (const o of [...src.children]) { if (/wrap|bullet|_b$|empty/.test(o.name) && !/bolt_b/.test(o.name)) continue; if (/magazine_loaded/.test(o.name)) o.position.set(-0.02, 0.0, 0); inner.add(o); }
      keep.add(inner); if (id === 'mosin') { inner.position.set(0.31, 0.0, 0); Object.assign(info, { muzzle: [0.91, 0.048], sight: 0.072, grip2: [0.34, -0.02], mag: [0.11, -0.05], ej: [0.08, 0.06] }); } else { inner.position.set(0.02, -0.04, 0); Object.assign(info, { muzzle: [0.2, 0.026], sight: 0.0435, grip2: [0, -0.05], mag: [-0.01, -0.08], ej: [0.03, 0.03] }); } keep.rotation.y = Math.PI / 2; g.add(keep);
    } else if (FILES[id]) {
      const { muzzle, sight, grip2, mag, ej } = FILES[id]; Object.assign(info, { muzzle, sight, grip2, mag, ej }); const K = new THREE.Group(); K.name = 'K'; g.add(K); const S = new THREE.Group(); S.name = 'S'; for (const p of modelParts(id)) (p.k === 'K' ? K : p.k === 'S' ? S : g).add(new THREE.Mesh(p.geo, p.mat)); if (S.children.length) g.add(S);
    } else {
      const p = parts(id), KG = new THREE.Group(); KG.name = 'K'; g.add(KG); Object.assign(info, { muzzle: p.muzzle, sight: p.sight, grip2: p.grip2, mag: p.mag, ej: p.ej });
      for (const k of ['M', 'P', 'K', 'KV', 'G2']) { if (!p[k].length) continue; let geo = mergeGeometries(p[k].map(q => { const h = q.index ? q.toNonIndexed() : q; for (const n of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(n)) h.deleteAttribute(n); return h; })); geo = toCreasedNormals(geo, 0.6); boxUV(geo.rotateY(Math.PI / 2)); const o = new THREE.Mesh(geo, k === 'KV' ? m.V : id === 'pkm' && k === 'K' ? m.L : m[k]); if (k[0] === 'K') KG.add(o); else { o.name = k; g.add(o); } }
    }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.userData = info; cache[id] = g;
  }
  const c = cache[id].clone(true); c.userData = { ...cache[id].userData }; return mods ? equipe(c, id, permis(id, mods)) : c;
}
const AC = {}; let verre;
/** Hauteur du dessus (s = 1) ou du dessous (s = -1) de l'arme à l'abscisse x. */
function bord(g, x, s, K) {
  const L = [], R = new THREE.Raycaster(), D = V(0, -s, 0); g.updateMatrixWorld(true); g.traverse(o => { if (o.isMesh && !(K && (o === K || o.parent === K))) L.push(o); });
  let y = -1e9; for (const a of [-0.018, 0, 0.018]) for (const b of [-0.006, 0.006]) { R.set(V(b, s, -x - a), D); for (const h of R.intersectObjects(L, false)) y = Math.max(y, h.point.y * s); } return y > -1e8 ? y * s : s > 0 ? 0.05 : 0;
}
/** Pièces d'un accessoire, fusionnées une fois pour toutes. */
function pieceAcc(t) {
  if (AC[t]) return AC[t]; const m = gunMats(), a = accessoire(t), L = []; verre ||= new THREE.MeshPhysicalMaterial({ color: 0x86a4b8, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
  for (const k of ['M', 'P', 'R']) if (a[k].length) { const geo = boxUV(toCreasedNormals(mergeGeometries(a[k]), 0.6).rotateY(Math.PI / 2)); L.push([geo, k === 'R' ? verre : m[k]]); } return (AC[t] = { ...a, L });
}
/** Pose les accessoires choisis et met à jour les repères (visée, bouche). */
function equipe(g, id, m) {
  const I = g.userData, M = MONT[id], K = g.getObjectByName('K'), pose = (t, x, y, k = 1) => { const a = pieceAcc(t), o = new THREE.Group(); for (const [geo, mat] of a.L) { const q = new THREE.Mesh(geo, mat); q.castShadow = mat !== verre; o.add(q); } o.position.set(0, y, -x); o.scale.setScalar(k); g.add(o); return a; };
  if (m.v) { I.base = (cacheY[id + 'v'] ??= bord(g, M.x, 1, K)); const a = pose(m.v, M.x, I.base + 0.004); I.sight = I.base + 0.004 + a.h; I.oeil = M.x + a.oeil; if (a.ret !== 'x3') { const o = reticule(a.ret); g.add(o); I.ret = { o, x: M.x + 0.02, r: a.ret === 'holo' ? 0.0155 : 0.0145 }; } }
  if (m.g) pose(m.g, M.gx, (cacheY[id + 'g'] ??= bord(g, M.gx, -1, K)) + 0.003); if (m.g === 'verticale') I.grip2 = [M.gx, cacheY[id + 'g'] - 0.028]; if (m.g === 'inclinee') I.grip2 = [M.gx - 0.005, cacheY[id + 'g'] - 0.012];
  if (m.b) { const a = pose(m.b, I.muzzle[0] - 0.004, I.muzzle[1], W[id].side ? 0.82 : id === 'shotgun' ? 1.35 : 1.06); I.muzzle = [I.muzzle[0] + a.l * 0.95, I.muzzle[1]]; }
  if (K && m.c === 'grand') { if (W[id].side) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.045, 0.034).translate(-0, I.mag[1] - 0.028, -I.mag[0] + 0.006), gunMats().K); K.add(q); } else K.scale.set(1, 1.3, 1); }
  if (K && m.c === 'jumele') { const L = K.isMesh ? [K] : [...K.children], J = new THREE.Group(); for (const o of L) J.add(new THREE.Mesh(o.geometry, o.material)); J.position.set(-0.031, -0.03, -0.012); K.add(J); const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.045).translate(-0.015, I.mag[1] - 0.02, -I.mag[0]), gunMats().P); K.add(s); }
  return g;
}
const cacheY = {}, RET = {};
/** Repère lumineux d'un viseur : toujours net, placé à chaque image sur l'axe de l'arme (voir player.viewmodel). */
function reticule(t) {
  RET[t] ||= [t === 'holo' ? mergeGeometries([new THREE.RingGeometry(0.0031, 0.0034, 40), new THREE.CircleGeometry(0.00035, 12), ...[0, 1, 2, 3].map(i => new THREE.PlaneGeometry(0.0003, 0.0011).translate(0, 0.0037, 0).rotateZ(i * Math.PI / 2))].map(g => g.toNonIndexed())) : new THREE.CircleGeometry(0.00055, 18), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.25, 0.12), fog: false, transparent: true, depthWrite: false })];
  const o = new THREE.Mesh(...RET[t]); o.name = 'ret'; o.renderOrder = 5; return o;
}

// Arme portée par un soldat ou posée : même aspect, mais un seul maillage. aK par sommet : rugosité, métal, relief, matière.
const far = {}, KIND = { M: [0.58, 0.62, 0.3, 0, 5], P: [0.74, 0.04, 0.14, 1, 9], K: [0.58, 0.45, 0, 2, 5], L: [0.38, 0.85, 0, 2, 5], G2: [0.55, 0, 0.35, 3, 3], V: [0.72, 0.03, 0.12, 1, 9] };
let farMat;
function gunFarMat() {
  if (farMat) return farMat; const T = A.tex, m = (farMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: T.old_planks_02_diff, normalMap: T.green_metal_rust_nor, roughnessMap: T.green_metal_rust_arm }));
  m.onBeforeCompile = s => {
    s.uniforms.tBu = { value: T.burlapN }; s.uniforms.tWo = { value: T.old_planks_02_nor }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aK; varying vec4 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=aK;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vK; uniform sampler2D tBu,tWo; float kd(float k){return step(abs(vK.w-k),.4);}' + RELIEF)
      .replace('#include <map_fragment>', 'diffuseColor.rgb*=mix(vec3(1.),texture2D(map,vMapUv).rgb,kd(3.));').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vK.x*mix(1.,texture2D(roughnessMap,vRoughnessMapUv).g,kd(0.)+kd(2.));').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vK.y;')
      .replace('#include <normal_fragment_maps>', 'vec3 mapN=rz(texture2D(normalMap,vNormalMapUv))*(1.-kd(1.)-kd(3.))+rz(texture2D(tBu,vNormalMapUv))*kd(1.)+rz(texture2D(tWo,vNormalMapUv))*kd(3.); mapN.xy*=vK.z; normal=normalize(tbn*mapN);');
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

// ---------- Engins lancés ----------
let EN;
/** Objet tenu en main ou lancé : grenade quadrillée, à impact, bouteille, antichar, fumigène. Axe vertical, origine au centre. */
export function engin(type) {
  if (!EN) {
    const met = (color, metalness = 0.5, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, metalness, roughness }), cy = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n), vert = met(0x3d4430, 0.3, 0.6), noir = met(0x1d1e1e, 0.6, 0.45), acier = met(0x6a6c6a, 0.8, 0.4), mk = (...L) => { const g = new THREE.Group(); for (const [geo, m] of L) g.add(new THREE.Mesh(geo, m)); return g; }, lathe = (L, n = 20) => new THREE.LatheGeometry(L.map(([r, y]) => new THREE.Vector2(r, y)), n), anneau = (x, y) => new THREE.TorusGeometry(0.011, 0.0016, 6, 16).translate(x, y, 0.004);
    const gr = A.models.mk2, frag = new THREE.Group(); for (const { geo, mat } of fuse(gr)) frag.add(new THREE.Mesh(geo, mat));
    EN = { frag,
      smoke: mk([mergeGeometries([cy(0.027, 0.027, 0.11, 18), cy(0.011, 0.013, 0.03).translate(0, 0.07, 0), new THREE.BoxGeometry(0.01, 0.08, 0.004).translate(0.022, 0.05, 0)]), met(0x6c7468, 0.3, 0.6)], [anneau(-0.016, 0.078), noir], [cy(0.0274, 0.0274, 0.012, 18).translate(0, 0.02, 0), met(0xc8c2a8, 0.1, 0.7)]),
      impact: mk([lathe([[0, -0.036], [0.016, -0.034], [0.027, -0.022], [0.0305, -0.004], [0.0305, 0.004], [0.027, 0.022], [0.016, 0.033], [0.012, 0.035]]), vert], [lathe([[0.0312, -0.003], [0.0318, 0], [0.0312, 0.003]]), noir], [cy(0.0125, 0.0135, 0.022).translate(0, 0.045, 0), met(0x8a2a1c, 0.2, 0.55)], [mergeGeometries([cy(0.0105, 0.0125, 0.016).translate(0, 0.063, 0), new THREE.BoxGeometry(0.009, 0.064, 0.0025).rotateZ(-0.16).translate(0.021, 0.04, 0)]), acier], [anneau(-0.016, 0.062), noir]),
      molotov: mk([lathe([[0, -0.1], [0.032, -0.1], [0.0345, -0.094], [0.0345, 0.02], [0.031, 0.04], [0.016, 0.066], [0.0125, 0.078], [0.0125, 0.112], [0.0145, 0.114], [0.0145, 0.121], [0.011, 0.122]], 24), new THREE.MeshPhysicalMaterial({ color: 0x35512a, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false })], [lathe([[0, -0.095], [0.0315, -0.095], [0.0315, 0.012], [0, 0.012]], 20), met(0xa5661c, 0, 0.3)], [mergeGeometries([cy(0.0095, 0.0105, 0.05, 9).translate(0, 0.125, 0), cy(0.004, 0.0125, 0.045, 7).rotateZ(0.5).translate(-0.012, 0.16, 0)]), met(0xb9ab8c, 0, 1)], [new THREE.CylinderGeometry(0.0349, 0.0349, 0.045, 24, 1, true).translate(0, -0.035, 0), met(0xb8a070, 0, 0.9)]),
      rkg: mk([lathe([[0, 0.085], [0.03, 0.084], [0.0345, 0.076], [0.0345, -0.02], [0.03, -0.03], [0.0165, -0.042], [0.0135, -0.05]]), vert], [mergeGeometries([cy(0.0135, 0.0135, 0.1).translate(0, -0.095, 0), cy(0.0155, 0.0155, 0.01).translate(0, -0.146, 0), new THREE.BoxGeometry(0.008, 0.09, 0.003).translate(0.0155, -0.09, 0)]), acier], [cy(0.0348, 0.0348, 0.01, 20).translate(0, 0.045, 0), met(0xb8a24a, 0.1, 0.6)], [anneau(-0.018, -0.05), noir]) };
  }
  return (EN[type] || EN.frag).clone(true);
}
// ---------- Combat ----------
const TON = { glock: 1.12, m4: 1.05, l85: 0.97, mp5: 1.1, benelli: 1.1, m1911: 0.88, vss: 0.8 };
const VOL = { smg: 0.8, pistol: 0.75, rifle: 1.05, rifle2: 1.05, heavy: 1.2, sniper: 1.4, shotgun: 1.25, rocket: 1.2 };
const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _E = new THREE.Euler(), _1 = V(1, 1, 1);
export class Combat {
  constructor(R) { this.R = R; G.bullets = []; this.rockets = []; this.nades = []; this.feux = []; this.shells = []; this.delayed = []; this.rm = new THREE.MeshStandardMaterial({ color: 0x3d4430, roughness: 0.6, metalness: 0.4 });
    this.rocketG = mergeGeometries([new THREE.CylinderGeometry(0.012, 0.043, 0.13, 14).rotateX(-Math.PI / 2).translate(0, 0, -0.25), new THREE.CylinderGeometry(0.043, 0.02, 0.12, 14).rotateX(-Math.PI / 2).translate(0, 0, -0.12), new THREE.CylinderGeometry(0.014, 0.014, 0.4, 8).rotateX(Math.PI / 2).translate(0, 0, 0.14)]); this.mineG = new THREE.CylinderGeometry(0.17, 0.18, 0.09, 20);
    this.brass = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0045, 0.005, 0.034, 7), new THREE.MeshStandardMaterial({ color: 0xc9963c, metalness: 0.95, roughness: 0.32 }), 90); this.brass.frustumCulled = false; this.brOn = 0; this.br = []; const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 90; i++) { this.br.push({ t: 0, p: V(), v: V(), r: 0 }); this.brass.setMatrixAt(i, z); } this.bi = 0; R.scene.add(this.brass); }

  /** Retire tout projectile, mine et tir en attente (nouvelle partie). */
  clear() { G.bullets.length = this.delayed.length = 0; for (const f of this.feux) f.e.life = 0; this.feux.length = 0; for (const L of [this.rockets, this.nades, G.world.mines]) { for (const o of L) this.R.scene.remove(o.m); L.length = 0; } for (const c of this.br) c.t = Math.min(c.t, 0.001); }

  /** Tir d'une arme d'infanterie. */
  fire(s, id, o, d, spread, mz, own) {
    const w = s.w?.id === id ? s.W : W[id]; if (w.rocket) { this.rocket(s, o, d, spread); G.fx.muzzle(mz, d, 3); G.fx.splashDust(V(mz.x - d.x * 1.6, mz.y - d.y, mz.z - d.z * 1.6), 0.9, 8); G.audio.gun('rocket', mz, 1.2, own); return; }
    for (let i = 0; i < (w.pellets || 1); i++) { const q = this.cone(d, spread); this.bullet({ s, team: s.team, o, d: q, vel: w.vel, dmg: w.dmg, range: w.range, w: id, tracer: w.pellets ? (i % 3 ? 0 : 3) : (s.shots = (s.shots | 0) + 1) % 3 === 0 || w.scope ? 7 : 0, mz, own }); }
    G.fx.muzzle(mz, d, (w.pellets ? 1.7 : w.side ? 0.7 : w.bolt || id === 'pkm' || id === 'svd' ? 1.35 : 1) * (w.flash ?? 1), w.sil); G.audio.gun(w.snd, mz, (VOL[w.snd] || 1) * (w.sil ? 0.26 : w.fort || 1), own, (TON[id] || 1) * (w.sil ? 1.45 : 1), w.sil ? 60 : 230);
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
      if (hs) { const f = b.range ? clamp(1.12 - Math.max(0, b.dist - b.range * 0.5) / (b.range * 2.2), 0.42, 1) : 1; hs.s.damage(hs.part === 'head' && mortelle(b, hs.s) ? 400 : b.dmg * hs.mul * f, b.s, b.w, b.d, hs.part === 'head'); G.fx.blood(p, b.d); G.audio.at('flesh', p, 0.6); continue; }
      if (hv) { G.fx.impact(p, hv.n, 'metal'); G.audio.at(Math.random() < 0.4 ? 'rico' : 'metal', p, 0.7); if (hv.v.D.balle) hv.v.damage(b.dmg * hv.v.D.balle, b.s, p, b.w); else if (b.dmg > 30) hv.v.damage(b.dmg * 0.012, b.s, p, b.w, hv); continue; }
      if (h && mt === h.t) { G.fx.impact(h.p, h.n, h.mat, h.box); G.audio.at(h.mat === 'metal' ? (Math.random() < 0.5 ? 'rico' : 'metal') : h.mat === 'wood' ? 'wood' : 'dirt', h.p, 0.5); if (h.box) { G.world.damageBox(h.box, b.dmg * (h.mat === 'wood' ? 0.42 : h.mat === 'bag' ? 0.16 : 0.26), h.p); if ((h.mat === 'wood' || h.box.wire) && !b.pen && b.dmg > 24) { b.pen = true; b.dmg *= 0.6; b.p.copy(h.p).addScaledVector(b.d, 0.4); B[w++] = b; } } else if (Math.random() < 0.06) G.audio.at('rico', h.p, 0.4); continue; }
      b.p.copy(p); B[w++] = b;
    }
    B.length = w;
  }

  rocket(s, o, d, spread, veh) { const m = new THREE.Mesh(this.rocketG, this.rm); this.R.scene.add(m); const q = this.cone(d, spread || 0); this.rockets.push({ s, team: s.team, p: o.clone(), v: q.multiplyScalar(62), m, t: 0, veh, acc: 0 }); }
  throwNade(s, o, v, type) { const m = engin(type); m.traverse(q => { if (q.isMesh) caster(q); }); this.R.scene.add(m); this.nades.push({ s, team: s.team, p: o.clone(), v: v.clone(), t: type === 'smoke' ? 1.7 : NADES[type].choc ? 9 : 3.4, age: 0, choc: !!NADES[type]?.choc, type, m, b: 0 }); }
  /** Éclatement d'une grenade selon son type. */
  eclate(n, v) {
    const p = V(n.p.x, n.p.y + 0.1, n.p.z), T = NADES[n.type]; if (n.type === 'smoke') { G.fx.smokeGrenade(n.p); return; } if (n.type === 'molotov') { this.incendie(n.p.clone(), n.s); return; }
    if (T.char && v) v.v.damage(T.char * Math.max(1, v.mul), n.s, n.p, 'rkg', v); this.explode(p, { r: T.r, dmg: T.dmg, vis: T.vis, crater: T.crater, s: n.s, w: n.type === 'frag' ? 'grenade' : n.type, box: T.box, veh: T.veh, skipV: v?.v });
  }
  /** Nappe de feu : brûle qui la traverse, noircit le sol, entame le bois. */
  incendie(p, s) {
    p.y = Math.max(G.terrain.height(p.x, p.z), p.y - 0.05); const R = 3, pluie = G.wx?.rain > 0.3, vie = pluie ? 6.5 : 11; G.audio.at('verre', p, 1, { range: 70 }); G.audio.at('incendie', p, 0.9, { range: 60 }); G.fx.flash(p, 260, 0.5, 16, 0xff8a30);
    for (let i = 0; i < 26; i++) { const a = rand(6.28), u = rand(1, 5.5); G.fx.add(p.x, p.y + 0.3, p.z, { vx: Math.cos(a) * u, vy: rand(0.6, 3.4), vz: Math.sin(a) * u, s0: 0.35, s1: rand(0.5, 1.1), r: 5, g: 1.7, b: 0.35, life: rand(0.3, 0.8), e: 0.95, drag: 2.2, grav: -3, prio: true }); } G.terrain.crater(p.x, p.z, R * 0.72, 0.05);
    const F = { p, s, team: s.team, r: R, t: 0, vie, k: 0, tick: 0 }; F.e = G.fx.emitter(() => { const a = rand(6.28), r = Math.sqrt(Math.random()) * F.r * sat(F.t * 3 + 0.3), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; G.fx.fire(V(x, Math.max(G.terrain.height(x, z), Math.min(p.y, G.world.ground(x, z, p.y + 0.5))) + 0.12, z), rand(0.5, 0.95) * (1 - 0.5 * sat((F.t - vie + 2.5) / 2.5))); }, 30, vie); this.feux.push(F); return F;
  }
  bruler(dt) {
    for (let i = this.feux.length - 1; i >= 0; i--) {
      const f = this.feux[i]; f.t += dt; if (f.t > f.vie) { this.feux.splice(i, 1); continue; } if ((f.tick -= dt) > 0) continue; f.tick = 0.25; if (Math.random() < 0.5) { G.fx.flash(f.p, 60, 0.3, 11, 0xff8a30); G.audio.at('incendie', f.p, 0.35, { range: 35 }); }
      for (const q of G.soldiers) { if (!q.alive || q.vehicle && !q.vehicle.D.open || q.team === f.team && q !== f.s) continue; const d = hyp(q.pos.x - f.p.x, q.pos.z - f.p.z); if (d < f.r + 0.25 && Math.abs(q.pos.y - f.p.y) < 1.5) { q.damage(8, f.s, 'molotov', V(0, 0, 0), false, f.p); if (q.bot) q.bot.supp = Math.min(1, q.bot.supp + 0.2); } }
      if ((f.k = (f.k + 1) % 4) === 0) { const B = []; G.world.near(f.p.x, f.p.z, f.r, b => { if (b.mat === 'wood' && Math.abs(b.y - f.p.y) < 2) B.push(b); }); for (const b of B) G.world.damageBox(b, 9, V(b.x, b.y, b.z)); for (const v of G.vehicles) if (v.alive && v.team !== f.team && hyp(v.pos.x - f.p.x, v.pos.z - f.p.z) < f.r + 1.5) v.damage(9, f.s, f.p, 'molotov'); }
    }
  }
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
    if (f.cool > 0 || f.shells <= 0) return 0; f.shells--; f.cool = 5; s.shotT = G.time; const d = hyp(x - f.x, z - f.z), T = 3 + d * 0.026, e = 0.8 + d * 0.022, a = rand(6.28), k = Math.sqrt(Math.random()) * e, tx = x + Math.cos(a) * k, tz = z + Math.sin(a) * k, dx = (x - f.x) / (d || 1), dz = (z - f.z) / (d || 1), m = V(f.x + dx * 0.4, f.y + 1.25, f.z + dz * 0.4), u = V(dx * 0.42, 0.9, dz * 0.42);
    G.fx.muzzle(m, u, 3); G.fx.splashDust(V(f.x, f.y + 0.2, f.z), 0.8, 6); G.audio.gun('cannon', m, 0.6, own, 1.7); if (own) G.shake?.(m, 0.3, 12); G.fx.add(m.x, m.y, m.z, { vx: u.x * 70, vy: u.y * 70, vz: u.z * 70, s0: 0.05, s1: 0.03, r: 9, g: 5, b: 2, life: 0.5, m: 4, e: 1, st: 0.03, fin: 0, drag: 0 });
    const top = () => G.world.raycast(V(tx, 70, tz), V(0, -1, 0), 90)?.p.y ?? G.terrain.height(tx, tz); this.after(T - 1.5, () => G.audio.at('whistle', V(tx, top(), tz), 1.2, { range: 120, delay: false, rate: 1.35, wet: 0.3 })); this.after(T, () => this.explode(V(tx, top() + 0.15, tz), { r: 7, dmg: 135, vis: 3.3, crater: 1.7, s, w: 'mortier', box: 260, veh: 0.3 })); return T;
  }

  update(dt) {
    for (const f of G.world.mortars) { f.cool -= dt; if (f.user && !f.user.alive) f.user = null; } for (const f of G.emplacements) { f.t = (f.t || 0) - dt; f.heat = Math.max(0, f.heat - dt * 0.28); if (f.over && f.heat < 0.15) f.over = false; if (f.user && !f.user.alive) f.user = null; }
    for (let i = this.delayed.length - 1; i >= 0; i--) { const d = this.delayed[i]; d.t -= dt; if (d.t <= 0) { this.delayed.splice(i, 1); d.f(); } }
    this.updateBullets(dt); this.bruler(dt);
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.t += dt; const sp0 = r.v.length(); if (r.t < 0.7) r.v.multiplyScalar(1 + dt * 1.5); r.v.y -= (r.t < 0.7 ? 1.2 : 5) * dt; const sp = r.v.length(), d = r.v.clone().divideScalar(sp || sp0), st = sp * dt; const h = G.world.raycast(r.p, d, st); let t = h ? h.t : st, hit = !!h, hv = null;
      for (const v of G.vehicles) { if (!v.alive || v === r.veh) continue; const q = v.hitTest(r.p, d, t); if (q) { t = q.t; hv = q; hv.v = v; hit = true; } } for (const s of G.soldiers) if (s.alive && !(s.vehicle && !s.vehicle.D.open) && s.team !== r.team) { const q = s.hitTest(r.p, d, t); if (q) { t = q.t; hit = true; hv = null; } }
      r.p.addScaledVector(d, t); r.m.position.copy(r.p); r.m.quaternion.setFromUnitVectors(V(0, 0, -1), d); r.acc += dt * 95; while (r.acc > 1) { r.acc--; const k = Math.random() * t; G.fx.add(r.p.x - d.x * k, r.p.y - d.y * k, r.p.z - d.z * k, { vx: rand(-0.5, 0.5), vy: rand(-0.3, 0.5), vz: rand(-0.5, 0.5), s0: 0.1, s1: 0.75, r: 0.55, g: 0.54, b: 0.52, a: 0.42, life: rand(0.8, 2), drag: 2 }); } G.fx.add(r.p.x, r.p.y, r.p.z, { s0: 0.35, s1: 0.1, r: 14, g: 7, b: 2.4, life: 0.05, m: 5, e: 1, fin: 0 });
      if (hit || r.t > 5) { this.rockets.splice(i, 1); this.R.scene.remove(r.m); if (hv) hv.v.damage(W.rpg.dmg * hv.mul, r.s, r.p, 'rpg', hv); this.explode(r.p.clone().addScaledVector(d, -0.15), { r: 5.2, dmg: 125, vis: 2.9, crater: 1.5, s: r.s, w: 'rpg', skipV: hv?.v, box: 330, veh: 0.3 }); }
    }
    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i]; n.t -= dt; n.age += dt; n.v.y -= 9.81 * dt; const sp = n.v.length(), st = sp * dt; let hv = null; if (sp > 0.05) { const d = n.v.clone().divideScalar(sp), h = G.world.raycast(n.p, d, st + 0.05); if (n.choc && n.age > 0.12) { for (const v of G.vehicles) if (v.alive && v.team !== n.team) { const q = v.hitTest(n.p, d, h ? h.t : st + 0.1); if (q) { hv = q; hv.v = v; } } for (const q of G.soldiers) if (q.alive && q.team !== n.team && !q.vehicle && q.hitTest(n.p, d, st + 0.05)) n.t = 0; if (hv) { n.p.addScaledVector(d, hv.t); n.t = 0; } } if (h && !hv) { if (n.choc && n.age > 0.12) n.t = 0; n.p.copy(h.p).addScaledVector(h.n, 0.06); const k = n.v.dot(h.n); n.v.addScaledVector(h.n, -1.45 * k).multiplyScalar(h.box ? 0.5 : 0.42); if (n.b++ < 4 && sp > 1.5) G.audio.at('dirt', n.p, 0.6); if (n.v.lengthSq() < 0.35) n.v.set(0, 0, 0); } else n.p.addScaledVector(d, st); } const g = G.terrain.height(n.p.x, n.p.z) + 0.04; if (n.p.y < g) { n.p.y = g; if (n.choc && n.age > 0.12) n.t = 0; } n.m.position.copy(n.p); n.m.rotation.x += sp * dt * 3; n.m.rotation.z += sp * dt * 2;
      if (n.t <= 0) { this.nades.splice(i, 1); this.R.scene.remove(n.m); this.eclate(n, hv); }
    }
    for (const m of [...G.world.mines]) { m.arm -= dt; if (m.arm > 0) continue; m.p.y = G.terrain.height(m.p.x, m.p.z) + 0.02; for (const v of G.vehicles) if (v.alive && v.team !== m.team && hyp(v.pos.x - m.p.x, v.pos.z - m.p.z) < v.D.len * 0.45 && Math.abs(v.speed) > 0.2) { v.damage(620, m.s, m.p, 'mine'); v.breakTrack(); this.trip(m); break; } }
    if (this.brOn <= 0) return; this.brOn -= dt; const M = _M, q = _Q; for (let i = 0; i < 90; i++) { const c = this.br[i]; if (c.t <= 0) continue; c.t -= dt; if (c.t <= 0) M.makeScale(0, 0, 0); else { c.v.y -= 9.8 * dt; c.p.addScaledVector(c.v, dt); c.r += dt * 18; const g = G.terrain.height(c.p.x, c.p.z) + 0.01; if (c.p.y < g) { c.p.y = g; c.v.multiplyScalar(0.2); c.v.y = 0; c.r -= dt * 18; } M.compose(c.p, q.setFromEuler(_E.set(c.r, c.r * 0.7, 1.57)), _1); } this.brass.setMatrixAt(i, M); } this.brass.instanceMatrix.needsUpdate = true;
  }
}
