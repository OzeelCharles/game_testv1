// Utilitaires partagés : maths, aléatoire, bruit, clavier, état global.
import * as THREE from 'three';

/** État global partagé entre les modules (terrain, monde, fx, audio, joueur...). */
export const G = {
  time: 0, dt: 0, timeScale: 1,
  soldiers: [], vehicles: [], flags: [], drones: [],
  state: 'load', // load | menu | play | end
};

// ---------- Réglages persistants ----------
// auto : l'utilisateur n'a pas choisi de qualité, le jeu décide selon la carte graphique
export const settings = { auto: true, quality: 'high', sens: 1, fov: 78, volume: 0.8, difficulty: 1, blood: true, size: 10, duration: 20, reserve: 1, weather: 'couvert', team: 0, mode: 'conquete', role: 'attaque', prep: 60, carte: 'grande', mods: {}, nade: 'frag', keys: {} };
try { const q = JSON.parse(localStorage.getItem('rasp.settings') || '{}'); Object.assign(settings, 'quality' in q ? { auto: false } : null, q); } catch { /* stockage indisponible */ }
if (settings.team !== 1) settings.team = 0;
if (!settings.mods || typeof settings.mods !== 'object') settings.mods = {};
if (!['frag', 'impact', 'molotov', 'rkg'].includes(settings.nade)) settings.nade = 'frag';
if (!settings.keys || typeof settings.keys !== 'object') settings.keys = {};
if (![30, 60, 90, 120].includes(settings.prep)) settings.prep = 60;
if (![10, 16, 24, 32].includes(settings.size)) settings.size = 10;

/** Grand format : front élargi, cinq secteurs. Toujours au-delà de 16 contre 16 ; au choix en Conquête ; l'attaque en petit effectif garde la carte compacte. */
export const grande = () => settings.size > 16 || settings.mode !== 'assaut' && settings.carte !== 'compacte';
export const BIG = grande();
export const WORLD = BIG ? 384 : 256; // côté du terrain (m)
export const HALF = WORLD / 2;
export const PLAY_X = 119, PLAY_Z = BIG ? 156 : 92; // limites jouables

/** Enceinte de la base d'une équipe (0 à l'ouest, 1 à l'est), élargie de m mètres. */
export const BASE_X = 88, BASE_Z = 31;
export const inBase = (team, x, z, m = 0) => (team ? x : -x) > BASE_X - m && Math.abs(z) < BASE_Z + 3 + m;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sat = v => clamp(v, 0, 1);
export const smooth = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = a => a[(Math.random() * a.length) | 0];
export const wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
export const angDamp = (a, b, k, dt) => a + wrapPi(b - a) * (1 - Math.exp(-k * dt));
export const dist2 = (ax, az, bx, bz) => { const x = ax - bx, z = az - bz; return x * x + z * z; };
export const hyp = (x, z) => Math.sqrt(x * x + z * z);

/** Générateur déterministe : la carte est identique à chaque partie. */
export function rng(seed) {
  let s = seed >>> 0;
  const f = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a, b) => a + f() * (b - a);
  return f;
}

function hash(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v) * 2 - 1;
}
export function fbm(x, y, o = 4) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * vnoise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; } return s; }

/** Distance d'un point au segment ab (2D), renvoie {d,t}. */
export function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, l = vx * vx + vz * vz;
  const t = l ? sat(((px - ax) * vx + (pz - az) * vz) / l) : 0;
  return { d: hyp(px - ax - vx * t, pz - az - vz * t), t };
}

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------- Clavier : positions physiques, libellés selon la disposition ----------
const AZ = { KeyQ: 'A', KeyW: 'Z', KeyA: 'Q', KeyZ: 'W', Semicolon: 'M', KeyM: ',' };
let layout = null;
const isFr = (navigator.language || 'fr').toLowerCase().startsWith('fr');
navigator.keyboard?.getLayoutMap?.().then(m => { layout = m; dispatchEvent(new Event('layoutready')); }).catch(() => {});
const nomTouche = code => {
  const named = { Space: 'Espace', ShiftLeft: 'Maj', ShiftRight: 'Maj D', ControlLeft: 'Ctrl', ControlRight: 'Ctrl D', AltLeft: 'Alt', AltRight: 'Alt Gr', CapsLock: 'Verr. maj', Enter: 'Entrée', Backspace: 'Retour', Tab: 'Tab', Escape: 'Échap', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: 'Clic G', Mouse1: 'Clic M', Mouse2: 'Clic D', Mouse3: 'Souris 4', Mouse4: 'Souris 5', Wheel: 'Molette' };
  if (named[code]) return named[code];
  if (code.startsWith('Digit')) return code.slice(5); if (code.startsWith('Numpad')) return 'Pavé ' + code.slice(6);
  const l = layout?.get(code); if (l) return l.toUpperCase();
  if (isFr && AZ[code]) return AZ[code];
  return code.replace('Key', '');
};
/** Nom affiché de la touche qui commande une action ; l'action porte le nom de sa touche d'origine. */
export const keyLabel = action => nomTouche(settings.keys[action] || action);
/** Actions modifiables. */
export const ACTIONS = [['KeyW', 'Avancer'], ['KeyS', 'Reculer'], ['KeyA', 'Aller à gauche'], ['KeyD', 'Aller à droite'], ['ShiftLeft', 'Courir · retenir son souffle · accélérer (drone)'], ['Space', 'Sauter, escalader · mitrailleuse du blindé'], ['KeyC', "S'accroupir"], ['KeyX', 'Se coucher'], ['Mouse0', 'Tirer'], ['Mouse2', 'Viser'], ['KeyR', "Recharger · pivoter l'ouvrage"], ['Digit1', 'Arme principale'], ['Digit2', 'Arme de poing'], ['Digit3', 'Gadget 1'], ['Digit4', 'Gadget 2'], ['Digit5', 'Gadget 3'], ['KeyG', 'Grenade'], ['KeyV', 'Fumigène'], ['KeyH', 'Se soigner'], ['KeyB', 'Marteau : construire, reconstruire'], ['KeyT', 'Pelle : creuser, remblayer'], ['KeyF', 'Véhicule, mitrailleuse fixe, mortier'], ['KeyE', 'Maintenir : réanimer, réparer'], ['Tab', 'Tableau des scores'], ['KeyP', 'Mode photo']];
let inverse = null;
/** Touche physique vers action ; null si la touche n'a plus de rôle. */
export function actionOf(code) {
  if (!inverse) { inverse = new Map(); for (const [a] of ACTIONS) if (settings.keys[a]) inverse.set(a, null); for (const [a] of ACTIONS) inverse.set(settings.keys[a] || a, a); }
  return inverse.has(code) ? inverse.get(code) : code;
}
/** Attribue une touche à une action ; si elle servait ailleurs, les deux actions échangent. null : tout rétablir. */
export function bindKey(action, code) {
  if (!action) settings.keys = {}; else { const K = settings.keys, was = K[action] || action, other = ACTIONS.find(([a]) => a !== action && (K[a] || a) === code)?.[0]; const put = (a, c) => { if (c === a) delete K[a]; else K[a] = c; }; put(action, code); if (other) put(other, was); }
  inverse = null; saveSettings(); dispatchEvent(new Event('layoutready'));
}

export function saveSettings() { try { localStorage.setItem('rasp.settings', JSON.stringify(settings)); } catch { /* idem */ } }

export const TEAM = [
  { name: 'Ukraine et Alliés', short: 'UKRAINE', color: '#62aef0', hex: 0x3f8fe0 },
  { name: 'Russie', short: 'RUSSIE', color: '#f0644c', hex: 0xd8331e },
];
