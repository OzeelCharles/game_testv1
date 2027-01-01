// Véhicules à roues : 4×4 à mitrailleuse et camion-canon. Géométries fondues par matière, roues instanciées.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { A } from './assets.js';
import { V, clamp, damp, lerp } from './core.js';
import { caster, fuse, shadowProxy } from './mesh.js';
import { gunFar } from './weapons.js';

const cyl = (a, b, h, n, x, y, z, rx = 0, rz = 0) => new THREE.CylinderGeometry(a, b, h, n).applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), V(1, 1, 1)));
/** Tube coudé passant par des points. */
const tube = (pts, r, n = 14) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'catmullrom', 0.12), n, r, 6);
/** Arc de garde-boue : bande épaisse suivant la roue, extrudée sur sa largeur. */
function aile(z, y, r, w, x, a0 = 0.12, a1 = Math.PI - 0.12, e = 0.05) { const s = new THREE.Shape(), n = 12; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } for (let i = n; i >= 0; i--) { const a = lerp(a0, a1, i / n); s.lineTo(Math.cos(a) * (r + e), Math.sin(a) * (r + e)); } return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2).translate(x, y, z); }
/** Vitre posée sur un plan incliné (rx) ou sur un flanc (ry). */
const pane = (w, h, x, y, z, rx = 0, ry = 0) => new THREE.BoxGeometry(w, h, 0.02).applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), V(1, 1, 1)));

/** Pièces d'un véhicule à roues. k : outils de vehicle.js. Renvoie H caisse, T affût, N canon, D et TD parties sombres, G vitres, S bêche. */
export function geosRoues(type, { plate, bx, cz, cx, M, cable }) {
  const H = [], T = [], N = [], D = [], TD = [], Gl = [], S = [];
  if (type === 'light') {
    // Capot, cabine, portes renforcées de tôle, benne
    H.push(plate([[2.2, 0.6], [2.24, 0.92], [2.12, 1.06], [0.9, 1.17], [0.86, 0.6]], 1.36), plate([[0.98, 0.5], [0.98, 1.14], [0.56, 1.76], [0.4, 1.83], [-0.38, 1.83], [-0.5, 1.74], [-0.52, 0.5]], 1.66, 0, 0.045));
    for (const s of [-1, 1]) {
      H.push(plate([[2.2, 0.72], [2.16, 0.98], [1.9, 1.05], [0.9, 1.08], [0.92, 0.56], [0.95, 0.62], [1.02, 0.84], [1.2, 0.97], [1.5, 0.97], [1.7, 0.84], [1.78, 0.62]], 0.3, s * 0.82)); // ailes avant
      H.push(plate([[-0.55, 0.52], [-0.55, 1.26], [-2.36, 1.26], [-2.36, 0.68], [-1.82, 0.62], [-1.74, 0.82], [-1.55, 0.95], [-1.15, 0.95], [-0.96, 0.82], [-0.88, 0.6]], 0.07, s * 0.93)); // flancs de benne
      H.push(bx(0.03, 0.5, 1.02, s * 0.865, 0.83, -0.22), bx(0.02, 0.36, 0.9, s * 0.885, 0.84, -0.22)); D.push(bx(0.03, 0.035, 0.14, s * 0.895, 1.06, 0.14)); Gl.push(pane(0.46, 0.44, s * 0.84, 1.42, -0.33, 0, Math.PI / 2), pane(0.3, 0.4, s * 0.842, 1.42, 0.16, 0, Math.PI / 2));
      for (let i = 0; i < 5; i++) D.push(cx(0.014, 0.02, s * 0.895, 0.68 + (i & 1) * 0.3, -0.62 + i * 0.2, 6)); // rivets
      D.push(aile(-1.35, 0.42, 0.52, 0.16, s * 0.97, 0.05, Math.PI - 0.05, 0.03), aile(1.35, 0.42, 0.52, 0.16, s * 0.98, 0.05, Math.PI - 0.05, 0.03), tube([[s * 0.99, 0.42, -0.72], [s * 1.0, 0.4, 0.0], [s * 0.99, 0.42, 0.72]], 0.035), bx(0.14, 0.2, 0.05, s * 1.03, 1.3, -0.84), tube([[s * 0.86, 1.2, -0.84], [s * 1.02, 1.24, -0.84]], 0.012));
      D.push(cyl(0.11, 0.11, 0.07, 14, s * 0.6, 0.86, -2.25, Math.PI / 2)); Gl.push(new THREE.SphereGeometry(0.095, 12, 6, 0, 6.3, 0, 1.2).rotateX(-Math.PI / 2).translate(s * 0.6, 0.86, -2.25)); D.push(bx(0.12, 0.08, 0.03, s * 0.84, 0.8, 2.38), bx(0.3, 0.3, 0.02, s * 0.84, 0.36, 1.98));
    }
    H.push(bx(1.84, 0.06, 1.84, 0, 0.84, 1.45), bx(1.84, 0.44, 0.06, 0, 1.05, 2.36), bx(1.84, 0.5, 0.05, 0, 1.06, 0.56)); for (const s of [-1, 1]) D.push(tube([[s * 0.86, 1.2, 0.62], [s * 0.86, 1.96, 0.62]], 0.03), tube([[s * 0.86, 1.9, 0.62], [s * 0.86, 1.3, 1.25]], 0.02)); D.push(tube([[-0.86, 1.94, 0.62], [0.86, 1.94, 0.62]], 0.03)); // arceau
    Gl.push(pane(1.42, 0.62, 0, 1.455, -0.775, 0.593), pane(1.2, 0.34, 0, 1.5, 0.53)); D.push(bx(0.03, 0.66, 0.03, 0, 1.455, -0.79, 0.593)); for (const x of [-0.35, 0.35]) D.push(bx(0.5, 0.012, 0.014, x, 1.24, -0.94, 0.593, 0, 0.16));
    // Calandre, pare-buffle, treuil, schnorchel, échappement, châssis
    for (let i = 0; i < 9; i++) D.push(bx(0.028, 0.22, 0.03, -0.36 + i * 0.09, 0.86, -2.25)); D.push(bx(1.86, 0.16, 0.14, 0, 0.56, -2.34), cx(0.07, 0.34, 0, 0.66, -2.36, 12), tube([[-0.5, 0.56, -2.42], [-0.46, 1.02, -2.4], [0.46, 1.02, -2.4], [0.5, 0.56, -2.42]], 0.028), tube([[-0.16, 0.6, -2.42], [-0.16, 1.02, -2.4]], 0.02), tube([[0.16, 0.6, -2.42], [0.16, 1.02, -2.4]], 0.02));
    D.push(tube([[0.72, 0.98, -1.45], [0.8, 1.12, -0.95], [0.82, 1.86, -0.52]], 0.035), cyl(0.06, 0.05, 0.13, 10, 0.82, 1.92, -0.5), tube([[0.5, 0.42, 0.2], [0.55, 0.4, 1.6], [0.72, 0.42, 2.44]], 0.032), bx(0.1, 0.13, 4.2, -0.42, 0.5, 0), bx(0.1, 0.13, 4.2, 0.42, 0.5, 0), cx(0.05, 1.5, 0, 0.42, -1.35), cx(0.05, 1.5, 0, 0.42, 1.35), cyl(0.12, 0.12, 0.24, 12, 0, 0.42, 1.35, Math.PI / 2), bx(1.7, 0.12, 0.1, 0, 0.56, 2.42));
    // Paquetage : bidons, rouleau de toile, caisses de bandes, tôles de désenlisement
    for (const [x, z] of [[-0.72, 2.18], [-0.52, 2.18]]) H.push(bx(0.15, 0.42, 0.3, x, 1.1, z)); D.push(cx(0.13, 1.1, 0.1, 1.94, -0.05, 12), cx(0.11, 0.95, 0.05, 1.93, 0.22, 12), bx(0.34, 0.24, 0.2, 0.68, 1.0, 0.76), bx(0.34, 0.24, 0.2, 0.68, 1.0, 1.0), bx(0.03, 0.3, 1.2, -0.985, 1.02, 1.5)); for (const z of [-0.35, 0.02, 0.4]) D.push(bx(1.25, 0.02, 0.05, 0, 1.845, z));
    // Affût : colonne, jambes de force, berceau ; bouclier fendu et caisse à bande sur l'arme
    T.push(cyl(0.05, 0.075, 1.16, 12, 0, 0.6, 0), cyl(0.24, 0.26, 0.05, 16, 0, 0.05, 0), cyl(0.085, 0.085, 0.12, 12, 0, 1.12, 0)); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; T.push(tube([[Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3], [0, 0.62, 0]], 0.02, 2)); } TD.push(bx(0.15, 0.1, 0.05, 0, 1.2, 0.03));
    for (const s of [-1, 1]) N.push(plate([[0.34, -0.3], [0.35, 0.0], [0.28, 0.09], [0.27, 0.09], [0.335, 0.0], [0.325, -0.3]], 0.4, s * 0.27, 0.004)); N.push(bx(0.94, 0.12, 0.012, 0, -0.24, -0.345), bx(0.09, 0.07, 0.5, 0, -0.09, -0.12), bx(0.04, 0.16, 0.05, 0, -0.14, 0), bx(0.14, 0.2, 0.26, -0.2, -0.12, -0.12));
  } else {
    // Cabine blindée avancée, passages de roue évidés
    H.push(plate([[4.1, 0.78], [4.18, 1.34], [4.06, 1.5], [3.78, 2.5], [3.6, 2.6], [2.42, 2.62], [2.3, 2.5], [2.28, 1.12], [2.36, 1.02], [2.5, 1.18], [2.72, 1.28], [3.08, 1.28], [3.3, 1.18], [3.44, 0.98], [3.5, 0.78]], 2.3, 0, 0.05));
    for (const s of [-1, 1]) {
      Gl.push(pane(0.92, 0.66, s * 0.53, 2.03, -3.915, 0.273), pane(0.66, 0.52, s * 1.155, 2.06, -3.28, 0, Math.PI / 2)); H.push(bx(0.03, 1.1, 1.0, s * 1.155, 1.85, -3.16), bx(0.02, 0.28, 0.86, s * 1.172, 1.52, -3.16)); D.push(bx(0.03, 0.04, 0.18, s * 1.185, 1.62, -2.8), bx(0.04, 0.62, 0.05, s * 1.17, 2.06, -3.66), bx(0.05, 0.05, 0.76, s * 1.17, 2.36, -3.28), bx(0.05, 0.05, 0.76, s * 1.17, 1.77, -3.28));
      D.push(bx(0.3, 0.05, 0.36, s * 1.08, 0.66, -2.2), bx(0.3, 0.05, 0.36, s * 1.08, 1.0, -2.2), tube([[s * 1.16, 2.45, -3.85], [s * 1.38, 2.4, -3.95], [s * 1.38, 1.9, -3.95]], 0.016), bx(0.05, 0.4, 0.22, s * 1.4, 2.12, -3.93), aile(-2.9, 0.55, 0.66, 0.34, s * 1.04, 0.1, Math.PI - 0.1, 0.04));
      D.push(bx(0.42, 0.24, 0.06, s * 0.82, 1.08, -4.17)); for (const q of [0.72, 0.93]) Gl.push(new THREE.SphereGeometry(0.085, 12, 6, 0, 6.3, 0, 1.25).rotateX(-Math.PI / 2).translate(s * q, 1.08, -4.19));
      // Coffres, réservoir, garde-boue arrière, réservoirs d'air
      H.push(bx(0.5, 0.56, 1.3, s * 0.92, 0.98, -1.15)); for (const z of [-1.47, -0.83]) D.push(bx(0.02, 0.46, 0.56, s * 1.175, 0.98, z), bx(0.03, 0.05, 0.12, s * 1.19, 1.1, z)); D.push(aile(1.6, 0.55, 0.64, 0.4, s * 1.02, 0.5, Math.PI - 0.1, 0.035), aile(2.95, 0.55, 0.64, 0.4, s * 1.02, 0.1, Math.PI - 0.5, 0.035), cx(0.15, 0.55, s * 0.55, 0.62, 0.45, 12), bx(0.44, 0.44, 0.02, s * 1.0, 0.42, 3.72));
      for (let i = 0; i < 4; i++) D.push(cyl(0.05, 0.05, 0.24, 8, s * (0.72 + i * 0.12), 2.72, -2.6, -0.5)); // pots fumigènes
    }
    D.push(bx(0.05, 0.72, 0.05, 0, 2.03, -3.94, 0.273), bx(2.34, 0.34, 0.2, 0, 0.72, -4.2), bx(0.18, 0.1, 0.16, -0.5, 0.62, -4.32), bx(0.18, 0.1, 0.16, 0.5, 0.62, -4.32)); for (let i = 0; i < 6; i++) D.push(bx(1.05, 0.03, 0.05, 0, 1.02 + i * 0.065, -4.165)); H.push(cyl(0.32, 0.34, 0.1, 18, 0.45, 2.66, -3.0), bx(1.9, 0.1, 0.14, 0, 2.66, -3.72)); D.push(bx(0.5, 0.3, 0.6, -0.6, 2.74, -2.95), cyl(0.008, 0.014, 2.3, 5, 1.0, 3.6, -2.45));
    // Châssis, ponts, coffre à munitions, plateforme de tir
    for (const s of [-1, 1]) D.push(bx(0.13, 0.28, 7.4, s * 0.42, 0.92, 0.1)); for (const z of [-2.9, 1.6, 2.95]) D.push(cx(0.08, 1.8, 0, 0.55, z), new THREE.SphereGeometry(0.2, 12, 8).translate(0, 0.55, z)); D.push(tube([[0, 0.7, -2.2], [0, 0.66, 0], [0, 0.6, 1.6]], 0.06, 4), cyl(0.11, 0.11, 0.9, 12, 0.98, 1.95, -2.05), cyl(0.07, 0.07, 0.5, 10, 0.98, 2.6, -2.05));
    H.push(bx(2.3, 1.02, 1.5, 0, 1.78, -1.05), bx(2.3, 0.1, 3.5, 0, 1.33, 2.1)); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) H.push(bx(0.03, 0.82, 0.42, s * 1.165, 1.8, -1.54 + i * 0.48)), D.push(bx(0.03, 0.1, 0.05, s * 1.19, 1.8, -1.4 + i * 0.48)); for (let i = 0; i < 4; i++) D.push(bx(2.1, 0.03, 0.06, 0, 2.31, -1.6 + i * 0.36)); D.push(cx(0.17, 1.7, 0, 2.46, -0.62, 12), cable([[-1.1, 1.4, 0.6], [-1.17, 1.42, 1.6], [-1.15, 1.42, 3.2], [-0.6, 1.3, 3.84]])); for (let i = 0; i < 9; i++) D.push(bx(2.24, 0.012, 0.03, 0, 1.385, 0.6 + i * 0.37)); for (const s of [-1, 1]) D.push(tube([[s * 1.1, 1.38, 0.55], [s * 1.1, 1.95, 0.55], [s * 1.1, 1.95, 1.5], [s * 1.1, 1.38, 1.5]], 0.018));
    // Affût : couronne, flasques, sièges, pointage ; tube de 155 et freins de recul
    T.push(cyl(0.62, 0.66, 0.2, 26, 0, 0.14, 0)); for (const s of [-1, 1]) T.push(plate([[0.5, 0.2], [0.16, 1.05], [-0.16, 1.05], [-0.62, 0.55], [-0.62, 0.2]], 0.1, s * 0.4)); TD.push(cx(0.1, 1.0, 0, 0.85, 0, 16), tube([[0.3, 0.3, -0.5], [0.24, 0.8, -1.15]], 0.06, 2), tube([[-0.3, 0.3, -0.5], [-0.24, 0.8, -1.15]], 0.06, 2), bx(0.36, 0.06, 0.36, -0.82, 0.42, 0.35), bx(0.36, 0.4, 0.05, -0.82, 0.64, 0.54), bx(0.16, 0.24, 0.2, -0.6, 1.1, 0.0), cyl(0.03, 0.03, 0.3, 8, -0.6, 1.3, -0.02));
    N.push(bx(0.46, 0.46, 0.8, 0, 0, 0.42), bx(0.5, 0.26, 1.5, 0, -0.14, -0.6), cz(0.17, 0.15, 1.9, 0, 0, -0.95, 20), cz(0.135, 0.1, 4.0, 0, 0, -3.6, 20), cz(0.12, 0.12, 0.1, 0, 0, -5.5, 16)); for (const s of [-1, 1]) N.push(cz(0.075, 0.075, 1.7, s * 0.17, 0.22, -0.65, 12), cz(0.045, 0.045, 0.4, s * 0.17, 0.22, -1.65, 10)); for (const z of [-5.68, -5.92]) N.push(bx(0.42, 0.24, 0.1, 0, 0, z), cz(0.11, 0.11, 0.18, 0, 0, z + 0.1, 14)); N.push(bx(0.14, 0.14, 0.3, 0.3, 0.02, 0.5));
    // Bêche : bras et soc, articulés à l'arrière
    for (const s of [-1, 1]) S.push(bx(0.12, 0.16, 1.15, s * 0.6, 0, 0.5)), S.push(cx(0.09, 0.2, s * 0.6, 0, 0, 12)); S.push(plate([[-1.0, 0.1], [-1.08, 0.1], [-1.22, -0.42], [-1.12, -0.42]], 1.9)); for (let i = 0; i < 5; i++) S.push(bx(0.06, 0.34, 0.16, -0.8 + i * 0.4, -0.12, 1.0));
  }
  return { H: M(H), T: M(T), N: M(N), D: M(D), TD: M(TD), G: mergeGeometries(Gl.map(g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; })), S: S.length ? M(S) : null };
}

let pneu, jante, verre;
const glass = () => (verre ||= new THREE.MeshStandardMaterial({ color: 0x0d1214, roughness: 0.16, metalness: 0.55, envMapIntensity: 1.5 }));
/** Jante emboutie, axe X, rayon 1. */
const rim = () => { const o = [new THREE.LatheGeometry([[0.62, -0.28], [0.64, -0.2], [0.56, -0.16], [0.56, 0.16], [0.64, 0.2], [0.62, 0.27], [0.55, 0.2], [0.46, 0.06], [0.3, 0.04], [0.24, 0.14], [0.12, 0.17], [0, 0.17]].map(p => new THREE.Vector2(...p)), 22).rotateZ(-Math.PI / 2)]; for (let i = 0; i < 6; i++) { const a = i * 1.047; o.push(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 6).rotateZ(Math.PI / 2).translate(0.07, Math.cos(a) * 0.36, Math.sin(a) * 0.36)); } return mergeGeometries(o.map(g => (g.index ? g.toNonIndexed() : g))); };

/** Ajoute vitres, bêche, arme et roues à un véhicule assemblé. */
export function monteRoues(o, D, m, burnt) {
  const W = D.wheels, n = W.z.length * 2, mk = (g, mat, p) => { const q = caster(new THREE.Mesh(g, mat)); q.receiveShadow = true; p.add(q); return q; }; if (!pneu) { const [{ geo, mat }] = fuse(A.models.old_tyre); pneu = { geo: geo.rotateY(Math.PI / 2).scale(1 / 0.3, 1 / 0.3, 1 / 0.3), mat, sg: new THREE.CylinderGeometry(1, 1, 0.55, 12).rotateZ(Math.PI / 2) }; jante = rim(); }
  mk(o.g.G, burnt ? m.d : glass(), o.root); if (o.g.S) { o.sp = new THREE.Group(); o.sp.position.set(0, 1.02, 3.72); o.sp.rotation.x = -1.15; o.root.add(o.sp); mk(o.g.S, m.d, o.sp); }
  if (D.mgun) for (const [g, mat] of gunFar('pkm').parts) { const q = mk(g, burnt ? m.d2 : mat, o.gn); q.scale.setScalar(1.35); }
  o.wh = [[pneu.geo, burnt ? m.d : pneu.mat], [jante, m.d]].map(([g, mat], i) => { const q = new THREE.InstancedMesh(g, mat, n); caster(q, !i); if (!i) shadowProxy(q, pneu.sg); q.receiveShadow = true; q.boundingSphere = new THREE.Sphere(V(0, W.r, 0), D.len * 0.62); o.root.add(q); return q; }); o.spin = 0; o.sus = new Float32Array(n); o.sus.fill(burnt ? -0.06 : 0); roule(o, D, 0, 0);
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = V(), _s = V(), _w = V();
/** Fait tourner, braquer et suspendre les roues. sol(x, z) : hauteur du terrain, ou rien pour une épave. */
export function roule(o, D, dist, braq, sol, dt = 0.016) {
  const W = D.wheels; o.spin -= dist / W.r; W.z.forEach((z, j) => { for (let s = 0; s < 2; s++) { const i = j * 2 + s, x = (s ? 1 : -1) * W.x; if (sol) { _w.set(x, 0, z).applyMatrix4(o.root.matrixWorld); o.sus[i] = damp(o.sus[i], clamp(sol(_w.x, _w.z) - _w.y, -0.16, 0.15), 14, dt); } _e.set(o.spin, (j < (W.st || 1) ? braq : 0) + (s ? 0 : Math.PI), 0); if (!s) _e.x = -o.spin; _m.compose(_v.set(x, W.r + o.sus[i], z), _q.setFromEuler(_e), _s.set(W.r, W.r, W.r)); for (const q of o.wh) q.setMatrixAt(i, _m); } }); for (const q of o.wh) q.instanceMatrix.needsUpdate = true;
}
