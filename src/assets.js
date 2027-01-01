// Chargement des ressources (Poly Haven, CC0) et textures procédurales.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rng, fbm, sat } from './core.js';

export const A = { tex: {}, models: {}, layers: null, sky: null, sunDir: new THREE.Vector3() };

const GROUND = ['brown_mud_03', 'brown_mud_leaves_01', 'burned_ground_01', 'excavated_soil_wall', 'rubble'];
const SURF = ['old_planks_02', 'damaged_plaster', 'broken_brick_wall', 'cracked_concrete_wall', 'green_metal_rust', 'rusty_metal_02', 'roof_slates_02', 'bark_brown_02', 'hessian_230', 'rough_plaster_broken', 'stacked_brick_wall', 'clay_roof_tiles_02', 'corrugated_iron_02', 'concrete_block_wall', 'brown_mud_03'];
const MODELS = ['bolt_action_rifle_7_62', 'service_pistol', 'ammo_box', 'old_military_crate', 'metal_jerrycan_green', 'old_tyre', 'concrete_road_barrier_02', 'Barrel_01', 'akm', 'm4', 'g3', 'svd', 'shotgun', 'rpg', 'covered_car', 'rock_09', 'cement_bag', 'dry_branches_medium_01', 'tree_stump_01', 'wooden_military_crate', 'rusted_spade_01'];
const GLB = ['t72', 'painted_wooden_table', 'painted_wooden_chair_01', 'painted_wooden_cabinet', 'barrel_stove', 'old_bed_frame', 'painted_wooden_shelves'];

const img = url => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Image introuvable : ' + url)); i.src = url; });

/** Regroupe les couches de sol en une texture tableau (limite de 16 samplers WebGL). */
async function layerArray(suffix, srgb, size, tick) {
  const n = GROUND.length, data = new Uint8Array(size * size * 4 * n);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  const imgs = await Promise.all(GROUND.map(m => img(`assets/tex/${m}_${suffix}.jpg`).then(i => (tick(), i))));
  imgs.forEach((im, i) => { g.drawImage(im, 0, 0, size, size); data.set(g.getImageData(0, 0, size, size).data, i * size * size * 4); });
  const t = new THREE.DataArrayTexture(data, size, size, n);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; return t;
}

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}

function pixels(g, w, h, f) { const d = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, r = f(x, y); d.data[o] = r[0]; d.data[o + 1] = r[1]; d.data[o + 2] = r[2]; d.data[o + 3] = r[3] ?? 255; } g.putImageData(d, 0, 0); }
/** Bruit raccordable. */
const tileN = (x, y, s, w, o = 4) => { const u = x / w, v = y / w; const a = fbm(u * s, v * s, o), b = fbm((u - 1) * s, v * s, o), c = fbm(u * s, (v - 1) * s, o), d = fbm((u - 1) * s, (v - 1) * s, o); return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v; };

function makeProcedural() {
  const T = A.tex;
  const weave = (x, y) => { const a = Math.sin(x * Math.PI / 2) * 0.5 + 0.5, b = Math.sin(y * Math.PI / 2) * 0.5 + 0.5; return ((x >> 1) + (y >> 1)) & 1 ? a : b; };
  T.burlap = canvasTex(256, 256, (g, w, h) => pixels(g, w, h, (x, y) => { const n = tileN(x, y, 5, w), k = 0.62 + 0.24 * weave(x, y) + n * 0.45; return [150 * k, 128 * k, 92 * k]; }));
  T.burlapN = canvasTex(256, 256, (g, w, h) => pixels(g, w, h, (x, y) => { const H = (a, b) => weave(a & 255, b & 255) * 0.8 + tileN(a & 255, b & 255, 8, w, 2) * 2; return [128 + 60 * (H(x - 1, y) - H(x + 1, y)), 128 + 60 * (H(x, y + 1) - H(x, y - 1)), 235]; }), { srgb: false });
  // Géotextile sous treillis soudé (bastions)
  T.hesco = canvasTex(256, 256, (g, w, h) => { pixels(g, w, h, (x, y) => { const n = tileN(x, y, 4, w), d = Math.min(x & 31, y & 31, 31 - (x & 31), 31 - (y & 31)), k = (0.7 + n * 0.6 + 0.12 * weave(x, y)) * (0.72 + 0.28 * sat(d / 9)); return [138 * k, 124 * k, 96 * k]; }); g.lineWidth = 2.2; for (let i = 0; i <= 8; i++) for (const [c, o] of [['rgba(20,17,13,.55)', 2], ['rgb(150,146,136)', 0]]) { g.strokeStyle = c; g.beginPath(); g.moveTo(i * 32 + o, 0); g.lineTo(i * 32 + o, h); g.moveTo(0, i * 32 + o); g.lineTo(w, i * 32 + o); g.stroke(); } });
  const camo = (pal, seed) => canvasTex(256, 256, (g, w, h) => pixels(g, w, h, (x, y) => {
    const px = x & ~1, py = y & ~1; const n = tileN(px + seed, py, 6, w, 3), m = tileN(px, py + seed * 3, 9, w, 3);
    const c = n > 0.16 ? pal[0] : n < -0.17 ? pal[1] : m > 0.1 ? pal[2] : pal[3];
    const k = 0.86 + 0.2 * weave(x, y) + tileN(x, y, 14, w, 2) * 0.35; return [c[0] * k, c[1] * k, c[2] * k];
  }));
  T.camo0 = camo([[96, 98, 66], [48, 52, 36], [122, 112, 80], [74, 78, 50]], 11);
  T.camo1 = camo([[104, 96, 74], [58, 50, 38], [84, 88, 72], [124, 108, 82]], 57);
  // Bouffées de fumée 2x2 (atlas) : r = densité, g = éclairage pseudo-volumique
  T.puff = canvasTex(512, 512, (g, w, h) => pixels(g, w, h, (x, y) => {
    const q = (x >> 8) + (y >> 8) * 2, u = ((x & 255) / 255) * 2 - 1, v = ((y & 255) / 255) * 2 - 1;
    const n = fbm(u * 2.2 + q * 13, v * 2.2 + q * 7, 5), r = Math.sqrt(u * u + v * v) + n * 0.55;
    const edge = sat((1 - Math.sqrt(u * u + v * v)) * 5), d = sat((0.86 - r) * 1.9) * edge;
    const l = sat(0.55 - v * 0.42 + fbm(u * 3.1 + q * 5, v * 3.1 + 40, 4) * 0.9); return [d * 255, l * 255, 0, 255];
  }), { srgb: false, repeat: false });
  // Touffe d'herbe sèche
  T.grass = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); const r = rng(5);
    for (let i = 0; i < 150; i++) {
      const x = w * (0.5 + (r() - 0.5) * 0.86), b = (r() - 0.5) * 70, H = h * (0.25 + r() * r() * 0.72), k = 0.55 + r() * 0.6;
      g.strokeStyle = `rgb(${(132 * k) | 0},${(116 * k) | 0},${(70 * k) | 0})`; g.lineWidth = 1.4 + r() * 1.7; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + b * 0.2, h - H * 0.6, x + b, h - H); g.stroke();
    }
  }, { repeat: false });
  // Planche de végétation : écorce | sapin | feuillage roussi | ronces sèches
  T.flore = canvasTex(1024, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h); const r = rng(77); for (let y = 0; y < h; y += 2) for (let x = 0; x < 56; x += 2) { const k = 0.5 + r() * 0.5; g.fillStyle = `rgb(${(78 * k) | 0},${(64 * k) | 0},${(50 * k) | 0})`; g.fillRect(x, y, 2, 2); }
    const ln = (x, y, a, l, t, c) => { const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.strokeStyle = c; g.lineWidth = t; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); return [X, Y]; };
    const ne = (x, y, a, L) => { for (let i = 0; i < L; i += 2.2) { const X = x + Math.cos(a) * i, Y = y + Math.sin(a) * i, k = 0.55 + r() * 0.6, l = (13 + r() * 9) * (1 - i / L * 0.5); for (const s of [-1, 1]) ln(X, Y, a + s * (0.75 + r() * 0.35), l, 2.2, `rgb(${(58 * k) | 0},${(72 * k) | 0},${(44 * k) | 0})`); } ln(x, y, a, L, 3, '#3d3226'); };
    ne(224, 508, -1.57, 480); for (let i = 0; i < 15; i++) { const y = 480 - i * 30, L = (135 - i * 7) * (0.75 + r() * 0.35); for (const s of [-1, 1]) ne(224, y, s > 0 ? -0.55 - r() * 0.15 : -2.59 + r() * 0.15, L); }
    const br = (x, y, a, l, t, x0, x1, leaf) => { if (l < 17 || x < x0 || x > x1 || y < 6) return; const [X, Y] = ln(x, y, a, l, t, '#4a3d30'); if (leaf && l < 40) for (let i = 0; i < 2; i++) { const k = 0.55 + r() * 0.6, q = r(), px = Math.min(x1, Math.max(x0, X + (r() - 0.5) * 30)), py = Math.max(8, Y + (r() - 0.5) * 30); g.fillStyle = q < 0.5 ? `rgb(${(96 * k) | 0},${(88 * k) | 0},${(46 * k) | 0})` : q < 0.8 ? `rgb(${(124 * k) | 0},${(84 * k) | 0},${(44 * k) | 0})` : `rgb(${(70 * k) | 0},${(78 * k) | 0},${(44 * k) | 0})`; g.beginPath(); g.ellipse(px, py, 7, 3.4, r() * 6.28, 0, 7); g.fill(); } for (let i = 0; i < 3; i++) br(X, Y, a + (r() - 0.5) * 1.5, l * (0.6 + r() * 0.25), Math.max(1.6, t * 0.68), x0, x1, leaf); };
    for (let i = 0; i < 2; i++) br(535, 510, -1.57 + (i - 0.5) * 0.45, 130, 6, 394, 676, true); for (let i = 0; i < 4; i++) br(855 + (i - 1.5) * 26, 511, -1.57 + (i - 1.5) * 0.36, 112, 4.2, 700, 1012, false);
  }, { repeat: false });
  // Silhouettes d'arbres morts pour l'horizon
  T.treeline = canvasTex(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); const r = rng(9);
    const br = (x, y, a, l, t) => { if (l < 5) return; const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.lineWidth = t; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); const n = 2 + (r() < 0.4 ? 1 : 0); for (let i = 0; i < n; i++) br(X, Y, a + (r() - 0.5) * 1.3, l * (0.62 + r() * 0.2), t * 0.66); };
    g.strokeStyle = '#5c5c5e'; for (let i = 0; i < 46; i++) br(r() * w, h, -Math.PI / 2 + (r() - 0.5) * 0.2, 26 + r() * 38, 3 + r() * 2);
    g.fillStyle = '#5c5c5e'; for (let i = 0; i < 260; i++) { g.beginPath(); g.ellipse(r() * w, h, 8 + r() * 24, 6 + r() * 26, 0, 0, 7); g.fill(); }
  });
  T.treeline.wrapT = THREE.ClampToEdgeWrapping;
  // Impact
  T.decal = canvasTex(64, 64, (g, w, h) => pixels(g, w, h, (x, y) => { const u = x / 32 - 1, v = y / 32 - 1, r = Math.sqrt(u * u + v * v) + fbm(u * 4, v * 4, 3) * 0.35; const a = sat((0.75 - r) * 2.2); const c = r < 0.28 ? 8 : 70; return [c, c * 0.92, c * 0.85, a * 255]; }), { repeat: false });
}

/** Corps du soldat : en-tête JSON, puis par niveau de détail sommets (position, normale, uv), index, os, poids, ombrage et pièce. */
function readBody(buf) {
  const n = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), b = 4 + n;
  return H.map(h => { let o = b + h.o; const take = (T, c) => { const a = new T(buf, o, c); o += a.byteLength; return a; }; return { n: h.n, v: take(Float32Array, h.n * 8), idx: take(Uint32Array, h.t), si: take(Uint8Array, h.n * 4), sw: take(Uint8Array, h.n * 4), ao: take(Uint8Array, h.n * 2) }; });
}

/** Position du soleil : pixel le plus lumineux du ciel HDR. */
function findSun(t) {
  const d = t.image.data, w = t.image.width, h = t.image.height, half = d instanceof Uint16Array;
  let best = -1, bi = 0;
  for (let i = 0; i < w * h; i++) { const v = half ? THREE.DataUtils.fromHalfFloat(d[i * 4]) + THREE.DataUtils.fromHalfFloat(d[i * 4 + 1]) : d[i * 4] + d[i * 4 + 1]; if (v > best) { best = v; bi = i; } }
  const u = (bi % w + 0.5) / w, y = (Math.floor(bi / w) + 0.5) / h;
  const phi = (u - 0.5) * Math.PI * 2, el = t.flipY ? (0.5 - y) * Math.PI : (y - 0.5) * Math.PI;
  return new THREE.Vector3(Math.cos(phi) * Math.cos(el), Math.abs(Math.sin(el)), Math.sin(phi) * Math.cos(el));
}

export async function loadAssets(onProgress) {
  const total = GROUND.length * 3 + SURF.length * 3 + MODELS.length + GLB.length + 4; let done = 0;
  const tick = () => onProgress(++done / total);
  const tl = new THREE.TextureLoader(), gl = new GLTFLoader();
  const jobs = [];
  jobs.push(layerArray('diff', true, 1024, tick).then(t => (A.gDiff = t)), layerArray('nor', false, 1024, tick).then(t => (A.gNor = t)), layerArray('arm', false, 1024, tick).then(t => (A.gArm = t)));
  for (const n of SURF) for (const s of ['diff', 'nor', 'arm']) jobs.push(tl.loadAsync(`assets/tex/${n}_${s}.jpg`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (s === 'diff') t.colorSpace = THREE.SRGBColorSpace; A.tex[`${n}_${s}`] = t; tick(); }));
  for (const n of MODELS) jobs.push(gl.loadAsync(`assets/models/${n}/${n}.gltf`).then(m => { A.models[n] = m.scene; tick(); }));
  for (const n of GLB) jobs.push(gl.loadAsync(`assets/models/${n}/${n}.glb`).then(m => { A.models[n] = m.scene; tick(); }));
  for (const s of ['diff', 'nor']) jobs.push(tl.loadAsync(`assets/models/soldat/soldat_${s}.jpg`).then(t => { t.anisotropy = 8; if (s === 'diff') t.colorSpace = THREE.SRGBColorSpace; A.tex['soldat_' + s] = t; tick(); }));
  jobs.push(fetch('assets/models/soldat/soldat.bin').then(r => { if (!r.ok) throw new Error('Modèle introuvable : soldat'); return r.arrayBuffer(); }).then(b => { A.soldat = readBody(b); tick(); }));
  jobs.push(new HDRLoader().loadAsync('assets/sky.hdr').then(t => { t.mapping = THREE.EquirectangularReflectionMapping; A.sky = t; A.sunDir.copy(findSun(t)); tick(); }));
  await Promise.all(jobs);
  makeProcedural();
}

const cache = new Map();
/** Matériau PBR standard à partir d'un jeu de textures. */
export function surf(name, o = {}) {
  const key = name + JSON.stringify(o); if (cache.has(key)) return cache.get(key);
  const T = A.tex, m = new THREE.MeshStandardMaterial({ map: T[name + '_diff'], normalMap: T[name + '_nor'], roughnessMap: T[name + '_arm'], metalnessMap: T[name + '_arm'], aoMap: null, metalness: 0, roughness: 1, ...o });
  cache.set(key, m); return m;
}
