// Point d'entrée : chargement, règles de la partie (Conquête), boucle principale.
import * as THREE from 'three';
import { G, V, TEAM, settings, saveSettings, clamp, lerp, damp, rand, pick, hyp, sat, BIG, grande, PLAY_X, PLAY_Z, inBase, keyLabel } from './core.js';
import { loadAssets } from './assets.js';
import { initTextures, liberer } from './textures.js';
import { Renderer, Q } from './render.js';
import { FX } from './fx.js';
import { AudioSys } from './audio.js';
import { Terrain } from './terrain.js';
import { World, FORTS } from './world.js';
import { Combat, CLASSES, buildGun, buildGunFar, makeTool, W, NADES, MONT, engin } from './weapons.js';
import { Batch, fuse, caster } from './mesh.js';
import { Body, Soldier } from './soldier.js';
import { Crowd } from './crowd.js';
import { Assaut } from './assaut.js';
import { Vehicle, buildVehicle, VT } from './vehicle.js';
import { slabGeo, boisGeo, toitGeo } from './bati.js';
import { Nav, Bot } from './bot.js';
import { Weather } from './weather.js';
import { Player, input, bindInput, Drone, MG_AMMO } from './player.js';
import { HUD, wname } from './hud.js';
import { accessoires } from './gestes.js';
import { Membres } from './membres.js';

const $ = id => document.getElementById(id), canvas = $('view');
const NAMES = [
  ['Corbeau', 'Renard', 'Sapeur', 'Moineau', 'Forgeron', 'Loutre', 'Tilleul', 'Vannier', 'Écho', 'Brume', 'Chardon', 'Héron', 'Meunier', 'Bouleau', 'Tambour', 'Grive', 'Cordier', 'Belette', 'Sillon', 'Alouette', 'Genêt', 'Passeur', 'Hérisson', 'Sureau', 'Charron', 'Busard', 'Fougère', 'Veilleur', 'Martre', 'Osier', 'Pinson', 'Lanterne'],
  ['Vautour', 'Enclume', 'Sanglier', 'Cendre', 'Rouille', 'Molosse', 'Granit', 'Orage', 'Frelon', 'Silex', 'Tenaille', 'Goudron', 'Bélier', 'Scorie', 'Marteau', 'Vipère', 'Basalte', 'Rapace', 'Étau', 'Braise', 'Limier', 'Bitume', 'Ronce', 'Foreuse', 'Chacal', 'Fonte', 'Tonnerre', 'Acier', 'Ergot', 'Carcan', 'Soufre', 'Fauve']];
const ROLES = ['assaut', 'soutien', 'genie', 'eclaireur', 'assaut', 'soutien', 'assaut', 'genie', 'eclaireur', 'soutien'];
let R, started = false;
/** Renforts : calés sur la durée choisie pour que la partie ne s'arrête pas trop tôt. 0 : seule l'horloge décide. */
const reserve = () => settings.mode === 'assaut' ? Assaut.reserve() : (settings.reserve ? Math.round(25 * (settings.duration || 20) * (settings.size / 10) ** 0.34 * settings.reserve) : 999);
Object.assign(G, { maxTickets: reserve(), clock: 0, size: settings.size, sight: 1, tickets: [0, 0], corpses: [], emplacements: [], diff: settings.difficulty });

// ---------- Secousses et mitrailleuses fixes ----------
G.shake = (p, a, r) => { const c = R.camera.position, d = c.distanceTo(p); if (d < r && G.player) { const k = a * (1 - d / r); G.player.trauma = Math.min(1, G.player.trauma + k); if (d < r * 0.35) R.fxu.flash = Math.max(R.fxu.flash, k * 0.4); } menuShake = Math.min(0.6, menuShake + (d < r ? a * (1 - d / r) : 0)); };
let menuShake = 0;
G.onEmplacement = f => { const g = buildGunFar('pkm'); g.position.set(f.x + Math.sin(f.yaw) * 0.42, f.y + 1.09, f.z + Math.cos(f.yaw) * 0.42); g.rotation.order = 'YXZ'; g.rotation.y = f.yaw + Math.PI; R.scene.add(g); f.gun = g; f.user = null; f.heat = 0; f.over = false; f.ammo = MG_AMMO; f.load = 0; G.emplacements.push(f); };
G.onEmplacementLost = f => { R.scene.remove(f.gun); const i = G.emplacements.indexOf(f); if (i >= 0) G.emplacements.splice(i, 1); };

/** Durée ou renforts modifiés en cours de partie : les compteurs suivent dans la même proportion. */
/** Mode, rôle ou préparation modifiés : pris en compte à la prochaine bataille. */
G.onRules = () => { if (!!G.as !== (settings.mode === 'assaut')) return; const m = reserve(); G.tickets = G.tickets.map(t => t * m / G.maxTickets); G.maxTickets = m; };
/** Secondes restantes, Infinity sans limite de temps. */
G.left = () => (settings.duration ? Math.max(0, settings.duration * 60 - G.clock) : Infinity);
// ---------- Évènements ----------
G.onKill = (v, by, w, head) => {
  if (G.state === 'end') return; G.tickets[v.team]--; G.hud.kill(v, by, w, head); if (by && by !== v && by.team !== v.team) { by.k++; by.score += head ? 125 : 100; if (by === G.player.s) { G.player.streak++; G.hud.feat(head ? 'Tir en pleine tête' : 'Ennemi éliminé', head ? 125 : 100); if (G.player.streak === 3) G.hud.feat('Série de 3', 0); if (G.player.streak === 5) G.hud.feat('Inarrêtable', 0); } }
  for (const id in v.hitters) { const a = G.soldiers[id]; if (a && a !== by && v.hitters[id] > 25) { a.score += 40; if (a === G.player.s) G.hud.feat('Assistance', 40); } }
  if (v === G.player.s && G.state === 'play') { const d = $('death'); d.children[1].textContent = by && by !== v ? by.name : 'La guerre'; d.children[1].style.color = by ? TEAM[by.team].color : ''; d.children[2].textContent = wname(w) + (by && by !== v ? ` · ${Math.round(by.pos.distanceTo(v.pos))} m · ${Math.max(0, Math.round(by.hp))} PV restants` : ''); d.hidden = false; G.player.deadT = 0; G.player.skip = false; }
};
/** Un camarade relevé rend son ticket au camp. */
G.onRevive = (v, by) => { G.tickets[v.team] = Math.min(G.maxTickets, G.tickets[v.team] + 1); if (by) { by.score += 75; by.rezN = (by.rezN || 0) + 1; if (by === G.player.s) G.hud.feat('Camarade réanimé', 75); } G.rezN = (G.rezN || 0) + 1; if (v === G.player.s) { $('death').hidden = true; G.player.revived(); G.hud.feat(`Relevé par ${by?.name || 'un camarade'}`, 0); } };
G.onVehicleKill = (v, by) => { if (by && by.team !== v.team) { by.score += 200; if (by === G.player.s) G.hud.feat(v.name + ' détruit', 200); } };

// ---------- Drapeaux ----------
const fu = { value: 0 };
function makeFlags() {
  G.flags = G.world.flags; const pole = new THREE.CylinderGeometry(0.035, 0.05, 6.2, 8), pm = new THREE.MeshStandardMaterial({ color: 0x6a655c, metalness: 0.7, roughness: 0.5 }), cg = new THREE.PlaneGeometry(1.7, 1.05, 18, 8); cg.translate(0.88, 0, 0);
  for (const f of G.flags) { Object.assign(f, { r: 11, owner: -1, cap: 0, n: [0, 0], contest: false }); f.y = G.terrain.height(f.x, f.z); const p = new THREE.Mesh(pole, pm); p.position.set(f.x, f.y + 3, f.z); caster(p); R.scene.add(p); const m = new THREE.MeshStandardMaterial({ color: 0xcfc8b8, side: THREE.DoubleSide, roughness: 0.9 }); m.onBeforeCompile = s => { s.uniforms.wt = fu; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float wt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat k=position.x*.62; transformed.z+=sin(position.x*3.6-wt*6.5)*.17*k+sin(position.x*6.-wt*9.+position.y*2.)*.05*k; transformed.y-=k*k*.16;'); }; f.cloth = new THREE.Mesh(cg, m); caster(f.cloth); f.cloth.position.set(f.x, f.y + 5.4, f.z); R.scene.add(f.cloth); f.pole = p; f.home = [f.id, f.name, f.x, f.z]; }
}
/** Déplace un drapeau : en mode Attaque, le point du bois devient la deuxième ligne. */
G.placeFlag = (f, [id, name, x, z]) => { Object.assign(f, { id, name, x, z, y: G.terrain.height(x, z) }); f.pole.position.set(x, f.y + 3, z); f.cloth.position.set(x, f.y + 5.4, z); };
/** Départ en Conquête : les Bleus tiennent la ville et la première ligne, les Rouges le bois ; les hameaux sont à prendre. */
function setFlags() { G.flags.forEach((f, i) => { f.owner = [0, 0, 1][i] ?? -1; f.cap = [1, 1, -1][i] ?? 0; }); }
function updateFlags(dt) {
  fu.value = G.time; Assaut.update(dt); for (const f of G.flags) {
    f.n = [0, 0]; f.thr = [0, 0]; for (const s of G.soldiers) if (s.alive) { const q = hyp(s.pos.x - f.x, s.pos.z - f.z); if (q < f.r) f.n[s.team]++; if (q < 26) f.thr[s.team]++; } const d = f.n[0] - f.n[1], was = f.owner; f.contest = f.n[0] > 0 && f.n[1] > 0 || (f.owner >= 0 && f.n[1 - f.owner] > 0);
    if (d && !f.lock && !(G.as?.prep > 0) && !(f.n[0] && f.n[1] && Math.abs(d) < (G.as ? Assaut.MAJ : 2))) f.cap = clamp(f.cap + Math.sign(d) * dt * (G.as ? Assaut.vitesse(d) : 1) * (0.07 + 0.028 * Math.min(4, Math.abs(d))), -1, 1); if (f.owner === 0 && f.cap <= 0 || f.owner === 1 && f.cap >= 0) f.owner = -1; if (f.cap >= 1) f.owner = 0; if (f.cap <= -1) f.owner = 1;
    if (f.owner !== was) { if (f.owner >= 0) { for (const s of G.soldiers) if (s.team === f.owner && s.alive && hyp(s.pos.x - f.x, s.pos.z - f.z) < f.r) { s.caps++; s.score += 200; if (s === G.player.s) G.hud.feat('Secteur capturé', 200); } if (G.state === 'play') { G.hud.note(f.name, f.owner === G.player.s.team ? 'Secteur pris !' : "L'ennemi a pris le secteur"); G.audio.ui(f.owner === G.player.s.team ? 'flag' : 'alert', 0.7); } } else if (was === G.player.s.team && G.state === 'play') { G.hud.note(f.name, 'Nous perdons le secteur !'); G.audio.ui('alert', 0.5); } }
    const c = f.owner < 0 ? 0xcfc8b8 : TEAM[f.owner].hex; f.cloth.material.color.lerp(new THREE.Color(c), 1 - Math.exp(-dt * 3)); f.cloth.position.y = damp(f.cloth.position.y, f.y + 1.6 + 3.8 * Math.max(0.12, Math.abs(f.cap)), 3, dt); f.cloth.rotation.y = -0.25 + Math.sin(G.time * 0.3) * 0.15;
  }
  const h = [0, 1].map(t => G.flags.filter(f => f.owner === t).length); if (!G.as && h[0] !== h[1]) G.tickets[h[0] > h[1] ? 1 : 0] -= dt * 0.3 * Math.abs(h[0] - h[1]);
}

// ---------- Réapparition ----------
/** Bases : abri total tant qu'on ne tire pas de l'intérieur ; l'ennemi qui s'y installe est pris sous l'artillerie. */
const ZONE = 6;
let shT = -9; G.shielded = by => { if (by === G.player?.s && G.time - shT > 3) { shT = G.time; G.hud.feat('Base protégée : tir sans effet'); } };
function bases(dt) {
  const quiet = s => !s || G.time - Math.max(s.shotT ?? -99, s.hurtT ?? -99) > 8;
  for (const s of G.soldiers) { const p = s.pos; s.safe = s.alive && (Assaut.intouchable(s.team) || inBase(s.team, p.x, p.z) && quiet(s)); const v = s.vehicle, e = s.alive && inBase(1 - s.team, p.x, p.z, v ? 9 : 2); s.zoneT = e ? (s.zoneT || 0) + dt : Math.max(0, (s.zoneT || 0) - dt * 2);
    if (e && s.bot && (s.zoneT > 1 || v)) { const b = s.bot; if (!(b.fleeT > G.time)) { b.fleeT = G.time + 4; b.job = null; b.gx = (s.team ? -1 : 1) * 64; b.gz = p.z * 0.5; b.path = null; b.goalT = G.time + 8; } }
    if (e && s.zoneT > ZONE) { if (v) v.damage(v.D.hp * 0.16 * dt, null, v.pos, 'zone'); else s.damage(28 * dt, null, 'zone', V(0, 0, 0)); if (Math.random() < dt * 1.3) { const x = p.x + rand(-9, 9), z = p.z + rand(-9, 9); G.fx.explosion(V(x, G.terrain.height(x, z), z), 2.2, 'dirt'); G.audio.at('boom', V(x, p.y, z), 0.7); }; } }
  for (const v of G.vehicles) v.safe = v.alive && (Assaut.intouchable(v.team) || inBase(v.team, v.pos.x, v.pos.z) && quiet(v.driver));
  const P = G.player?.s, z = $('zone'), on = !!P?.alive && P.zoneT > 0 && inBase(1 - P.team, P.pos.x, P.pos.z, P.vehicle ? 9 : 2); if (z.hidden === on) z.hidden = !on; if (on) { const t = Math.ceil(ZONE - P.zoneT), m = t > 0 ? `Base ennemie : repliez-vous, tir de barrage dans ${t} s` : 'Tir de barrage : sortez de la base ennemie'; if (z.textContent !== m) z.textContent = m; }
}
/** Un secteur n'accueille plus de renforts dès que l'ennemi y met le pied ou l'approche à plusieurs. */
const open = (f, team) => !f.n[1 - team] && !(f.thr?.[1 - team] > 1);
function spawnPoint(team, at) {
  // Point refusé si un ennemi debout peut le voir à moins de 65 m (essais comptés : un rayon par ennemi proche)
  let rays = 90; const seen = (x, z) => { const h = G.terrain.height(x, z), a = V(x, h + 1.4, z); for (const s of G.soldiers) if (s.alive && s.team !== team) { const d = hyp(s.pos.x - x, s.pos.z - z); if (d < 65 && s.pos.y > -40) { if (d < 22 || rays-- > 0 && G.world.los(s.eye, a)) return true; } } return false; };
  const f = at && at !== 'base' ? G.flags.find(q => q.id === at && q.owner === team && open(q, team)) : null, sx = team ? 1 : -1; for (let i = 0; i < 70; i++) { let x, z; if (f && i < 46) { const a = rand(6.28), r = rand(4, 13 + i * 0.35); x = f.x + Math.cos(a) * r + sx * 4; z = f.z + Math.sin(a) * r; } else { x = sx * rand(97, 115); z = rand(-24, 24); } const o = G.nav.cell(x, z); if (G.nav.c[o] <= 0 || G.nav.c[o] > 5 || G.soldiers.some(s => s.alive && s.pos.x !== 0 && hyp(s.pos.x - x, s.pos.z - z) < (s.team === team ? 1.4 : 14))) continue; let b = false; G.world.near(x, z, 0.5, q => { if (q.solid && q.y - q.hy < G.terrain.height(x, z) + 1.7 && q.y + q.hy > G.terrain.height(x, z) + 0.3) { const dx = x - q.x, dz = z - q.z; if (Math.abs(dx * q.c - dz * q.s) < q.hx + 0.4 && Math.abs(dx * q.s + dz * q.c) < q.hz + 0.4) b = true; } }); if (G.vehicles.some(v => v.pos && hyp(v.pos.x - x, v.pos.z - z) < 5)) b = true; if (!b && !(i < 66 && seen(x, z))) return [x, z]; } return [sx * 108, rand(-20, 20)];
}
function spawnBot(s) { let at = 'base'; const own = G.flags.filter(f => f.owner === s.team && open(f, s.team)); if (own.length && Math.random() < (G.as?.prep > 0 && s.team !== G.as.att ? 0.94 : 0.72)) { const e = s.team ? -1 : 1; own.sort((a, b) => (b.x - a.x) * e + rand(-25, 25)); at = own[0].id; } const [x, z] = spawnPoint(s.team, at); s.loadout(s.role); s.spawn(x, z, s.team ? Math.PI / 2 : -Math.PI / 2); s.bot.reset(); }
/** Change de camp en prenant la place d'un bot d'en face : les effectifs ne bougent pas. Seulement entre deux vies. */
G.swapTeam = t => {
  const s = G.player.s; settings.team = t; settings.role = t ? 'attaque' : 'defense'; saveSettings(); if (s.team === t || s.alive) return; const L = G.soldiers.filter(o => o.team === t && o !== s), o = L.find(q => !q.alive && !q.down && q.role === s.role) || L.find(q => !q.alive && !q.down) || L.find(q => !q.vehicle) || L[0]; if (o.vehicle) o.vehicle.exit(o);
  for (const q of [o, s]) { q.alive = false; q.rez = false; q.rezBy = null; q.body?.dispose(); q.body = q.rag = null; q.pos.set(0, -50, 0); q.hitters = {}; } o.bot.reset(); o.respT = rand(1, 3); [o.team, s.team] = [s.team, t]; G.hud.spawnAt = 'base';
};
function spawnPlayer() { const P = G.player, s = P.s, h = G.hud, [x, z] = spawnPoint(s.team, h.spawnAt); s.loadout(h.cls, h.prim, h.side, settings.mods, settings.nade); s.spawn(x, z, s.team ? Math.PI / 2 : -Math.PI / 2); P.spawned(); $('deploy').hidden = $('death').hidden = true; h.show(true); lock(); }

// ---------- Partie ----------
function setup() {
  for (const t of [0, 1]) for (let i = 0; i < settings.size; i++) { const s = new Soldier(t, NAMES[t][i], R); s.role = ROLES[i % 10]; new Bot(s); G.soldiers.push(s); }
  for (const s of [1, -1]) { const t = s > 0 ? 0 : 1, y = s > 0 ? -Math.PI / 2 : Math.PI / 2; G.vehicles.push(new Vehicle('tank', t, -102 * s, -6 * s, y, R), new Vehicle('ifv', t, -102 * s, 7 * s, y, R), new Vehicle('arti', t, -104 * s, 0, y, R), new Vehicle('light', t, -110.6 * s, 3.6 * s, y, R)); if (BIG) G.vehicles.push(new Vehicle('tank', t, -105 * s, -19 * s, y, R), new Vehicle('ifv', t, -105 * s, 20 * s, y, R), new Vehicle('light', t, -110.6 * s, -3.2 * s, y, R)); }
  G.player = new Player(R, G.soldiers[0]); G.player.bot = G.soldiers[0].bot;
  // Épaves de décor
for (const [k, x, z, y, r] of [['tank', 14, 4.2, 0.9, 0.05], ['ifv', 31, 1, 2.3, -0.06], ['tank', 24, -35, 1.1, 0.12], ['ifv', 54, 43, 1.9, -0.1], ['ifv', -41.5, -6.8, 0.2, 0.04], ...(BIG ? [['ifv', 27, 92, 0.8, 0.08], ['tank', 24, -92, 2.2, -0.07]] : [])]) { const o = buildVehicle(k, 0, true), sol = () => { const f = G.world.fit(x, z, y, VT[k].hull[0] * 0.8, VT[k].hull[2] * 0.8), c = Math.cos(y), s = Math.sin(y); o.root.position.set(x, f.y - 0.06, z); o.root.quaternion.setFromUnitVectors(V(0, 1, 0), V(-f.kx * c - f.kz * s, 1, f.kx * s - f.kz * c).normalize()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, y, r))); return f.y + 0.1; }; let h = sol(); o.tr.rotation.y = rand(-0.9, 0.9); o.gn.rotation.x = -0.1; R.scene.add(o.root); for (const { geo, mat, meshes } of fuse(o.root)) { for (const m of meshes) m.removeFromParent(); const m = caster(new THREE.Mesh(geo, mat)); m.receiveShadow = true; o.root.add(m); } const [hx, hy, hz, cy] = VT[k].hull; const b1 = G.world.addBox({ x, y: h + cy - 0.1, z, hx, hy, hz, yaw: y, hp: Infinity, mat: 'metal', crush: 0 }), b2 = G.world.addBox({ x, y: h + 1.8, z, hx: 1.1, hy: 0.5, hz: 1.2, yaw: y, hp: Infinity, mat: 'metal', crush: 0 }), suit = () => { h = sol(); b1.y = h + cy - 0.1; b2.y = h + 1.8; }; G.world.props2.push({ x, z, R: hz, on: true, move: suit, renew: suit }); if (k === 'tank') G.fx.emitter(() => { if (R.camera.position.distanceTo(V(x, h, z)) < 160) G.fx.add(x + rand(-0.4, 0.4), h + 2.2, z + rand(-0.4, 0.4), { vx: rand(0.4, 1), vy: rand(1.1, 2), vz: rand(-0.2, 0.2), s0: 0.45, s1: rand(2.2, 3.6), r: 0.055, g: 0.05, b: 0.048, a: 0.5, life: rand(6, 9), drag: 0.12, soft: 1.5 }); }, 2.6); }
  // Colonnes de fumée à l'horizon et brume rasante
  for (const [x, z, k] of [[170, 60, 7], [150, -130, 9], [-60, -175, 7], [40, 180, 8]]) G.fx.emitter(() => G.fx.add(x + rand(-2, 2), 6, z + rand(-2, 2), { vx: rand(1, 2), vy: rand(3, 4.5), vz: rand(-0.3, 0.3), s0: k * 0.5, s1: k * 2.2, r: 0.06, g: 0.055, b: 0.055, a: 0.55, life: rand(12, 17), drag: 0.05, soft: 3 }), 0.9);
  G.fx.emitter(() => { const c = R.camera.position, a = rand(6.28), r = rand(14, 55), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; if (Math.abs(x) < 124 && Math.abs(z) < PLAY_Z + 32) G.fx.add(x, G.terrain.height(x, z) + 0.5, z, { vx: rand(0.2, 0.7), s0: rand(3, 5), s1: rand(5, 8), r: 0.5, g: 0.48, b: 0.46, a: 0.085, life: rand(7, 11), fin: 0.35, drag: 0, soft: 2.4 }); }, 4.5);
}
/** Nouvelle partie. renew : remet aussi la carte à neuf (inutile au tout premier démarrage). */
function reset(renew = true) {
  G.maxTickets = reserve(); G.tickets = [G.maxTickets, G.maxTickets]; G.clock = 0; G.warned = 0; G.winner = null; G.wx.set(); setFlags(); Assaut.start(); for (const s of G.soldiers) { s.k = s.d = s.score = s.caps = s.built = 0; if (s.vehicle) { s.vehicle.exit(s); } s.alive = false; s.respT = rand(0, 1.2); s.body?.dispose(); s.body = s.rag = null; s.pos.set(0, -50, 0); } { const s = G.player.s, x = s.team ? 104 : -104; s.pos.set(x, G.terrain.height(x, 0), 0); } for (const b of G.corpses) b.dispose(); G.corpses.length = 0; Membres.clear(); G.player.mg = null; G.player.leaveMortar(); if (renew) { G.world.renew(); G.combat.clear(); G.fx.clear(); } for (const v of G.vehicles) { if (v.toss && v.wreck) R.scene.remove(v.wreck.tr); v.reset(); } for (const D of [...G.drones]) { D.alive = false; R.scene.remove(D.m); D.snd?.stop(); } G.drones.length = 0; G.bullets.length = 0; if (renew) { G.nav.reset(); G.hud.stale.length = 0; G.hud.drawMap(); } G.orders = null; G.rezN = 0; G.barrage = 14; G.droneT = 25; G.over = 0; $('feed').innerHTML = '';
}
function lock() { try { const p = canvas.requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* sera redemandé au clic */ } }); } catch { /* idem */ } }
G.onLock = (on, err) => { if (G.state !== 'play') return; if (on) { $('pause').hidden = true; G.paused = false; } else if (!err && $('deploy').hidden && $('end').hidden && !G.test) { $('pause').hidden = false; G.paused = true; } };
G.onQuality = () => { R.applyQuality(); G.world.setGrass(Q().grass); };

function toMenu() { G.state = 'menu'; G.paused = false; G.timeScale = 1; G.player.photo = null; G.hud.photo(false); G.player.setTool(null); document.exitPointerLock?.(); for (const e of ['pause', 'end', 'deploy', 'death']) $(e).hidden = true; $('menu').hidden = false; G.hud.show(false); G.hud.drone(false); G.hud.vehicle(null); const s = G.player.s; G.player.leaveMortar(); if (s.vehicle) s.vehicle.exit(s); if (s.alive) s.body.show(true); G.player.drone = null; s.bot = G.player.bot; s.bot.reset(); R.fxu.hurt = R.fxu.boue = R.fxu.supp = R.fxu.desat = R.fxu.scope = R.fxu.drone = 0; }
function toPlay() { if (settings.size !== G.size || grande() !== BIG) { location.reload(); return; } if (settings.mode === 'assaut') settings.team = settings.role === 'defense' ? 0 : 1; G.audio.start(); G.state = 'play'; G.paused = false; $('menu').hidden = $('end').hidden = true; reset(); const s = G.player.s; s.bot = null; s.name = 'Vous'; G.swapTeam(settings.team); s.wish.set(0, 0, 0); openDeploy(); if (document.documentElement.requestFullscreen && !document.fullscreenElement && !G.test) document.documentElement.requestFullscreen().then(() => navigator.keyboard?.lock?.(['Escape']).catch(() => {})).catch(() => {}); }
function openDeploy() { if (!G.player.s.alive) G.player.s.rez = false; G.player.skip = false; document.exitPointerLock?.(); $('death').hidden = true; $('pause').hidden = true; G.paused = false; G.hud.show(false); $('deploy').hidden = false; G.hud.deployMap(); deployT = 0; }
let deployT = 0;
function finish() { G.state = 'end'; const A = G.as, nul = !A && Math.ceil(G.tickets[0]) === Math.ceil(G.tickets[1]), me = G.player.s.team, win = A ? G.winner === me : !nul && G.tickets[me] > G.tickets[1 - me]; document.exitPointerLock?.(); for (const e of ['deploy', 'death', 'pause', 'board']) $(e).hidden = true; if (G.player.photo) G.player.togglePhoto(); G.hud.show(false); const e = $('end'); e.children[0].textContent = nul ? 'MATCH NUL' : win ? 'VICTOIRE' : 'DÉFAITE'; e.children[0].style.color = nul ? '' : TEAM[win ? me : 1 - me].color; e.children[1].textContent = A ? (G.winner === A.att ? 'Les trois secteurs sont tombés : la ligne est percée.' : G.tickets[A.att] <= 0 ? `L'attaque s'est épuisée au secteur ${A.k + 1} sur 3.` : `La défense a tenu : ${A.k} secteur${A.k > 1 ? 's' : ''} sur 3 perdu${A.k > 1 ? 's' : ''}.`) : nul ? "Aucun camp n'a cédé. La boue non plus." : win ? 'Le front a tenu. La boue garde le reste.' : 'La ligne a cédé. Il ne reste que la boue.'; G.hud.board($('eb'), true); G.hud.bilan(); e.hidden = false; const s = G.player.s; if (s.vehicle) s.vehicle.exit(s); s.wish.set(0, 0, 0); s.sprint = false; if (s.alive) s.body.show(true); G.audio.ui(win ? 'flag' : 'alert', 0.8, 0.7); }

/** Artillerie : salves annoncées par un sifflement, sur le no man's land et les secteurs disputés. */
function director(dt) {
  if (G.as?.prep > 0) return; G.barrage -= dt; if (G.barrage < 0) { G.barrage = rand(65, 110); const hot = G.flags.filter(f => f.contest), f = hot.length && Math.random() < 0.5 ? pick(hot) : null, x = f ? f.x : rand(-56, 56), z = f ? f.z : rand(24 - PLAY_Z, PLAY_Z - 24), n = 4 + ((Math.random() * 5) | 0); for (let i = 0; i < n; i++) { const a = rand(6.28), r = rand(4, 24); G.combat.shell(clamp(x + Math.cos(a) * r, -84, 84), clamp(z + Math.sin(a) * r, 4 - PLAY_Z, PLAY_Z - 4), 3.5 + i * rand(0.5, 1.1)); } if (G.state === 'play') G.hud.note("Tir d'artillerie", 'À couvert !'); }
  if ((G.routeT = (G.routeT ?? 40) - dt) < 0) { G.routeT = rand(50, 85); const d = G.world.routeCible(); if (d) for (let i = 0; i < 2; i++) G.combat.shell(d.x + rand(-2.5, 2.5) * i, d.z + rand(-2, 2), i * 0.8); } // harcèlement de la route : elle s'ouvre peu à peu
  G.droneT -= dt; // les éclaireurs lancent eux-mêmes leurs drones (bot.js), à tour de rôle
}

function step(dt) {
  G.dt = dt; G.time += dt; const T = G.terrain; if (G.state === 'play') { G.player.update(dt); const P = G.player, s = P.s; if (!s.alive && $('deploy').hidden) { P.deadT = (P.deadT || 0) + dt; const b = s.down && s.rezBy; $('death').children[3].textContent = b ? `${b.s.name} vient vous relever · ${keyLabel('Space')} : se redéployer` : ''; if (P.skip || P.deadT > (b ? 13 : 3.6)) openDeploy(); } }
  for (const s of G.soldiers) { if (s.rezBy && (!s.rezBy.s.alive || s.rezBy.job?.o !== s)) s.rezBy = null; if (!s.alive) { if (s.bot && !(s.down && (s.rezBy || G.time - (s.rezP || -9) < 0.3))) { s.respT = (s.respT ?? 5) - dt; if (s.respT < 0 && G.state !== 'end') { s.respT = rand(5, 9); spawnBot(s); } } } else if (s.bot) { if (Assaut.attente && s.team === G.as.att) { s.wish.set(0, 0, 0); s.sprint = s.aiming = false; } else s.bot.update(dt); } s.update(dt); } for (const v of G.vehicles) v.update(dt); Membres.update(dt); bases(dt); for (const D of [...G.drones]) if (D !== G.player.drone) D.update(dt);
  for (const f of G.emplacements) { const P = G.player, u = f.user; if (u) f.gun.rotation.set(u === P.s ? P.pitch : u.pitch, u === P.s ? P.yaw : u.yaw, 0); f.rec = damp(f.rec || 0, 0, 20, dt); f.gun.position.y = f.y + 1.09; }
  G.combat.update(dt); G.world.update(dt); G.nav.tick(); if (G.state !== 'end') { updateFlags(dt); director(dt); if (!settings.reserve) for (const t of [0, 1]) G.tickets[t] = Math.max(1, G.tickets[t]); if (G.state !== 'play' || !G.player.photo) { if (!(G.as?.prep > 0)) G.clock += dt; } const left = G.left(); if (G.state === 'play') for (const [n, t] of [[1, 300], [2, 60]]) if (G.warned < n && left < t && settings.duration * 60 > t * 1.5) { G.warned = n; G.hud.note(t > 60 ? 'Cinq minutes' : 'Dernière minute', G.as ? 'La défense gagne si elle tient jusqu’au bout' : 'Le camp qui garde le plus de renforts gagne'); G.audio.ui('alert', 0.5); } if (G.as && G.winner === null && (left <= 0 || G.tickets[G.as.att] <= 0)) G.winner = 1 - G.as.att; if ((G.as ? G.winner !== null : Math.min(...G.tickets) <= 0 || left <= 0) && !G.over) { if (G.state === 'play') { G.over = 1; finish(); } else reset(); } } G.wx.update(dt); G.fx.update(dt); T.flush();
}

// ---------- Caméra cinématique du menu ----------
const cine = { t: 0, k: 0, p: V(), l: V() };
function cinematic(dt) {
  const c = R.camera; cine.t -= dt; const live = G.soldiers.filter(s => s.alive && !s.vehicle && s.body?.mesh.visible); if (cine.t < 0 || (cine.k === 0 && !cine.s?.alive && cine.t < 7)) { cine.t = rand(8, 11); cine.cut = true; const v = G.vehicles.filter(q => q.alive && q.driver); cine.k = v.length && Math.random() < 0.34 ? 1 : Math.random() < 0.6 && live.length ? 0 : 2; if (cine.k === 0) { live.sort((a, b) => Math.abs(a.pos.x) - Math.abs(b.pos.x)); cine.s = pick(live.slice(0, 8)); } else if (cine.k === 1) cine.v = pick(v); else { cine.f = pick(G.flags); cine.a = rand(6.28); } cine.side = pick([-1, 1]); }
  let p, l; if (cine.k === 0 && cine.s?.J) { const s = cine.s, y = s.yaw; p = V(s.pos.x + Math.sin(y) * 2.5 + Math.cos(y) * 0.85 * cine.side, s.pos.y + 1.9, s.pos.z + Math.cos(y) * 2.5 - Math.sin(y) * 0.85 * cine.side); l = V(s.pos.x - Math.sin(y) * 8, s.pos.y + 1.35, s.pos.z - Math.cos(y) * 8); } else if (cine.k === 1) { const v = cine.v, y = v.yaw + 0.75 * cine.side + cine.t * 0.05; p = V(v.pos.x - Math.sin(y) * 8.5, v.pos.y + 1.6, v.pos.z - Math.cos(y) * 8.5); l = V(v.pos.x, v.pos.y + 1.5, v.pos.z); } else { const f = cine.f || G.flags[1], a = cine.a + G.time * 0.05; p = V(f.x + Math.cos(a) * 21, f.y + 6.5, f.z + Math.sin(a) * 21); l = V(f.x, f.y + 2, f.z); }
  p.y = Math.max(p.y, G.terrain.height(p.x, p.z) + 0.45); const from = cine.k === 0 && cine.s?.J ? cine.s.eye.clone() : l.clone().lerp(p, 0.2), d = V().subVectors(p, from), L = d.length(), h = G.world.raycast(from, d.normalize(), L); if (h && cine.k < 2) { p.copy(from).addScaledVector(d, Math.max(0.5, h.t - 0.3)); if (h.t < 1.5) cine.t = Math.min(cine.t, 0.4); } if (cine.cut) { cine.p.copy(p); cine.l.copy(l); cine.cut = false; } else { cine.p.lerp(p, 1 - Math.exp(-dt * 3)); cine.l.lerp(l, 1 - Math.exp(-dt * 3.2)); } menuShake = Math.max(0, menuShake - dt); c.position.copy(cine.p); c.lookAt(cine.l); const k = menuShake * menuShake * 0.06; c.rotation.x += Math.sin(G.time * 41) * k; c.rotation.y += Math.sin(G.time * 53) * k; if (c.fov !== 58) { c.fov = 58; c.updateProjectionMatrix(); } R.fxu.flash = Math.max(0, R.fxu.flash - dt * 1.4);
}

let last = 0, acc = 0, fr = 0, js = 0;
function frame(t) {
  requestAnimationFrame(frame); const raw = Math.min(0.25, (t - last) / 1000 || 0.016); last = t; G.rdt = Math.min(raw, 0.05); acc += raw; fr++; if (acc > 1) { G.fps = Math.round(fr / acc); if (!document.hidden && started && G.time > 5) R.adapt(acc / fr * 1000, js / fr); acc = 0; fr = 0; js = 0; } const a = performance.now(); tick(G.rdt); js += performance.now() - a;
}
function tick(rdt) {
  if (!started) return; if (!G.paused) { const dt = rdt * G.timeScale; if (dt > 0) { const n = dt > 0.034 ? 2 : 1; for (let i = 0; i < n; i++) step(dt / n); } else if (G.state === 'play') { G.player.update(0); } const c = R.camera; if (G.state === 'play') G.player.camera(dt); else cinematic(Math.max(dt, 1e-4)); c.updateMatrixWorld(); const r = V(1, 0, 0).applyQuaternion(c.quaternion); G.ears = { p: c.position, r }; G.audio.update(rdt); if (G.state === 'play') { if (!$('hud').hidden) G.hud.update(Math.max(dt, 1e-4)); const b = $('board'), on = !!input.k.Tab && !G.player.photo; if (on && (b.hidden || (fr % 20) === 0)) G.hud.board(b); b.hidden = !on; if (!$('deploy').hidden && (deployT += rdt) > 1) { deployT = 0; G.hud.deployMap(); } } }
  R.render(G.state === 'play' && G.player.s.alive && G.player.showVM && !G.player.photo); if (G.capture) { G.capture = false; canvas.toBlob(b => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `raspoutitsa-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/png'); }
}

/**
 * Préchauffage : dessine une fois, dans les vraies cibles de rendu, tout ce qui n'apparaît qu'en cours de partie.
 * La carte graphique compile ainsi ses programmes et reçoit géométries et textures derrière l'écran de chargement.
 */
async function warm() {
  const c = R.camera, S = new THREE.Group(), VM = new THREE.Group(), P = G.player, put = (o, i) => { o.position.set((i % 9 - 4) * 0.9, ((i / 9) | 0) * 0.7 - 1.4, -6); S.add(o); }, bark = G.world.treeB[0].m, U = G.combat; let n = 0; c.position.set(-60, G.terrain.height(-60, 3) + 2, 3); c.lookAt(0, 4, 3); S.position.copy(c.position); S.quaternion.copy(c.quaternion);
  new Body(0, R.scene).dispose(); // prépare le dessin groupé des soldats
  put(buildGunFar('pkm'), n++); Crowd.gun('shovel'); for (const id in W) { Crowd.gun(id); const g = buildGun(id); g.position.set((n % 5 - 2) * 0.1, 0, -0.9); VM.add(g); } for (const k of ['hammer', 'shovel']) { const t = (P.tools[k] ||= makeTool(k)); t.position.set(0, 0, -0.9); VM.add(t); } P.hands.r.position.set(0, 0, -0.9); P.hands.l.position.set(0, 0, -0.9); VM.add(P.hands.r, P.hands.l); for (const o of accessoires()) { o.position.set(0, 0, -0.9); VM.add(o); }
  for (const k of [...Object.keys(NADES), 'smoke']) put(engin(k), n++); { let i = 0; for (const [id, M] of Object.entries(MONT)) { const t = {}; for (const p of ['v', 'b', 'g', 'c']) if (M[p]) t[p] = M[p][1 + (i % (M[p].length - 1))]; i++; const g = buildGun(id, t); g.position.set((n++ % 5 - 2) * 0.1, 0, -0.9); VM.add(g); } } for (const g of [U.rocketG, U.mineG]) put(caster(new THREE.Mesh(g, U.rm)), n++); for (const B of new Map(G.world.treeB.map(b => [b.m.material, b])).values()) put(caster(new THREE.Mesh(B.m.geometry, B.m.material)), n++); for (const k in FORTS) for (const m of [G.world.ghostMat, P.gm.ok, P.gm.no]) { const o = G.world.ghostMesh(k); o.material = m; put(o, n++); }
  const d = Drone.mesh(); put(d, n++); for (const k in VT) for (const t of [0, 1]) for (const b of [false, true]) put(buildVehicle(k, t, b).root, n++);
  const all = []; S.traverse(o => all.push(o)); VM.traverse(o => all.push(o)); for (const o of all) { o.frustumCulled = false; o.visible = true; } R.scene.add(S); R.vmScene.add(VM); G.fx.explosion(V(-52, G.terrain.height(-52, 3) + 1, 3), 3); G.fx.decal(V(-52, G.terrain.height(-52, 3), 3), V(0, 1, 0), 1, null); G.fx.update(0.02); R.vmFlash.intensity = 1; P.lit = 1; U.br[0].t = 0.5; U.brOn = 1; G.wx.dome.visible = G.wx.drops.visible = true; G.wx.ru.k.value = 1; G.fx.slab('brick', V(-52, 3, 3), 1, 1, 0.3, new THREE.Quaternion(), V()); G.fx.planches(V(-52, 3, 3), 1); G.fx.reste('toit', V(-52, 3, 3), 1, 0.1, 1, new THREE.Quaternion(), V(), 1); G.fx.update(0.01);
  // Tous les programmes sont demandés d'un coup : la carte graphique les compile en parallèle au lieu d'un par un au premier dessin
  R.camera.updateMatrixWorld(); R.r.setRenderTarget(R.rt); await Promise.all([R.r.compileAsync(R.scene, c), R.r.compileAsync(R.vmScene, R.vmCam), R.r.compileAsync(R.fxScene, c)]);
  Batch.all = true; for (let i = 0; i < 2; i++) { R.camera.updateMatrixWorld(); R.render(true); } Batch.all = false; R.scene.remove(S); R.vmScene.remove(VM); for (const o of accessoires()) { o.position.set(0, 0, 0); o.removeFromParent(); } for (const o of [P.hands.r, P.hands.l, ...Object.values(P.tools)]) { o.position.set(0, 0, 0); o.removeFromParent(); } P.gunId = null; R.vmFlash.intensity = 0; G.wx.set(); G.fx.clear(); G.fx.update(0);
}

/**
 * Même idée pour l'interface : le premier dessin d'un panneau par le navigateur (texte, dégradés, masques) bloque l'image jusqu'à 170 ms.
 * Tout est affiché un instant sous l'écran de chargement, rendu imperceptiblement transparent pour que Chrome ne saute pas ce qu'il recouvre.
 */
async function warmUI() {
  const L = $('load'), H = G.hud, vis = ['hud', 'cap', 'scope', 'vsight', 'prompt', 'build', 'veh', 'fpv', 'mort', 'board', 'photo', 'death', 'menu', 'deploy', 'pause', 'end'].map($), was = vis.map(e => e.hidden), fill = [], pause = t => new Promise(r => setTimeout(r, t));
  L.style.opacity = 0.999; H.board($('board')); H.board($('eb'), true); H.deployMap(); for (const e of vis) e.hidden = false;
  for (const e of document.querySelectorAll('#hud b,#hud span,#hud em,#hud kbd,#vn,#vi,#vk,#wn,#build,#photo,#death b,#death span,#end h1')) if (!e.firstChild) { e.textContent = 'Ébcdfg 0123456789 %'; fill.push(e); }
  $('note').classList.add('on'); H.dirs.length || $('dirs').insertAdjacentHTML('beforeend', '<div class="dd"></div>'); $('hm').style.opacity = 1; await pause(350);
  for (const e of fill) e.textContent = ''; $('note').classList.remove('on'); $('dirs').innerHTML = ''; $('hm').style.opacity = ''; vis.forEach((e, i) => { e.hidden = was[i]; }); $('eb').innerHTML = $('board').innerHTML = ''; await pause(50);
}

/** Un matériau partagé par des maillages de natures différentes (instanciés ou non, teintés ou non) fait recalculer son programme à chaque image : on en donne une copie à chaque nature. */
function demele() {
  // Ordre de dessin : murs et soldats, puis le reste, puis le sol, dont la matière est la plus chère et que le premier plan cache en partie
  const T = G.terrain.mat; R.scene.traverse(o => { if (o.isMesh && !o.material.transparent && o.material.visible) o.renderOrder = o.material === T ? 2 : o.material.customProgramCacheKey().startsWith('wuv') || Crowd.groups?.includes(o) ? 0 : 1; });
  const M = new Map(); R.scene.traverse(o => { const m = o.material; if (!o.isMesh || !m?.isMeshStandardMaterial || m.transparent) return; const A = o.geometry.attributes, k = [o.isInstancedMesh, !!o.instanceColor, o.isSkinnedMesh, A.color?.itemSize, !!A.tangent, !!A.uv1].join(), V = M.get(m) || M.set(m, new Map()).get(m); if (!V.size) V.set(k, m); let c = V.get(k); if (!c) { c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.userData = m.userData; V.set(k, c); } o.material = c; });
}

async function boot() {
  const bar = $('load').querySelector('i'), msg = $('load').querySelector('p'), wait = () => new Promise(r => setTimeout(r, 20));
  try {
    R = G.R = new Renderer(canvas); initTextures(R.r); await loadAssets(k => { bar.style.width = k * 80 + '%'; msg.textContent = `Chargement du front… ${Math.round(k * 100)} %`; }); msg.textContent = 'On creuse les tranchées…'; await wait(); R.init(); R.slabGeo = slabGeo(); R.boisGeo = boisGeo(); R.toitGeo = toitGeo(); G.fx = new FX(R); G.audio = new AudioSys(); G.terrain = new Terrain(R.scene); G.combat = new Combat(R); G.world = new World(R); G.world.generate(); bar.style.width = '90%'; msg.textContent = 'Les troupes prennent position…'; await wait();
    G.nav = new Nav(); makeFlags(); setFlags(); G.wx = new Weather(R); setup(); G.hud = new HUD(R); G.world.setGrass(Q().grass); bindInput(canvas); reset(false); G.state = 'menu'; started = true; G.ears = { p: R.camera.position, r: V(1, 0, 0) }; msg.textContent = 'Les moteurs chauffent…'; await wait(); demele(); await warm(); liberer(R.r); await warmUI(); G.audio.prepare(); for (let i = 0; i < 40; i++) step(1 / 30); bar.style.width = '100%'; await wait(); requestAnimationFrame(frame); await new Promise(r => setTimeout(r, 400)); $('menu').hidden = false; $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 800); G.ready = true;
  } catch (e) { console.error(e); msg.textContent = location.protocol === 'file:' ? 'Le jeu doit être servi par HTTP : lancez jouer.bat.' : 'Erreur au démarrage : ' + e.message + ' (WebGL2 et accélération matérielle requis).'; }
}
$('play').onclick = toPlay; $('go').onclick = spawnPlayer; $('resume').onclick = lock; $('redeploy').onclick = () => { const s = G.player.s; $('pause').hidden = true; G.paused = false; if (s.alive) { if (s.vehicle) s.vehicle.exit(s); s.spawnT = -9; s.damage(999, null, 'repli', V(0, 0, 0)); } openDeploy(); }; $('quit').onclick = toMenu; $('again').onclick = toPlay; $('fresh').onclick = toMenu; $('fs1').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); }; canvas.addEventListener('click', () => { if (G.state === 'play' && !input.locked && $('deploy').hidden) lock(); });
Object.assign(G, { api: { toPlay, spawnPlayer, toMenu, step, tick, input, finish, reset, CLASSES, W, saveSettings } }); window.RASP = G;
boot();
