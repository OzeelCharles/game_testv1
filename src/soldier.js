// Soldats : corps skinné procédural, animation par cinématique inverse, ragdoll, déplacement.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { A } from './assets.js';
import { W, buildGunFar, CLASSES, GADGET } from './weapons.js';
import { caster, shadowProxy, proxies } from './mesh.js';
import { G, V, TEAM, clamp, lerp, rand, sat, damp, hyp, smooth, wrapPi, pick, PLAY_X, PLAY_Z, settings } from './core.js';

const JN = ['P', 'C', 'N', 'D', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hipL', 'hipR', 'knL', 'knR', 'anL', 'anR', 'toL', 'toR'];
const REST = { P: [0, 0.95, 0], C: [0, 1.18, 0.0], N: [0, 1.47, 0.01], D: [0, 1.7, 0], shL: [-0.19, 1.42, 0.01], shR: [0.19, 1.42, 0.01], elL: [-0.22, 1.14, 0.01], elR: [0.22, 1.14, 0.01], haL: [-0.23, 0.88, 0], haR: [0.23, 0.88, 0], hipL: [-0.1, 0.92, 0], hipR: [0.1, 0.92, 0], knL: [-0.105, 0.5, 0], knR: [0.105, 0.5, 0], anL: [-0.105, 0.09, 0.02], anR: [0.105, 0.09, 0.02], toL: [-0.11, 0.045, -0.16], toR: [0.11, 0.045, -0.16] };
const BONES = [['P', 'C', 'hipL', 'hipR'], ['C', 'N', 'shL', 'shR'], ['N', 'D', 'shL', 'shR'], ['shL', 'elL'], ['elL', 'haL'], ['shR', 'elR'], ['elR', 'haR'], ['hipL', 'knL'], ['knL', 'anL'], ['hipR', 'knR'], ['knR', 'anR'], ['anL', 'toL'], ['anR', 'toR']];
const L_UA = 0.285, L_FA = 0.262, L_TH = 0.425, L_SH = 0.415;

const _x = V(), _y = V(), _z = V(), _r = V();
function boneMatrix(out, J, b, i, right) {
  const a = J[b[0]], c = J[b[1]]; _y.subVectors(c, a).normalize(); if (i === 2 && J.hr) _r.copy(J.hr); else if (b[2]) _r.subVectors(J[b[3]], J[b[2]]).normalize(); else _r.copy(right);
  _z.crossVectors(_r, _y); if (_z.lengthSq() < 0.02) _z.set(-right.z, 0.001, right.x); _z.normalize(); _x.crossVectors(_y, _z).normalize(); out.makeBasis(_x, _y, _z); out.setPosition(a); return out;
}
const restJ = {}; for (const k of JN) restJ[k] = V(...REST[k]);
const INV = BONES.map((b, i) => boneMatrix(new THREE.Matrix4(), restJ, b, i, V(1, 0, 0)).invert());

// ---------- Géométrie du corps ----------
function skin(g, w) { // w(x,y,z) -> [[os, poids], ...]
  g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) w(p.getX(i), p.getY(i), p.getZ(i)).slice(0, 4).forEach(([b, k], j) => { si[i * 4 + j] = b; sw[i * 4 + j] = k; }); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g;
}
function tint(g, c) { const n = g.attributes.position.count, a = new Float32Array(n * 3), q = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = q.r; a[i * 3 + 1] = q.g; a[i * 3 + 2] = q.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
let lite = false; // vrai pendant la construction du corps allégé (loin et ombres)
function loft(rings, seg = 10, u = 3) { // anneaux [x,y,z,rx,rz]
  if (lite) seg = Math.max(6, Math.round(seg * 0.6));
  const pos = [], uv = [], idx = [], n = rings.length; rings.forEach(([x, y, z, rx, rz], j) => { for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); const f = 1 + 0.035 * Math.sin(y * 60 + a * 2) * (j && j < n - 1 ? 1 : 0); pos.push(x + c * rx * f, y, z + s * rz * f); uv.push(i / seg * u * Math.max(0.35, (rx + rz) * 2.4), y * 2.1); } });
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; if (rings[0][1] < rings[n - 1][1]) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function rbox(w, h, d, r, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const k = lite ? 1 : 4, g = new THREE.BoxGeometry(w, h, d, k, k, k), p = g.attributes.position, n = g.attributes.normal, v = V(), c = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.set(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), clamp(v.z, -d / 2 + r, d / 2 - r)); v.sub(c); if (v.lengthSq() > 1e-9) { v.normalize(); n.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r); } p.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z); } g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1))); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 4, p.getY(i) * 4); return g; }
const one = b => () => [[b, 1]], two = (a, b, y0, y1) => (x, y) => { const k = smooth(y0, y1, y); return [[a, 1 - k], [b, k]]; };

/** Tête : sphère sculptée (arcades, nez, mâchoire) ; la cagoule laisse voir le visage. */
function headGeo() {
  const g = new THREE.SphereGeometry(1, lite ? 16 : 30, lite ? 12 : 24), p = g.attributes.position, n = p.count, c = new Float32Array(n * 3), skinC = new THREE.Color(0x8c6650), wool = new THREE.Color(0x26251f), q = new THREE.Color(), ga = (v, m, w) => Math.exp(-(((v - m) / w) ** 2));
  for (let i = 0; i < n; i++) {
    let x = p.getX(i) * 0.079, y = p.getY(i) * 0.122, z = p.getZ(i) * 0.1; const fr = sat(-z * 14), ax = Math.abs(x); if (y < -0.03) { const k = sat((-0.03 - y) / 0.09); x *= 1 - 0.24 * k; z *= 1 - 0.16 * k * (z > 0 ? 1 : 0.4); }
    z -= fr * (0.024 * ga(x, 0, 0.013) * ga(y, -0.014, 0.022) + 0.007 * ga(y, 0.022, 0.012) + 0.006 * ga(x, 0, 0.03) * ga(y, -0.082, 0.02) + 0.005 * ga(y, -0.052, 0.01) * ga(x, 0, 0.025)) - fr * (0.012 * ga(ax, 0.032, 0.014) * ga(y, 0.004, 0.012) + 0.003 * ga(ax, 0.05, 0.015) * ga(y, -0.045, 0.03));
    p.setXYZ(i, x, y + 1.642, z - 0.004); const eye = ga(ax, 0.031, 0.0105) * ga(y, 0.003, 0.009) * fr, face = z < -0.045 && y > -0.05 && y < 0.05 && ax < 0.062; q.copy(face ? skinC : wool); if (face) q.multiplyScalar(0.78 + 0.3 * ga(x, 0, 0.02) - 0.74 * Math.min(1, eye * 1.5) - 0.28 * ga(y, -0.044, 0.006) * ga(x, 0, 0.022) - 0.25 * ga(y, 0.02, 0.006) * ga(ax, 0.031, 0.016)); c.set([q.r, q.g, q.b], i * 3);
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g.toNonIndexed();
}

const bodyGeo = [null, null, null, null];
export function bodyGeometry(team, low = false) {
  const id = team + (low ? 2 : 0); if (bodyGeo[id]) return bodyGeo[id]; lite = low; const F = [], E = []; const f = (g, w, c = 0xffffff) => F.push(tint(skin(g, w), c)), e = (g, w, c) => E.push(tint(skin(g, w), c));
  const gear = team ? 0x5a4c36 : 0x434a32, dark = 0x1d1c19, strap = team ? 0x40372a : 0x353b2b, pouch = team ? 0x4e4230 : 0x3b422d, band = new THREE.Color(TEAM[team].hex).lerp(new THREE.Color(0x4a463e), 0.34).getHex(), Bt = two(0, 1, 1.02, 1.22);
  // Vareuse : taille marquée, épaules larges, pans qui retombent sur les hanches
  f(loft([[0, 0.83, 0.01, 0.166, 0.128], [0, 0.9, 0.012, 0.184, 0.143], [0, 0.98, 0.006, 0.176, 0.132], [0, 1.06, 0, 0.168, 0.124], [0, 1.17, 0, 0.176, 0.128], [0, 1.29, 0, 0.198, 0.138], [0, 1.385, 0.006, 0.206, 0.132], [0, 1.445, 0.012, 0.158, 0.106], [0, 1.49, 0.012, 0.086, 0.082], [0, 1.535, 0.012, 0.075, 0.078]], 18), Bt);
  for (const s of [-1, 1]) {
    const L = s < 0, ua = L ? 3 : 5, fa = L ? 4 : 6, th = L ? 7 : 9, sh = L ? 8 : 10, ft = L ? 11 : 12, sx = 0.19 * s;
    // Manches : plis au coude, poignet resserré
    f(loft([[sx * 0.68, 1.452, 0.01, 0.062, 0.072], [sx * 0.98, 1.44, 0.01, 0.08, 0.086], [sx * 1.07, 1.375, 0.01, 0.078, 0.084], [sx * 1.12, 1.29, 0.01, 0.068, 0.074], [sx * 1.15, 1.2, 0.012, 0.062, 0.066], [sx * 1.155, 1.165, 0.014, 0.068, 0.071], [sx * 1.16, 1.13, 0.012, 0.062, 0.066], [sx * 1.17, 1.06, 0.008, 0.063, 0.065], [sx * 1.19, 0.98, 0.004, 0.054, 0.056], [sx * 1.2, 0.925, 0.001, 0.046, 0.048], [sx * 1.21, 0.9, 0, 0.049, 0.05]], 12, 2), (x, y) => { if (y > 1.38) { const k = smooth(1.38, 1.46, y) * 0.6; return [[ua, 1 - k], [1, k]]; } const k = smooth(1.1, 1.18, y); return [[fa, 1 - k], [ua, k]]; });
    // Pantalon ample, blousant sur la botte
    f(loft([[0.086 * s, 0.95, 0.008, 0.096, 0.124], [0.1 * s, 0.87, 0.008, 0.106, 0.124], [0.106 * s, 0.75, 0.002, 0.098, 0.11], [0.107 * s, 0.62, 0, 0.084, 0.094], [0.106 * s, 0.54, 0, 0.076, 0.084], [0.106 * s, 0.49, 0.004, 0.08, 0.088], [0.105 * s, 0.42, 0.012, 0.075, 0.084], [0.105 * s, 0.32, 0.018, 0.077, 0.086], [0.105 * s, 0.25, 0.02, 0.078, 0.086], [0.105 * s, 0.205, 0.022, 0.058, 0.066]], 13, 2), (x, y) => { if (y > 0.84) { const k = smooth(0.84, 0.95, y) * 0.75; return [[th, 1 - k], [0, k]]; } const k = smooth(0.44, 0.56, y); return [[sh, 1 - k], [th, k]]; });
    // Botte : tige, coup de pied, bout, semelle à talon
    e(loft([[0.105 * s, 0.25, 0.02, 0.06, 0.068], [0.105 * s, 0.15, 0.024, 0.054, 0.064], [0.105 * s, 0.08, 0.018, 0.053, 0.072]], 12), one(sh), 0x2a211a); e(rbox(0.098, 0.085, 0.17, 0.036, 0.107 * s, 0.062, -0.012), one(ft), 0x2a211a); e(rbox(0.1, 0.066, 0.2, 0.032, 0.107 * s, 0.045, -0.09, 0.09), one(ft), 0x261e18); e(rbox(0.108, 0.026, 0.2, 0.012, 0.107 * s, 0.013, -0.1), one(ft), 0x14120f); e(rbox(0.1, 0.034, 0.09, 0.012, 0.107 * s, 0.017, 0.055), one(ft), 0x14120f);
    // Genouillère et sa sangle
    e(rbox(0.118, 0.15, 0.06, 0.028, 0.106 * s, 0.505, -0.07, 0.05), one(sh), strap); e(rbox(0.082, 0.09, 0.03, 0.014, 0.106 * s, 0.51, -0.101, 0.05), one(sh), dark); e(loft([[0.106 * s, 0.565, 0, 0.086, 0.094], [0.106 * s, 0.545, 0, 0.085, 0.093]], 12), one(th), strap);
    // Gants
    e(loft([[0.23 * s, 0.925, 0, 0.044, 0.046], [0.231 * s, 0.885, 0, 0.04, 0.043]], 10), one(fa), dark); e(rbox(0.05, 0.092, 0.08, 0.022, 0.232 * s, 0.845, -0.004), one(fa), 0x2c2a22); for (let i = 0; i < 4; i++) e(rbox(0.05, 0.02, 0.019, 0.009, 0.222 * s, 0.798 + Math.abs(i - 1.5) * 0.003, -0.034 + i * 0.0205, 0, 0, 0.5 * s), one(fa), 0x24221c); e(rbox(0.022, 0.06, 0.022, 0.01, 0.212 * s, 0.83, -0.046, 0.5), one(fa), 0x24221c);
    // Brassard : seul repère de camp
    e(loft([[0.21 * s, 1.335, 0.01, 0.0795, 0.0855], [0.2145 * s, 1.262, 0.011, 0.0725, 0.078]], 14), one(ua), band); e(loft([[0.2085 * s, 1.345, 0.01, 0.0805, 0.0865], [0.209 * s, 1.335, 0.01, 0.0805, 0.0865]], 14), one(ua), strap); e(rbox(0.02, 0.05, 0.055, 0.008, 0.286 * s, 1.385, 0.008), one(ua), strap);
    if (s > 0) { e(rbox(0.055, 0.19, 0.105, 0.02, 0.2, 0.77, 0), one(th), pouch); e(rbox(0.03, 0.09, 0.034, 0.01, 0.214, 0.885, -0.012), one(th), dark); e(loft([[0.106, 0.725, 0.002, 0.1, 0.112], [0.106, 0.7, 0.001, 0.0975, 0.109]], 12), one(th), strap); } else e(rbox(0.05, 0.15, 0.13, 0.022, -0.208, 0.74, 0.01), one(th), 0x4c4a36);
  }
  // Gilet : plaques, bretelles, cummerbund
  e(rbox(0.32, 0.34, 0.09, 0.04, 0, 1.265, -0.112, 0.03), Bt, gear); e(rbox(0.33, 0.37, 0.09, 0.04, 0, 1.265, 0.118), Bt, gear); for (const s of [-1, 1]) { e(rbox(0.05, 0.17, 0.2, 0.022, 0.178 * s, 1.165, 0.005), one(1), pouch); e(rbox(0.07, 0.034, 0.27, 0.015, 0.118 * s, 1.475, 0.008, 0.02, 0, -0.26 * s), one(1), strap); for (let j = 0; j < 3; j++) e(rbox(0.004, 0.014, 0.18, 0.002, 0.205 * s, 1.115 + j * 0.05, 0.005), one(1), strap); }
  for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.094; e(rbox(0.084, 0.15, 0.05, 0.014, x, 1.145, -0.176, 0.05), one(1), pouch); e(rbox(0.086, 0.045, 0.056, 0.012, x, 1.207, -0.176, 0.05), one(1), strap); e(rbox(0.018, 0.05, 0.006, 0.002, x, 1.175, -0.205, 0.05), one(1), dark); }
  e(rbox(0.13, 0.085, 0.04, 0.014, -0.07, 1.345, -0.166, 0.05), one(1), pouch); e(rbox(0.058, 0.125, 0.042, 0.012, 0.105, 1.35, -0.164), one(1), dark); e(new THREE.CylinderGeometry(0.004, 0.006, 0.22, 5).translate(0.118, 1.51, -0.155), one(1), dark); for (const x of [-0.02, 0.035]) e(new THREE.SphereGeometry(0.021, 8, 6).scale(1, 1.35, 1).translate(x, 1.33, -0.172), one(1), 0x3b3f2c);
  // Sac à dos à rabat, tapis roulé, gourde
  e(rbox(0.27, 0.3, 0.13, 0.04, 0, 1.25, 0.215), one(1), pouch); e(rbox(0.28, 0.07, 0.15, 0.03, 0, 1.405, 0.215, 0.1), one(1), gear); for (const s of [-1, 1]) { e(rbox(0.022, 0.25, 0.012, 0.005, 0.07 * s, 1.27, 0.283), one(1), strap); e(rbox(0.055, 0.15, 0.09, 0.02, 0.158 * s, 1.19, 0.215), one(1), gear); } e(rbox(0.17, 0.12, 0.05, 0.02, 0, 1.18, 0.295), one(1), gear); f(new THREE.CylinderGeometry(0.056, 0.056, 0.34, 14).rotateZ(1.57).translate(0, 1.065, 0.225), one(1), 0xb9b0a0); for (const x of [-0.1, 0.1]) e(new THREE.CylinderGeometry(0.0585, 0.0585, 0.018, 14).rotateZ(1.57).translate(x, 1.065, 0.225), one(1), dark);
  e(loft([[0, 0.975, 0.006, 0.186, 0.142], [0, 1.025, 0.004, 0.182, 0.138]], 18), one(0), strap); e(rbox(0.05, 0.04, 0.012, 0.004, 0, 1.0, -0.139), one(0), dark); for (const [x, z] of [[-0.172, 0.055], [0.165, 0.095], [-0.12, 0.135]]) e(rbox(0.09, 0.125, 0.072, 0.02, x, 0.955, z), one(0), pouch); e(new THREE.CylinderGeometry(0.042, 0.045, 0.14, 10).translate(0.09, 0.945, 0.148), one(0), 0x3c4034);
  // Tête : visage, cagoule, lunettes relevées, casque couvert à rebord
  E.push(skin(headGeo(), one(2))); e(loft([[0, 1.45, 0.014, 0.08, 0.084], [0, 1.5, 0.008, 0.069, 0.075], [0, 1.545, 0, 0.066, 0.078], [0, 1.59, -0.002, 0.064, 0.08]], 14), (x, y) => { const k = smooth(1.47, 1.54, y); return [[1, 1 - k], [2, k]]; }, 0x2f2d25);
  const h = new THREE.SphereGeometry(0.135, lite ? 15 : 26, lite ? 9 : 16, 0, 6.2832, 0, 1.86), hp = h.attributes.position; for (let i = 0; i < hp.count; i++) { let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i); const low = sat((0.05 - y) / 0.085), side = sat(Math.abs(x) * 9 - 0.35) * sat(z * 9 + 0.7); if (z < 0) y += low * 0.036 * sat(-z * 13); else y -= low * 0.012; y -= side * low * 0.012; const fl = 1 + low * low * 0.06; hp.setXYZ(i, x * 0.95 * fl, y * 0.95, z * 1.12 * fl); } h.computeVertexNormals(); h.translate(0, 1.688, 0.004); const hu = h.attributes.uv; for (let i = 0; i < hu.count; i++) hu.setXY(i, hu.getX(i) * 2, hu.getY(i)); f(h, one(2), team ? 0xe6dcc8 : 0xdfe4d2);
  for (const s of [-1, 1]) { e(rbox(0.034, 0.085, 0.072, 0.016, 0.102 * s, 1.632, 0.012), one(2), dark); e(rbox(0.007, 0.115, 0.014, 0.003, 0.077 * s, 1.588, -0.028, 0.42), one(2), strap); e(rbox(0.012, 0.016, 0.12, 0.004, 0.1325 * s, 1.712, 0.0), one(2), dark); } e(rbox(0.05, 0.018, 0.03, 0.008, 0, 1.532, -0.075), one(2), strap); e(rbox(0.036, 0.042, 0.02, 0.008, 0, 1.75, -0.142, -0.3), one(2), dark);
  for (const s of [-1, 1]) e(rbox(0.074, 0.05, 0.03, 0.014, 0.041 * s, 1.782, -0.121, -0.6), one(2), 0x181a1c); e(loft([[0, 1.742, 0.006, 0.1325, 0.1555], [0, 1.722, 0.006, 0.135, 0.158]], 20), one(2), dark); e(rbox(0.05, 0.034, 0.012, 0.004, 0, 1.722, 0.158), one(2), band);
  // Tissu et équipement dans un seul maillage : aB choisit la matière dans le nuanceur
  const kind = (L, k) => { const q = mergeGeometries(L.map(o => o.index ? o.toNonIndexed() : o)); q.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count).fill(k), 1)); return q; }, g = mergeGeometries([kind(F, 0), kind(E, 1)]); g.boundingSphere = new THREE.Sphere(V(0, 1, 0), 1.6); lite = false; return (bodyGeo[id] = g);
}
const mats = [];
function bodyMat(team) {
  if (mats[team]) return mats[team]; const m = (mats[team] = new THREE.MeshStandardMaterial({ map: A.tex['camo' + team], normalMap: A.tex.burlapN, vertexColors: true, side: THREE.DoubleSide }));
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aB; varying float vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=aB;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vB;').replace('#include <map_fragment>', 'diffuseColor.rgb*=mix(texture2D(map,vMapUv).rgb*1.18,vec3(1.),vB);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.95,.82,vB);').replace('#include <normal_fragment_maps>', 'vec3 mapN=texture2D(normalMap,vNormalMapUv*mix(4.,1.,vB)).xyz*2.-1.; mapN.xy*=mix(.35,.4,vB); normal=normalize(tbn*mapN);');
  }; m.customProgramCacheKey = () => 'soldat'; return m;
}

export class Body {
  constructor(team, scene) {
    this.scene = scene; this.J = {}; for (const k of JN) this.J[k] = V(...REST[k]); this.J.chest = V(); this.J.hr = V(1, 0, 0);
    this.bones = BONES.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; }); this.mesh = new THREE.SkinnedMesh(bodyGeometry(team), bodyMat(team)); this.mesh.bind(new THREE.Skeleton(this.bones, INV), new THREE.Matrix4()); caster(this.mesh); this.full = this.mesh.geometry; this.low = bodyGeometry(team, true); shadowProxy(this.mesh, this.low); this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false; this.mesh.boundingSphere = new THREE.Sphere(V(), 1.5); scene.add(this.mesh); this.gun = null; this.gunId = null; this.right = V(1, 0, 0);
  }
  setGun(id) { if (this.gunId === id) return; if (this.gun) this.scene.remove(this.gun); this.gunId = id; this.gun = id ? buildGunFar(id) : null; this.near = true; if (this.gun) { this.gun.visible = this.mesh.visible; this.scene.add(this.gun); } }
  apply() { for (let i = 0; i < BONES.length; i++) boneMatrix(this.bones[i].matrixWorld, this.J, BONES[i], i, this.right); this.mesh.boundingSphere.center.copy(this.J.C); }
  /** Détails superflus de loin : corps allégé au-delà de 14 m (à champ normal), ombre de l'arme au-delà de 25 m, arme d'un mort au-delà de 60 m. */
  detail(cam, alive) { const k = cam.fov / 78, d = this.J.C.distanceToSquared(cam.position) * k * k; this.mesh.geometry = d < 200 ? this.full : this.low; if (!this.gun) return; const n = alive && d < 625; if (n !== this.near) { this.near = n; for (const m of this.gun.meshes) m.castShadow = n; } if (!alive) this.gun.visible = d < 3600; }
  show(v) { this.mesh.visible = v; if (this.gun) this.gun.visible = v; }
  dispose() { proxies.splice(proxies.indexOf(this.mesh), 1); this.scene.remove(this.mesh); if (this.gun) this.scene.remove(this.gun); this.mesh.skeleton.dispose(); }
}

/** IK à deux segments : place l'articulation m entre a et c. */
function ik(a, c, l1, l2, pole, m) { const d = _x.subVectors(c, a); let L = d.length(); const mx = (l1 + l2) * 0.995; if (L > mx) { c.copy(a).addScaledVector(d, mx / L); L = mx; d.subVectors(c, a); } d.divideScalar(L || 1); const k = clamp((l1 * l1 - l2 * l2 + L * L) / (2 * L || 1), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)); _y.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); m.copy(a).addScaledVector(d, k).addScaledVector(_y, h); }

const STICKS = []; const stick = (...p) => { for (let i = 0; i < p.length; i += 2) STICKS.push([p[i], p[i + 1], restJ[p[i]].distanceTo(restJ[p[i + 1]])]); };
stick('P', 'C', 'C', 'N', 'N', 'D', 'P', 'N', 'C', 'D', 'shL', 'shR', 'N', 'shL', 'N', 'shR', 'C', 'shL', 'C', 'shR', 'P', 'shL', 'P', 'shR', 'shL', 'elL', 'elL', 'haL', 'shR', 'elR', 'elR', 'haR', 'hipL', 'hipR', 'P', 'hipL', 'P', 'hipR', 'C', 'hipL', 'C', 'hipR', 'shL', 'hipR', 'shR', 'hipL', 'hipL', 'knL', 'knL', 'anL', 'hipR', 'knR', 'knR', 'anR', 'anL', 'toL', 'anR', 'toR', 'D', 'shL', 'D', 'shR');

// Coup de pelle, en repère du soldat [droite, haut, avant] : [instant, poignée, fer]
const DIG = [[0, [0.2, 1.02, 0.08], [0.02, 0.5, 0.85]], [0.34, [0.16, 1.04, 0.26], [0.02, 0.1, 0.72]], [0.5, [0.14, 0.82, 0.32], [0, -0.12, 0.82]], [0.7, [0.22, 0.86, 0.04], [-0.04, 0.5, 0.9]], [0.86, [0.16, 1.04, 0.12], [-0.72, 0.98, 0.6]], [1, [0.2, 1.02, 0.08], [0.02, 0.5, 0.85]]];
const _b = V(), _b0 = V(0, 0, -1);
/** Interpole une suite d'images clés [t, ...valeurs]. */
export function keys(K, t) { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], k = smooth(0, 1, (t - a[0]) / (b[0] - a[0])); return a.slice(1).map((v, j) => Array.isArray(v) ? v.map((q, n) => lerp(q, b[j + 1][n], k)) : lerp(v, b[j + 1], k)); }
const shovelAt = t => keys(DIG, t);

export const EYE = [1.64, 1.1, 0.42];
let nid = 0;
const NOREZ = new Set(['tank', 'véhicule', 'écrasé', 'repli', 'incendie']); // blessures sans retour
export class Soldier {
  constructor(team, name, R) {
    this.id = nid++; this.team = team; this.name = name; this.R = R; this.pos = V(); this.vel = V(); this.yaw = 0; this.pitch = 0; this.stance = 0; this.sk = 0; this.pk = 0; this.wish = V(); this.sprint = false; this.alive = false; this.hp = 100; this.k = 0; this.d = 0; this.score = 0; this.caps = 0; this.built = 0; this.eye = V(); this.phase = rand(6); this.cls = 'assaut'; this.slots = []; this.cur = 0; this.ads = 0; this.aiming = false; this.ground = true; this.vy = 0; this.body = null; this.leg = 0; this.lastHit = 0; this.recoil = 0; this.throwT = 0; this.corpses = [];
  }
  get J() { return this.body?.J; }
  get w() { return this.slots[this.cur]; }
  get W() { return W[this.w.id]; }
  loadout(cls, prim, side) { this.cls = cls; const C = CLASSES[cls], mk = id => ({ id, ammo: W[id].mag, res: W[id].res }); this.slots = [mk(prim || pick(C.prim)), mk(side || pick(['p38', 'glock']))]; if (C.g1 === 'rpg') this.slots.push(mk('rpg')); this.cur = 0; this.g = { [C.g1]: GADGET[C.g1].n, [C.g2]: GADGET[C.g2].n }; this.nades = 2; this.supplies = 10; }
  spawn(x, z, yaw) {
    if (this.body) { G.corpses.push(this.body); if (G.corpses.length > 14) G.corpses.shift().dispose(); } this.body = new Body(this.team, this.R.scene);
    this.pos.set(x, G.terrain.height(x, z), z); this.vel.set(0, 0, 0); this.vy = 0; this.yaw = yaw; this.pitch = 0; this.hp = 100; this.alive = true; this.rag = null; this.rez = false; this.rezBy = null; this.wake = null; this.climb = this.digK = 0; this.healing = this.building = false; this.stance = 0; this.sk = this.pk = 0; this.reloadT = 0; this.fireT = 0.4; this.mantle = null; this.vehicle = null; this.lastHit = -99; this.hitters = {}; this.swapT = 0; this.spawnT = G.time; this.setSlot(0); this.pose(0.016);
  }
  setSlot(i) { if (!this.slots[i]) return; if (i !== this.cur) { this.cur = i; this.reloadT = 0; this.swapT = 0.45; } this.body?.setGun(this.w.id); }

  /** Tente de tirer ; renvoie true si un coup est parti. */
  tryFire(o, d, spread, own, mzOverride) {
    const s = this.w, w = this.W; if (this.fireT > 0 || this.reloadT > 0 && !w.shell || this.swapT > 0 || this.mantle || !this.alive) return false; if (s.ammo <= 0) { this.reload(); return false; }
    this.reloadT = 0; this.fireT = 60 / w.rpm; s.ammo--; this.recoil = Math.min(1, this.recoil + 0.5); const mz = mzOverride || this.muzzle(); G.combat.fire(this, s.id, o, d, spread, mz, own); this.shotT = G.time; if (this.bot || own) G.noise?.(this); return true;
  }
  muzzle() { const g = this.body?.gun; if (!g) return this.eye.clone(); const m = g.userData.muzzle; return V(0, m[1], -m[0]).applyQuaternion(g.quaternion).add(g.position); }
  reload() { const s = this.w, w = this.W; if (this.reloadT > 0 || s.ammo >= w.mag || s.res <= 0 || this.swapT > 0) return false; this.reloadT = w.reload; this.reloadMax = w.reload; G.audio.at('clack', this.pos, 0.35, { range: 20 }); return true; }
  tickWeapon(dt) {
    this.fireT -= dt; this.swapT = Math.max(0, this.swapT - dt); this.recoil = damp(this.recoil, 0, 14, dt); if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { const s = this.w, w = this.W, n = Math.min(w.shell ? 1 : w.mag - s.ammo, s.res); s.ammo += n; s.res -= n; this.reloadT = 0; G.audio.at('click', this.pos, 0.4, { range: 20 }); if (w.shell && s.ammo < w.mag && s.res > 0) this.reload(); } }
  }

  move(dt) {
    const wd = G.world, T = G.terrain, p = this.pos; if (this.mantle) { const m = this.mantle; m.t += dt / m.dur; const k = Math.min(1, m.t), u = smooth(0, 0.62, k), f = smooth(0.35, 1, k); p.set(lerp(m.a.x, m.b.x, m.out ? k : f), m.out ? lerp(m.a.y, m.b.y, k * k) + Math.sin(k * Math.PI) * 0.35 : lerp(m.a.y, m.b.y, u), lerp(m.a.z, m.b.z, m.out ? k : f)); this.vel.set(0, 0, 0); if (m.t >= 1) { this.mantle = null; this.vy = 0; } return; }
    const wet = T.mixAt(p.x, p.z, 1); let max = [this.sprint ? 6.1 : 4.05, 2.2, 0.95][this.stance] * (this.W?.move || 1) * (1 - wet * 0.14) * (this.aiming ? 0.55 : 1); let wire = false; wd.near(p.x, p.z, 0.3, b => { if (b.wire && Math.abs(b.y - p.y) < 1) { const dx = p.x - b.x, dz = p.z - b.z; if (Math.abs(dx * b.c - dz * b.s) < b.hx && Math.abs(dx * b.s + dz * b.c) < b.hz + 0.1) wire = true; } });
    if (wire) { max *= 0.26; this.wireT = (this.wireT || 0) + dt; if (this.wireT > 0.6 && this.vel.lengthSq() > 0.2) { this.wireT = 0; this.damage(4, null, 'barbelés', V(0, 0, 0)); G.audio.at('metal', p, 0.3, { range: 20 }); if (!this.alive) return; } }
    const ac = this.ground ? 11 : 1.6; this.vel.x = damp(this.vel.x, this.wish.x * max, ac, dt); this.vel.z = damp(this.vel.z, this.wish.z * max, ac, dt);
    const sp = hyp(this.vel.x, this.vel.z); this.blocked = false;
    if (sp > 0.02) {
      const steps = Math.max(1, Math.ceil(sp * dt / 0.14)); for (let i = 0; i < steps; i++) { const sx = this.vel.x * dt / steps, sz = this.vel.z * dt / steps, ux = this.vel.x / sp, uz = this.vel.z / sp; const ok = (x, z, ux2, uz2) => { const rise = T.height(x + ux2 * 0.32, z + uz2 * 0.32) - T.height(x, z); return !(rise > 0.46 && T.height(x + ux2 * 0.32, z + uz2 * 0.32) > p.y + 0.34); };
        if (ok(p.x + sx, p.z + sz, ux, uz)) { p.x += sx; p.z += sz; } else { this.blocked = true; if (Math.abs(sx) > 1e-4 && ok(p.x + sx, p.z, Math.sign(sx), 0)) p.x += sx; else if (Math.abs(sz) > 1e-4 && ok(p.x, p.z + sz, 0, Math.sign(sz))) p.z += sz; }
        const h = wd.pushOut(p, 0.3, [1.75, 1.2, 0.6][this.stance]); if (h) this.blocked = true; }
      for (const v of G.vehicles) if (v.pos.distanceToSquared(p) < 36 && v !== this.vehicle) v.pushOut(p, 0.35, this);
    }
    p.x = clamp(p.x, -PLAY_X, PLAY_X); p.z = clamp(p.z, -PLAY_Z, PLAY_Z);
    const g = wd.ground(p.x, p.z, p.y); if (p.y > g + 0.05 && !(this.ground && this.vy <= 0 && p.y - g < 0.42)) { this.vy -= 15.5 * dt; p.y += this.vy * dt; this.ground = false; if (p.y <= g) { this.land(g); } } else { if (!this.ground) this.land(g); if (this.vy > 0) { p.y += this.vy * dt; this.vy -= 15.5 * dt; this.ground = false; } else { p.y = p.y < g ? Math.min(g, p.y + Math.max(dt * 7, (g - p.y) * dt * 16)) : damp(p.y, g, 22, dt); this.ground = true; this.vy = 0; } }
    if (this.ground && sp > 0.6) { this.stepD = (this.stepD || 0) + sp * dt; if (this.stepD > (this.sprint ? 2.05 : 1.45)) { this.stepD = 0; const own = this === G.player?.s; G.audio.at('step' + ((Math.random() * 4) | 0), p, (this.stance ? 0.16 : this.sprint ? 0.62 : 0.4) * (own ? 0.6 : 1), { range: 26, wet: 0.1 }); if (this.sprint) for (let i = 0; i < 2; i++) G.fx.add(p.x, p.y + 0.05, p.z, { vx: rand(-0.8, 0.8), vy: rand(0.7, 2), vz: rand(-0.8, 0.8), s0: 0.03, s1: 0.1, r: 0.08, g: 0.06, b: 0.04, a: 0.8, life: 0.4, grav: -8, soft: 0.05 }); } }
  }
  land(g) { this.pos.y = g; if (this.vy < -3) G.audio.at('thud', this.pos, clamp(-this.vy * 0.05, 0.1, 0.6), { range: 25 }); if (this.vy < -10.5) this.damage((-this.vy - 10.5) * 13, null, 'chute', V(0, 0, 0)); this.landV = this.vy; this.vy = 0; this.ground = true; }
  /** Saut, ou escalade si un rebord franchissable est devant (paroi de tranchée, sacs, muret). */
  jump(dx, dz) {
    if (this.mantle || !this.ground || !this.alive) return false; if (this.stance === 2) { this.stance = 0; return false; } const p = this.pos;
    if (dx || dz) for (const r of [0.75, 1.05, 1.4, 1.75]) { const x = p.x + dx * r, z = p.z + dz * r, g = G.world.ground(x, z, p.y + 1.95, 0.12), dy = g - p.y; if (dy > 0.55 && dy < 2.45) { let free = true; G.world.near(x, z, 0.2, b => { if (!b.solid || b.y + b.hy < g + 0.1 || b.y - b.hy > g + 1.1) return; const ex = x - b.x, ez = z - b.z; if (Math.abs(ex * b.c - ez * b.s) < b.hx + 0.15 && Math.abs(ex * b.s + ez * b.c) < b.hz + 0.15) free = false; }); const n = G.terrain.height(x + dx * 0.25, z + dz * 0.25) - g; if (!free || n > 0.5) continue; this.mantle = { t: 0, a: p.clone(), b: V(x, g, z), dur: 0.36 + dy * 0.24 }; this.stance = 0; G.audio.at('wood', p, 0.18, { range: 15 }); return true; } }
    this.vy = 5; this.ground = false; return true;
  }

  damage(dmg, by, w, dir, head, from) {
    if (!this.alive || (G.time - this.spawnT < 1.2 && by)) return; if (this === G.player?.s) dmg *= [0.55, 0.8, 1.1][G.diff ?? 1]; this.hp -= dmg; this.lastHit = G.time; if (by) this.hitters[by.id] = (this.hitters[by.id] || 0) + dmg;
    if (by && by === G.player?.s && by !== this) G.hud.hit(this.hp <= 0, head); if (this === G.player?.s) G.player.onHurt(dmg, by, from); if (this.bot && by) this.bot.onHurt(by); if (this.hp <= 0) this.die(by, w, dir, head); else if (Math.random() < 0.25) G.audio.at('shout' + ((Math.random() * 3) | 0), this.pos, 0.5, { range: 45 });
  }
  die(by, w, dir, head) {
    this.rez = !this.vehicle && !NOREZ.has(w); this.rezBy = null; this.healing = this.building = false; this.climb = 0; this.digK = 0; this.wake = null; this.alive = false; this.hp = 0; this.d++; this.deadT = 0; this.vehicle = null; if (this.body.mesh.visible === false) { this.body.show(true); this.pose(0.016); } if (Math.random() < 0.6) G.audio.at('shout' + ((Math.random() * 3) | 0), this.pos, 0.7, { range: 60, rate: 0.85 });
    this.startRag(dir || V(0, 0, 0), head); if (settings.blood) G.fx.decal(V(this.pos.x, G.terrain.height(this.pos.x, this.pos.z), this.pos.z), G.terrain.normal(this.pos.x, this.pos.z, V()), rand(0.8, 1.3), null, true); G.onKill(this, by, w, head);
  }
  startRag(dir, head) { const J = this.J, pr = {}; const f = V(dir.x, dir.y, dir.z); if (f.length() > 6.5) f.setLength(6.5); const k = f.length() > 2 ? 1 : 1.6; for (const n of JN) { const h = (J[n].y - this.pos.y) / 1.7; pr[n] = J[n].clone().sub(V((this.vel.x * 0.8 + f.x * k * (head ? (n === 'D' ? 3 : 0.7) : 0.35 + h) + rand(-0.3, 0.3)), this.vy * 0.6 + f.y * k + (f.length() > 2 ? rand(1, 2.4) : 0), (this.vel.z * 0.8 + f.z * k * (head ? (n === 'D' ? 3 : 0.7) : 0.35 + h) + rand(-0.3, 0.3))).multiplyScalar(1 / 60)); } this.rag = { pr, t: 0, acc: 0 }; }
  push(p, r) { if (!this.rag) return; const d = this.J.C.distanceTo(p); if (d > r) return; const k = 7 * (1 - d / r) / 60; this.rag.t = 0; for (const n of JN) { const v = V().subVectors(this.J[n], p).normalize(); this.rag.pr[n].addScaledVector(v, -k); this.rag.pr[n].y -= k * 0.6; } }
  ragdoll(dt) {
    const R = this.rag, J = this.J; R.t += dt; if (R.t > 5) return; R.acc = Math.min(R.acc + dt, 0.07); const wd = G.world; const fl = wd.ground(J.P.x, J.P.z, J.P.y + 0.1, 0.1), th = G.terrain.height(J.P.x, J.P.z), extra = fl > th + 0.1 ? fl : -1e9;
    while (R.acc >= 1 / 60) { R.acc -= 1 / 60; const fr = R.t > 1.5 ? 0.9 : 0.985; for (const n of JN) { const a = J[n], b = R.pr[n], x = a.x, y = a.y, z = a.z; a.x += (a.x - b.x) * fr; a.y += (a.y - b.y) * fr - 9.8 / 3600; a.z += (a.z - b.z) * fr; b.set(x, y, z); }
      for (let i = 0; i < 6; i++) { for (const [p, q, l] of STICKS) { const a = J[p], b = J[q], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4, k = (d - l) / d * 0.5; a.x += dx * k; a.y += dy * k; a.z += dz * k; b.x -= dx * k; b.y -= dy * k; b.z -= dz * k; }
        for (const [a, b, m] of [['hipL', 'anL', 0.5], ['hipR', 'anR', 0.5], ['shL', 'haL', 0.26], ['shR', 'haR', 0.26], ['knL', 'knR', 0.15]]) { const p = J[a], q = J[b], dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4; if (d < m) { const k = (d - m) / d * 0.5; p.x += dx * k; p.y += dy * k; p.z += dz * k; q.x -= dx * k; q.y -= dy * k; q.z -= dz * k; } } }
      for (const n of JN) { const a = J[n], h = Math.max(G.terrain.height(a.x, a.z), extra) + (n === 'D' ? 0.1 : n === 'P' || n === 'C' || n === 'N' ? 0.13 : 0.06); if (a.y < h) { const b = R.pr[n]; a.y = h; b.x = lerp(b.x, a.x, 0.42); b.z = lerp(b.z, a.z, 0.42); b.y = a.y; } } }
    J.hr.subVectors(J.shR, J.shL).normalize(); this.body.right.copy(J.hr); J.chest.lerpVectors(J.C, J.N, 0.5); const g = this.body.gun; if (g) { const f = V().subVectors(J.haR, J.elR).normalize(); g.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), V(f.x, f.y * 0.2, f.z).normalize()), 0.12); g.position.copy(J.haR); const m = G.terrain.height(g.position.x, g.position.z) + 0.05; if (g.position.y < m) g.position.y = m; }
  }

  /** À terre mais encore récupérable par un camarade. */
  get down() { return !this.alive && !!this.rez && !!this.rag && this.deadT < 15; }
  /** Relevé par un camarade : repart couché, blessé, là où il est tombé. */
  revive(by) {
    if (!this.down) return false; const J = this.J, x = clamp(J.P.x, -PLAY_X, PLAY_X), z = clamp(J.P.z, -PLAY_Z, PLAY_Z); this.wake = { t: 0, J: Object.fromEntries(JN.map(n => [n, J[n].clone()])) };
    this.pos.set(x, G.world.ground(x, z, J.P.y + 0.6), z); this.vel.set(0, 0, 0); this.vy = 0; this.alive = true; this.hp = 45; this.rag = null; this.rez = false; this.rezBy = null; this.stance = 2; this.pk = 1; this.sk = 0; this.reloadT = this.swapT = 0; this.fireT = 0.4; this.mantle = null; this.lastHit = G.time; this.hitters = {}; this.spawnT = G.time + 0.3; this.pitch = 0; this.setSlot(0); this.body.show(true); G.audio.at('build', this.pos, 0.5, { range: 25 }); if (this.bot) { const T = this.bot.supp; this.bot.reset(); this.bot.supp = T; this.bot.duck = 1.2; } G.onRevive?.(this, by); return true;
  }

  /** Calcule la posture complète en coordonnées monde. */
  pose(dt) {
    const J = this.J, p = this.pos, T = G.terrain, s = Math.sin(this.yaw), c = Math.cos(this.yaw), F = V(-s, 0, -c), Rr = V(c, 0, -s), at = (o, r, u, f) => o.set(p.x + Rr.x * r + F.x * f, p.y + u, p.z + Rr.z * r + F.z * f);
    this.sk = damp(this.sk, this.stance === 1 ? 1 : 0, 9, dt); this.pk = damp(this.pk, this.stance === 2 ? 1 : 0, 6.5, dt); const K = this.sk, Pk = this.pk; const sp = this.ground ? hyp(this.vel.x, this.vel.z) : 1.5; this.phase += dt * (sp < 0.15 ? 0 : 2.6 + sp * 1.52); const run = sat(sp / 5.5), spr = (this.spr = damp(this.spr || 0, this.sprint && sp > 3.6 ? 1 : 0, 9, dt)); this.ads = damp(this.ads, this.aiming ? 1 : 0, 12, dt); const mv = sp > 0.15 ? V(this.vel.x / sp, 0, this.vel.z / sp) : F, mf = mv.dot(F), mr = mv.dot(Rr), mt = this.climb ? Math.sin(this.climb * Math.PI) * 0.8 : this.mantle ? Math.sin(Math.min(1, this.mantle.t) * Math.PI) : 0, dig = this.body.gunId === 'shovel' ? this.digK || 0 : -1;
    const bob = Math.abs(Math.sin(this.phase)) * 0.045 * run, lean = lerp(0.07 + run * 0.13 + spr * 0.22 + K * 0.34 + mt * 0.5 + (dig >= 0 ? 0.22 + 0.4 * Math.sin(sat(dig / 0.7) * Math.PI) : 0) + (this.healing ? 0.3 : 0), 1.42, Pk), ph = lerp(lerp(0.93, 0.56, K) - bob - run * 0.03, 0.17, Pk), sway = Math.sin(this.phase) * 0.022 * run; at(J.P, sway, ph, -0.06 * K - 0.1 * Pk);
    const br = Math.sin(G.time * 1.7 + this.id) * 0.005, cl = Math.cos(lean), sl = Math.sin(lean), up = (o, b, l, lk = 1) => o.copy(b).addScaledVector(F, l * sl * lk).setY(b.y + l * cl); up(J.C, J.P, 0.23); up(J.N, J.C, 0.29, 1); J.N.y += br + Pk * 0.09; const hp = lerp(0, this.pitch * 0.5, 1 - Pk); J.D.copy(J.N).addScaledVector(F, 0.23 * lerp(Math.sin(lean * 0.3 - hp), 0.35, Pk)).setY(J.N.y + 0.23 * Math.cos(lean * 0.3 - hp)); if (this.recoil > 0.05) J.D.addScaledVector(F, -0.012 * this.recoil);
    const tw = Math.sin(this.phase) * 0.06 * run * (1 - this.ads), aim = 0.09; J.shR.copy(J.N).addScaledVector(Rr, 0.185).addScaledVector(F, -aim + tw); J.shR.y -= 0.05; J.shL.copy(J.N).addScaledVector(Rr, -0.175).addScaledVector(F, aim - tw); J.shL.y -= 0.05; J.hr.copy(Rr);
    // Jambes
    const hx = lerp(0.1, 0.12, K); for (const sd of [-1, 1]) {
      const L = sd < 0, hip = L ? J.hipL : J.hipR, kn = L ? J.knL : J.knR, an = L ? J.anL : J.anR, to = L ? J.toL : J.toR; hip.copy(J.P).addScaledVector(Rr, hx * sd); hip.y -= 0.03; const a = this.phase + (L ? Math.PI : 0), amp = Math.min(0.46, sp * 0.105) * (1 - 0.35 * K), sw = Math.sin(a) * amp, lift = Math.max(0, Math.cos(a)) * (0.06 + run * 0.2 + spr * 0.1);
      const ox = sd * (0.11 + K * 0.05) + mr * sw, of = mf * sw + (sp < 0.15 ? (L ? 0.13 + K * 0.17 : -0.1 - K * 0.24) : 0) - 0.02; if (Pk > 0.6) { at(an, sd * 0.2, 0.09, -0.9 + sw * 0.6); at(kn, sd * (0.16 + Math.max(0, sw) * 0.5), 0.1, -0.5 + sw * 0.4); an.y = T.height(an.x, an.z) + 0.1; an.y = Math.max(an.y, p.y - 0.25); to.copy(an).addScaledVector(F, -0.1).addScaledVector(Rr, sd * 0.1); to.y -= 0.03; ik(hip, an, L_TH, L_SH, V(Rr.x * sd, 0.1, Rr.z * sd), kn); continue; }
      at(an, ox, 0, of); let gy = this.ground ? T.height(an.x, an.z) : p.y - 0.05; if (Math.abs(gy - p.y) > 0.42) gy = p.y; an.y = gy + 0.09 + (sp > 0.15 ? lift : 0) + (this.ground ? 0 : 0.16 + sd * 0.1) + mt * (L ? 0.5 : 0.15); const pt = sp > 0.15 ? Math.max(0, -Math.sin(a + 0.6)) * 0.55 * run : 0; const pole = V(F.x + Rr.x * sd * (0.18 + K * 0.25), 0.15, F.z + Rr.z * sd * (0.18 + K * 0.25)); ik(hip, an, L_TH, L_SH, pole, kn); to.copy(an).addScaledVector(F, 0.18 * Math.cos(pt)); to.y -= 0.045 + 0.18 * Math.sin(pt) * 0.8;
    }
    // Arme et bras
    const g = this.body.gun, rl = this.reloadT > 0 ? Math.sin(sat(1 - this.reloadT / (this.reloadMax || 1)) * Math.PI) : 0, low = Math.max(spr, mt, this.swapT > 0 ? 0.7 : 0), pit = lerp(this.pitch, -0.45, low) - rl * 0.25, ya = this.yaw + low * 0.95 + (1 - this.ads) * 0.05, cp = Math.cos(pit), D = V(-Math.sin(ya) * cp, Math.sin(pit), -Math.cos(ya) * cp); const side = this.W?.side, rpg = this.w?.id === 'rpg', o = V().copy(J.shR).addScaledVector(D, side ? 0.46 : rpg ? 0.16 : 0.27).addScaledVector(Rr, side ? -0.13 : rpg ? 0 : -0.05); o.y += (side ? 0.03 : rpg ? 0.06 : 0.0) + this.ads * 0.04 - low * 0.2 - (1 - this.ads) * (1 - Pk) * 0.045; if (low) o.addScaledVector(Rr, -0.1 * low).addScaledVector(F, 0.06 * low); o.addScaledVector(D, -0.03 * this.recoil);
    if (g) { g.position.copy(o); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pit + this.recoil * 0.035, ya, rl * 0.35 + low * 0.25, 'YXZ')); g.quaternion.copy(q); J.haR.set(0, -0.05, 0.055).applyQuaternion(q).add(o); const m = g.userData.grip2; J.haL.set(-0.012, m[1] - 0.045, -m[0] + 0.075).applyQuaternion(q).add(o); if (rl > 0.02) J.haL.lerp(V().copy(J.C).addScaledVector(Rr, -0.1).addScaledVector(F, 0.2), rl * 0.85); if (this.throwT > 0) { const k = this.throwT; J.haL.copy(J.shL).addScaledVector(F, 0.45 * Math.cos(k * 5)).setY(J.shL.y + 0.35 * Math.sin(k * 6)); } } if (dig >= 0 && g) { const [H, B] = shovelAt(dig); at(J.haR, ...H); at(_b, ...B); _b.sub(J.haR).normalize(); g.quaternion.setFromUnitVectors(_b0, _b); g.position.copy(J.haR).addScaledVector(_b, 0.5); J.haL.copy(J.haR).addScaledVector(_b, 0.42); }
    if (this.healing) { const k = 0.5 + 0.5 * Math.sin(G.time * 9); at(J.haR, 0.05, lerp(0.38, 0.27, k), 0.56); at(J.haL, -0.05, lerp(0.4, 0.29, k), 0.5); if (g) { g.position.copy(J.C).addScaledVector(F, -0.24); g.quaternion.setFromEuler(new THREE.Euler(0.9, this.yaw + 1.57, 0.4, 'YXZ')); } } if (this.climb) { const k = Math.sin(this.climb * 22) * 0.14; at(J.haR, 0.2, 1.62 + k, 0.42); at(J.haL, -0.2, 1.62 - k, 0.42); }
    if (this.building) { const k = Math.abs(Math.sin(G.time * 7)); at(J.haR, 0.16, lerp(1.25, 0.5, k) * lerp(1, 0.7, K), 0.5); at(J.haL, -0.14, 0.62, 0.45); }
    ik(J.shR, J.haR, L_UA, L_FA, V(Rr.x * 0.75 - F.x * 0.2, -1, Rr.z * 0.75 - F.z * 0.2), J.elR); ik(J.shL, J.haL, L_UA, L_FA, V(-Rr.x * 0.5, -1, -Rr.z * 0.5), J.elL); J.chest.lerpVectors(J.C, J.N, 0.5); this.body.right.copy(Rr); this.throwT = Math.max(0, this.throwT - dt);
    if (this.wake) { const w = this.wake, k = smooth(0, 1, (w.t += dt) / 0.7); for (const n of JN) J[n].lerpVectors(w.J[n], _b.copy(J[n]), k); if (w.t > 0.7) this.wake = null; }
    const eh = lerp(lerp(EYE[0], EYE[1], K), EYE[2], Pk); this.eye.set(p.x, p.y + eh, p.z);
  }
  /** Conducteur ou servant assis : corps masqué. */
  update(dt) {
    if (!this.alive) { this.deadT += dt; if (this.rag && this.rag.t < 5) { this.ragdoll(dt); this.body?.apply(); } this.body?.detail(this.R.camera, false); return; }
    if (this.vehicle?.board?.s === this) { this.vehicle.climb(dt); return; }
    if (this.vehicle) { this.pos.copy(this.vehicle.pos); this.eye.copy(this.vehicle.pos).setY(this.vehicle.pos.y + 2.2); this.J.chest.copy(this.eye); return; } this.tickWeapon(dt); this.move(dt); if (!this.alive) return; if (G.time - this.lastHit > 6 && this.hp < 100) this.hp = Math.min(100, this.hp + 9 * dt); this.pose(dt); this.body.apply(); this.body.detail(this.R.camera, true);
  }
  hitTest(o, d, max) {
    const J = this.J, c = J.C, t0 = (c.x - o.x) * d.x + (c.y - o.y) * d.y + (c.z - o.z) * d.z, tc = clamp(t0, 0, max), ex = o.x + d.x * tc - c.x, ey = o.y + d.y * tc - c.y, ez = o.z + d.z * tc - c.z; if (ex * ex + ey * ey + ez * ez > 1.7) return null; let best = null;
    const cap = (a, b, r, mul, part) => { const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z, B = d.x * ux + d.y * uy + d.z * uz, C = ux * ux + uy * uy + uz * uz, D = d.x * wx + d.y * wy + d.z * wz, E = ux * wx + uy * wy + uz * wz, den = C - B * B; let s = den > 1e-6 ? clamp((E - B * D) / den, 0, 1) : 0; const t = B * s - D; const px = wx + d.x * t - ux * s, py = wy + d.y * t - uy * s, pz = wz + d.z * t - uz * s, q = px * px + py * py + pz * pz; if (q > r * r) return; const h = t - Math.sqrt(r * r - q); if (h < -r * 2 || h > max) return; if (!best || h < best.t) best = { t: Math.max(0, h), mul, part }; };
    const hd = V().lerpVectors(J.N, J.D, 0.78); cap(V().lerpVectors(J.N, J.D, 0.6), hd, 0.125, 2.6, 'head'); cap(J.P, J.N, 0.2, 1, 'torso'); cap(J.hipL, J.knL, 0.095, 0.72, 'leg'); cap(J.knL, J.anL, 0.075, 0.6, 'leg'); cap(J.hipR, J.knR, 0.095, 0.72, 'leg'); cap(J.knR, J.anR, 0.075, 0.6, 'leg'); cap(J.shL, J.elL, 0.07, 0.7, 'arm'); cap(J.shR, J.elR, 0.07, 0.7, 'arm'); return best;
  }
  aimDir() { const c = Math.cos(this.pitch); return V(-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c); }
}

