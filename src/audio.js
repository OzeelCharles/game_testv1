// Audio entièrement synthétisé : tirs, explosions, moteurs, ambiance de front.
import { G, V, rand, clamp, lerp, settings } from './core.js';

export class AudioSys {
  constructor() { this.ctx = null; this.buf = {}; this.live = 0; this.last = {}; }
  async start() {
    if (this.ctx) { this.ctx.resume?.(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    let c; try { c = this.ctx = new AC({ latencyHint: 'interactive' }); } catch { return; }
    this.master = c.createGain(); this.master.gain.value = settings.volume; const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 7; comp.attack.value = 0.002; comp.release.value = 0.22;
    this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.bus = c.createGain(); this.bus.connect(this.muffle).connect(comp).connect(this.master).connect(c.destination);
    const rv = c.createConvolver(); rv.buffer = this.impulse(2.6); this.wet = c.createGain(); this.wet.gain.value = 0.33; this.wet.connect(rv).connect(this.bus);
    this.prepare(); this.ambience(); c.resume?.();
  }
  /** Synthétise tous les sons, dès le chargement : le faire au premier clic figeait l'image. */
  prepare() { if (this.buf.build || !window.AudioBuffer) return; this.make(); }
  impulse(s) { const c = this.ctx, n = c.sampleRate * s, b = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.5 - 0.42 * t); d[i] = lp * Math.pow(1 - t, 3.2) * (i < 900 ? i / 900 : 1); } } return b; }
  /** Synthèse d'un tampon : f(t,i) -> échantillon. */
  synth(name, dur, f, gain = 0.9) { const sr = 48000, n = (dur * sr) | 0, b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: sr }), d = b.getChannelData(0); let m = 0; for (let i = 0; i < n; i++) { d[i] = f(i / sr, sr); m = Math.max(m, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] *= gain / (m || 1) * Math.min(1, (n - i) / 400); this.buf[name] = b; }
  make() {
    const N = () => Math.random() * 2 - 1, E = Math.exp;
    const shot = (name, crack, body, low, len, tail) => { let a = 0, b = 0, c = 0; this.synth(name, len, (t) => { const n = N(); a += (n - a) * 0.62; b += (n - b) * 0.16; c += (n - c) * 0.03; const x = (n - a) * crack * E(-t * 130) + a * 1.1 * E(-t * 48) + b * body * E(-t * 21) + Math.sin(6.283 * (low * t + 22 * (1 - E(-t * 30)) / 6)) * 1.0 * E(-t * 24) + c * tail * E(-t * 5.5) * 3; return Math.tanh(x * 2.6); }); };
    shot('rifle', 1.4, 1.5, 78, 0.75, 0.32); shot('rifle2', 1.7, 1.25, 96, 0.65, 0.26); shot('heavy', 1.2, 2.1, 58, 0.95, 0.5); shot('sniper', 1.5, 2.3, 50, 1.4, 0.75); shot('smg', 1.2, 0.95, 125, 0.4, 0.14); shot('pistol', 1.4, 1.05, 140, 0.42, 0.16); shot('shotgun', 0.9, 2.5, 52, 1.0, 0.5); shot('autocannon', 1.0, 2.6, 42, 1.1, 0.8);
    let l1 = 0, l2 = 0, l3 = 0; this.synth('boom', 3.4, t => { const n = N(); l1 += (n - l1) * 0.3; l2 += (n - l2) * 0.05; l3 += (n - l3) * 0.012; return Math.tanh((l1 * 1.3 * E(-t * 12) + l2 * 4.4 * E(-t * 3.3) + l3 * 9 * E(-t * 1.5) + Math.sin(6.283 * (34 * t + 9 * (1 - E(-t * 9)))) * 1.3 * E(-t * 4.2)) * 2.1) * (0.85 + 0.15 * Math.sin(t * 43)); }, 1);
    l1 = l2 = 0; this.synth('cannon', 2.6, t => { const n = N(); l1 += (n - l1) * 0.4; l2 += (n - l2) * 0.03; return Math.tanh((n * E(-t * 80) + l1 * 2 * E(-t * 15) + l2 * 8 * E(-t * 2.6) + Math.sin(6.283 * (46 * t + 11 * (1 - E(-t * 14)))) * 1.7 * E(-t * 6)) * 2.4); }, 1);
    l1 = l2 = 0; this.synth('far', 3.2, t => { const n = N(); l1 += (n - l1) * 0.02; l2 += (l1 - l2) * 0.09; return l2 * E(-t * 1.7) * Math.min(1, t * 16) * (1 + 0.5 * Math.sin(t * 21)); }, 0.8);
    l1 = 0; this.synth('crack', 0.09, t => { const n = N(); l1 += (n - l1) * 0.35; return (n - l1) * E(-t * 95); }, 0.8);
    this.synth('whiz', 0.32, t => { const q = 1 - Math.abs(t / 0.16 - 1); return (Math.sin(6.283 * (2300 * t - 2700 * t * t)) * 0.25 + N() * 0.4) * q * q; }, 0.5);
    this.synth('rico', 0.5, t => Math.sin(6.283 * (3100 * t - 1700 * t * t) + Math.sin(t * 190) * 1.3) * E(-t * 8) * Math.min(1, t * 90), 0.4);
    l1 = 0; this.synth('dirt', 0.18, t => { const n = N(); l1 += (n - l1) * 0.16; return l1 * E(-t * 32); }, 0.7);
    this.synth('metal', 0.4, t => (Math.sin(t * 6.283 * 1870) + Math.sin(t * 6.283 * 2791) * 0.7 + Math.sin(t * 6.283 * 4210) * 0.4 + N() * E(-t * 70)) * E(-t * 15), 0.6);
    l1 = 0; this.synth('wood', 0.7, t => { const n = N(); l1 += (n - l1) * 0.22; return l1 * (E(-t * 17) + (Math.random() < 0.004 ? 2.5 : 0) * E(-t * 5)) + Math.sin(t * 6.283 * 170) * 0.25 * E(-t * 25); }, 0.8);
    for (let k = 0; k < 4; k++) { l1 = l2 = 0; const f = 0.1 + k * 0.02; this.synth('step' + k, 0.26, t => { const n = N(); l1 += (n - l1) * f; l2 += (l1 - l2) * 0.3; return (l2 * E(-t * 24) + l1 * 0.8 * E(-Math.pow((t - 0.1) * 26, 2))) * 1.4; }, 0.6); }
    l1 = 0; this.synth('thud', 0.45, t => { const n = N(); l1 += (n - l1) * 0.05; return l1 * 3 * E(-t * 12) + Math.sin(6.283 * 62 * t) * E(-t * 15); }, 0.9);
    this.synth('click', 0.055, t => N() * E(-t * 150) + Math.sin(t * 6.283 * 2500) * 0.35 * E(-t * 100), 0.5);
    this.synth('clack', 0.13, t => N() * (E(-t * 95) + 0.8 * E(-Math.abs(t - 0.05) * 150)) + Math.sin(t * 6.283 * 1250) * 0.4 * E(-t * 60), 0.6);
    this.synth('hit', 0.07, t => Math.sin(6.283 * 1750 * t) * E(-t * 62) + N() * 0.35 * E(-t * 130), 0.5); this.synth('kill', 0.24, t => (Math.sin(6.283 * 940 * t) + Math.sin(6.283 * 1410 * t) * 0.6) * E(-t * 21), 0.55);
    l1 = 0; this.synth('flesh', 0.16, t => { const n = N(); l1 += (n - l1) * 0.12; return l1 * E(-t * 34) + Math.sin(6.283 * 110 * t) * 0.4 * E(-t * 32); }, 0.8);
    this.synth('whistle', 2.1, t => { const f = 1650 - 520 * t; return (Math.sin(6.283 * (1650 * t - 260 * t * t)) * 0.35 + N() * 0.16) * Math.min(1, t * 0.8) * Math.min(1, (2.1 - t) * 14) * (f > 0 ? 1 : 0); }, 0.55);
    l1 = 0; this.synth('rocket', 1.5, t => { const n = N(); l1 += (n - l1) * 0.25; return Math.tanh(l1 * 3 * (E(-t * 4) + 1.4 * E(-t * 32))); }, 0.9);
    this.synth('verre', 0.55, t => (Math.sin(t * 6.283 * 3310) * 0.5 + Math.sin(t * 6.283 * 4730) * 0.4 + Math.sin(t * 6.283 * 6120) * 0.3) * E(-t * 16) * (Math.random() < 0.5 ? 1 : 0.5) + N() * (E(-t * 60) + 0.5 * E(-Math.abs(t - 0.09) * 70) + 0.3 * E(-Math.abs(t - 0.19) * 60)), 0.6);
    l1 = l2 = 0; this.synth('incendie', 1.6, t => { const n = N(); l1 += (n - l1) * 0.05; l2 += (l1 - l2) * 0.2; return l2 * 3.2 * Math.min(1, t * 12) * E(-t * 2.2) * (0.75 + 0.25 * Math.sin(t * 37)) + (Math.random() < 0.002 ? N() * E(-t * 1.5) : 0); }, 0.8);
    l1 = 0; this.synth('noise', 4, () => { l1 += (N() - l1) * 0.09; return l1; }, 0.8); this.synth('flag', 0.9, t => { const f = t < 0.18 ? 520 : t < 0.36 ? 655 : 780; return Math.sin(6.283 * f * t) * (0.6 + 0.4 * Math.sin(6.283 * f * 2 * t)) * E(-(t % 0.18) * 7) * E(-t * 1.6); }, 0.35); this.synth('alert', 0.5, t => Math.sin(6.283 * (t % 0.25 < 0.12 ? 410 : 330) * t) * E(-t * 4), 0.35);
    l1 = l2 = 0; this.synth('souffle', 0.95, t => { const n = N(); l1 += (n - l1) * 0.34; l2 += (l1 - l2) * 0.12; const q = t < 0.38 ? Math.sin(t / 0.38 * 3.14) * 0.55 : t > 0.46 ? Math.sin((t - 0.46) / 0.49 * 3.14) : 0; return (l1 - l2) * q * q; }, 0.5); this.synth('coeur', 0.5, t => (Math.sin(6.283 * 52 * t) * E(-t * 17) + (t > 0.17 ? Math.sin(6.283 * 44 * (t - 0.17)) * E(-(t - 0.17) * 20) * 0.8 : 0)) * 1.2, 0.8);
    l1 = 0; this.synth('build', 0.22, t => { const n = N(); l1 += (n - l1) * 0.2; return l1 * E(-t * 24) * 1.5 + Math.sin(t * 6.283 * 210) * 0.4 * E(-t * 30); }, 0.7);
    // Voix étouffées : formants bruités, sans parole intelligible
    for (let k = 0; k < 3; k++) { let ph = 0, a = 0, b = 0, a2 = 0, b2 = 0; this.synth('shout' + k, 0.5 + k * 0.14, (t, sr) => { const f0 = (165 + k * 22) * (1 + 0.25 * Math.sin(t * 9 + k) - t * 0.35); ph += f0 / sr; const s = ((ph % 1) * 2 - 1) * 0.7 + N() * 0.22, w = 6.283 * (640 + 210 * Math.sin(t * 13 + k * 2)) / sr, w2 = 6.283 * 1500 / sr; a += w * (s - a * 0.22 - b); b += w * a; a2 += w2 * (s - a2 * 0.3 - b2); b2 += w2 * a2; return (a + a2 * 0.4) * Math.min(1, t * 26) * E(-t * 3.2) * (0.55 + 0.45 * Math.abs(Math.sin(t * 11 + k))); }, 0.55); }
  }
  ambience() {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.buf.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; const g = c.createGain(); g.gain.value = 0.1; s.connect(f).connect(g).connect(this.bus); s.start(); this.wind = g; this.windF = f; const p = c.createBufferSource(), ph = c.createBiquadFilter(), pl = c.createBiquadFilter(), pg = c.createGain(); p.buffer = this.buf.noise; p.loop = true; p.playbackRate.value = 1.9; ph.type = 'highpass'; ph.frequency.value = 700; pl.type = 'lowpass'; pl.frequency.value = 7000; pg.gain.value = 0; p.connect(ph).connect(pl).connect(pg).connect(this.bus); p.start(); this.rain = pg; this.rainF = pl;
    const dr = this.drone = c.createGain(); dr.gain.value = 0; for (const q of [41.2, 41.5, 61.8, 82.1]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; const lf = c.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 190; const gg = c.createGain(); gg.gain.value = 0.05; o.connect(lf).connect(gg).connect(dr); o.start(); } dr.connect(this.bus);
  }
  /** Joue un son positionné : distance, retard, panoramique et étouffement. */
  at(name, p, vol = 1, { rate = 1, range = 90, delay = true, wet = 0.5 } = {}) {
    const c = this.ctx, b = this.buf[name]; if (!c || !b || c.state !== 'running' || this.live > 70) return; const L = G.ears; if (!L) return;
    const dx = p.x - L.p.x, dy = p.y - L.p.y, dz = p.z - L.p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), g = vol / (1 + Math.pow(d / (range * 0.22), 1.5)); if (g < 0.006) return;
    const s = c.createBufferSource(), v = c.createGain(), lp = c.createBiquadFilter(), pn = c.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate * rand(0.95, 1.05); v.gain.value = g; lp.type = 'lowpass'; lp.frequency.value = clamp(19000 * Math.exp(-d / 62), 330, 19000); pn.pan.value = d > 0.6 ? clamp((dx * L.r.x + dz * L.r.z) / d, -1, 1) * 0.85 : 0;
    s.connect(lp).connect(v).connect(pn).connect(this.bus); const w = c.createGain(); w.gain.value = wet * (0.35 + Math.min(1, d / 60)); v.connect(w).connect(this.wet); this.live++; s.onended = () => { this.live--; s.disconnect(); lp.disconnect(); v.disconnect(); pn.disconnect(); w.disconnect(); }; s.start(c.currentTime + (delay ? Math.min(d / 340, 1.2) : 0));
  }
  ui(name, vol = 0.5, rate = 1) { const c = this.ctx, b = this.buf[name]; if (!c || !b || c.state !== 'running') return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(this.bus); s.start(); }
  gun(name, p, vol, own, rate = 1, range = 230) { if (own) { this.ui(name, vol * 0.62, rate * rand(0.97, 1.03)); this.at(name, p, vol * 0.25, { wet: 2.2, delay: false }); } else this.at(name, p, vol, { range, rate, wet: 0.7 }); }
  explosion(p, r) { const L = G.ears; const d = L ? Math.hypot(p.x - L.p.x, p.z - L.p.z) : 50; this.at('boom', p, clamp(0.55 + r * 0.16, 0.5, 1.6), { range: 330, rate: clamp(1.25 - r * 0.055, 0.6, 1.3), wet: 0.8 }); if (d < r * 2.6 && G.state === 'play') this.deafen(clamp(1.4 - d / (r * 2.6), 0.2, 1)); }
  collapse(p, n) { this.at('boom', p, 0.6, { range: 200, rate: 0.55 }); for (let i = 0; i < Math.min(5, n / 5); i++) setTimeout(() => this.at('thud', p, 0.9, { range: 150, rate: rand(0.6, 1) }), 150 + i * 170); }
  deafen(k) { const c = this.ctx; if (!c) return; const f = this.muffle.frequency, t = c.currentTime; f.cancelScheduledValues(t); f.setValueAtTime(lerp(4000, 380, k), t); f.exponentialRampToValueAtTime(20000, t + 1 + k * 2.6); const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 3650; g.gain.setValueAtTime(0.028 * k, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2 + k * 2.4); o.connect(g).connect(this.master); o.start(); o.stop(t + 4); }
  /** Boucle continue (moteur, drone). */
  loop(kind) {
    const c = this.ctx; if (!c) return null; const out = c.createGain(), pn = c.createStereoPanner(), lp = c.createBiquadFilter(); out.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 900; const os = [];
    const osc = (t, f, g) => { const o = c.createOscillator(), q = c.createGain(); o.type = t; o.frequency.value = f; q.gain.value = g; o.connect(q).connect(lp); o.start(); os.push([o, f]); };
    if (kind === 'drone') { osc('sawtooth', 212, 0.3); osc('sawtooth', 219, 0.3); osc('square', 427, 0.12); lp.frequency.value = 2600; } else { osc('sawtooth', 34, 0.55); osc('square', 51, 0.24); osc('sawtooth', 69, 0.2); const n = c.createBufferSource(), g = c.createGain(); n.buffer = this.buf.noise; n.loop = true; g.gain.value = 0.55; n.connect(g).connect(lp); n.start(); os.push([n, 0]); }
    lp.connect(out).connect(pn).connect(this.bus);
    return { set: (p, vol, rate) => { const L = G.ears; if (!L) return; const dx = p.x - L.p.x, dz = p.z - L.p.z, d = Math.hypot(dx, p.y - L.p.y, dz), t = c.currentTime; out.gain.setTargetAtTime(vol / (1 + Math.pow(d / 15, 1.6)), t, 0.08); pn.pan.setTargetAtTime(d > 1 ? clamp((dx * L.r.x + dz * L.r.z) / d, -1, 1) * 0.8 : 0, t, 0.05); for (const [o, f] of os) if (f) o.frequency.setTargetAtTime(f * rate, t, 0.09); }, stop: () => { out.gain.setTargetAtTime(0, c.currentTime, 0.1); setTimeout(() => { for (const [o] of os) { try { o.stop(); } catch { /* déjà arrêté */ } } out.disconnect(); pn.disconnect(); }, 600); } };
  }
  setVolume(v) { if (this.master) this.master.gain.value = v; }
  update(dt) {
    if (!this.ctx) return; this.drone.gain.setTargetAtTime(G.state === 'play' ? 0 : 0.5, this.ctx.currentTime, 0.8); this.wind.gain.setTargetAtTime(0.085 + 0.05 * Math.sin(G.time * 0.31) + 0.03 * Math.sin(G.time * 0.83), this.ctx.currentTime, 0.4);
    const X = G.wx; if (X) { this.rain.gain.setTargetAtTime(X.rain * (X.dry ? 0.16 : 0.34), this.ctx.currentTime, 0.3); this.rainF.frequency.setTargetAtTime(X.dry ? 1300 : 7000, this.ctx.currentTime, 0.2); }
    this.nextFar = (this.nextFar ?? 2) - dt; if (this.nextFar < 0) { this.nextFar = rand(1.2, 6); const a = rand(6.28); if (G.ears) this.at('far', V(G.ears.p.x + Math.cos(a) * 60, 5, G.ears.p.z + Math.sin(a) * 60), rand(0.6, 1.5), { delay: false, rate: rand(0.7, 1.15), range: 220 }); }
  }
}
