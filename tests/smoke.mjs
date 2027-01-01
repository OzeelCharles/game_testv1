// Test fonctionnel : joue réellement au clavier et à la souris. node tests/smoke.mjs [dossier captures]
// Les parties sont indépendantes (chacune ouvre son propre jeu) et tournent ensemble.
import { open } from './harness.mjs';
const out = process.argv[2]; let bad = 0;
async function part(name, port, body) {
  const log = [], g = await open(port, { vsync: true }), p = g.page;
  const ok = (n, v, x = '') => { if (!v) bad++; log.push(`${v ? 'OK  ' : 'ÉCHEC'} ${n} ${x}`); }, ev = (f, a) => p.evaluate(f, a), wait = t => p.waitForTimeout(t), shot = n => out && p.screenshot({ path: `${out}/${n}.png` });
  // Durées en temps de jeu : une image longue ralentit la simulation, pas l'horloge
  const game = async t => { const t0 = await ev(() => RASP.time); await p.waitForFunction(e => RASP.time >= e, t0 + t / 1000, { timeout: 15000 }); };
  const hold = async (k, t) => { await p.keyboard.down(k); await game(t); await p.keyboard.up(k); };
  const click = async (t, b = 'left') => { await p.mouse.down({ button: b }); await wait(t); await p.mouse.up({ button: b }); };
  const put = (x, z, yaw, pitch = 0) => ev(([x, z, y, q]) => { const G = RASP, s = G.player.s; s.pos.set(x, G.terrain.height(x, z), z); s.vel.set(0, 0, 0); s.mantle = null; G.player.yaw = y; G.player.pitch = q; s.hp = 100; s.spawnT = G.time + 999; }, [x, z, yaw, pitch]);
  await ev(() => { RASP.test = true; }); await p.click('#play'); await wait(300); ok('écran de déploiement', await p.isVisible('#deploy')); await p.click('[data-c=eclaireur]'); await p.click('#go'); await wait(500);
  const locked = await ev(() => RASP.api.input.locked); ok('capture de la souris', locked); if (!locked) await ev(() => { RASP.api.input.locked = true; });
  // Les bots sont figés pour isoler les essais
  await ev(() => { for (const s of RASP.soldiers) if (s.bot) { s.bot.update = () => {}; s.wish.set(0, 0, 0); } RASP.barrage = RASP.droneT = 1e9; });
  try { await body({ p, ok, ev, wait, shot, hold, game, click, put }); } catch (e) { ok('déroulé interrompu', false, e.message); }
  ok('aucune erreur JS', !g.errors.length, g.errors.slice(0, 4).join('\n')); await g.close(); console.log(`— ${name}\n${log.join('\n')}`);
}
const parts = {
  infanterie: async ({ p, ok, ev, wait, shot, hold, game, click, put }) => {
    let a, b;
    await put(-60, 3.2, -1.57); a = await ev(() => RASP.player.s.pos.x); await hold('KeyW', 700); b = await ev(() => RASP.player.s.pos.x); ok('avancer', b - a > 1.5, (b - a).toFixed(1) + ' m');
    const tr = await ev(() => { const G = RASP, t = G.world.trenches[0].p, x = (t[4][0] + t[5][0]) / 2, z = (t[4][1] + t[5][1]) / 2; return [x, z]; }); await put(tr[0], tr[1], -1.57); a = await ev(() => RASP.player.s.pos.y); await p.keyboard.down('KeyW'); for (let i = 0; i < 6; i++) { await p.keyboard.press('Space'); await wait(330); } await p.keyboard.up('KeyW'); b = await ev(() => RASP.player.s.pos.y); ok('sortir de la tranchée', b - a > 1, (b - a).toFixed(2) + ' m');
    await put(-60, 3.2, -1.57); a = await ev(() => RASP.player.s.w.ammo); await click(120); await wait(60); ok('tirer', (await ev(() => RASP.player.s.w.ammo)) < a); await p.keyboard.press('KeyR'); await wait(100); ok('recharger', await ev(() => RASP.player.s.reloadT > 0)); await wait(3000);
    await p.keyboard.press('Digit2'); await wait(600); ok('changer d’arme', await ev(() => RASP.player.s.cur === 1 && !RASP.player.s.body.gun.visible));
    await p.keyboard.press('KeyB'); await wait(200); a = await ev(() => RASP.world.forts.length); await click(1700); await shot('build'); b = await ev(() => RASP.world.forts.length); ok('construire', b > a);
    const destroyed = await ev(() => { const G = RASP, s = G.player.s, f = G.world.forts.find(f => Math.hypot(f.x - s.pos.x, f.z - s.pos.z) < 4); G.world.killFort(f); return G.world.ghosts.length; }); await click(1600); ok('reconstruire', (await ev(() => RASP.world.ghosts.length)) < destroyed); await ev(() => { const G = RASP, s = G.player.s; for (const f of [...G.world.forts]) if (Math.hypot(f.x - s.pos.x, f.z - s.pos.z) < 5) G.world.killFort(f); });
    await p.keyboard.press('KeyT'); await put(-60, 14, -1.57, -0.75); a = await ev(() => { let m = 0; for (let i = -4; i < 5; i++) for (let j = -4; j < 5; j++) m += RASP.terrain.height(-60 + i * 0.5, 14 + j * 0.5); return m; }); await p.mouse.down(); await wait(500); ok('geste de pelletage', await ev(() => RASP.player.digK > 0 && RASP.player.s.body.gunId === 'shovel')); await wait(1200); await p.mouse.up(); b = await ev(() => { let m = 0; for (let i = -4; i < 5; i++) for (let j = -4; j < 5; j++) m += RASP.terrain.height(-60 + i * 0.5, 14 + j * 0.5); return m; }); ok('creuser', b < a - 0.5, (b - a).toFixed(2)); await shot('dig'); await p.keyboard.press('KeyT');
    await put(-60, 3.2, -1.57); a = await ev(() => { const G = RASP, s = G.player.s, o = G.soldiers.find(q => q.bot && q.team === 0 && !q.vehicle); o.spawn(s.pos.x + 1.1, s.pos.z, 0); o.spawnT = -9; o.damage(999, G.soldiers[12], 'ak74', s.vel.clone().set(1, 0, 0)); window.blesse = o; return G.tickets[0]; }); await wait(900); ok('camarade à terre', await ev(() => blesse.down)); await p.keyboard.down('KeyE'); await wait(1200); await shot('reanime'); await wait(2200); await p.keyboard.up('KeyE'); ok('réanimer un camarade', await ev(a => blesse.alive && RASP.tickets[0] === a + 1, a));
    a = await ev(() => RASP.player.s.nades); await p.keyboard.press('KeyG'); await wait(700); ok('grenade', (await ev(() => RASP.player.s.nades)) === a - 1); await wait(3200);
  },
  engins: async ({ p, ok, ev, wait, shot, hold, game, click, put }) => {
    let a, b;
    await put(-70, 3, -1.57); await p.keyboard.press('Digit3'); await wait(200); ok('drone lancé', await ev(() => !!RASP.player.drone)); await p.keyboard.down('Space'); await wait(700); await p.keyboard.up('Space'); await hold('KeyW', 900); await shot('drone'); await click(60); await wait(900); ok('drone détoné', await ev(() => !RASP.player.drone));
    await ev(() => { const G = RASP, v = G.vehicles.find(v => v.team === 0 && v.type === 'tank'); if (!v.alive) v.reset(); if (v.driver) v.exit(v.driver); v.pos.set(-60, 0, 3); v.yaw = -1.57; v.speed = 0; }); await put(-60, 6.2, 0); await wait(200); await p.keyboard.press('KeyF'); await wait(250); ok('animation d’embarquement', await ev(() => { const s = RASP.player.s; return s.vehicle?.board?.s === s && s.body.mesh.visible; })); await shot('embarque'); await wait(1200); ok('monter dans le char', await ev(() => !!RASP.player.s.vehicle && !RASP.player.s.vehicle.board)); a = await ev(() => RASP.player.s.vehicle?.pos.x); await hold('KeyW', 1600); b = await ev(() => RASP.player.s.vehicle?.pos.x); ok('conduire', b - a > 1.5, (b - a).toFixed(1) + ' m'); await click(60); await wait(120); ok('canon', await ev(() => RASP.player.s.vehicle.fireT > 0)); await shot('tank'); await wait(200); await p.keyboard.press('KeyF'); await wait(250); ok('animation de descente', await ev(() => !!RASP.player.s.mantle?.out)); await wait(950); ok('descendre', await ev(() => !RASP.player.s.vehicle && !RASP.player.s.mantle));
  },
  partie: async ({ p, ok, ev, wait, shot, hold, game, click, put }) => {
    let a, b;
    const wall = await ev(() => { const G = RASP, B = G.world.buildings[1], n = B.pieces.filter(q => q.alive).length; for (let i = 0; i < 4; i++) G.combat.explode(B.pieces[0].box ? { x: B.cx, y: B.base + 0.6, z: B.cz, distanceTo: undefined } && G.player.s.pos.clone().set(B.cx + (i % 2 ? 3 : -3), B.base + 0.7, B.cz + (i > 1 ? 3 : -3)) : null, { r: 6, dmg: 200, vis: 4, crater: 0, box: 500 }); return n; }); await wait(1500); b = await ev(() => RASP.world.buildings[1].pieces.filter(q => q.alive).length); ok('bâtiment détruit', b < wall * 0.7, `${wall} -> ${b}`);
    await p.keyboard.press('KeyP'); await wait(300); ok('mode photo', await ev(() => !!RASP.player.photo && RASP.timeScale === 0)); await p.keyboard.press('KeyP');
    await ev(() => { const s = RASP.player.s; s.spawnT = -9; s.damage(999, RASP.soldiers[12], 'ak74', s.vel.clone().set(1, 0, 0)); }); await wait(700); ok('écran de mort', await p.isVisible('#death')); await shot('death'); await game(3700); await wait(100); ok('redéploiement', await p.isVisible('#deploy'));
    await p.click('#go'); await wait(400); await put(-60, 3.2, -1.57); await ev(() => { const G = RASP, s = G.player.s, o = G.soldiers.find(q => q.bot && q.team === 0 && !q.vehicle); for (const q of G.soldiers) if (q.team) q.pos.set(95, 0, 60); o.spawn(s.pos.x - 5, s.pos.z, -1.57); o.bot.reset(); delete o.bot.update; s.spawnT = -9; s.damage(999, G.soldiers[12], 'ak74', s.vel.clone().set(1, 0, 0)); }); await p.waitForFunction(() => RASP.player.s.alive, null, { timeout: 15000 }).catch(() => {}); ok('relevé par un bot', await ev(() => RASP.player.s.alive && RASP.player.s.hp < 100) && !(await p.isVisible('#death')) && !(await p.isVisible('#deploy'))); await shot('releve');
    await ev(() => { RASP.tickets[1] = 0; }); await wait(400); ok('fin de partie', await p.isVisible('#end')); await shot('end'); await p.click('#again'); await wait(400); ok('nouvelle bataille', await ev(() => RASP.tickets[1] === 250 && RASP.state === 'play'));
  },
};
await Promise.all(Object.entries(parts).map(([n, f], i) => part(n, 8111 + i, f).catch(e => { bad++; console.log(`ÉCHEC ${n} : ${e.message}`); })));
console.log(bad ? `${bad} échec(s)` : 'TOUT EST BON'); process.exit(bad ? 1 : 0);
