// Membres arrachés par les explosions proches. Le membre est dessiné avec le corps commun, tous ses autres os repliés en un point : ni modèle ni programme de plus.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, V, rand, sat, settings } from './core.js';
import { Crowd } from './crowd.js';

const MAX = 14, VIE = 45;
/** Coupe : articulation, os perdus (voir BONES), points du membre, articulation du côté du corps, rayon du moignon. */
const COUPES = [
  { at: 'elL', os: [4], pts: ['elL', 'haL'], par: 'shL', r: 0.05 }, { at: 'elR', os: [6], pts: ['elR', 'haR'], par: 'shR', r: 0.05 },
  { at: 'shL', os: [3, 4], pts: ['shL', 'elL', 'haL'], par: 'N', r: 0.066 }, { at: 'shR', os: [5, 6], pts: ['shR', 'elR', 'haR'], par: 'N', r: 0.066 },
  { at: 'knL', os: [8, 11], pts: ['knL', 'anL', 'toL'], par: 'hipL', r: 0.066 }, { at: 'knR', os: [10, 12], pts: ['knR', 'anR', 'toR'], par: 'hipR', r: 0.066 },
  { at: 'hipL', os: [7, 8, 11], pts: ['hipL', 'knL', 'anL', 'toL'], par: 'P', r: 0.088 }, { at: 'hipR', os: [9, 10, 12], pts: ['hipR', 'knR', 'anR', 'toR'], par: 'P', r: 0.088 },
];
const _a = V();

export const Membres = {
  L: [],
  /** Coupe un ou plusieurs membres du côté de l'explosion p. k : force reçue, 0 à 1. */
  coupe(s, p, k) {
    const b = s.body, J = b.J, n = 1 + (Math.random() < k * 0.75) + (Math.random() < k * 0.3), C = COUPES.map(c => [c, J[c.pts[1]].distanceTo(p) + rand(0.5) + (c.pts.length > 2 && c.par !== 'hipL' && c.par !== 'hipR' ? rand(0.5) : 0)]).sort((x, y) => x[1] - y[1]); b.cut = {}; b.moi = []; let m = 0;
    for (const [c] of C) { if (m >= n) break; if (c.os.some(o => b.cut[o])) continue; m++; for (const o of c.os) b.cut[o] = J[c.at]; b.moi.push([J[c.at], J[c.par], c.r]); this.lance(b, c, p, k, s.vel); }
    G.fx.gerbe(J.P, 18); G.audio.at('flesh', J.P, 1.1, { rate: 0.7, range: 40 });
  },
  lance(b, c, p, k, v0) {
    const J = { C: V() }, pr = {}, cut = {}; for (let i = 0; i < 13; i++) if (!c.os.includes(i)) cut[i] = null; const dir = V().subVectors(b.J[c.pts[1]], p).setY(0).normalize().multiplyScalar(rand(2, 5) * (0.5 + k)).add(V(v0.x * 0.5 + rand(-1, 1), rand(3, 6.5) * (0.5 + k * 0.5), v0.z * 0.5 + rand(-1, 1)));
    for (const n of c.pts) { J[n] = b.J[n].clone(); pr[n] = J[n].clone().addScaledVector(_a.copy(dir).multiplyScalar(rand(0.75, 1.3)), -1 / 60); } for (const i in cut) cut[i] = J[c.at]; J.C.copy(J[c.pts[1]]);
    const m = { J, pr, cut, moi: [[J[c.at], J[c.pts[1]], c.r]], team: b.team, right: b.right.clone(), mesh: { visible: true }, gun: null, dead: true, look: b.look, pts: c.pts, len: c.pts.slice(1).map((n, i) => J[n].distanceTo(J[c.pts[i]])), t: 0, acc: 0, sg: 0, sol: false }; this.L.push(m); Crowd.bodies.add(m); if (this.L.length > MAX) Crowd.bodies.delete(this.L.shift());
  },
  clear() { for (const m of this.L) Crowd.bodies.delete(m); this.L.length = 0; },
  update(dt) {
    for (let i = this.L.length - 1; i >= 0; i--) {
      const m = this.L[i], { J, pr, pts } = m; m.t += dt; if (m.t > VIE) { Crowd.bodies.delete(m); this.L.splice(i, 1); continue; } if (m.t > 5) continue; m.acc = Math.min(m.acc + dt, 0.07);
      while (m.acc >= 1 / 60) {
        m.acc -= 1 / 60; for (const n of pts) { const a = J[n], q = pr[n], { x, y, z } = a, f = m.t > 2 ? 0.9 : 0.992; a.x += (x - q.x) * f; a.y += (y - q.y) * f - 9.8 / 3600; a.z += (z - q.z) * f; q.set(x, y, z); }
        for (let r = 0; r < 4; r++) { for (let j = 1; j < pts.length; j++) { const a = J[pts[j - 1]], q = J[pts[j]], d = _a.subVectors(q, a), l = d.length() || 1e-4; d.multiplyScalar((l - m.len[j - 1]) / l * 0.5); a.add(d); q.sub(d); } if (pts.length > 2) { const a = J[pts[0]], q = J[pts[2]], w = (m.len[0] + m.len[1]) * 0.72, d = _a.subVectors(q, a), l = d.length() || 1e-4; if (l < w) { d.multiplyScalar((l - w) / l * 0.5); a.add(d); q.sub(d); } } }
        for (const n of pts) { const a = J[n], q = pr[n], h = G.world.ground(a.x, a.z, a.y + 0.15, 0.04) + 0.055; if (a.y < h) { a.y = h; q.y = h; q.x += (a.x - q.x) * 0.4; q.z += (a.z - q.z) * 0.4; if (!m.sol) { m.sol = true; G.fx.flaque(a, rand(0.35, 0.6)); G.audio.at('thud', a, 0.25, { range: 22, rate: 1.5 }); } } }
      }
      const y = _a.subVectors(J[pts[1]], J[pts[0]]).normalize(); m.right.addScaledVector(y, -m.right.dot(y)); if (m.right.lengthSq() < 0.01) m.right.set(y.y, y.z, y.x); m.right.normalize(); J.C.copy(J[pts[1]]);
      if (m.t < 1.1 && (m.sg += dt * 26 * sat(1.3 - m.t)) > 1) { m.sg = 0; G.fx.gerbe(J[pts[0]], 1); }
    }
  },
};
/** Moignon : chair sombre irrégulière et bout d'os. */
export function moignonGeo() {
  const g = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed(), h = new THREE.CylinderGeometry(0.26, 0.3, 0.55, 7).translate(0, 0.5, 0).toNonIndexed(), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 + 0.16 * Math.sin(x * 9 + z * 7); P.setXYZ(i, x * k, y * 0.45 * (1 + 0.5 * Math.sin(x * 11 - z * 8)), z * k); } g.computeVertexNormals();
  const col = (q, f) => { const n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(f(q.attributes.position, i), i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; }; return mergeGeometries([col(g, (p, i) => { const k = 0.6 + 0.4 * Math.sin(p.getX(i) * 13 + p.getZ(i) * 17); return [0.17 * k + 0.05, 0.012, 0.01]; }), col(h, () => [0.42, 0.33, 0.25])]);
}
/** L'explosion arrache-t-elle un membre ? */
export const arrache = (k, dmg, d, r) => settings.blood && dmg >= 120 && k > 0.62 && d < r * 0.45 && Math.random() < 0.85;
