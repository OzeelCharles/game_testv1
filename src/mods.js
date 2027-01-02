// Modularité : accessoires possibles par arme, effets sur ses chiffres, types de grenades.

/** Emplacements : v viseur, b bouche, g sous le garde-main, c chargeur. */
export const PLACES = { v: 'Viseur', b: 'Bouche', g: 'Poignée', c: 'Chargeur' };
/** f(w) modifie une copie des chiffres de l'arme. d : ce que le joueur gagne et perd. */
export const MODS = {
  v: {
    '': { name: 'Mire d’origine', d: 'Rien de plus à porter.' },
    point: { name: 'Point rouge', d: 'Visée nette et rapide à courte distance.', f: w => { w.zoom = Math.max(w.zoom, 1.45); w.ads *= 0.94; } },
    holo: { name: 'Holographique', d: 'Grande fenêtre : visée la plus rapide, grossissement nul.', f: w => { w.ads *= 0.86; } },
    x3: { name: 'Lunette × 3', d: 'Voit loin, mais se met en place lentement.', f: w => { w.zoom = 3; w.scope = true; w.ads *= 1.3; w.spread[0] *= 0.75; } },
  },
  b: {
    '': { name: 'Canon nu', d: 'Comportement d’origine.' },
    cache: { name: 'Cache-flammes', d: 'Flamme presque invisible, tir un peu plus groupé.', f: w => { w.flash = 0.3; w.spread[0] *= 0.88; } },
    frein: { name: 'Frein de bouche', d: 'Le canon monte 28 % de moins ; détonation plus forte.', f: w => { w.rec[0] *= 0.72; w.rec[1] *= 0.85; w.fort = 1.2; } },
    silence: { name: 'Silencieux', d: 'Tir étouffé, invisible sur la carte ennemie. Balle plus lente, portée réduite.', f: w => { w.sil = true; w.flash = 0; w.vel *= 0.92; w.range *= 0.82; w.rec[0] *= 0.9; w.ads *= 1.08; } },
  },
  g: {
    '': { name: 'Garde-main nu', d: 'Léger.' },
    verticale: { name: 'Poignée verticale', d: 'Recul vertical réduit de 18 %.', f: w => { w.rec[0] *= 0.82; } },
    inclinee: { name: 'Poignée inclinée', d: 'Recul latéral réduit de 35 %, visée plus vive.', f: w => { w.rec[1] *= 0.65; w.ads *= 0.92; } },
    bipied: { name: 'Bipied', d: 'Couché ou accroupi : recul réduit de moitié. Un peu lourd.', f: w => { w.bip = 0.5; w.move *= 0.97; } },
  },
  c: {
    '': { name: 'Chargeur standard', d: 'Comportement d’origine.' },
    grand: { name: 'Grande capacité', d: 'Moitié de cartouches en plus ; rechargement plus long.', f: w => { w.mag = Math.round(w.mag * 1.5); w.reload *= 1.18; w.ads *= 1.06; w.move *= 0.985; } },
    jumele: { name: 'Chargeurs jumelés', d: 'Rechargement 25 % plus rapide.', f: w => { w.reload *= 0.75; w.move *= 0.99; } },
  },
};
const TOUT = ['', 'point', 'holo', 'x3'], BOU = ['', 'cache', 'frein', 'silence'], POI = ['', 'verticale', 'inclinee', 'bipied'], CHA = ['', 'grand', 'jumele'];
/** Accessoires acceptés ; x : abscisse du viseur, gx : abscisse de la poignée (m). */
export const MONT = {
  ak74: { v: TOUT, b: BOU, g: POI, c: CHA, x: 0.06, gx: 0.3 }, m4: { b: BOU, g: POI, c: CHA, gx: 0.3 }, l85: { b: BOU, g: POI, c: CHA, gx: 0.25 }, fal: { b: BOU, g: POI, c: CHA, gx: 0.36 },
  smg: { v: TOUT, b: BOU, g: ['', 'verticale', 'inclinee'], c: CHA, x: 0.05, gx: 0.27 }, mp5: { v: TOUT, b: BOU, g: ['', 'verticale', 'inclinee'], c: CHA, x: 0.06, gx: 0.26 },
  rpk: { v: TOUT, b: ['', 'cache', 'frein'], g: ['', 'verticale', 'inclinee'], c: CHA, x: 0.06, gx: 0.3 }, pkm: { v: TOUT, b: ['', 'frein'], x: 0.0 },
  svd: { b: BOU, g: ['', 'bipied'], c: ['', 'grand'], gx: 0.42 }, mosin: { b: ['', 'frein', 'silence'], g: ['', 'bipied'], gx: 0.42 }, vss: { g: ['', 'verticale', 'bipied'], c: CHA, gx: 0.3 },
  shotgun: { v: ['', 'point', 'holo'], b: ['', 'frein'], x: 0.06 }, benelli: { v: ['', 'point', 'holo'], b: ['', 'frein'], x: 0.06 }, p38: { b: ['', 'silence'] }, glock: { b: ['', 'silence'], c: ['', 'grand'] }, m1911: { b: ['', 'silence'], c: ['', 'grand'] },
};
/** Ne garde que les accessoires que l'arme accepte. */
export const permis = (id, m) => { const o = {}, M = MONT[id]; if (M && m) for (const k in PLACES) if (m[k] && M[k]?.includes(m[k])) o[k] = m[k]; return o; };
export const cle = m => Object.keys(PLACES).map(k => m?.[k] || '').join('.');
const cache = new Map();
/** Chiffres de l'arme w une fois équipée de m (objet partagé : ne pas le modifier). */
export function chiffres(id, w, m) {
  m = permis(id, m); const k = id + cle(m); let r = cache.get(k); if (r) return r; r = { ...w, spread: [...w.spread], rec: [...w.rec] };
  for (const p in m) MODS[p][m[p]].f?.(r); cache.set(k, r); return r;
}

/** Grenades au choix. n : emportées ; choc : éclate au premier contact. */
export const NADES = {
  frag: { name: 'Fragmentation', court: 'Grenade', n: 2, d: 'Explose 3,4 s après le lancer, éclats jusqu’à 7 m. Rebondit : bonne pour vider un abri.', r: 7, dmg: 140, vis: 2.1, crater: 1.05, box: 150, veh: 0.16 },
  impact: { name: 'À impact', court: 'Gr. à impact', n: 2, choc: true, d: 'Éclate au premier choc : aucune fuite possible, mais souffle plus court (5 m) et rien à faire rouler.', r: 5, dmg: 125, vis: 1.8, crater: 0.8, box: 120, veh: 0.16 },
  molotov: { name: 'Cocktail Molotov', court: 'Molotov', n: 2, choc: true, d: 'Nappe de feu de 3 m pendant 11 s : interdit un passage, brûle le bois. La pluie l’abrège.' },
  rkg: { name: 'Antichar RKG-3', court: 'Gr. antichar', n: 1, choc: true, d: 'Charge creuse lancée à la main : traverse le toit des blindés. Lourde, se lance de près.', r: 3.6, dmg: 130, vis: 2.2, crater: 0.9, box: 240, veh: 0, char: 340 },
};
