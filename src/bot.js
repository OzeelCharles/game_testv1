// IA : grille de navigation dynamique, A*, combat, reconstruction, pilotage.
import { G, V, WORLD, HALF, PLAY_X, PLAY_Z, clamp, lerp, rand, pick, wrapPi, angDamp, damp, hyp, sat } from './core.js';
import { W } from './weapons.js';
import { FORTS } from './world.js';

const N = WORLD;
export class Nav {
  constructor() {
    this.h = new Float32Array(N * N); this.c = new Float32Array(N * N); this.g = new Float32Array(N * N); this.f = new Float32Array(N * N); this.par = new Int32Array(N * N); this.st = new Uint32Array(N * N); this.cl = new Uint32Array(N * N); this.id = 0; this.heap = []; this.veh = new Float32Array(N * N); this.dirty = []; this.queue = [];
    this.update(-HALF, -HALF, HALF, HALF); G.world.navL.push((x, z, r) => this.dirty.push([x - r, z - r, x + r, z + r]));
  }
  update(x0, z0, x1, z1) {
    const T = G.terrain, w = G.world, a = clamp(Math.floor(x0 + HALF), 0, N - 1), b = clamp(Math.floor(x1 + HALF), 0, N - 1), c = clamp(Math.floor(z0 + HALF), 0, N - 1), d = clamp(Math.floor(z1 + HALF), 0, N - 1);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
      const x = i - HALF + 0.5, z = j - HALF + 0.5, o = j * N + i, h = (this.h[o] = T.height(x, z)); let k = w.trenchMask[o] ? 0.62 : 1.1, v = 1; if (Math.abs(x) > PLAY_X - 1 || Math.abs(z) > PLAY_Z - 1) { this.c[o] = 0; this.veh[o] = 0; continue; }
      w.near(x, z, 0.75, q => { const dx = x - q.x, dz = z - q.z, lx = Math.abs(dx * q.c - dz * q.s) - q.hx, lz = Math.abs(dx * q.s + dz * q.c) - q.hz, top = q.y + q.hy - h, bot = q.y - q.hy - h; if (lx < 1.9 && lz < 1.9 && top > 0.5 && bot < 2) { if (!q.crush || q.hp === Infinity) v = 0; else if (q.mat === 'brick') v = Math.min(v, 0.2); } if (lx > 0.34 || lz > 0.34 || top < 0.5 || bot > 1.6) return; if (q.wire) k = Math.max(k, 9); else if (!q.solid) return; else if (top < 1.45 && q.hz < 0.7) k = Math.max(k, 7); else k = 0; });
      if (v) { const s = Math.max(Math.abs(T.height(x + 1.5, z) - T.height(x - 1.5, z)), Math.abs(T.height(x, z + 1.5) - T.height(x, z - 1.5))); if (s > 1.35) v = 0.3; if (Math.abs(z - Math.sin(x * 0.028) * 5) < 2.6) v = Math.min(1, v * 2.2); else v *= 0.55; } this.c[o] = k; this.veh[o] = v;
    }
  }
  cell(x, z) { return clamp(Math.floor(z + HALF), 0, N - 1) * N + clamp(Math.floor(x + HALF), 0, N - 1); }
  /** Cellule praticable la plus proche. */
  free(x, z, r = 5) { const o = this.cell(x, z); if (this.c[o] > 0) return o; for (let q = 1; q <= r; q++) for (let j = -q; j <= q; j++) for (let i = -q; i <= q; i++) if (Math.max(Math.abs(i), Math.abs(j)) === q) { const k = this.cell(x + i, z + j); if (this.c[k] > 0) return k; } return -1; }
  push(o) { const H = this.heap, f = this.f; let i = H.length; H.push(o); while (i > 0) { const p = (i - 1) >> 1; if (f[H[p]] <= f[o]) break; H[i] = H[p]; i = p; } H[i] = o; }
  pop() { const H = this.heap, f = this.f, t = H[0], o = H.pop(); if (H.length) { let i = 0; const n = H.length; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && f[H[k + 1]] < f[H[k]]) k++; if (f[H[k]] >= f[o]) break; H[i] = H[k]; i = k; } H[i] = o; } return t; }
  /** Recherche complète, d'un seul tenant. */
  path(...a) { let r; for (const it = this.search(...a); !(r = it.next()).done;); return r.value; }
  /** A* découpé : rend la main toutes les 3 000 cellules pour ne pas allonger une image. */
  *search(ax, az, bx, bz, veh, jitter = 0) {
    const s = veh ? this.cell(ax, az) : this.free(ax, az), e = veh ? this.cell(bx, bz) : this.free(bx, bz); if (s < 0 || e < 0) return null; const id = ++this.id, ex = e % N, ez = (e / N) | 0, C = veh ? this.veh : this.c, st = veh ? 3 : 1, Hk = veh ? 1 : 0.62; this.heap.length = 0; this.g[s] = 0; this.f[s] = 0; this.st[s] = id; this.par[s] = -1; this.push(s); let it = 0;
    while (this.heap.length && it++ < 42000) {
      if (it % 3000 === 0) yield;
      const o = this.pop(); if (this.cl[o] === id) continue; this.cl[o] = id; const x = o % N, z = (o / N) | 0; if (Math.abs(x - ex) < st && Math.abs(z - ez) < st) { const P = []; for (let q = o; q >= 0; q = this.par[q]) P.push([(q % N) - HALF + 0.5, ((q / N) | 0) - HALF + 0.5]); return P.reverse(); }
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const nx = x + i * st, nz = z + j * st; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue; const q = nz * N + nx; if (this.cl[q] === id) continue; const c = C[q]; if (c <= 0) continue; const L = (i && j ? 1.414 : 1) * st; let g;
        if (veh) { g = L * (1 / c); } else { if (i && j && (C[z * N + nx] <= 0 || C[nz * N + x] <= 0)) continue; const dh = this.h[q] - this.h[o]; if (dh > 2.45) continue; g = L * c * (1 + jitter * (((q * 2654435761) >>> 0) % 97) / 97); if (dh > 0.62) g += 5; else if (dh < -0.8) g += 1.6; }
        g += this.g[o]; if (this.st[q] !== id || g < this.g[q]) { this.st[q] = id; this.g[q] = g; this.par[q] = o; this.f[q] = g + hyp(nx - ex, nz - ez) * Hk; this.push(q); } } }
    return null;
  }
  /** Reprise à zéro après la remise à neuf de la carte. */
  reset() { this.dirty.length = this.queue.length = 0; this.job = null; this.update(-HALF, -HALF, HALF, HALF); }
  request(b, x, z, veh) { if (b.wait) return; b.wait = { b, x, z, veh }; this.queue.push(b.wait); }
  tick() {
    if (this.dirty.length) { const L = this.dirty.splice(0, 12); for (const r of L) this.update(...r); }
    if (!this.job) { const q = this.queue.shift(); if (!q) return; const { b, x, z, veh } = q; if (b.wait !== q) return; if (!b.s.alive) { b.wait = false; return; } const p = b.s.vehicle ? b.s.vehicle.pos : b.s.pos; this.job = { b, q, it: this.search(p.x, p.z, x, z, veh, b.jit) }; }
    const r = this.job.it.next(); if (!r.done) return; const { b, q } = this.job; this.job = null; if (b.wait !== q) return; b.wait = false; // demande annulée entre-temps : résultat ignoré
    if (!b.s.alive) return; b.path = r.value; b.pi = 0; b.pathT = G.time; if (!b.path) b.goalT = 0;
  }
}

export class Bot {
  constructor(s) { this.s = s; s.bot = this; this.jit = rand(0.4, 1.5); this.skill = rand(0.75, 1.15); this.supp = 0; this.reset(); }
  reset() { this.path = null; this.pi = 0; this.wait = false; this.tgt = null; this.see = 0; this.react = 0; this.goal = null; this.goalT = 0; this.stuck = 0; this.last = V(); this.burst = 0; this.pause = 0; this.think = rand(0.3); this.err = V(); this.strafe = 0; this.strafeT = 0; this.nadeT = rand(6, 18); this.known = null; this.job = null; this.hold = 0; this.pathT = -9; this.gun = null; this.rev = 0; this.duck = 0; this.seenAt = -99; }
  onHurt(by) { this.supp = Math.min(1, this.supp + 0.25); if (!this.tgt || Math.random() < 0.4) { if (by.alive && by.team !== this.s.team) { this.known = by; this.knownP = by.pos.clone(); this.turnT = 0.8; } } if (Math.random() < 0.5) this.duck = rand(0.6, 1.8); }

  /** Choix d'objectif : drapeau à prendre ou à défendre, véhicule libre, reconstruction. */
  choose() {
    const s = this.s, me = s.pos, fl = G.flags; let best = null, bs = -1e9; for (const f of fl) { const own = f.owner === s.team, d = hyp(f.x - me.x, f.z - me.z); let mates = 0; for (const o of G.soldiers) if (o !== s && o.team === s.team && o.alive && o.bot?.goal === f) mates++; let v = -d * 0.35 - mates * 15 + rand(14); if (own) v += f.contest ? 34 : -22; else v += 26 + (f.owner < 0 ? 8 : 0); if (v > bs) { bs = v; best = f; } } this.goal = best; const a = rand(6.28), r = rand(1, 8.5); this.gx = best.x + Math.cos(a) * r; this.gz = best.z + Math.sin(a) * r; this.goalT = G.time + rand(22, 40); this.path = null; this.hold = 0; this.job = null;
    if (s.vehicle) return; for (const v of G.vehicles) if (v.alive && !v.driver && v.team === s.team && !v.claim?.s?.alive && v.pos.distanceTo(me) < 26 && Math.random() < 0.8 && !(G.player?.s?.alive && G.player.s.team === s.team && G.player.s.pos.distanceTo(v.pos) < 14)) { this.job = { k: 'veh', v }; v.claim = this; this.gx = v.pos.x; this.gz = v.pos.z; return; }
    const sup = s.cls === 'soutien' || s.cls === 'genie'; if (Math.random() < (sup ? 0.75 : 0.25)) { let bd = 30, g = null; for (const q of G.world.ghosts) { if (q.busy && q.busy.s.alive || q.x * (s.team ? -1 : 1) > 6) continue; const d = hyp(q.x - me.x, q.z - me.z); if (d < bd) { bd = d; g = q; } } if (g) { this.job = { k: 'build', g }; g.busy = this; this.gx = g.x; this.gz = g.z; } }
  }

  scan() {
    const s = this.s, D = s.aimDir(), me = s.vehicle ? s.eye : s.eye; let best = null, bs = 1e9; const rng = s.vehicle ? 120 : s.W?.scope ? 130 : 85;
    for (const o of G.soldiers) { if (o.team === s.team || !o.alive || o.vehicle) continue; const dx = o.pos.x - me.x, dz = o.pos.z - me.z, d = hyp(dx, dz); if (d > rng) continue; const dot = (dx * D.x + dz * D.z) / (d || 1), aware = d < 7 || o === this.known || (G.time - (o.shotT || -9) < 0.7 && d < 70); if (dot < 0.25 && !aware) continue; if (o.stance === 2 && d > 45 && G.time - (o.shotT || -9) > 1.5) continue; const sc = d * (aware ? 0.65 : 1) * (o === this.tgt ? 0.6 : 1) * (o.hp < 50 ? 0.85 : 1); if (sc < bs && (G.world.los(me, o.J.chest) || G.world.los(me, V(o.eye.x, o.eye.y + 0.02, o.eye.z)))) { bs = sc; best = o; } }
    const at = s.vehicle || s.slots.some(q => q.id === 'rpg' && q.ammo + q.res > 0); if (at) for (const v of G.vehicles) if (v.alive && v.driver && v.team !== s.team) { const d = v.pos.distanceTo(me); if (d < 120 && d * 0.45 < bs && G.world.los(me, V(v.pos.x, v.pos.y + 1.7, v.pos.z))) { bs = d * 0.45; best = v; } }
    if (best) { if (best !== this.tgt) { this.tgt = best; this.react = rand(0.28, 0.75) / this.skill * [1.6, 1, 0.65][G.diff ?? 1] * (this.known === best ? 0.6 : 1); this.err.set(rand(-1, 1), rand(-0.5, 0.7), rand(-1, 1)).multiplyScalar(1.6); this.burst = 0; } this.seenAt = G.time; this.vis = true; this.knownP = best.pos.clone(); } else { this.vis = false; if (this.tgt && (G.time - this.seenAt > 3.5 || !this.tgt.alive)) this.tgt = null; }
  }

  update(dt) {
    const s = this.s; if (!s.alive) return; this.supp = Math.max(0, this.supp - dt * 0.38); this.duck -= dt; this.think -= dt; if (this.think < 0) { this.think = rand(0.16, 0.3); this.scan(); } if (this.tgt && !this.tgt.alive) { this.tgt = null; this.vis = false; } if (!this.goal || G.time > this.goalT || (this.job?.k === 'veh' && (!this.job.v.alive || this.job.v.driver))) this.choose(); if (s.vehicle) { this.drive(dt); return; }
    const me = s.pos, dg = hyp(this.gx - me.x, this.gz - me.z), T = this.tgt; let wx = 0, wz = 0, face = null, st = 0; s.building = false;
    if (this.job?.k === 'veh' && dg < 5.5) { if (this.job.v.enter(s)) { this.job = null; this.path = null; this.goalT = 0; return; } this.job = null; this.goalT = 0; }
    if (this.job?.k === 'build' && dg < 2.4) { const g = this.job.g; if (g.alive || (T && this.vis)) { this.job = null; g.busy = null; this.goalT = 0; } else { s.building = true; s.wish.set(0, 0, 0); s.sprint = false; s.stance = 1; s.yaw = angDamp(s.yaw, Math.atan2(-(g.x - me.x), -(g.z - me.z)), 8, dt); this.bt = (this.bt || 0) + dt; if (this.bt > 0.45) { this.bt = 0; G.audio.at('build', me, 0.6, { range: 30 }); } if (G.world.rebuild(g, dt * (s.cls === 'soutien' ? 0.8 : 0.45), s.team)) { this.job = null; this.goalT = 0; s.score += 15; } return; } }
    // Déplacement
    if (dg < 1.8 && !this.job) { if (this.hold <= 0) { this.hold = rand(2.5, 7); this.lookA = rand(-0.7, 0.7); } this.hold -= dt; if (this.hold <= 0) { const f = this.goal, a = rand(6.28), r = rand(2, 9); this.gx = f.x + Math.cos(a) * r; this.gz = f.z + Math.sin(a) * r; this.path = null; } st = 1; }
    else { if (!this.path && !this.wait || G.time - this.pathT > 11) G.nav.request(this, this.gx, this.gz); const P = this.path; if (P?.length) { while (this.pi < P.length - 1 && hyp(P[this.pi][0] - me.x, P[this.pi][1] - me.z) < 0.85) this.pi++; if (this.pi >= P.length - 1 && hyp(P[this.pi][0] - me.x, P[this.pi][1] - me.z) < 0.6) { if (dg > 3) this.goalT = 0; this.path = null; this.gx = me.x; this.gz = me.z; } else { const [px, pz] = P[this.pi], d = hyp(px - me.x, pz - me.z) || 1; wx = (px - me.x) / d; wz = (pz - me.z) / d; } } }
    if (wx || wz) for (const v of G.vehicles) { if (!v.alive || v === this.job?.v) continue; const dx = v.pos.x - me.x, dz = v.pos.z - me.z, d = hyp(dx, dz); if (d > 5.4 || dx * wx + dz * wz < 0) continue; const sd = wx * dz - wz * dx > 0 ? 1 : -1, k = sat((5.4 - d) / 1.6); wx += (sd * dz / d - dx / d * 0.35) * k * 1.6; wz += (-sd * dx / d - dz / d * 0.35) * k * 1.6; const l = hyp(wx, wz) || 1; wx /= l; wz /= l; while (this.path && this.pi < this.path.length - 1 && hyp(this.path[this.pi][0] - v.pos.x, this.path[this.pi][1] - v.pos.z) < 4.6) this.pi++; }
    const mv = hyp(me.x - this.last.x, me.z - this.last.z); if ((wx || wz) && !s.mantle) { this.stuck = mv < dt * 0.9 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2); if ((this.stuck > 0.22 || (s.blocked && this.stuck > 0.08)) && s.ground) { if (s.jump(wx, wz)) this.stuck *= 0.5; } if (this.stuck > 1.6) { this.stuck = 0; this.path = null; const a = rand(6.28); s.vel.set(Math.cos(a) * 3, 0, Math.sin(a) * 3); if ((this.stk = (this.stk || 0) + 1) > 3) { this.stk = 0; this.goalT = 0; } } } this.last.copy(me);
    // Combat
    let shoot = false; const open = !G.world.trenchMask[G.nav.cell(me.x, me.z)];
    if (T) {
      const veh = !!T.D && !T.J, tp = veh ? V(T.pos.x, T.pos.y + 1.5, T.pos.z) : T.J.chest.clone(), d = tp.distanceTo(s.eye); if (this.vis) this.lastSeen = tp.clone(); const ap = this.vis ? tp : this.lastSeen || tp; if (!veh && this.vis && !G.world.los(s.eye, tp)) ap.y = T.eye.y;
      if (veh) { const i = s.slots.findIndex(q => q.id === 'rpg'); if (i >= 0 && s.slots[i].ammo + s.slots[i].res > 0 && d < 95) s.setSlot(i); else { this.tgt = null; } } else if (s.w.id === 'rpg') s.setSlot(0); else if (s.cur === 0 && s.w.ammo === 0 && d < 18) s.setSlot(1); else if (s.cur === 1 && d > 22) s.setSlot(0);
      const w = s.W, lead = d / w.vel; if (!w.rocket || true) { ap.x += (T.vel?.x || 0) * lead; ap.z += (T.vel?.z || 0) * lead; ap.y += 4.9 * lead * lead * (w.rocket ? 0.35 : 1); } this.react -= dt; const kz = [2.0, 1.25, 0.8][G.diff ?? 1], floor = (0.13 + this.supp * 0.5 + hyp(T.vel?.x || 0, T.vel?.z || 0) * 0.055) * kz / this.skill; this.err.multiplyScalar(Math.exp(-dt * 1.5 * this.skill)); if (this.err.length() < floor) this.err.set(rand(-1, 1), rand(-0.7, 0.8), rand(-1, 1)).setLength(floor * rand(1, 2.1)); const e = Math.min(2.4, 0.25 + d / 32); ap.addScaledVector(this.err, e);
      face = V().subVectors(ap, s.eye); const move = d < 9 || w.cls === 'Pistolet-mitrailleur' || w.pellets ? 0.8 : 0.3; this.strafeT -= dt; if (this.strafeT < 0) { this.strafeT = rand(0.7, 2.2); this.strafe = pick([-1, 0, 1]); this.adv = Math.random() < move; this.cr = Math.random() < 0.45; }
      if (this.vis || G.time - this.seenAt < 1.2) { const fx = face.x / (d || 1), fz = face.z / (d || 1); if (!this.adv || d < 5) { const k = open ? 1 : 0.5; wx = -fz * this.strafe * k; wz = fx * this.strafe * k; const nh = G.nav.c[G.nav.cell(me.x + wx * 1.2, me.z + wz * 1.2)]; if (nh <= 0) { this.strafe *= -1; wx = wz = 0; } } if (this.cr && !this.adv) st = 1; if (open && d > 55 && this.supp > 0.5) st = 2; }
      const rel = s.w.ammo === 0 || s.reloadT > 0; if (rel) { if (!open) st = 1; if (s.w.ammo === 0) { if (s.w.res === 0) s.w.res = w.rocket ? 0 : w.mag; s.reload(); } }
      if (this.react < 0 && this.vis && !rel) { this.pause -= dt; if (this.pause < 0) { shoot = true; if (this.burst <= 0) this.burst = w.auto ? rand(3, d < 20 ? 14 : w.mag > 40 ? 12 : 6) | 0 : 1; } }
      this.nadeT -= dt; if (this.nadeT < 0 && s.nades > 0 && d > 9 && d < 30 && !veh && (!this.vis || Math.random() < 0.35)) { this.nadeT = rand(12, 26); s.nades--; s.throwT = 0.5; const v = V(tp.x - s.eye.x, 0, tp.z - s.eye.z), L = v.length(), vy = 6.2, tm = (vy + Math.sqrt(vy * vy + 2 * 9.81 * Math.max(0.2, s.eye.y - tp.y + 1))) / 9.81; v.multiplyScalar(1 / tm).setY(vy); void L; G.combat.throwNade(s, s.eye.clone(), v, 'frag'); }
    } else { if (s.w.id === 'rpg') s.setSlot(0); if (s.cur === 1 && s.reloadT <= 0) s.setSlot(0); if (s.w.ammo < s.W.mag * 0.5) { if (s.w.res < 5) s.w.res = s.W.mag * 2; s.reload(); }
      if (this.known && (this.turnT -= dt) > 0 && this.knownP) face = V().subVectors(this.knownP, s.pos).setY(0); else { this.known = null; if (wx || wz) face = V(wx, clamp((this.slope || 0), -0.2, 0.2), wz); else { const ex = s.team ? -1 : 1, a = this.lookA || 0; face = V(ex * Math.cos(a), 0, Math.sin(a) + 0.5 * Math.sin(G.time * 0.7 + s.id)); } } }
    if (this.duck > 0 && this.supp > 0.3) { st = Math.max(st, 1); if (!T) { wx *= 0.4; wz *= 0.4; } }
    for (const n of G.combat.nades) if (n.type !== 'smoke' && n.b > 0 && n.p.distanceToSquared(me) < 30) { const dx = me.x - n.p.x, dz = me.z - n.p.z, q = hyp(dx, dz) || 1; wx = dx / q; wz = dz / q; st = 0; s.sprint = true; break; }
    const L = hyp(wx, wz); if (L > 1) { wx /= L; wz /= L; } s.wish.set(wx, 0, wz); s.stance = st; s.sprint = !T && !st && L > 0.5 && this.supp < 0.7 && this.hold <= 0; s.aiming = !!T && this.vis;
    if (face) { const l = face.length() || 1, y = Math.atan2(-face.x, -face.z), p = Math.asin(clamp(face.y / l, -1, 1)), k = T ? 9 * this.skill : 5.5; s.yaw = angDamp(s.yaw, y, k, dt); s.pitch = damp(s.pitch, p, k, dt); if (shoot && Math.abs(wrapPi(y - s.yaw)) < 0.09) { const w = s.W; if (s.tryFire(s.eye.clone(), s.aimDir(), w.spread[0] + (w.pellets ? 0 : 0.28 + this.supp * 0.6 + (L > 0.3 ? 0.35 : 0)))) { s.pitch += w.rec[0] * 0.004; if (--this.burst <= 0) this.pause = w.auto ? rand(0.22, 0.75) : 60 / w.rpm + rand(0.1, 0.6); } } }
  }

  /** Conduite d'un blindé : appui à distance, évite de s'enliser au contact. */
  drive(dt) {
    const s = this.s, v = s.vehicle, p = v.pos, T = this.tgt; const f = this.goal, dg = hyp(f.x - p.x, f.z - p.z); if (v.hp < v.D.hp * 0.16 && Math.random() < dt * 0.5) { v.exit(s); this.path = null; this.goalT = 0; return; } if (!this.vp || G.time > this.vp) { this.vp = G.time + rand(14, 24); G.nav.request(this, lerp(p.x, f.x, dg > 26 ? 0.8 : 0.15), clamp(f.z, -34, 34) * 0.75 + rand(-4, 4), true); }
    let thr = 0, ste = 0; const P = this.path; if (P?.length && dg > 13) { while (this.pi < P.length - 1 && hyp(P[this.pi][0] - p.x, P[this.pi][1] - p.z) < 4.5) this.pi++; const [x, z] = P[this.pi], d = hyp(x - p.x, z - p.z); if (d > 4) { const a = wrapPi(Math.atan2(-(x - p.x), -(z - p.z)) - v.yaw); ste = clamp(a * 2.2, -1, 1); thr = Math.abs(a) > 1.1 ? 0.12 : 0.72 - Math.abs(a) * 0.4; } } if (T && this.vis && T.pos.distanceTo(p) < 65) thr *= 0.25; if (this.rev > 0) { this.rev -= dt; thr = -0.8; ste = this.revS; } else if (v.stuckT > 1.6) { this.rev = rand(1.2, 2.4); this.revS = pick([-0.8, 0.8]); v.stuckT = 0; this.vp = 0; } v.thr = damp(v.thr, thr, 4, dt); v.ste = damp(v.ste, ste, 6, dt);
    if (T) { const tp = T.J ? T.J.chest : V(T.pos.x, T.pos.y + 1.3, T.pos.z), o = V(0, 0, 0).applyMatrix4(v.mesh.gn.matrixWorld), d = V().subVectors(tp, o), L = d.length(), vl = v.D.gun.vel; d.y += 4.9 * (L / vl) ** 2; this.err.multiplyScalar(Math.exp(-dt * 0.8)); d.addScaledVector(this.err, 0.2 + L * 0.016 * [1.8, 1.2, 0.8][G.diff ?? 1]); v.aimYaw = Math.atan2(-d.x, -d.z); v.aimPitch = Math.asin(clamp(d.y / d.length(), -1, 1)); this.react -= dt; if (this.vis && this.react < 0 && v.aligned) { if (T.D || L > 14) { if (v.type === 'tank' || (this.pause -= dt) < 0) { if (v.fire()) { this.err.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).multiplyScalar(1.3); if (v.type !== 'tank' && ++this.burst > 5) { this.burst = 0; this.pause = rand(0.7, 1.7); } } } } if (!T.D && Math.sin(G.time * 2.3) > -0.1) v.coax(); } } else { v.aimYaw = v.yaw + Math.sin(G.time * 0.35 + s.id) * 0.8; v.aimPitch = 0; }
  }
}
