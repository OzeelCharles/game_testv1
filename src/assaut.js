// Mode Assaut : un camp attaque secteur après secteur, l'autre prépare le terrain puis tient.
import { G, TEAM, BASE_X, settings, hyp, rand, clamp } from './core.js';

const REPLI = 28; // répit de la défense après la perte d'un secteur (s)

export const Assaut = {
  MAJ: 2, LENT: 0.3, // un secteur défendu ne tombe qu'à deux hommes d'avance, et moins vite qu'en Conquête
  /** Rythme de capture : lent pour l'attaque, normal pour la défense qui reprend pied. */
  vitesse(d) { return (d > 0 ? 0 : 1) === G.as.att ? this.LENT : 1; },
  /** Renforts de l'attaque, calés sur la durée et l'effectif. La défense n'en manque jamais : elle gagne en tenant. */
  reserve: () => (settings.reserve ? Math.round(4.7 * (settings.size / 10) ** 1.05 * (settings.duration || 20) * settings.reserve) : 999),

  /** Nouvelle partie. Les Russes attaquent depuis le bois, les Bleus tiennent trois lignes : tranchée avancée, deuxième ligne, ville. Renvoie l'état du mode, ou null en Conquête. */
  start() {
    G.as = null; for (const f of G.flags) { f.lock = false; G.placeFlag(f, f.home); } if (settings.mode !== 'assaut') return null;
    const [A, , C] = G.flags, front = G.flags.filter(f => Math.abs(f.x) < 20), S = [front, [C], [A]];
    G.placeFlag(G.flags[1], ['A', 'Première ligne', G.flags[1].x, G.flags[1].z]); G.placeFlag(C, ['B', 'Deuxième ligne', -39.5, -16]); G.placeFlag(A, ['C', "Place de l'église", A.x, A.z]);
    G.as = { att: 1, k: 0, S, prep: settings.prep, t0: settings.prep, debut: true, bip: 99 }; for (const f of G.flags) { f.owner = 0; f.cap = 1; f.lock = true; } for (const f of S[0]) f.lock = false; return G.as;
  },
  /** Pendant la mise en place, rien ne peut atteindre l'attaque ; elle ne peut pas tirer non plus sur la défense. */
  intouchable: team => !!G.as && G.as.debut && G.as.prep > 0 && team === G.as.att,
  /** L'assaut n'est pas lancé : l'attaque reste dans sa base, la défense construit. */
  get attente() { return !!G.as && G.as.prep > 0 && G.as.debut; },
  /** Secteurs en jeu. */
  actifs: () => (G.as ? G.as.S[Math.min(G.as.k, G.as.S.length - 1)] : G.flags),
  /** Vitesse de construction et de ravitaillement d'un camp : la défense travaille plus vite tant qu'elle se prépare. */
  ardeur: team => (G.as && G.as.prep > 0 && team !== G.as.att ? 2.2 : 1),

  update(dt) {
    const A = G.as; if (!A || A.win) return; const P = G.player?.s, play = G.state === 'play'; G.tickets[1 - A.att] = G.maxTickets;
    if (A.prep > 0) {
      const was = A.prep; A.prep -= dt; if (play && A.prep < 10.5 && Math.ceil(A.prep) < Math.ceil(was) && A.prep > 0) G.audio.ui('click', 0.5);
      if (A.debut) this.retenir(A.att);
      if (A.prep <= 0) { const n = A.S[A.k].map(f => f.id).join(', '); if (play) { G.hud.note(A.debut ? "L'assaut est lancé" : 'Le combat reprend', P.team === A.att ? `Prenez le secteur ${n}` : `Tenez le secteur ${n}`); G.audio.ui('alert', 0.7); } if (A.debut) this.barrage(A); A.debut = false; }
      return;
    }
    if (A.S[A.k].filter(f => f.owner === A.att).length < Math.ceil(A.S[A.k].length * 0.6)) return; // grande carte : deux des trois points du centre suffisent
    for (const f of A.S[A.k]) { f.lock = true; f.owner = A.att; f.cap = A.att ? -1 : 1; } A.k++;
    if (A.k >= A.S.length) { A.win = true; G.winner = A.att; return; }
    for (const f of A.S[A.k]) f.lock = false; A.prep = A.t0 = REPLI; G.tickets[A.att] = Math.min(G.maxTickets, G.tickets[A.att] + G.maxTickets * 0.3);
    if (play) { const n = A.S[A.k].map(f => f.id).join(', '); G.hud.note(P.team === A.att ? 'Secteur enlevé !' : 'Secteur perdu', P.team === A.att ? `Des renforts arrivent. Prochain objectif : ${n}` : `Repliez-vous et fortifiez ${n}`); }
    for (const s of G.soldiers) if (s.bot) { s.bot.goalT = 0; if (['fort', 'dig'].includes(s.bot.job?.k)) s.bot.job = null; }
  },
  /** Garde l'attaque derrière la sortie de sa base. */
  retenir(att) { const k = att ? 1 : -1, X = BASE_X + 2; for (const s of G.soldiers) if (s.alive && s.team === att && !s.vehicle) { if (s.pos.x * k < X) { s.pos.x = X * k; s.vel.x = 0; } s.pos.z = clamp(s.pos.z, -30, 30); } for (const v of G.vehicles) if (v.alive && v.team === att && v.pos.x * k < X + 3) { v.pos.x = (X + 3) * k; v.speed = 0; } },
  /** Préparation d'artillerie au moment de l'assaut. */
  barrage(A) { const n = G.size > 16 ? 16 : 8; for (let i = 0; i < n; i++) { const f = A.S[0][i % A.S[0].length]; const a = rand(6.28), r = rand(9, 30); G.combat.shell(f.x + Math.cos(a) * r, f.z + Math.sin(a) * r, 0.5 + i * rand(0.5, 0.9)); } },
  /** Textes du bandeau. */
  etat(me) { const A = G.as; if (!A) return ''; const n = A.S[Math.min(A.k, 2)].map(f => f.id).join(' '), t = Math.max(0, Math.ceil(A.prep)), c = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; if (A.prep > 0) return A.debut ? (me === A.att ? `Assaut dans ${c}` : `Préparez la défense de ${n} · ${c}`) : `Regroupement ${c} · prochain : ${n}`; return `${me === A.att ? 'Attaquez' : 'Défendez'} ${n} ${A.S[Math.min(A.k, 2)].length > 1 ? ' (2 points sur 3)' : ''} · secteur ${Math.min(A.k + 1, 3)} sur 3`; },
};
