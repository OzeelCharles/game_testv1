// Route en dalles de béton : elle se fissure sous les chenilles et les obus, puis s'ouvre, dalle après dalle. Méthodes ajoutées à World.
import * as THREE from 'three';
import { surf } from './assets.js';
import { Batch } from './mesh.js';
import { G, V, clamp, rand, hyp, rng, lerp } from './core.js';
import { roadZ, nomans, bois } from './carte.js';

const LX = 3, LZ = 3.15, EP = 0.34, PV = 100;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = V(0, 1, 0);
/** Éclat de dalle : polygone épais aux bords cassés. */
function eclat(seed) { const r = rng(seed), s = new THREE.Shape(), n = 6; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + (r() - 0.5) * 0.6, q = 0.34 + r() * 0.24; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false }); g.rotateX(-Math.PI / 2).translate(0, -0.1, 0); return g; }

export const Route = {
  route(r, wuv) {
    const S = this.scene, mat = wuv(surf('cracked_concrete_wall', { color: 0xb6b2a8 }), 0.33, null, true), g = new THREE.BoxGeometry(1, 1, 1);
    this.bt.dalle = new Batch(S, g, mat, 180, { shadow: false }); this.bt.eclat = new Batch(S, eclat(3), surf('cracked_concrete_wall', { color: 0xa09c92 }), 520); this.dalles = []; this.eclats = [];
    for (let x = -117; x < 117; x += LX) { const z0 = roadZ(x + LX / 2), k = (roadZ(x + LX) - roadZ(x)) / LX, yaw = -Math.atan(k), c = Math.cos(yaw), s = Math.sin(yaw); for (const q of [-0.5, 0.5]) this.dalles.push({ x: x + LX / 2 + q * LZ * s, z: z0 + q * LZ * c, yaw, hp: PV, hp0: PV, t: 0.78 + r() * 0.24, rx: (r() - 0.5) * 0.02, rz: (r() - 0.5) * 0.02, i: -1, etat: 2 }); }
    // État au matin de l'attaque : intacte en ville, fissurée au front, déjà ouverte par endroits dans le no man's land
    for (const d of this.dalles) { const n = nomans(d.x), b = bois(d.x) * (d.x < 86), u = r(); d.hp0 = n > 0.5 ? (u < 0.24 ? 0 : u < 0.7 ? 45 : 80) : b > 0.5 ? (u < 0.1 ? 0 : u < 0.45 ? 50 : 90) : u < 0.1 ? 55 : PV; }
    for (const d of this.dalles) this.poseDalle(d, d.hp0, r);
  },
  poseDalle(d, hp, r = Math.random) { if (d.i >= 0) { this.bt.dalle.remove(d.i); d.i = -1; } d.hp = hp; if (hp <= 0) { d.etat = 0; this.seme(d, 3, r); return; } d.etat = hp < 60 ? 1 : 2; d.i = this.bt.dalle.add(this.dalleM(d), this.dalleT(d)); },
  dalleT: d => d.t * (d.etat === 1 ? 0.74 : 1),
  /** La dalle affleure : son dessus dépasse du sol de quelques centimètres, l'épaisseur est enterrée. */
  dalleM(d) { const f = this.fit(d.x, d.z, d.yaw, LX / 2, LZ / 2, 0.4), k = d.etat === 1 ? 2.4 : 1, c = Math.cos(d.yaw), s = Math.sin(d.yaw), n = V(-f.kx * c - f.kz * s + d.rx * k, 1, f.kx * s - f.kz * c + d.rz * k).normalize(); d.m = f.m; return M.compose(V(d.x, f.m + (d.etat === 1 ? 0.05 : 0.075) - EP / 2, d.z), Q.setFromUnitVectors(UP, n).multiply(new THREE.Quaternion().setFromAxisAngle(UP, d.yaw)), V(LX - 0.03, EP, LZ - 0.03)); },
  /** Dalle encore en place sous un point, ou null. */
  dalleEn(x, z) { if (Math.abs(z - roadZ(x)) > 4) return null; const i = clamp(Math.floor((x + 117) / LX), 0, this.dalles.length / 2 - 1) * 2; for (const j of [i, i + 1]) { const d = this.dalles[j]; if (!d?.hp) continue; const c = Math.cos(d.yaw), s = Math.sin(d.yaw), dx = x - d.x, dz = z - d.z; if (Math.abs(dx * c - dz * s) < LX / 2 + 0.1 && Math.abs(dx * s + dz * c) < LZ / 2 + 0.05) return d; } return null; },
  useDalle(d, n) {
    if (d.hp <= 0) return; d.hp -= n; if (d.hp <= 0) { d.hp = 0; d.etat = 0; this.bt.dalle.remove(d.i); d.i = -1; G.terrain.teinte(d.x, d.z, 2, 3, 190); this.seme(d, 4); const p = V(d.x, d.m + 0.2, d.z); G.fx.debris('concrete', p, 8, 4, 0.16); G.fx.splashDust(p, 1, 5); return; }
    if (d.hp < 60 && d.etat === 2) { d.etat = 1; this.bt.dalle.put(d.i, this.dalleM(d)); this.bt.dalle.tint(d.i, this.dalleT(d)); }
  },
  /** Morceaux laissés par une dalle ouverte. */
  seme(d, n, r = Math.random) { for (let k = 0; k < n; k++) { const e = { x: d.x + (r() - 0.5) * 2.6, z: d.z + (r() - 0.5) * 2.8, q: new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5)), s: 0.7 + r() * 0.9 }; e.i = this.bt.eclat.add(this.eclatM(e), 0.7 + r() * 0.3); this.eclats.push(e); if (this.eclats.length > 500) this.bt.eclat.remove(this.eclats.shift().i); } },
  eclatM(e) { const T = G.terrain, y = Math.min(T.height(e.x, e.z), T.height(e.x + 0.3, e.z), T.height(e.x - 0.3, e.z), T.height(e.x, e.z + 0.3), T.height(e.x, e.z - 0.3)); return M.compose(V(e.x, y + 0.05 * e.s, e.z), e.q, V(e.s, e.s, e.s)); },
  /** Le sol a bougé sous la route : dalle en porte-à-faux brisée, morceaux soufflés ou reposés. */
  routeSol(x, z, r) {
    if (Math.abs(z - roadZ(x)) > r + 4.5) return; for (const d of this.dalles) if (d.hp > 0 && hyp(d.x - x, d.z - z) < r + 2.2) { const f = this.fit(d.x, d.z, d.yaw, LX / 2, LZ / 2, 0.4); if (f.gap > 0.32 || Math.abs(f.m - d.m) > 0.22) this.useDalle(d, 1e9); else if (Math.abs(f.m - d.m) + f.gap > 0.1) { this.useDalle(d, 45); if (d.hp > 0) this.bt.dalle.put(d.i, this.dalleM(d)); } }
    for (let i = this.eclats.length - 1; i >= 0; i--) { const e = this.eclats[i], q = hyp(e.x - x, e.z - z); if (q > r + 0.6) continue; if (q < r * 0.45) { this.bt.eclat.remove(e.i); this.eclats.splice(i, 1); } else this.bt.eclat.put(e.i, this.eclatM(e)); }
  },
  /** Souffle sans cratère : la dalle encaisse. */
  routeSouffle(p, r, dmg) { if (Math.abs(p.z - roadZ(p.x)) > r + 4 || dmg < 60) return; for (const d of this.dalles) { const q = hyp(d.x - p.x, d.z - p.z); if (d.hp > 0 && q < r * 0.8 && Math.abs(p.y - d.m) < 2.5) this.useDalle(d, dmg * 0.22 * (1 - q / r)); } },
  /** Passage d'un engin chenillé ou lourd. */
  routeRoule(dt) { for (const v of G.vehicles) { const s = Math.abs(v.speed || 0); if (!v.alive || s < 0.5) continue; const d = this.dalleEn(v.pos.x, v.pos.z); if (d && Math.abs(d.x) < 86) this.useDalle(d, dt * Math.min(s, 8) * (v.D.wheels ? 0.5 : 2.2)); } },
  routeNeuve() { for (const e of this.eclats) this.bt.eclat.remove(e.i); this.eclats.length = 0; const r = rng(77); for (const d of this.dalles) this.poseDalle(d, d.hp0, r); },
  /** Part de la route encore praticable entre les bases, et dalle intacte au hasard pour l'artillerie. */
  routeEtat() { const L = this.dalles.filter(d => Math.abs(d.x) < 84); return L.filter(d => d.hp > 0).length / L.length; },
  routeCible() { const L = this.dalles.filter(d => d.hp > 0 && Math.abs(d.x) < 76); return L.length ? L[(rand(1) ** 1.3 * L.length) | 0] : null; },
};
void lerp;
