// Gestes à la première personne : rechargement propre à chaque arme, culasse, lancer, soins. Les mains, les pièces et les sons suivent la même ligne de temps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, V, clamp, damp, lerp, sat, smooth, rand } from './core.js';
import { keys } from './soldier.js';
import { engin, NADES } from './weapons.js';

const POCHE = [-0.13, -0.44, 0.1], O3 = [0, 0, 0];
/** Famille de gestes, levier d'armement (main gauche) et course. */
const FAM = {
  ak74: { k: 'bascule', ch: [0.012, 0.012, -0.13] }, rpk: { k: 'bascule', ch: [0.012, 0.012, -0.13] }, svd: { k: 'bascule', ch: [0.012, 0.02, -0.12] }, smg: { k: 'droit', ch: [0.012, 0.014, -0.11] }, m4: { k: 'droit', tape: [-0.045, 0.035, -0.07] }, fal: { k: 'droit', ch: [-0.03, 0.05, -0.34], chr: [0, 0, -0.9], claque: true },
  pkm: { k: 'bande' }, rpg: { k: 'roquette' }, p38: { k: 'pistolet', mag: 'service_pistol_magazine_loaded', slide: 'service_pistol_slide_a' }, glock: { k: 'pistolet', slide: 'M' }, m1911: { k: 'pistolet', slide: 'S' }, mp5: { k: 'droit', ch: [-0.02, 0.05, -0.22], claque: true }, l85: { k: 'droit', ch: [0.012, 0.03, 0.02] }, vss: { k: 'bascule', ch: [0.012, 0.02, -0.1] }, benelli: { k: 'cartouche' }, mosin: { k: 'lame', verrou: ['bolt_action_rifle_7_62_bolt_a', 'bolt_action_rifle_7_62_bolt_b'] }, shotgun: { k: 'cartouche' },
};

/**
 * Ligne de temps d'un rechargement, t de 0 à 1. h, hr : main gauche ; w : 1 quand elle tient le chargeur ; m, mr : chargeur ; g, r : arme ; b : culasse reculée ; c : couvercle ou accessoire.
 * E : sons [instant, nom, volume, hauteur]. vide : le chargeur était vide, il faut réarmer.
 */
function plan(id, vide, g0, m0) {
  const F = FAM[id], K = [], E = [], L = [g0.x, g0.y, g0.z], M = [-0.005, m0[1] - 0.03, -m0[0] + 0.015]; let p = { h: L, hr: O3, w: 0, m: O3, mr: O3, g: O3, r: O3, b: 0, c: 0 };
  const at = (t, o = {}) => { p = { ...p, ...o }; K.push([t, p.h, p.hr, p.w, p.m, p.mr, p.g, p.r, p.b, p.c]); }, snd = (...e) => E.push(e); at(0);
  const fin = t => { at(t, { h: L, hr: O3, g: [0, 0.01, 0], r: [0.05, 0.03, 0.05] }); at(1, { g: O3, r: O3 }); };
  // Réarmement : la main tire le levier, le laisse claquer
  const arme = (t0, d) => { if (!F.ch) return; const [x, y, z] = F.ch; at(t0, { h: [x, y, z], hr: F.chr || [0, 0, 0.1], w: 0, r: [0.1, 0.04, 0.3], g: [-0.01, 0.045, 0.02] }); at(t0 + d * 0.42, { h: [x, y, z + 0.09], g: [-0.01, 0.045, 0.035], r: [0.13, 0.02, 0.27], b: 1 }); snd(t0 + d * 0.3, 'click', 0.7, 0.8); at(t0 + d * 0.6, { h: [x - 0.02, y - 0.02, z + 0.12], b: 0, g: [-0.005, 0.045, 0.005], r: [0.07, 0.05, 0.3] }); snd(t0 + d * 0.5, 'clack', 0.85, 0.95); };
  if (F.k === 'bascule' || F.k === 'droit') {
    const B = F.k === 'bascule', a = vide ? 0.84 : 1, T = t => t * a, tilt = { g: [-0.05, 0.115, 0.0], r: [0.3, 0.16, -0.5] };
    if (F.claque && vide) { at(0.09, { h: [F.ch[0], F.ch[1], F.ch[2]], hr: F.chr, g: [-0.01, 0.03, 0.02], r: [0.1, -0.05, -0.1] }); at(0.15, { h: [F.ch[0], F.ch[1] + 0.012, F.ch[2] + 0.085] }); snd(0.13, 'click', 0.7, 0.8); } // G3 : levier bloqué en arrière d'abord
    at(T(F.claque && vide ? 0.24 : 0.13), { h: M, hr: [0.25, 0, 0.1], w: 1, ...tilt }); at(T(F.claque && vide ? 0.28 : 0.2), { r: [0.33, 0.18, -0.55] }); snd(T(F.claque && vide ? 0.27 : 0.19), 'click', 0.6, 1.1);
    at(T(0.31), { m: B ? [0, -0.02, -0.02] : [0, -0.07, 0.005], mr: B ? [-0.55, 0, 0] : [0.06, 0, 0], r: [0.27, 0.14, -0.44] }); snd(T(0.24), 'build', 0.25, 2.1); at(T(0.42), { m: [-0.13, -0.4, 0.1], mr: [B ? -0.8 : 0.2, 0, 0.5], hr: [0.3, 0, 0.4], r: [0.26, 0.16, -0.4], c: 1 }); snd(T(0.46), 'step2', 0.3, 1.9); at(T(0.5), {});
    at(T(0.62), { m: B ? [-0.005, -0.035, -0.022] : [0.0, -0.075, 0.006], mr: B ? [-0.5, 0, 0] : [0.05, 0, 0.03], hr: [0.25, 0, 0.1], r: [0.32, 0.18, -0.54], c: 0 }); snd(T(0.63), 'click', 0.4, 0.7); at(T(0.67), { m: B ? [0, -0.006, -0.006] : [0, -0.03, 0.002], mr: B ? [-0.34, 0, 0] : [0.02, 0, 0] }); at(T(0.73), { m: O3, mr: O3, g: [-0.05, 0.14, 0.0], r: [0.25, 0.15, -0.46] }); snd(T(0.72), 'clack', 0.8, 0.82);
    if (!vide) { at(T(0.78), { w: 1, ...tilt }); fin(0.94); }
    else if (F.claque) { at(0.74, { w: 0, h: [F.ch[0] - 0.03, F.ch[1] + 0.07, F.ch[2] + 0.05], hr: [0.2, 0, -1.1], g: [-0.01, 0.03, 0.02], r: [0.08, 0, 0.05] }); at(0.8, { h: [F.ch[0] - 0.01, F.ch[1] - 0.02, F.ch[2] + 0.06], g: [0, 0.015, 0.0], r: [0.02, 0, 0.0] }); snd(0.79, 'clack', 1, 0.9); fin(0.95); }
    else if (F.tape) { at(0.76, { w: 0, h: [F.tape[0] - 0.04, F.tape[1] - 0.02, F.tape[2]], hr: [0, 0, -1.25], r: [0.12, 0.2, 0.2], g: [-0.01, 0.045, 0.02] }); at(0.805, { h: F.tape, g: [0.008, 0.045, 0.02], r: [0.11, 0.15, 0.17], b: 1 }); snd(0.8, 'clack', 0.9, 1.15); at(0.84, { h: [F.tape[0] - 0.03, F.tape[1] - 0.03, F.tape[2]], b: 0 }); fin(0.95); }
    else { arme(0.74, 0.2); fin(0.96); }
  } else if (F.k === 'pistolet') {
    const b = vide ? 1 : 0; p.b = b; K.length = 0; at(0); at(0.1, { g: [-0.05, 0.09, 0.0], r: [0.5, 0.12, -0.45], h: [-0.03, -0.12, 0.02] }); snd(0.1, 'click', 0.7, 1.25); at(0.24, { m: [-0.01, -0.16, 0.05], mr: [0.3, 0, 0.1], h: [-0.1, -0.36, 0.08], c: 1 }); at(0.32, { m: [-0.02, -0.5, 0.08], mr: [0.8, 0, 0.3], h: POCHE }); snd(0.3, 'step1', 0.3, 2); at(0.36, { m: [-0.12, -0.38, 0.08], mr: [0.2, 0, 0.3] });
    at(0.56, { w: 1, m: [-0.005, -0.1, 0.02], mr: [0.1, 0, 0], hr: [0.3, 0, 0.2], r: [0.55, 0.14, -0.5], c: 0 }); at(0.63, { m: O3, mr: O3, g: [-0.05, 0.12, 0.0], r: [0.45, 0.1, -0.42] }); snd(0.62, 'clack', 0.75, 1.15); at(0.69, { g: [-0.04, 0.085, 0.0] });
    if (vide) { at(0.77, { w: 0, h: [-0.03, 0.02, 0.0], hr: [0, 0, -0.9], r: [0.12, 0.08, 0.1] }); at(0.81, { b: 0, g: [0, 0.03, 0.0], r: [0.02, 0.04, 0.05] }); snd(0.8, 'clack', 0.9, 1.35); } at(0.94, { w: 0, h: L, hr: O3, g: [0, 0.01, 0], r: [0.03, 0.02, 0.03] }); at(1, { g: O3, r: O3 });
  } else if (F.k === 'bande') {
    const T = [-0.05, 0.075, -0.1]; at(0.07, { h: T, hr: [0, 0, -1.2], g: [-0.03, 0.02, 0.02], r: [0.12, 0.12, 0.1] }); snd(0.08, 'click', 0.8, 0.7); at(0.14, { h: [-0.06, 0.2, -0.0], c: 1, r: [0.16, 0.14, 0.14] }); snd(0.13, 'clack', 0.6, 0.7);
    at(0.21, { h: [-0.07, -0.13, -0.08], hr: [0.1, 0, 0.1], w: 0 }); at(0.24, { w: 1, r: [0.14, 0.2, 0.28], g: [-0.02, 0.05, 0.02] }); snd(0.25, 'click', 0.7, 0.9); at(0.34, { m: [-0.2, -0.42, 0.1], mr: [0, 0, 0.5] }); snd(0.38, 'build', 0.35, 1.5); at(0.41, {}); at(0.53, { m: [-0.02, -0.05, 0.01], mr: [0, 0, 0.12] }); at(0.57, { m: O3, mr: O3, g: [-0.02, 0.07, 0.02] }); snd(0.565, 'clack', 0.8, 0.7);
    at(0.64, { w: 0, h: [-0.07, 0.06, -0.09], hr: [0, 0, -1.0], r: [0.12, 0.14, 0.16], g: [-0.02, 0.03, 0.02] }); snd(0.64, 'step2', 0.35, 2.2); at(0.69, { h: [-0.03, 0.065, -0.09] }); snd(0.69, 'click', 0.5, 1.5); at(0.73, { h: [-0.06, 0.2, -0.02] }); at(0.785, { h: [-0.035, 0.08, -0.08], c: 0, g: [-0.01, 0.005, 0.02], r: [0.06, 0.06, 0.06] }); snd(0.78, 'clack', 1, 0.75);
    at(0.85, { h: [0.015, -0.005, -0.12], hr: [0, 0, 0.15], g: [-0.01, 0.045, 0.02], r: [0.1, 0.05, 0.3] }); at(0.895, { h: [0.015, -0.005, -0.02], g: [-0.01, 0.045, 0.04] }); snd(0.885, 'click', 0.9, 0.6); at(0.92, { h: [0, -0.02, -0.1], g: [-0.01, 0.04, 0.0] }); snd(0.915, 'clack', 1, 0.7); at(0.97, { h: L, hr: O3, r: [0.03, 0.02, 0.03], g: [0, 0.01, 0] }); at(1, { g: O3, r: O3 });
  } else if (F.k === 'roquette') {
    const Q = [-0.005, -0.005, -0.34]; at(0.1, { h: POCHE, g: [-0.03, 0.03, 0.06], r: [0.14, 0.3, 0.1], m: [-0.3, -0.5, 0.2], mr: [0.6, 0.5, 0] }); snd(0.14, 'step1', 0.4, 1.6); at(0.24, {}); at(0.26, { w: 1 }); at(0.44, { m: [-0.16, -0.16, -0.36], mr: [0.25, 0.35, 0], r: [0.1, 0.34, 0.06] }); at(0.56, { m: [0, 0, -0.4], mr: [0, 0, 0.9], r: [0.12, 0.28, 0.04] }); snd(0.57, 'click', 0.6, 0.8); at(0.7, { m: [0, 0, -0.01], g: [-0.03, 0.03, 0.09] }); snd(0.66, 'build', 0.5, 1.3); at(0.77, { m: O3, mr: O3 }); snd(0.77, 'clack', 0.8, 0.8); at(0.84, { w: 1 }); void Q; fin(0.95); snd(0.92, 'click', 0.8, 1.2);
  } else if (F.k === 'lame') {
    at(0.08, { g: [-0.02, 0.0, 0.03], r: [0.12, 0.06, 0.02] }); at(0.2, { b: 1, h: POCHE }); snd(0.1, 'click', 0.8, 0.8); snd(0.18, 'clack', 0.7, 0.85); at(0.3, { c: 1 }); at(0.46, { h: [-0.045, 0.1, -0.12], hr: [0, 0, -1.1], r: [0.16, 0.04, -0.04] }); snd(0.46, 'click', 0.7, 1); at(0.52, {}); at(0.64, { h: [-0.04, 0.045, -0.12], c: 2, g: [-0.02, -0.018, 0.03] }); snd(0.55, 'click', 0.6, 1.3); snd(0.59, 'click', 0.6, 1.35); snd(0.63, 'click', 0.7, 1.4); at(0.72, { h: [-0.1, 0.1, -0.08], c: 3, g: [-0.02, 0, 0.03] }); at(0.84, { b: 0, h: L, hr: O3, r: [0.1, 0.05, 0.02] }); snd(0.8, 'clack', 0.9, 0.9); at(1, { g: O3, r: O3 });
  } else { // cartouche : une boucle par cartouche, l'arme reste couchée (voir applique)
    const Q = [0.0, -0.045, -0.06]; K.length = 0; p.h = [0, -0.1, -0.03]; at(0, { hr: [0.3, 0, 0.1] }); at(0.34, { h: [-0.11, -0.34, 0.1], hr: [0.2, 0, 0.5] }); at(0.38, { c: 1 }); at(0.68, { h: Q, hr: [0.3, 0, 0.1] }); at(0.86, { h: [0, -0.035, -0.115], c: 2 }); snd(0.8, 'click', 0.8, 0.75); at(1, { h: [0, -0.1, -0.03], c: 0 }); snd(0.6, 'step2', 0.2, 2.4);
  }
  return { K, E };
}

// ---------- Accessoires tenus en main ----------
let PR;
function props() {
  if (PR) return PR; const met = (color, metalness = 0.5, roughness = 0.5) => new THREE.MeshStandardMaterial({ color, metalness, roughness }), cy = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), laiton = met(0xb98a3a, 0.9, 0.35), vert = met(0x3d4430, 0.3, 0.65), noir = met(0x1d1e1e, 0.6, 0.5);
  const mk = (...L) => { const g = new THREE.Group(); for (const [geo, m] of L) g.add(new THREE.Mesh(geo, m)); return g; }, b = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), acier = met(0x4a4e52, 0.7, 0.42);
  PR = {
    cartouche: mk([cy(0.0105, 0.0105, 0.05).rotateX(Math.PI / 2), met(0x8f2018, 0.05, 0.6)], [cy(0.0112, 0.0112, 0.014).rotateX(Math.PI / 2).translate(0, 0, 0.03), laiton]),
    lame: mk([mergeGeometries(Array.from({ length: 5 }, (_, i) => mergeGeometries([cy(0.0055, 0.0055, 0.052, 9), cy(0.0025, 0.0042, 0.02, 9).translate(0, 0.036, 0)]).rotateX(-Math.PI / 2).translate(0, i * 0.0125 - 0.025, 0))), laiton], [b(0.014, 0.07, 0.004, 0, 0, 0.027), noir]),
    couvercle: mk([mergeGeometries([b(0.05, 0.014, 0.17, 0, 0.003, 0.088), b(0.034, 0.006, 0.14, 0, 0.0125, 0.088)]), acier]),
    chargeur: mk([b(0.0155, 0.1, 0.032, 0, -0.045, 0.012), noir]),
    ...Object.fromEntries([...Object.keys(NADES), 'smoke'].map(k => [k, engin(k)])),
    piqure: mk([cy(0.0095, 0.0095, 0.1), met(0xb7b29c, 0.05, 0.55)], [cy(0.0105, 0.0105, 0.028).translate(0, -0.05, 0), met(0xb0401c, 0.05, 0.6)], [cy(0.0012, 0.0012, 0.03, 6).translate(0, -0.078, 0), noir]),
  }; return PR;
}
/** Tout ce que les gestes peuvent montrer, pour le préchauffage. */
export const accessoires = () => Object.values(props());

const _P = new THREE.Matrix4(), _X = new THREE.Matrix4(), _Y = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = V(), _u = V(1, 1, 1), _a = V(), _b = V();
/** Pièce mobile : matrices du parent et de repos, pour la déplacer dans le repère de l'arme. */
function piece(gun, o) { if (!o) return null; const P = new THREE.Matrix4(); for (let q = o.parent; q && q !== gun; q = q.parent) { q.updateMatrix(); P.premultiply(q.matrix); } o.updateMatrix(); return { o, P, I: P.clone().invert(), B: o.matrix.clone() }; }
function bouge(c, d, r, piv) { _X.compose(_a.set(...d).add(piv), _q.setFromEuler(_e.set(...r)), _u).multiply(_Y.makeTranslation(-piv.x, -piv.y, -piv.z)); _P.multiplyMatrices(c.I, _X).multiply(c.P).multiply(c.B).decompose(c.o.position, c.o.quaternion, _s); }
const ZERO = V();

export class Gestes {
  /** P : joueur ; ses mains et son groupe d'arme existent déjà. */
  constructor(P) { this.P = P; this.pl = {}; this.act = new THREE.Group(); this.ah = { r: P.hands.r.clone(), l: P.hands.l.clone() }; this.act.add(this.ah.r, this.ah.l); this.act.visible = false; P.R.vmScene.add(this.act); this.lp = V(); this.lr = V(); this.tl = 0; this.rl0 = 0; }
  /** Nouvelle arme en main : repère les pièces mobiles. */
  equip(gun, id) {
    const F = (this.F = FAM[id]); this.id = id; this.gun = gun; this.on = false; this.tl = 0; this.rl0 = 0; const P = props(); for (const k of ['couvercle', 'chargeur', 'cartouche', 'lame']) P[k].removeFromParent(); this.mag = this.slide = this.ver = null; if (!F) return;
    let K = gun.getObjectByName(F.mag || 'K') || null; if (K && !K.isMesh && !K.children.length && id !== 'glock') K = null; /* magasin tubulaire : rien d'amovible */ if (id === 'glock') { P.chargeur.position.set(0, 0, 0); K.add(P.chargeur); } this.mag = piece(gun, K); this.slide = piece(gun, F.slide && gun.getObjectByName(F.slide)); this.ver = F.verrou?.map(n => piece(gun, gun.getObjectByName(n))).filter(Boolean); if (this.ver && !this.ver.length) this.ver = null;
    if (K) { K.visible = true; const b = new THREE.Box3(), g0 = K.isMesh ? K : K.children[0], g = g0.geometry; g.computeBoundingBox(); b.copy(g.boundingBox); this.piv = F.k === 'bascule' ? V(0, b.max.y, b.min.z) : V(0, 0, 0); } if (id === 'pkm') { this.cv = P.couvercle; gun.add(this.cv); } else this.cv = null;
  }
  /** Retire l'arme des yeux et joue un son au bon moment. */
  sons(E, a, b) { for (const [t, n, v, r] of E) if (t > a && t <= b) G.audio.ui(n, v * 0.75, r * rand(0.97, 1.03)); }

  /** Pose mains et pièces pour cette image. Renvoie le décalage de l'arme { g, r }. */
  applique(dt, rl, tir) {
    const P = this.P, s = P.s, w = s.W, F = this.F, L = P.hands.l, R = P.hands.r, gun = this.gun, ud = gun.userData, out = { g: O3, r: O3 }; if (!F || !P.lh) return out; R.position.set(0, 0, 0); R.rotation.set(0, 0, 0); let h = [P.lh.x, P.lh.y, P.lh.z], hr = O3, b = 0, c = 0, m = O3, mr = O3, actif = false; const PRP = props();
    if (rl > 0) {
      const vide = !!s.rlV, k = this.id + vide, pn = (this.pl[k] ||= plan(this.id, vide, P.lh, ud.mag)); if (rl < this.rl0 - 0.02 || !this.on) this.rl0 = 0; const K = keys(pn.K, rl); this.sons(pn.E, this.rl0, rl); let wt; [h, hr, wt, m, mr, out.g, out.r, b, c] = K; actif = true;
      if (F.k === 'bascule' || F.k === 'droit' || F.k === 'pistolet') { if (vide && this.rl0 < 0.3 && rl >= 0.3) this.jette(); }
      if (wt > 0.01 && this.mag) { const M = _b.set(-0.005, ud.mag[1] - 0.03, -ud.mag[0] + 0.015); if (F.k === 'roquette') M.set(-0.02, ud.mag[1] - 0.02, -0.2); if (F.k === 'bande') M.set(-0.06, -0.14, -0.1); _a.copy(M).sub(this.piv).applyEuler(_e.set(...mr)).add(this.piv); h = [lerp(h[0], _a.x + m[0], wt), lerp(h[1], _a.y + m[1], wt), lerp(h[2], _a.z + m[2], wt)]; }
      this.rl0 = rl;
    } else this.rl0 = 0; this.on = actif;
    // Cartouche par cartouche : l'arme reste inclinée d'une cartouche à l'autre
    this.tl = damp(this.tl, w.shell && actif ? 1 : 0, 9, dt); if (this.tl > 0.01) { const q = this.tl; out.g = [-0.02 * q, 0.05 * q, 0.02 * q]; out.r = [0.2 * q, 0.3 * q, 0.62 * q]; }
    const ca = PRP.cartouche; if (w.shell) { const v = actif && c > 0.5 && c < 1.9; if (v && ca.parent !== L) L.add(ca); ca.visible = v; ca.position.set(0.0, 0.006, -0.05); }
    // Chargeur, roquette, caisse de bande
    if (this.mag) { if (w.pump) bouge(this.mag, [0, 0, tir * 0.09], O3, ZERO); else bouge(this.mag, m, mr, this.piv); this.mag.o.visible = F.k === 'roquette' ? s.w.ammo > 0 || rl > 0.24 : true; }
    if (w.pump && tir) h = [h[0], h[1], h[2] + tir * 0.09];
    // Glissière : recule à chaque coup, reste ouverte sur chargeur vide
    if (this.slide) { const q = rl > 0 ? b : s.w.ammo === 0 ? 1 : sat((P.vmKick || 0) * 1.1 - 0.15); bouge(this.slide, [0, 0, q * 0.032], O3, ZERO); }
    // Verrou : levée, recul, avance, baissée ; la main droite l'accompagne
    if (this.ver) { let lv = 0, bk = 0, mn = 0; if (rl > 0) { lv = sat(b * 2.2); bk = sat(b * 1.9 - 0.9); mn = smooth(0.02, 0.09, rl) * (1 - smooth(0.2, 0.28, rl)) + smooth(0.68, 0.74, rl) * (1 - smooth(0.9, 0.98, rl)); } else if (P.pumpT > 0) { const k = sat(1 - P.pumpT / P.pumpM); lv = smooth(0.16, 0.3, k) * (1 - smooth(0.72, 0.84, k)); bk = smooth(0.3, 0.48, k) * (1 - smooth(0.52, 0.72, k)); mn = smooth(0, 0.16, k) * (1 - smooth(0.84, 1, k)); out.r = [0.05 * mn, 0.02, -0.1 * mn]; }
      const C = _b.set(0, 0.05, 0).clone(); for (const v of this.ver) bouge(v, [0, 0, bk * 0.085], [0, 0, lv * 1.05], C); if (mn) { R.position.set(0.03 * mn, (0.062 + lv * 0.03) * mn, (-0.035 + bk * 0.085) * mn); R.rotation.set(0, 0, 0.35 * mn + lv * 0.35); } const la = PRP.lame, v = rl > 0 && c > 0.9 && c < 2.6; if (v && la.parent !== gun) gun.add(la); la.visible = v; if (v) { const q = smooth(0.52, 0.64, rl); if (rl < 0.46) la.position.set(h[0] + 0.045, h[1] - 0.01, h[2]); else la.position.set(0, lerp(0.095, 0.045, q), -0.12); } }
    if (this.cv) { this.cv.position.set(0, 0.062, -0.235); this.cv.rotation.x = -1.15 * (rl > 0 ? c : 0); }
    // Main gauche lissée : une interruption ne la fait pas sauter
    const k = actif || this.lp.distanceToSquared(_a.set(...h)) > 1e-5 ? 1 - Math.exp(-dt * (actif ? 34 : 15)) : 1; this.lp.lerp(_a.set(...h), k); this.lr.lerp(_b.set(...hr), k); L.position.copy(this.lp); L.rotation.set(this.lr.x, this.lr.y, this.lr.z); return out;
  }
  pose0() { const h = this.P.lh; if (h) { this.lp.copy(h); this.lr.set(0, 0, 0); } }
  /** Le chargeur vide tombe au sol, à côté du joueur. */
  jette() { const c = this.P.cam, r = V(1, 0, 0).applyQuaternion(c.quaternion), f = V(0, 0, -1).applyQuaternion(c.quaternion).setY(0).normalize(), p = c.position.clone().addScaledVector(r, 0.05).addScaledVector(f, 0.35); p.y -= 0.35; G.fx.bit('metal', p, 0.028, this.F.k === 'pistolet' ? 0.11 : 0.17, 0.065, r.multiplyScalar(-0.6).addScaledVector(f, 0.4).setY(-0.4)); G.combat.after(0.45, () => G.audio.at('step3', this.P.s.pos, 0.5, { rate: 1.7, range: 14 })); }

  /** Gestes sans arme : grenade, piqûre, compression. Renvoie true si l'arme doit être cachée. */
  mains(dt) {
    const P = this.P, s = P.s, A = this.act, { l, r } = this.ah, pr = props(), med = P.medT > 0, toss = P.toss > 0, rez = s.healing; A.visible = med || toss || rez; if (!A.visible) { this.p0 = false; return false; } const first = !this.p0; this.p0 = true; const show = k => { for (const n of [...Object.keys(NADES), 'smoke', 'piqure']) { const o = pr[n]; if (n === k) { if (o.parent !== r) r.add(o); o.visible = true; } else if (o.parent === r) o.visible = false; } };
    A.position.set(Math.sin(P.bob) * 0.01, -Math.abs(Math.cos(P.bob)) * 0.01, 0); A.rotation.set(0, 0, 0); let T;
    if (toss) { // goupille, armé du bras, lancer
      const k = clamp(1 - P.toss / P.tossM, 0, 1); T = keys(LANCER, k); show(P.held ? P.held : null); if (P.held) pr[P.held].position.set(0.01, P.held === 'molotov' ? 0.01 : -0.02, -0.045); if (!this.gp && k > 0.24) { this.gp = true; G.audio.ui('click', 0.9, 1.5); } if (k < 0.2) this.gp = false; if (!this.lc && k > 0.52) { this.lc = true; G.audio.ui('step0', 0.5, 1.5); } if (k < 0.3) this.lc = false;
    } else if (rez) { const q = Math.sin(G.time * 9) * 0.5 + 0.5; T = [[-0.045, -0.235 - q * 0.035, -0.5], [-0.5, 0.35, -0.5], [0.05, -0.2 - q * 0.035, -0.5], [-0.9, -0.5, 0.75]]; show(null); }
    else { const k = 1 - P.medT / 1.6; T = keys(PIQURE, k); show('piqure'); pr.piqure.position.set(0.0, -0.05, -0.045); pr.piqure.rotation.set(0, 0, 0.2); if (!this.pq && k > 0.4) { this.pq = true; G.audio.ui('click', 0.9, 0.8); G.audio.ui('souffle', 0.5, 1.15); P.trauma = Math.min(0.4, P.trauma + 0.16); } if (k < 0.3) this.pq = false; }
    const k = first ? 1 : 1 - Math.exp(-dt * 24); _a.set(...T[0]); l.position.lerp(_a, k); _a.set(...T[2]); r.position.lerp(_a, k); _q.setFromEuler(_e.set(...T[1])); l.quaternion.slerp(_q, k); _q.setFromEuler(_e.set(...T[3])); r.quaternion.slerp(_q, k); return true;
  }
}
/** [t, main gauche, rotation, main droite, rotation], repère de la caméra. */
const LANCER = [[0, [-0.16, -0.42, -0.34], [0, 0, 0], [0.16, -0.44, -0.32], [0, 0, 0]], [0.2, [-0.035, -0.12, -0.4], [0, 0, -0.9], [0.045, -0.13, -0.4], [0.1, 0.1, 0.2]], [0.32, [-0.16, -0.16, -0.36], [0, 0.2, -1.1], [0.07, -0.13, -0.39], [0.1, 0, 0]], [0.46, [-0.15, -0.3, -0.36], [0, 0, -0.7], [0.2, 0.05, -0.22], [0.9, 0, -0.3]], [0.62, [-0.16, -0.36, -0.3], [0, 0, -0.3], [0.06, 0.02, -0.6], [-0.7, 0.2, 0.1]], [0.78, [-0.16, -0.44, -0.3], [0, 0, 0], [0.0, -0.24, -0.58], [-1.1, 0.3, 0.2]], [1, [-0.16, -0.5, -0.3], [0, 0, 0], [0.12, -0.5, -0.4], [-0.4, 0, 0]]];
const PIQURE = [[0, [-0.1, -0.46, -0.3], [0, 0, 0], [0.2, -0.46, -0.3], [0, 0, 0]], [0.18, [0.0, -0.2, -0.42], [0.35, 1.0, 0.1], [0.16, -0.07, -0.4], [0.2, 0.2, 0.1]], [0.34, [0.0, -0.2, -0.42], [0.35, 1.0, 0.1], [0.1, -0.03, -0.36], [0.1, 0.3, 0.3]], [0.41, [0.0, -0.212, -0.42], [0.35, 1.0, 0.1], [0.055, -0.125, -0.33], [0.1, 0.3, 0.35]], [0.74, [0.0, -0.208, -0.42], [0.35, 1.0, 0.1], [0.055, -0.121, -0.33], [0.1, 0.3, 0.35]], [0.84, [-0.02, -0.22, -0.41], [0.3, 0.8, 0], [0.16, -0.05, -0.35], [0.1, 0.1, 0]], [1, [-0.1, -0.48, -0.3], [0, 0, 0], [0.26, -0.44, -0.3], [0, 0, 0]]];
