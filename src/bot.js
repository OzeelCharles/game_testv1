// IA : grille de navigation dynamique, A*, combat, reconstruction, pilotage.
import { G, V, BIG, WORLD, HALF, PLAY_X, PLAY_Z, clamp, lerp, rand, pick, wrapPi, angDamp, damp, hyp, sat } from './core.js';
import { W } from './weapons.js';
import { FORTS, roadZ } from './world.js';
import { Drone, MG_AMMO, spoil } from './player.js';
import { Assaut } from './assaut.js';

const N = WORLD;
export class Nav {
  constructor() {
    this.h = new Float32Array(N * N); this.c = new Float32Array(N * N); this.g = new Float32Array(N * N); this.f = new Float32Array(N * N); this.par = new Int32Array(N * N); this.st = new Uint32Array(N * N); this.cl = new Uint32Array(N * N); this.e = new Uint8Array(N * N); this.n = N; this.id = 0; this.heap = []; this.veh = new Float32Array(N * N); this.dirty = []; this.queue = [];
    this.update(-HALF, -HALF, HALF, HALF); G.world.navL.push((x, z, r) => this.dirty.push([x - r, z - r, x + r, z + r]));
  }
  update(x0, z0, x1, z1) {
    const T = G.terrain, w = G.world, a = clamp(Math.floor(x0 + HALF), 0, N - 1), b = clamp(Math.floor(x1 + HALF), 0, N - 1), c = clamp(Math.floor(z0 + HALF), 0, N - 1), d = clamp(Math.floor(z1 + HALF), 0, N - 1);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
      const x = i - HALF + 0.5, z = j - HALF + 0.5, o = j * N + i, h = (this.h[o] = T.height(x, z)); let k = w.trenchMask[o] ? 0.62 : 1.1, v = 1; if (Math.abs(x) > PLAY_X - 1 || Math.abs(z) > PLAY_Z - 1) { this.c[o] = 0; this.veh[o] = 0; continue; }
      w.near(x, z, 0.75, q => { const dx = x - q.x, dz = z - q.z, lx = Math.abs(dx * q.c - dz * q.s) - q.hx, lz = Math.abs(dx * q.s + dz * q.c) - q.hz, top = q.y + q.hy - h, bot = q.y - q.hy - h; if (lx < 1.9 && lz < 1.9 && top > 0.5 && bot < 2) { if (!q.crush || q.hp === Infinity) v = 0; else if (q.mat === 'brick') v = Math.min(v, 0.2); } if (lx > 0.34 || lz > 0.34 || top < 0.5 || bot > 1.6) return; if (q.wire) k = Math.max(k, 9); else if (!q.solid) return; else if (top < 1.45 && q.hz < 0.7) k = Math.max(k, 7); else k = 0; });
      if (v) { const s = Math.max(Math.abs(T.height(x + 1.5, z) - T.height(x - 1.5, z)), Math.abs(T.height(x, z + 1.5) - T.height(x, z - 1.5))); if (s > 1.35) v = 0.3; if (Math.abs(z - Math.sin(x * 0.028) * 5) < 2.6) v = Math.min(1, v * 2.2); else v *= 0.55; } this.c[o] = k; this.veh[o] = v;
    }
    this.expose(a - 2, c - 2, b + 2, d + 2);
  }
  /** Cases à découvert : ni tranchée, ni mur, ni sacs, ni talus à moins de deux mètres et demi. */
  expose(a, c, b, d) {
    const C = this.c, H = this.h, M = G.world.trenchMask; a = Math.max(a, 2); c = Math.max(c, 2); b = Math.min(b, N - 3); d = Math.min(d, N - 3);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const o = j * N + i; let e = M[o] ? 0 : 1; if (e) { const h = H[o] + 0.7; for (let v = -2; v <= 2 && e; v++) for (let u = -2; u <= 2; u++) { const q = o + v * N + u, k = C[q]; if (k <= 0 || k >= 7 || H[q] > h) { e = 0; break; } } } this.e[o] = e; }
  }
  cell(x, z) { return clamp(Math.floor(z + HALF), 0, N - 1) * N + clamp(Math.floor(x + HALF), 0, N - 1); }
  /** Cellule praticable la plus proche. */
  free(x, z, r = 5) { const o = this.cell(x, z); if (this.c[o] > 0) return o; for (let q = 1; q <= r; q++) for (let j = -q; j <= q; j++) for (let i = -q; i <= q; i++) if (Math.max(Math.abs(i), Math.abs(j)) === q) { const k = this.cell(x + i, z + j); if (this.c[k] > 0) return k; } return -1; }
  push(o) { const H = this.heap, f = this.f; let i = H.length; H.push(o); while (i > 0) { const p = (i - 1) >> 1; if (f[H[p]] <= f[o]) break; H[i] = H[p]; i = p; } H[i] = o; }
  pop() { const H = this.heap, f = this.f, t = H[0], o = H.pop(); if (H.length) { let i = 0; const n = H.length; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && f[H[k + 1]] < f[H[k]]) k++; if (f[H[k]] >= f[o]) break; H[i] = H[k]; i = k; } H[i] = o; } return t; }
  /** Recherche complète, d'un seul tenant. */
  path(...a) { if (this.job) { this.queue.unshift(this.job.q); this.job = null; } let r; // les tableaux sont partagés : la recherche en cours repartira de zéro
    for (const it = this.search(...a); !(r = it.next()).done;); return r.value; }
  /** A* découpé : rend la main toutes les 3 000 cellules pour ne pas allonger une image. */
  *search(ax, az, bx, bz, veh, jitter = 0) {
    const s = veh ? this.cell(ax, az) : this.free(ax, az), e = veh ? this.cell(bx, bz) : this.free(bx, bz); if (s < 0 || e < 0) return null; const id = ++this.id, ex = e % N, ez = (e / N) | 0, C = veh ? this.veh : this.c, E = this.e, st = veh ? 3 : 1, Hk = veh ? 1 : 0.62; this.heap.length = 0; this.g[s] = 0; this.f[s] = 0; this.st[s] = id; this.par[s] = -1; this.push(s); let it = 0;
    while (this.heap.length && it++ < 90000) {
      if (it % 3000 === 0) yield;
      const o = this.pop(); if (this.cl[o] === id) continue; this.cl[o] = id; const x = o % N, z = (o / N) | 0; if (Math.abs(x - ex) < st && Math.abs(z - ez) < st) { const P = []; for (let q = o; q >= 0; q = this.par[q]) P.push([(q % N) - HALF + 0.5, ((q / N) | 0) - HALF + 0.5]); return P.reverse(); }
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const nx = x + i * st, nz = z + j * st; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue; const q = nz * N + nx; if (this.cl[q] === id) continue; const c = C[q]; if (c <= 0) continue; const L = (i && j ? 1.414 : 1) * st; let g;
        if (veh) { g = L * (1 / c); } else { if (i && j && (C[z * N + nx] <= 0 || C[nz * N + x] <= 0)) continue; const dh = this.h[q] - this.h[o]; if (dh > 2.45) continue; g = L * (c + E[q] * 1.9) * (1 + jitter * (((q * 2654435761) >>> 0) % 97) / 97); if (dh > 0.62) g += 5; else if (dh < -0.8) g += 1.6; }
        g += this.g[o]; if (this.st[q] !== id || g < this.g[q]) { this.st[q] = id; this.g[q] = g; this.par[q] = o; this.f[q] = g + hyp(nx - ex, nz - ez) * Hk; this.push(q); } } }
    return null;
  }
  /** Reprise à zéro après la remise à neuf de la carte. */
  reset() { this.dirty.length = this.queue.length = 0; this.job = null; this.update(-HALF, -HALF, HALF, HALF); }
  request(b, x, z, veh) { if (b.wait) return; b.wait = { b, x, z, veh }; this.queue.push(b.wait); }
  tick() { this.work(); if (this.queue.length > 6) this.work(); if (this.queue.length > 16) this.work(); }
  work() {
    for (let n = 0; this.dirty.length && n < 450;) { const r = this.dirty.shift(); if (this.dirty.some(q => q[0] <= r[0] && q[1] <= r[1] && q[2] >= r[2] && q[3] >= r[3])) continue; n += (r[2] - r[0] + 1) * (r[3] - r[1] + 1); this.update(...r); } // environ 450 cases par image ; une zone recouverte par une autre en attente n'est pas refaite
    if (!this.job) { const q = this.queue.shift(); if (!q) return; const { b, x, z, veh } = q; if (b.wait !== q) return; if (!b.s.alive) { b.wait = false; return; } const p = b.s.vehicle ? b.s.vehicle.pos : b.s.pos; this.job = { b, q, it: this.search(p.x, p.z, x, z, veh, b.jit) }; }
    const r = this.job.it.next(); if (!r.done) return; const { b, q } = this.job; this.job = null; if (b.wait !== q) return; b.wait = false; // demande annulée entre-temps : résultat ignoré
    if (!b.s.alive) return; b.path = r.value; b.pi = 0; b.pathT = G.time; if (!b.path) b.goalT = 0;
  }
}

/** Ordre du camp : un secteur à prendre pendant 45 à 75 s ; la moitié de la section s'y concentre. Deux groupes sur la grande carte. */
function order(team, sq = 0) {
  const O = (G.orders ||= []), own = team; team += sq * 2; let o = O[team]; if (o && G.time < o.t && o.f.owner !== own) return o.f;
  const L = G.flags.filter(f => f.owner !== own && !f.lock); if (!L.length) { O[team] = null; return null; }
  const w = L.map(f => (f.owner < 0 ? 1.5 : 1) * (o?.f === f ? 0.45 : 1) * (sq && O[own]?.f === f ? 0.2 : 1)); let k = Math.random() * w.reduce((a, b) => a + b, 0), i = 0; while (i < L.length - 1 && (k -= w[i]) > 0) i++; O[team] = { f: L[i], t: G.time + rand(45, 75) }; return L[i];
}

const ABRI = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]];

export class Bot {
  constructor(s) { this.s = s; s.bot = this; this.jit = rand(0.4, 1.5); this.skill = rand(0.75, 1.15); this.supp = 0; this.reset(); }
  reset() { if (this.job?.f) { const f = this.job.f; if (f.user === this.s) f.user = null; if (f.claim === this) f.claim = null; } this.path = null; this.pi = 0; this.wait = false; this.tgt = null; this.see = 0; this.react = 0; this.goal = this.od = null; this.goalT = 0; this.stuck = 0; this.last = V(); this.burst = 0; this.pause = 0; this.think = rand(0.3); this.err = V(); this.strafe = 0; this.strafeT = 0; this.nadeT = rand(6, 18); this.known = null; this.job = null; this.hold = 0; this.pathT = -9; this.gun = null; this.rev = 0; this.duck = 0; this.seenAt = -99; this.cov = null; this.covT = 0; this.rush = false; this.adv = false; this.s.healing = false; }
  onHurt(by) { this.supp = Math.min(1, this.supp + 0.25); if (!this.tgt || Math.random() < 0.4) { if (by.alive && by.team !== this.s.team) { this.known = by; this.knownP = by.pos.clone(); this.turnT = 0.8; } } if (Math.random() < 0.5) this.duck = rand(0.6, 1.8); }

  /** Choix d'objectif : drapeau à prendre ou à défendre, véhicule libre, reconstruction. */
  choose() {
    if (this.job?.f) this.leave(); const s = this.s, me = s.pos, fl = Assaut.actifs(), A = G.as, def = !!A && s.team !== A.att, od = (this.od = order(s.team, BIG ? s.id & 1 : 0)); let best = null, bs = -1e9; for (const f of fl) { const own = f.owner === s.team, d = hyp(f.x - me.x, f.z - me.z); let mates = 0; for (const o of G.soldiers) if (o !== s && o.team === s.team && o.alive && o.bot?.goal === f) mates++; let v = -d * 0.14 - mates * (f === od ? 3.5 : 9) + rand(14); if (own) v += f.contest ? (d < 55 ? 26 : 8) : -16; else v += 10 + (f === od ? 20 : 0); if (v > bs) { bs = v; best = f; } } this.goal = best; this.poste(best, def ? 13 : 8.5); if (s.W?.scope && Math.random() < 0.6) this.gx -= (s.team ? -1 : 1) * rand(12, 24); this.goalT = G.time + rand(22, 40) * (def ? 1.6 : 1); this.path = null; this.hold = 0; this.job = null;
    if (s.vehicle) return; if (def && A.prep > 0) { this.goalT = G.time + rand(5, 9); if (Math.random() < 0.85 && this.fortify()) return; } for (const v of G.vehicles) if (v.alive && !v.driver && v.team === s.team && !v.claim?.s?.alive && v.pos.distanceTo(me) < 26 && Math.random() < (v.D.cls === 'mg' ? 0.5 : v.D.cls === 'batterie' ? (s.cls === 'soutien' || s.cls === 'genie' ? 0.6 : 0.1) : 0.8) && !(G.player?.s?.alive && G.player.s.team === s.team && G.player.s.pos.distanceTo(v.pos) < 14)) { this.job = { k: 'veh', v }; v.claim = this; this.gx = v.pos.x; this.gz = v.pos.z; return; }
    const sup = s.cls === 'soutien' || s.cls === 'genie'; if (Math.random() < (sup ? 0.75 : 0.25)) { let bd = 30, g = null; for (const q of G.world.ghosts) { if (q.busy && q.busy.s.alive || q.x * (s.team ? -1 : 1) > 6) continue; const d = hyp(q.x - me.x, q.z - me.z); if (d < bd) { bd = d; g = q; } } if (g && Math.random() < (sup ? 0.6 : 1)) { this.job = { k: 'build', g }; g.busy = this; this.gx = g.x; this.gz = g.z; return; } }
    this.role();
  }

  /** Poste d'attente dans un secteur : à l'abri, un parapet ou un mur côté ennemi, à l'écart des camarades. */
  poste(f, R) {
    const s = this.s, M = G.nav, ex = s.team ? -1 : 1, me = s.pos; let bs = 1e9;
    for (let i = 0; i < 30; i++) {
      const a = rand(6.28), r = 1 + Math.sqrt(Math.random()) * (R - 1), x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r, o = M.cell(x, z), c = M.c[o]; if (!(c > 0 && c < 5)) continue;
      let q = rand(2.5) + M.e[o] * 13 - Math.max(0, M.h[o] - f.y) * 1.2 - (G.world.trenchMask[o] ? 2.5 : 0) + hyp(x - me.x, z - me.z) * 0.06, mur = 0; for (let k = 1; k < 4 && !mur; k++) { const p = o + ex * k; if (M.c[p] <= 0 || M.c[p] >= 7 || M.h[p] - M.h[o] > 0.6) mur = 1; } q -= mur * 4; let ab = 0; for (const [u, v] of ABRI) { const p = o + v * M.n + u; if (M.c[p] <= 0 || M.c[p] >= 7 || M.h[p] - M.h[o] > 0.8) ab++; } q -= Math.min(4, ab) * 1.3; // ruines, murets, sacs : plus il y a de murs autour, mieux c'est
     
      for (const t of G.soldiers) if (t !== s && t.alive && t.team === s.team && t.bot && !t.vehicle && hyp(t.bot.gx - x, t.bot.gz - z) < 2.6) q += 4; if (q < bs) { bs = q; this.gx = x; this.gz = z; }
    }
    if (bs > 1e8) { const a = rand(6.28), r = rand(1, R); this.gx = f.x + Math.cos(a) * r; this.gz = f.z + Math.sin(a) * r; }
  }

  /** Métier : mortier ou nid libre, fortification (soutien), chasse au blindé (génie). */
  role() {
    const s = this.s, me = s.pos, w = G.world, ex = s.team ? -1 : 1, c = s.cls;
    const free = (L, r, ok) => { let b = null, bd = r; for (const f of L) { if (!f.alive || f.user || f.claim?.s.alive && f.claim !== this && f.claim.job?.f === f || !(f.x * ex < 8 || f.team === s.team) || !ok(f)) continue; const d = hyp(f.x - me.x, f.z - me.z); if (d < bd) { bd = d; b = f; } } return b; };
    if (Math.random() < (c === 'eclaireur' ? 0.75 : s.W?.cls === 'Mitrailleuse' || s.W?.cls === 'Fusil-mitrailleur' ? 0.4 : 0.16) && this.grimpe()) return;
    if (c === 'genie' && Math.random() < 0.85 && this.hunt()) return;
    if (c === 'soutien' && Math.random() < 0.8 && this.fortify()) return;
    const go = (k, f, t, x, z) => { this.job = { k, f, t: G.time + 14 + t, n: 0 }; f.claim = this; this.gx = x; this.gz = z; this.goalT = this.job.t; };
    if (Math.random() < (c === 'soutien' ? 0.42 : 0.06) && w.mortars.filter(f => f.user?.team === s.team || f.claim?.s.alive && f.claim.s.team === s.team && f.claim.job?.f === f).length < (BIG ? 3 : 1)) { const f = free(w.mortars, 55, f => !w.raycast(V(f.x, f.y + 1.5, f.z), V(0, 1, 0), 30)); if (f) { go('mortar', f, rand(16, 32), f.x - ex * 1.1, f.z); return; } }
    if (Math.random() < (c === 'soutien' ? 0.4 : 0.16)) { const f = free(G.emplacements, 26, f => f.ammo > 20 && Math.sin(f.yaw) * ex > 0.3); if (f) { go('mg', f, rand(18, 34), f.x - Math.sin(f.yaw) * 1.1, f.z - Math.cos(f.yaw) * 1.1); return; } }
    if (Math.random() < (c === 'soutien' ? 0.85 : c === 'genie' ? 0.35 : 0)) this.fortify();
  }
  /** Monte à l'étage d'un immeuble proche du front, à une fenêtre ou une brèche qui regarde l'ennemi. Étapes : pied de l'escalier, palier, intérieur, poste. */
  grimpe() {
    const s = this.s, w = G.world, ex = s.team ? -1 : 1, f = this.goal, me = s.pos; if (!f) return false; const L = w.buildings.filter(B => B.etages > 1 && !(B.pris?.s.alive && B.pris.job?.B === B) && G.time > (B.nonT || 0) && hyp(B.cx - f.x, B.cz - f.z) < 46 && hyp(B.cx - me.x, B.cz - me.z) < 70 && (B.cx - f.x) * ex < 16).sort((a, b) => hyp(a.cx - me.x, a.cz - me.z) - hyp(b.cx - me.x, b.cz - me.z)).slice(0, 4);
    for (const B of L) { const P = this.etage(B, ex); if (!P) { B.nonT = G.time + 40; continue; } this.job = { k: 'haut', B, P, i: 0, dir: 1, t: G.time + rand(38, 75), w: 0 }; B.pris = this; [this.gx, this.gz] = P[0]; this.path = null; this.goalT = G.time + 40; return true; } return false;
  }
  etage(B, ex) {
    const w = G.world, mo = (x, z) => [B.cx + x * B.c + z * B.s, B.cz - x * B.s + z * B.c], lx = -B.w / 2 + 0.85, z0 = -(B.d / 2 - 1.3), z1 = z0 + 9 * 0.46, y1 = B.base + 3, pied = mo(lx, z0 - 0.45); if (w.ground(...mo(lx, z1), y1 + 0.2) < y1 - 0.5) return null; // escalier détruit
    const sol = (x, z) => Math.abs(w.ground(x, z, y1 + 0.2, 0.1) - y1) < 0.35, passe = (a, b) => { const d = hyp(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.5); for (let k = 1; k <= n; k++) if (!sol(lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n))) return false; const u = V(b[0] - a[0], 0, b[1] - a[1]).divideScalar(d || 1); for (const h of [0.75, 1.5]) for (const o of [-0.25, 0.25]) if (w.raycast(V(a[0] - u.z * o, y1 + h, a[1] + u.x * o), u, d + 0.3)) return false; return true; };
    const seuil = [mo(lx + 1.75, z1), mo(lx + 1.75, z1 - 0.9), mo(lx + 0.2, z1 + 1)].filter(p => sol(...p) && passe(mo(lx, z1), p)); if (!seuil.length) return null;
    let best = null, bs = -1; for (let i = 0; i < 26; i++) { const p = mo(rand(-B.w / 2 + 0.6, B.w / 2 - 0.6), rand(-B.d / 2 + 0.6, B.d / 2 - 0.6)); if (!sol(...p)) continue; let n = 0, bas = 0; for (const a of [-0.5, -0.25, 0, 0.25, 0.5]) { const d = V(ex * Math.cos(a), -0.05, Math.sin(a)).normalize(); if (!w.raycast(V(p[0], y1 + 1.55, p[1]), d, 22)) { n++; if (w.raycast(V(p[0], y1 + 0.6, p[1]), d, 3)) bas++; } } const sc = n + bas * 0.8; if (!n || sc <= bs) continue; const e = seuil.find(q => passe(q, p)); if (e) { bs = sc; best = [pied, mo(lx, z1), e, p]; } } return best;
  }
  /** Suit les étapes vers l'étage, y tient son poste, puis redescend par le même chemin. Renvoie la direction à prendre, ou null une fois revenu au sol. */
  monte(dt, me) {
    const J = this.job, n = J.P.length - 1, p = J.P[J.i], d = hyp(p[0] - me.x, p[1] - me.z), haut = J.i > 1 || J.i === 1 && J.dir < 0; J.w += dt; if (haut && me.y < J.B.base + 1.6 || J.w > 7 && !(J.i === n && J.dir > 0)) { J.B.nonT = G.time + 60; this.job = null; this.goalT = 0; return null; } // plancher effondré ou passage bouché
    if (J.dir > 0 && G.time > J.t) J.dir = -1, J.w = 0, J.i = Math.max(0, J.i - 1); if (d < (J.i === n ? 0.3 : 0.35)) { if (J.i === n && J.dir > 0) { J.w = 0; return [0, 0]; } J.i += J.dir; J.w = 0; if (J.i < 0) { this.job = null; this.goalT = 0; return null; } } const q = J.P[J.i], l = hyp(q[0] - me.x, q[1] - me.z) || 1; return [(q[0] - me.x) / l, (q[1] - me.z) / l];
  }
  /** Choisit un secteur tenu ou disputé, et y prévoit deux à quatre ouvrages face à l'ennemi. */
  fortify() {
    const s = this.s, me = s.pos, L = Assaut.actifs().filter(f => f.owner === s.team || f.contest || f === this.goal && f.owner < 0).sort((a, b) => hyp(a.x - me.x, a.z - me.z) - hyp(b.x - me.x, b.z - me.z)); const n = (s.cls === 'soutien' ? 3 : 1) + ((Math.random() * 3) | 0); return L.slice(0, 3).some(f => this.nextFort(f, n)); // secteur déjà garni : on passe au suivant
  }
  nextFort(f, n, near) {
    const s = this.s, w = G.world, ex = s.team ? -1 : 1, N = G.nav, mine = w.forts.filter(q => q.bot); if (mine.length > (BIG ? 90 : 50) || mine.filter(q => hyp(q.x - f.x, q.z - f.z) < 17).length >= (G.as ? 20 : 13)) return false;
    const dents = w.forts.filter(q => q.bot && q.type === 'dents' && hyp(q.x - f.x, q.z - f.z) < 30).length, has = (t, r) => w.forts.some(q => q.type === t && hyp(q.x - f.x, q.z - f.z) < r);
    for (let i = 0; i < 16; i++) {
      let type, back = 0; const k = Math.random(); if (near && i < 6) type = near.type; else if (!has('mg', 19) && k < 0.3) type = 'mg'; else if (!has('supply', 15) && k < 0.42) { type = 'supply'; back = 1; } else if (!has('mortar', 36) && k < 0.55) { type = 'mortar'; back = 2; } else if (k < 0.66 && s.supplies >= 8 && !has('casemate', 30)) type = 'casemate'; else if (k < 0.78 && dents < (BIG ? 4 : 3)) type = 'dents'; else type = pick(['bags', 'bags', 'parapet', 'parapet', 'parapet', 'slit', 'wire', 'tmur', 'tranchee']);
      const side = pick([-1, 1]), fw = back ? -rand(back === 2 ? 9 : 2, back === 2 ? 16 : 6) : type === 'wire' ? rand(10, 13) : type === 'dents' ? rand(13, 18) : rand(4.5, 9.5), lat = type === 'dents' ? clamp(roadZ(f.x + ex * 15) - f.z, -14, 14) + pick([-1, 1]) * rand(6, 11) : rand(-9, 9), x = near && i < 6 ? near.x + rand(-0.25, 0.25) : f.x + ex * fw, z = near && i < 6 ? near.z + side * 2.28 * (1 + (i >> 1)) : f.z + lat, yaw = ex * 1.5708 + rand(-0.12, 0.12), bx = x - ex * (type === 'casemate' ? 2.4 : 1.35), o = N.cell(x, z), b = N.cell(bx, z);
      if (FORTS[type].cost > s.supplies || Math.abs(z - roadZ(x)) < 3.4 || !(N.c[o] > 0 && N.c[o] < 5) || !(N.c[b] > 0) || w.trenchMask[o] || Math.abs(x) > PLAY_X - 4 || Math.abs(z) > PLAY_Z - 4 || !w.canPlace(type, x, z, yaw) || w.forts.some(q => hyp(q.x - x, q.z - z) < (FORTS[type].large || FORTS[q.type].large ? 3.1 : q.type === type ? 2.05 : 1.5))) continue;
      this.job = { k: 'fort', flag: f, type, x, z, yaw, n: n - 1, p: 0 }; this.gx = bx; this.gz = z; this.path = null; this.goalT = G.time + 26; return true;
    }
    return false;
  }
  /** Blindé ennemi occupé : rejoint un point de tir de flanc ou de dos, à portée de roquette. */
  /** Défenseur d'un secteur encore tenu : il garde sa position au lieu de courir sus à l'attaque. */
  get garde() { const A = G.as; return !!A && this.s.team !== A.att && this.goal?.owner === this.s.team; }
  hunt() {
    const s = this.s, me = s.pos, N = G.nav, rk = s.slots.find(q => q.id === 'rpg'); if (!rk || rk.ammo + rk.res <= 0) return false; let v = null, bd = 190; for (const q of G.vehicles) if (q.alive && q.driver && !q.safe && q.team !== s.team && G.soldiers.filter(o => o !== s && o.alive && o.bot?.job?.k === 'hunt' && o.bot.job.v === q).length < 3) { const d = q.pos.distanceTo(me); if (this.garde && hyp(q.pos.x - this.goal.x, q.pos.z - this.goal.z) > 46) continue; if (d < bd) { bd = d; v = q; } } if (!v) return false;
    let best = null, bs = 1e9; const e = V(v.pos.x, v.pos.y + 1.7, v.pos.z); for (let i = 0; i < 14; i++) { const a = rand(6.28), r = rand(26, 58), x = v.pos.x + Math.cos(a) * r, z = v.pos.z + Math.sin(a) * r, o = N.cell(x, z); if (Math.abs(x) > PLAY_X - 3 || Math.abs(z) > PLAY_Z - 3 || !(N.c[o] > 0 && N.c[o] < 5)) continue; const front = -Math.sin(v.yaw) * Math.cos(a) - Math.cos(v.yaw) * Math.sin(a), q = hyp(x - me.x, z - me.z) * 0.55 + (front > 0.5 ? 26 : 0) - (G.world.trenchMask[o] ? 9 : 0) + (i < 8 && !G.world.los(V(x, N.h[o] + 1.5, z), e) ? 30 : 0); if (q < bs) { bs = q; best = [x, z]; } }
    if (!best) return false; this.job = { k: 'hunt', v }; [this.gx, this.gz] = best; this.path = null; this.goalT = G.time + rand(12, 18); return true;
  }
  /** L'éclaireur s'abrite et guide un drone sur un blindé, sinon sur un tireur repéré. */
  launch() {
    const s = this.s; this.drT = G.time + 4; if (G.drones.filter(d => d.team === s.team).length >= (BIG ? 3 : 2)) return;
    let t = G.vehicles.filter(v => v.alive && v.driver && !v.safe && v.team !== s.team && v.pos.distanceTo(s.pos) < 160 && !G.drones.some(d => d.tgt === v && d.team === s.team)); if (!t.length || Math.random() < 0.3) { const q = G.soldiers.filter(o => { if (!o.alive || o.team === s.team || o.vehicle || o.safe || o.spawnT > G.time - 4) return false; const d = o.pos.distanceTo(s.pos); return d > 20 && d < 115 && (G.time - (o.shotT || -9) < 6 || d < 60); }); if (q.length) t = q; } if (!t.length) return;
    const D = new Drone(s, G.R, V(s.eye.x, s.eye.y + 0.7, s.eye.z), V()); D.tgt = pick(t); D.life = 21; s.g.drone--; this.drT = G.time + rand(18, 36); G.droneT = rand(7, 15) * 10 / G.size; this.job = { k: 'drone', D }; this.goalT = G.time + 22; this.path = null;
  }
  /** Position de travail : accroupi face à l'ouvrage, avec le bruit du marteau. */
  work(x, z, dt) { const s = this.s, me = s.pos; s.building = true; s.wish.set(0, 0, 0); s.sprint = s.aiming = false; s.stance = 1; s.yaw = angDamp(s.yaw, Math.atan2(-(x - me.x), -(z - me.z)), 8, dt); this.bt = (this.bt || 0) + dt; if (this.bt > 0.45) { this.bt = 0; G.audio.at('build', me, 0.6, { range: 30 }); } }
  /** Quitte une arme collective. */
  leave() { const J = this.job, s = this.s; if (J?.f) { if (J.f.user === s) J.f.user = null; if (J.f.claim === this) J.f.claim = null; if (J.on) s.body?.setGun(s.w.id); } this.job = null; this.goalT = 0; }
  crew(dt) {
    const s = this.s, J = this.job, f = J.f, me = s.pos, T = this.tgt, near = T && this.vis && T.pos.distanceTo(me) < 14;
    if (!f.alive || f.user && f.user !== s || G.time > J.t || near || (this.supp > 0.92 && J.k === 'mortar')) { this.leave(); return false; } if (!J.on && hyp(this.gx - me.x, this.gz - me.z) > 1.3) return false;
    if (!J.on) { J.on = true; f.user = s; s.body.setGun(null); J.c = 1; } s.wish.set(0, 0, 0); s.sprint = s.aiming = s.building = false; J.c -= dt;
    if (J.k === 'mg') {
      if (f.ammo <= 0) { if (s.supplies >= 2) { s.supplies -= 2; J.c = 3.5; f.ammo = Math.min(MG_AMMO, 100); } else { this.leave(); return false; } } const q = Math.sin(f.yaw), c = Math.cos(f.yaw), base = f.yaw + Math.PI; s.stance = 0; me.x = damp(me.x, f.x - q * 0.62, 10, dt); me.z = damp(me.z, f.z - c * 0.62, 10, dt); let y = base + Math.sin(G.time * 0.5 + s.id) * 0.5, p = -0.02, fire = false;
      if (T?.J && (this.vis || G.time - this.seenAt < 1.4)) { const o = s.eye, a = (this.vis ? (this.lastSeen = T.J.chest.clone()) : this.lastSeen || T.J.chest).clone(), d = a.distanceTo(o), l = d / 825; a.x += T.vel.x * l; a.z += T.vel.z * l; a.y += 4.9 * l * l; this.react -= dt; this.err.multiplyScalar(Math.exp(-dt * 1.2)); if (this.err.length() < 0.35) this.err.set(rand(-1, 1), rand(-0.6, 0.7), rand(-1, 1)).setLength(rand(0.4, 0.95) * [1.8, 1.2, 0.8][G.diff ?? 1]); a.addScaledVector(this.err, 0.25 + d / 34); const v = a.sub(o), yy = Math.atan2(-v.x, -v.z); if (Math.abs(wrapPi(yy - base)) < 1.02) { y = yy; p = Math.asin(clamp(v.y / v.length(), -1, 1)); fire = this.react < 0; J.t = Math.max(J.t, G.time + 6); } }
      s.yaw = angDamp(s.yaw, y, 6, dt); s.pitch = damp(s.pitch, clamp(p, -0.4, 0.45), 6, dt); if (fire && J.c < 0 && f.t <= 0 && !f.over && Math.abs(wrapPi(y - s.yaw)) < 0.07) { G.combat.mgShot(s, f, V(f.x, f.y + 1.14, f.z), s.aimDir(), false, 0.5); if ((J.n = (J.n | 0) + 1) > 11) { J.n = 0; J.c = rand(0.4, 1.1); } } return true;
    }
    s.stance = 1; if (f.shells <= 0) { this.work(f.x, f.z, dt); J.r = (J.r || 0) + dt; if (J.r > 9) { J.r = 0; if (s.supplies < 2) { this.leave(); return false; } s.supplies -= 2; f.shells = 5; } return true; }
    if (J.c < 0 && f.cool <= 0) { // tir sur un ennemi qui vient de faire feu, ou sur un secteur disputé
      J.c = rand(12, 20); const ok = (x, z) => { const d = hyp(x - f.x, z - f.z); return d > 27 && d < 128 && !G.soldiers.some(o => o.alive && o.team === s.team && hyp(o.pos.x - x, o.pos.z - z) < 9); }, L = G.soldiers.filter(o => o.alive && !o.safe && o.team !== s.team && !o.vehicle && (G.time - (o.shotT || -9) < 4 || G.flags.some(q => q.n[1 - s.team] && hyp(q.x - o.pos.x, q.z - o.pos.z) < q.r)) && ok(o.pos.x, o.pos.z)); if (L.length) { const o = pick(L), e = [8, 6, 4][G.diff ?? 1]; J.a = Math.atan2(-(o.pos.x - f.x), -(o.pos.z - f.z)); G.combat.mortar(s, f, o.pos.x + rand(-e, e), o.pos.z + rand(-e, e)); } }
    const y = J.a ?? (s.team ? 1 : -1) * 1.57; s.yaw = angDamp(s.yaw, y, 5, dt); s.pitch = damp(s.pitch, 0.25, 5, dt); me.x = damp(me.x, f.x + Math.sin(y) * 0.95, 5, dt); me.z = damp(me.z, f.z + Math.cos(y) * 0.95, 5, dt); return true;
  }

  /** Camarade à terre à portée : le plus proche, si personne n'y va déjà. */
  aid() {
    const s = this.s; let o = null, bd = s.g?.med !== undefined ? 24 : 11; for (const q of G.soldiers) if (q !== s && q.team === s.team && q.down && !q.rezBy && G.time - (q.rezP || -9) > 0.5 && (!q.bot || q.respT > 0.4)) { const d = q.J.P.distanceTo(s.pos); if (d < bd) { bd = d; o = q; } }
    if (o) { if (this.job?.f) this.leave(); if (this.job?.g) this.job.g.busy = null; if (this.job?.k === 'dig') this.stopDig(); this.job = { k: 'rez', o, t: G.time + 11, n: 0 }; o.rezBy = this; this.gx = o.J.P.x; this.gz = o.J.P.z; this.path = null; this.wait = false; this.hold = 0; this.goalT = G.time + 12; }
  }
  /** Point proche que la cible ne voit pas : le bot y court, recharge ou souffle, puis repart. */
  hide(T) {
    const me = this.s.pos, M = G.nav; this.covT = G.time + rand(3, 6); let best = null, bd = 1e9; const e = T.eye || V(T.pos.x, T.pos.y + 1.8, T.pos.z), n = 20;
    for (let i = 0; i < n; i++) {
      const a = rand(6.28), r = rand(1.5, 15), x = me.x + Math.cos(a) * r, z = me.z + Math.sin(a) * r, o = M.cell(x, z); if (r - 4 > bd || M.c[o] <= 0 || M.c[o] > 5 || M.e[o] || Math.abs(x) > PLAY_X - 2 || Math.abs(z) > PLAY_Z - 2) continue;
      let ok = true; const m = Math.ceil(r / 1.2); for (let k = 1; k < m && ok; k++) { const q = M.cell(lerp(me.x, x, k / m), lerp(me.z, z, k / m)); if (M.c[q] <= 0 || M.c[q] > 5 || M.h[q] - me.y > 0.9) ok = false; } if (!ok || G.world.los(e, V(x, M.h[o] + 0.95, z))) continue;
      const tir = G.world.los(e, V(x, M.h[o] + 1.66, z)), c = r - (tir ? 4 : 0); if (c < bd) { bd = c; best = { x, z, r, tir }; } // debout il voit, accroupi il est couvert : bon poste de tir
    }
    if (best) this.cov = { ...best, t: G.time + best.r / 4 + (best.tir ? rand(4, 8) : rand(1.4, 2.8)) };
  }

  scan() {
    const s = this.s, D = s.aimDir(), me = s.vehicle ? s.eye : s.eye; let best = null, bs = 1e9; const rng = (s.vehicle ? 120 : s.W?.scope ? 130 : 85) * G.sight, kv = s.cls === 'genie' ? 0.2 : 0.45;
    for (const o of G.soldiers) { if (o.team === s.team || !o.alive || o.vehicle && !o.vehicle.D.open || o.safe) continue; const dx = o.pos.x - me.x, dz = o.pos.z - me.z, d = hyp(dx, dz); if (d > rng) continue; const dot = (dx * D.x + dz * D.z) / (d || 1), aware = d < 7 || o === this.known || (G.time - (o.shotT || -9) < 0.7 && d < 70); if (dot < 0.25 && !aware) continue; if (o.stance === 2 && d > 45 && G.time - (o.shotT || -9) > 1.5) continue; const sc = d * (aware ? 0.65 : 1) * (o === this.tgt ? 0.6 : 1) * (o.hp < 50 ? 0.85 : 1); if (sc < bs && (G.world.los(me, o.J.chest) || G.world.los(me, V(o.eye.x, o.eye.y + 0.02, o.eye.z)))) { bs = sc; best = o; } }
    const at = s.vehicle ? !s.vehicle.D.balle : s.slots.some(q => q.id === 'rpg' && q.ammo + q.res > 0); if (at) for (const v of G.vehicles) if (v.alive && v.driver && !v.safe && v.team !== s.team) { const d = v.pos.distanceTo(me); if (d < 120 * Math.max(0.6, G.sight) && d * kv < bs && G.world.los(me, V(v.pos.x, v.pos.y + 1.7, v.pos.z))) { bs = d * kv; best = v; } }
    if (best) { if (best !== this.tgt) { this.tgt = best; this.react = rand(0.28, 0.75) / this.skill * [1.6, 1, 0.65][G.diff ?? 1] * (this.known === best ? 0.6 : 1); this.err.set(rand(-1, 1), rand(-0.5, 0.7), rand(-1, 1)).multiplyScalar(1.6); this.burst = 0; } this.seenAt = G.time; this.vis = true; this.knownP = best.pos.clone(); } else { this.vis = false; if (this.tgt && (G.time - this.seenAt > 3.5 || !this.tgt.alive)) this.tgt = null; }
  }

  update(dt) {
    const s = this.s, T0 = this.tgt; if (!s.alive) return; s.healing = false; if (s.supplies < 10) s.supplies = Math.min(10, s.supplies + dt * Assaut.ardeur(s.team) / (s.cls === 'soutien' ? 4 : 6)); this.supp = Math.max(0, this.supp - dt * 0.38); this.duck -= dt; this.think -= dt; if (this.think < 0) { this.think = rand(0.16, 0.3); this.scan(); if (!s.vehicle && (!this.job || ['dig', 'fort', 'hunt', 'build', 'mg', 'mortar'].includes(this.job.k)) && !(T0 && this.vis) && this.supp < 0.6) this.aid(); if (s.cls === 'eclaireur' && s.g?.drone > 0 && G.droneT < 0 && G.time > (this.drT || 0) && !s.vehicle && !this.job && this.supp < 0.35 && !(T0 && this.vis && T0.pos.distanceTo(s.pos) < 32)) this.launch(); } if (this.tgt && !this.tgt.alive) { this.tgt = null; this.vis = false; } if (!this.goal || G.time > this.goalT || (this.job?.k === 'veh' && (!this.job.v.alive || this.job.v.driver))) this.choose(); if (s.vehicle) { this.drive(dt); return; }
    const me = s.pos, dg = hyp(this.gx - me.x, this.gz - me.z), T = this.tgt; let wx = 0, wz = 0, face = null, st = 0; s.building = false; const nu = G.nav.e[G.nav.cell(me.x, me.z)];
    if (this.job?.k === 'veh' && dg < 5.5) { if (this.job.v.enter(s)) { this.job = null; this.path = null; this.goalT = 0; return; } this.job = null; this.goalT = 0; }
    if (this.job?.k === 'build' && dg < 2.4) { const g = this.job.g; if (g.alive || (T && this.vis)) { this.job = null; g.busy = null; this.goalT = 0; } else { this.work(g.x, g.z, dt); if (G.world.rebuild(g, dt * (s.cls === 'soutien' ? 0.8 : 0.45), s.team)) { this.job = null; this.goalT = 0; s.score += 15; } return; } }
    if (this.job?.k === 'mg' || this.job?.k === 'mortar') { if (this.crew(dt)) return; }
    if (this.job?.k === 'drone') { if (this.job.D.alive && !(T && this.vis && T.pos.distanceTo(me) < 18) && this.supp < 0.8) { s.wish.set(0, 0, 0); s.sprint = s.aiming = false; s.stance = 1; s.pitch = damp(s.pitch, -0.35, 4, dt); return; } this.job = null; this.goalT = 0; }
    if (this.job?.k === 'fort') { const j = this.job; if ((T && this.vis && T.pos.distanceTo(me) < (s.cls === 'soutien' ? 42 : 60)) || this.supp > 0.6) { this.job = null; this.goalT = G.time + 4; } else if (dg < 1.5) { this.work(j.x, j.z, dt); j.p += dt * Assaut.ardeur(s.team) * (s.cls === 'soutien' ? 0.75 : 0.45) / FORTS[j.type].time; if (j.p >= 1) { if (G.world.canPlace(j.type, j.x, j.z, j.yaw)) { const q = G.world.addFort(j.type, j.x, j.z, j.yaw, { team: s.team, built: true }); q.bot = q.built = true; s.supplies -= FORTS[j.type].cost; s.score += 20; s.built++; G.builtN = (G.builtN || 0) + 1; } if (!(j.n > 0 && this.nextFort(j.flag, j.n, j.type === 'bags' || j.type === 'parapet' ? j : null))) { this.job = null; this.goalT = 0; } } return; } }
    if (this.job?.k === 'hunt') { if (!this.job.v.alive || !this.job.v.driver) { this.job = null; this.goalT = 0; } else if (dg < 1.8) { this.known = this.job.v; this.knownP = this.job.v.pos.clone(); this.turnT = 2; this.job = null; this.hold = 3; this.goalT = G.time + 3.2; } }
    if (s.cls === 'genie' && s.g?.mine > 0 && !T && Math.abs(me.z - roadZ(me.x)) < 5 && Math.random() < dt * 0.2 && !G.world.mines.some(m => hyp(m.p.x - me.x, m.p.z - me.z) < 9) && G.world.mines.length < 16) { s.g.mine--; G.combat.placeMine(s, V(me.x, 0, roadZ(me.x) + rand(-1.2, 1.2))); G.audio.at('clack', me, 0.5); }
    if (this.job?.k === 'rez') { const o = this.job.o, d = hyp(o.J.P.x - me.x, o.J.P.z - me.z); if (!o.down || o.rezBy !== this || G.time > this.job.t && !this.job.n || (T && this.vis && T.pos.distanceTo(me) < 28)) { if (o.rezBy === this) o.rezBy = null; this.job = null; this.goalT = 0; } else if (d < 1.35) { this.job.n += dt; s.healing = true; s.wish.set(0, 0, 0); s.sprint = s.aiming = false; s.stance = 1; s.yaw = angDamp(s.yaw, Math.atan2(-(o.J.P.x - me.x), -(o.J.P.z - me.z)), 9, dt); if (this.job.n > (s.cls === 'assaut' ? 2 : 2.8)) { o.revive(s); this.job = null; this.goalT = 0; } return; } }
    if (this.job?.k === 'dig') { if (T || this.supp > 0.2 || this.job.n <= 0) this.stopDig(); else { this.dig(dt); return; } }
    // Déplacement
    if (dg < 1.8 && !this.job) { if (this.hold <= 0) { this.hold = nu ? rand(0.4, 1.2) : rand(4, 10); this.lookA = rand(-0.7, 0.7); if ((s.cls === 'soutien' || s.cls === 'genie') && !T && !G.world.trenchMask[G.nav.cell(me.x, me.z)] && Math.random() < 0.3) this.startDig(); } this.hold -= dt; if (this.hold <= 0) { this.poste(this.goal, 9); this.path = null; } st = 1; }
    else { if (!this.path && !this.wait || G.time - this.pathT > 11) G.nav.request(this, this.gx, this.gz); const P = this.path; if (P?.length) { while (this.pi < P.length - 1 && hyp(P[this.pi][0] - me.x, P[this.pi][1] - me.z) < 0.85) this.pi++; if (this.pi >= P.length - 1 && hyp(P[this.pi][0] - me.x, P[this.pi][1] - me.z) < 0.6) { if (dg > 3) this.goalT = 0; this.path = null; this.gx = me.x; this.gz = me.z; } else { const [px, pz] = P[this.pi], d = hyp(px - me.x, pz - me.z) || 1; wx = (px - me.x) / d; wz = (pz - me.z) / d; } } }
    // À l'étage : chemin imposé, puis poste de tir à la fenêtre
    const J = this.job?.k === 'haut' ? this.job : null; if (J && !J.on && (dg < 0.9 || dg < 2.2 && this.path === null)) { J.on = true; J.w = 0; } let haut = false; if (J?.on) { const m = this.monte(dt, me); if (m) { haut = true; [wx, wz] = m; this.cov = this.path = null; this.rush = this.adv = false; this.goalT = G.time + 5; st = !wx && !wz && (this.supp > 0.35 || s.reloadT > 0 || !T && Math.sin(G.time * 0.6 + s.id) > 0.3) ? 1 : 0; } }
    // Bond : arrivé à l'abri après un découvert, il souffle et observe avant de repartir, tant que l'ennemi est proche
    if (!haut && !T && !this.cov && (wx || wz)) { if (nu) this.expo = (this.expo || 0) + dt; else { if (this.expo > 1.3 && (this.supp > 0.05 || G.time - this.seenAt < 12)) this.souffle = G.time + rand(0.8, 2.2); this.expo = 0; } if (this.souffle > G.time) { wx = wz = 0; st = 1; } }
    // Pris sous le feu à découvert sans voir le tireur : il court à l'abri au lieu de s'accroupir sur place
    if (nu && !T && !this.cov && this.supp > 0.16 && G.time > this.covT && !this.job?.o && !haut) { const ex = s.team ? -1 : 1, k = this.knownP; this.hide({ pos: k && k.distanceTo(me) > 4 ? k : V(me.x + ex * 40, me.y, me.z) }); }
    if (this.cov) { const c = this.cov, dx = c.x - me.x, dz = c.z - me.z, d = hyp(dx, dz); if (G.time > c.t || (d > 0.5 && s.blocked && !c.u)) { this.cov = null; this.path = null; } else if (d > 0.45) { wx = dx / d; wz = dz / d; } else { wx = wz = 0; st = c.tir && T && this.supp < 0.6 && s.w.ammo > 0 && s.reloadT <= 0 && Math.sin(G.time * 1.7 + s.id) > -0.55 ? 0 : 1; c.la = true; } }
    if (wx || wz) for (const v of G.vehicles) { if (!v.alive || v === this.job?.v) continue; const dx = v.pos.x - me.x, dz = v.pos.z - me.z, d = hyp(dx, dz) || 0.01; if (d > 5.4 || dx * wx + dz * wz < 0) continue; const sd = wx * dz - wz * dx > 0 ? 1 : -1, k = sat((5.4 - d) / 1.6); wx += (sd * dz / d - dx / d * 0.35) * k * 1.6; wz += (-sd * dx / d - dz / d * 0.35) * k * 1.6; const l = hyp(wx, wz) || 1; wx /= l; wz /= l; while (this.path && this.pi < this.path.length - 1 && hyp(this.path[this.pi][0] - v.pos.x, this.path[this.pi][1] - v.pos.z) < 4.6) this.pi++; }
    const mv = hyp(me.x - this.last.x, me.z - this.last.z); if (haut) this.stuck = 0; else if ((wx || wz) && !s.mantle) { this.stuck = mv < dt * 0.9 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2); if ((this.stuck > 0.22 || (s.blocked && this.stuck > 0.08)) && s.ground) { if (s.jump(wx, wz)) this.stuck *= 0.5; } if (this.stuck > 1.6) { this.stuck = 0; this.path = null; const a = rand(6.28); s.vel.set(Math.cos(a) * 3, 0, Math.sin(a) * 3); if ((this.stk = (this.stk || 0) + 1) > 3) { this.stk = 0; this.goalT = 0; } } } this.last.copy(me);
    // Assaut : fumigène entre soi et l'objectif avant de franchir le découvert
    if ((s.g?.smoke > 0 || s.smk > 0) && dg > 20 && dg < 58 && this.goal === this.od && this.goal.owner !== s.team && G.time > (this.smT || 0)) { this.smT = G.time + rand(6, 14); if (Math.random() < (s.g.smoke > 0 ? 0.6 : 0.3)) { if (s.g.smoke > 0) s.g.smoke--; else s.smk--; s.throwT = 0.5; const k = 17 / (dg || 1); G.combat.throwNade(s, s.eye.clone(), V((this.gx - me.x) * k + rand(-3, 3), 7.5, (this.gz - me.z) * k + rand(-3, 3)), 'smoke'); } }
    // Coincé malgré tout : sur place plus de 4 s en voulant avancer, il part de côté puis cherche un autre chemin
    const W0 = (this.wd ||= { x: 0, z: 0, t: 0 }); if (haut || !(wx || wz) || hyp(me.x - W0.x, me.z - W0.z) > 0.9) { W0.x = me.x; W0.z = me.z; W0.t = G.time; } else if (G.time - W0.t > 4) { W0.t = G.time; for (let i = 0; i < 12; i++) { const a = rand(6.28), r = rand(1.5, 4), x = me.x + Math.cos(a) * r, z = me.z + Math.sin(a) * r; if (G.nav.c[G.nav.cell(x, z)] > 0) { this.cov = { x, z, t: G.time + 1.6, u: 1 }; break; } } this.path = null; this.goalT = Math.min(this.goalT, G.time + 1.6); s.jump(Math.cos(s.yaw + 2), Math.sin(s.yaw + 2)); }
    // Combat
    let shoot = false; const open = !G.world.trenchMask[G.nav.cell(me.x, me.z)];
    if (T) {
      const veh = !!T.D && !T.J, tp = veh ? V(T.pos.x, T.pos.y + 1.5, T.pos.z) : T.J.chest.clone(), d = tp.distanceTo(s.eye); if (this.vis) this.lastSeen = tp.clone(); const ap = this.vis ? tp : this.lastSeen || tp; if (!veh && this.vis && !G.world.los(s.eye, tp)) ap.y = T.eye.y;
      if (veh) { const i = s.slots.findIndex(q => q.id === 'rpg'); if (i >= 0 && s.slots[i].ammo + s.slots[i].res > 0 && d < 95) s.setSlot(i); else { this.tgt = null; } } else if (s.w.id === 'rpg') s.setSlot(0); else if (s.cur === 0 && s.w.ammo === 0 && d < 18) s.setSlot(1); else if (s.cur === 1 && d > 22) s.setSlot(0);
      const w = s.W, lead = d / w.vel; if (!w.rocket || true) { ap.x += (T.vel?.x || 0) * lead; ap.z += (T.vel?.z || 0) * lead; ap.y += 4.9 * lead * lead * (w.rocket ? 0.35 : 1); } this.react -= dt; const kz = [2.0, 1.25, 0.8][G.diff ?? 1], floor = (0.13 + this.supp * 0.5 + hyp(T.vel?.x || 0, T.vel?.z || 0) * 0.055) * kz / this.skill; this.err.multiplyScalar(Math.exp(-dt * 1.5 * this.skill)); if (this.err.length() < floor) this.err.set(rand(-1, 1), rand(-0.7, 0.8), rand(-1, 1)).setLength(floor * rand(1, 2.1)); const e = Math.min(2.4, 0.25 + d / 32); ap.addScaledVector(this.err, e);
      face = V().subVectors(ap, s.eye); const move = d < 9 || w.cls === 'Pistolet-mitrailleur' || w.pellets || (this.goal === this.od && dg < 52 && this.supp < 0.6) ? 0.88 : d > 34 ? 0.72 : 0.5; if (this.vis && open && !this.cov && !veh && d > 14 && G.time > this.covT && !haut && (nu || this.supp > 0.3 || s.reloadT > 0.8 || !this.adv && Math.random() < dt * 0.5)) this.hide(T); this.strafeT -= dt; if (this.strafeT < 0) { this.strafeT = rand(0.7, 2.2); this.strafe = pick([-1, 0, 1]); this.adv = Math.random() < move; this.rush = this.adv && d > (w.pellets ? 13 : w.cls === 'Pistolet-mitrailleur' ? 22 : 30) && this.supp < 0.45 && !w.scope && Math.random() < (w.pellets ? 0.7 : 0.42); this.cr = !this.adv && Math.random() < 0.4; if (this.garde) { this.rush = false; if (this.adv && (nu || (me.x - this.goal.x) * (s.team ? -1 : 1) > 6 || hyp(me.x - this.goal.x, me.z - this.goal.z) > 14)) this.adv = false; } else if (nu && !this.adv) { if (d > 14 && Math.random() < 0.7) this.adv = true; else if (!this.strafe) this.strafe = pick([-1, 1]); } }
      if (this.vis || G.time - this.seenAt < 1.2) { const fx = face.x / (d || 1), fz = face.z / (d || 1); if (!haut && !this.cov && (!this.adv || d < 5)) { const k = open ? 1 : 0.5; wx = -fz * this.strafe * k; wz = fx * this.strafe * k; const nh = G.nav.c[G.nav.cell(me.x + wx * 1.2, me.z + wz * 1.2)]; if (nh <= 0) { this.strafe *= -1; wx = wz = 0; } } if (this.cr && !this.adv && !haut) st = 1; if (!haut && open && d > 55 && this.supp > 0.75 && !this.cov) st = 2; if (this.cov && (wx || wz)) st = 0; }
      const rel = s.w.ammo === 0 || s.reloadT > 0; if (rel) { if (!open && !this.adv) st = 1; if (s.w.ammo === 0) { if (s.w.res === 0) s.w.res = w.rocket ? 0 : w.mag; s.reload(); } }
      if (this.react < 0 && this.vis && !rel) { this.pause -= dt; if (this.pause < 0) { shoot = true; if (this.burst <= 0) this.burst = w.auto ? rand(3, d < 20 ? 14 : w.mag > 40 ? 12 : 6) | 0 : 1; } }
      this.nadeT -= dt; if (this.nadeT < 0 && s.nades > 0 && d > 9 && d < 30 && !veh && (!this.vis || Math.random() < 0.35)) { this.nadeT = rand(12, 26); s.nades--; s.throwT = 0.5; const v = V(tp.x - s.eye.x, 0, tp.z - s.eye.z), L = v.length(), vy = 6.2, tm = (vy + Math.sqrt(vy * vy + 2 * 9.81 * Math.max(0.2, s.eye.y - tp.y + 1))) / 9.81; v.multiplyScalar(1 / tm).setY(vy); void L; G.combat.throwNade(s, s.eye.clone(), v, s.nade === 'rkg' ? 'frag' : s.nade); }
    } else { if (s.w.id === 'rpg') s.setSlot(0); if (s.cur === 1 && s.reloadT <= 0) s.setSlot(0); if (s.w.ammo < s.W.mag * 0.5) { if (s.w.res < 5) s.w.res = s.W.mag * 2; s.reload(); }
      if (this.known && (this.turnT -= dt) > 0 && this.knownP) face = V().subVectors(this.knownP, s.pos).setY(0); else { this.known = null; if (wx || wz) face = V(wx, clamp((this.slope || 0), -0.2, 0.2), wz); else { const ex = s.team ? -1 : 1, a = this.lookA || 0; face = V(ex * Math.cos(a), 0, Math.sin(a) + 0.5 * Math.sin(G.time * 0.7 + s.id)); } } }
    if (this.duck > 0 && this.supp > 0.3 && !(nu && (wx || wz)) && !(this.cov && !this.cov.la)) { st = Math.max(st, 1); if (!T) { wx *= 0.4; wz *= 0.4; } }
    for (const n of G.combat.nades) if (n.type !== 'smoke' && n.b > 0 && n.p.distanceToSquared(me) < 30) { const dx = me.x - n.p.x, dz = me.z - n.p.z, q = hyp(dx, dz) || 1; wx = dx / q; wz = dz / q; st = 0; s.sprint = true; break; }
    for (const f of G.combat.feux) { const dx = me.x - f.p.x, dz = me.z - f.p.z, q = hyp(dx, dz) || 1; if (q > f.r + 0.9) continue; wx = dx / q; wz = dz / q; st = 0; s.sprint = true; if (this.path) { this.path = null; this.goalT = Math.min(this.goalT, G.time + 1.5); } break; }
    const dash = !!T && (wx || wz) && (this.cov && !this.cov.la || this.rush) && !st; if (dash) { shoot = false; face = V(wx, 0, wz); }
    const L = hyp(wx, wz); if (L > 1) { wx /= L; wz /= L; } s.wish.set(wx, 0, wz); s.stance = st; s.sprint = (dash || !T && (this.supp < 0.7 || nu || this.cov) && this.hold <= 0) && !st && L > 0.5 && s.reloadT <= 0; s.aiming = !!T && this.vis && !dash;
    if (face) { const l = face.length() || 1, y = Math.atan2(-face.x, -face.z), p = Math.asin(clamp(face.y / l, -1, 1)), k = T ? 9 * this.skill : 5.5; s.yaw = angDamp(s.yaw, y, k, dt); s.pitch = damp(s.pitch, p, k, dt); if (shoot && Math.abs(wrapPi(y - s.yaw)) < 0.09) { const w = s.W; if (s.tryFire(s.eye.clone(), s.aimDir(), w.spread[0] + (w.pellets ? 0 : (w.scope ? 0.1 : 0.28) + this.supp * 0.6 + (L > 0.3 ? 0.35 : 0)))) { s.pitch += w.rec[0] * 0.004; if (--this.burst <= 0) this.pause = w.auto ? rand(0.22, 0.75) : 60 / w.rpm + rand(0.1, 0.6); } } }
  }

  /** Quelques pelletées face à l'ennemi : un trou et son parapet. */
  startDig() { const s = this.s, f = this.goal, x = s.team ? -1 : 1, px = s.pos.x + x * 0.95, pz = s.pos.z; if (!(G.nav.c[G.nav.cell(px, pz)] > 0) || !G.terrain.soft(px, pz) || G.terrain.height(px, pz) < G.terrain.orig[G.terrain.at(px, pz)] - 0.5 || hyp(f.x - px, f.z - pz) < 2.6 || G.world.forts.some(q => hyp(q.x - px, q.z - pz) < 2.6)) return; this.job = { k: 'dig', n: 5, t: 0, x: px, z: pz, d: x }; s.body.setGun('shovel'); }
  stopDig() { this.job = null; this.s.digK = 0; this.s.body.setGun(this.s.w.id); this.goalT = Math.max(this.goalT, G.time + 4); }
  dig(dt) {
    const s = this.s, j = this.job, was = j.t; s.wish.set(0, 0, 0); s.sprint = s.aiming = false; s.stance = 0; s.yaw = angDamp(s.yaw, Math.atan2(-j.d, 0), 7, dt); s.pitch = damp(s.pitch, -0.3, 6, dt); j.t += dt / 0.95; s.digK = j.t % 1;
    if (was < 0.42 && j.t >= 0.42) { G.terrain.dig(j.x, j.z, 1.0, -0.2); G.terrain.dig(j.x + j.d * 1.35, j.z, 0.95, 0.17); spoil(j.x, j.z, s.yaw, 0.6); G.audio.at('step1', s.pos, 0.9, { range: 28 }); G.fx.debris('dirt', V(j.x, G.terrain.height(j.x, j.z) + 0.1, j.z), 2, 2.4, 0.08); } if (j.t >= 1) { j.t -= 1; j.n--; }
  }

  /** Camion-canon : se place à l'arrière de ses lignes, met en batterie, tire quelques coups puis change de place. */
  batterie(dt) {
    const s = this.s, v = s.vehicle, p = v.pos, sx = s.team ? 1 : -1; if (!this.bt || this.bt.v !== v) this.bt = { v, k: 0 }; const B = this.bt;
    if (!B.k) { B.k = 1; B.x = sx * (sx < 0 ? rand(79, 86) : rand(66, 82)); B.z = sx < 0 ? roadZ(B.x) + rand(-3, 3) : clamp(p.z + rand(-34, 34), 30 - PLAY_Z, PLAY_Z - 30); B.t = G.time + 32; B.n = 3 + ((Math.random() * 3) | 0); B.c = 0; v.dep = false; this.vp = G.time + 60; G.nav.request(this, B.x, B.z, true); }
    if (B.k === 1) { const fin = this.path?.length && this.pi >= this.path.length - 1 && hyp(this.path[this.pi][0] - p.x, this.path[this.pi][1] - p.z) < 6; if (fin || G.time > B.t) { if (Math.abs(p.x) > 90 && G.time < B.t + 25) { B.t = G.time + 25; B.k = 0; return; } B.k = 2; } return; }
    v.thr = damp(v.thr, 0, 6, dt); v.ste = 0; v.dep = true; if (v.ammo <= 0 || B.n <= 0) { if (v.fireT < 3) { B.k = 0; v.dep = false; } return; } if (v.hp < v.D.hp * 0.35 && B.hp !== v.hp) { B.hp = v.hp; B.n = 0; }
    if ((B.c -= dt) < 0) { B.c = rand(9, 15); const ok = (x, z) => { const d = hyp(x - p.x, z - p.z); return d > 38 && d < 148 && !G.soldiers.some(o => o.alive && o.team === s.team && hyp(o.pos.x - x, o.pos.z - z) < 12); }, L = G.soldiers.filter(o => o.alive && o.team !== s.team && !o.safe && (G.time - (o.shotT || -9) < 5 || o.vehicle || G.flags.some(q => q.n[1 - s.team] && hyp(q.x - o.pos.x, q.z - o.pos.z) < q.r)) && ok(o.pos.x, o.pos.z)); if (L.length) { const o = pick(L), e = [10, 7, 5][G.diff ?? 1]; B.a = [o.pos.x + rand(-e, e), o.pos.z + rand(-e, e)]; } else B.a = null; }
    if (B.a) { v.aimYaw = Math.atan2(-(B.a[0] - p.x), -(B.a[1] - p.z)); v.aimPitch = v.constructor.hausse(hyp(B.a[0] - p.x, B.a[1] - p.z)); if (v.pret) { v.obus(...B.a); B.n--; B.a = null; B.c = rand(8, 14); } }
  }

  /** Conduite d'un blindé : appui à distance, évite de s'enliser au contact. */
  drive(dt) {
    const s = this.s, v = s.vehicle, p = v.pos, T = this.tgt; if (v.board) return; const f = this.goal, dg = hyp(f.x - p.x, f.z - p.z); if (v.hp < v.D.hp * 0.16 && Math.random() < dt * 0.5) { v.exit(s); this.path = null; this.goalT = 0; return; } const lg = !!v.D.wheels, bat = v.D.cls === 'batterie'; if (bat) this.batterie(dt); if (!this.vp || G.time > this.vp) { this.vp = G.time + rand(14, 24); G.nav.request(this, lerp(p.x, f.x, dg > 26 ? 0.8 : 0.15), clamp(f.z, 58 - PLAY_Z, PLAY_Z - 58) * 0.75 + rand(-4, 4), true); }
    if (v.hp < (this.vh ?? v.hp) - 60 && v.hp < v.D.hp * 0.6 && Math.random() < 0.8 && v.curtain()) this.rev = rand(1.5, 2.6), this.revS = rand(-0.4, 0.4); this.vh = v.hp;
    let thr = 0, ste = 0; const P = this.path; if (P?.length && (bat ? this.bt.k === 1 : dg > 13)) { while (this.pi < P.length - 1 && hyp(P[this.pi][0] - p.x, P[this.pi][1] - p.z) < 4.5) this.pi++; const [x, z] = P[this.pi], d = hyp(x - p.x, z - p.z); if (d > 4) { const a = wrapPi(Math.atan2(-(x - p.x), -(z - p.z)) - v.yaw); ste = clamp(a * 2.2, -1, 1); thr = Math.abs(a) > 1.1 ? (lg ? 0.34 : 0.12) : (lg && !bat ? 0.95 : 0.72) - Math.abs(a) * (lg ? 0.55 : 0.4); } } if (T && this.vis && T.pos.distanceTo(p) < 65) thr *= v.D.cls === 'mg' ? 0.6 : bat ? 1 : 0.25; if (this.rev > 0) { this.rev -= dt; thr = -0.8; ste = this.revS; } else if (v.stuckT > 1.6) { this.rev = rand(1.2, 2.4); this.revS = pick([-0.8, 0.8]); v.stuckT = 0; this.vp = 0; } v.thr = damp(v.thr, thr, 4, dt); v.ste = damp(v.ste, ste, 6, dt);
    if (bat) return; if (T) { const tp = T.J ? T.J.chest : V(T.pos.x, T.pos.y + 1.3, T.pos.z), o = V(0, 0, 0).applyMatrix4(v.mesh.gn.matrixWorld), d = V().subVectors(tp, o), L = d.length(), vl = v.D.gun.vel; d.y += 4.9 * (L / vl) ** 2; this.err.multiplyScalar(Math.exp(-dt * 0.8)); d.addScaledVector(this.err, 0.2 + L * 0.016 * [1.8, 1.2, 0.8][G.diff ?? 1]); v.aimYaw = Math.atan2(-d.x, -d.z); v.aimPitch = Math.asin(clamp(d.y / d.length(), -1, 1)); this.react -= dt; if (this.vis && this.react < 0 && v.aligned) { if (T.D || L > 14) { if (v.D.cls === 'obus' || (this.pause -= dt) < 0) { if (v.fire()) { this.err.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).multiplyScalar(1.3); if (v.D.cls === 'mg') this.err.multiplyScalar(0.55); if (v.D.cls !== 'obus' && ++this.burst > (v.D.cls === 'mg' ? 13 : 5)) { this.burst = 0; this.pause = rand(0.7, 1.7); } } } } if (!T.D && Math.sin(G.time * 2.3) > -0.1) v.coax(); } } else { v.aimYaw = v.yaw + Math.sin(G.time * 0.35 + s.id) * 0.8; v.aimPitch = 0; }
  }
}
