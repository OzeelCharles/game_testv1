// Météo : brume, ciel, pluie, flaques, orage. Tout passe par des uniformes, aucun programme n'est recompilé en jeu.
import * as THREE from 'three';
import { G, V, WORLD, HALF, settings, rand, pick, lerp, damp } from './core.js';
import { FOG } from './render.js';

/** d densité de brume, sol eau au sol, voile part du ciel masquée, vue portée de vue des bots. */
export const WX = {
  clair: { nom: 'Éclaircie', d: 0.0036, fog: [0.235, 0.245, 0.28], sun: 5, env: 1.1, bg: 0.56, sol: -0.12, pluie: 0, voile: 0, vue: 1.1 },
  couvert: { nom: 'Couvert', d: FOG.d, fog: [0.2, 0.207, 0.23], sun: 4.1, env: 1, bg: 0.44, sol: 0, pluie: 0, voile: 0, vue: 1 },
  pluie: { nom: 'Pluie', d: 0.0105, fog: [0.145, 0.157, 0.175], sun: 1.5, env: 0.85, bg: 0.26, sol: 0.24, pluie: 0.7, voile: 0.86, vue: 0.8 },
  orage: { nom: 'Orage', d: 0.013, fog: [0.088, 0.096, 0.115], sun: 0.7, env: 0.62, bg: 0.15, sol: 0.3, pluie: 1, voile: 0.93, vue: 0.7, eclairs: true },
  brouillard: { nom: 'Brouillard', d: 0.03, fog: [0.25, 0.258, 0.268], sun: 1.1, env: 0.95, bg: 0.3, sol: 0.08, pluie: 0, voile: 1, vue: 0.45 },
};
const DROPS = 2600;

export class Weather {
  constructor(R) {
    this.R = R; this.rain = 0; this.fl = 0; this.bolt = 9; this.acc = 0; this.w = WX.couvert; const F = G.fx.mat.uniforms;
    // Voile devant le ciel : sans lui, l'horizon resterait net au-dessus d'une brume épaisse
    this.du = { k: { value: 0 }, c: { value: R.scene.fog.color } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ uniforms: this.du, side: THREE.BackSide, transparent: true, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position*500.,1.); gl_Position=vec4(p.xy,p.w*.99999,p.w); }', fragmentShader: 'uniform float k; uniform vec3 c; varying vec3 d; void main(){ gl_FragColor=vec4(c,k*mix(1.,.8,smoothstep(.0,.7,normalize(d).y))); }' }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -5; R.scene.add(this.dome);
    // Hauteur des toits, mètre par mètre : la pluie s'arrête dessus
    this.cov = new Float32Array(WORLD * WORLD); this.tex = new THREE.DataTexture(this.cov, WORLD, WORLD, THREE.RedFormat, THREE.FloatType); this.tex.internalFormat = 'R32F'; this.stale = []; this.cover(-HALF, -HALF, HALF, HALF); G.world.lidL = b => this.stale.push(b);
    const g = new THREE.InstancedBufferGeometry(), r = new Float32Array(DROPS * 3).map(() => Math.random()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('r', new THREE.InstancedBufferAttribute(r, 3)); g.instanceCount = DROPS;
    this.ru = { tD: F.tD, res: F.res, nf: F.nf, part: F.part, lu: F.lu, cov: { value: this.tex }, cam: { value: V() }, t: { value: 0 }, k: { value: 0 } };
    this.drops = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.ru, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
      vertexShader: `uniform float part,t,k; uniform vec3 cam; uniform highp sampler2D cov; attribute vec3 r; varying vec3 vV; varying vec2 vQ;
        void main(){ vec3 B=vec3(28.,17.,28.),w=vec3(2.4,-16.,.8); vec3 q=r*B+w*t*(.85+.3*fract(r.x*91.)); vec3 p=mod(q-cam+B*.5,B)+cam-B*.5; float c=texelFetch(cov,ivec2(clamp(floor(p.xz+${HALF}.),0.,${WORLD - 1}.)),0).r;
          if((part>.5&&part<1.5)||fract(r.z*57.)>k||p.y<c){ gl_Position=vec4(2.,2.,2.,1.); return; }
          vec3 v=(viewMatrix*vec4(p,1.)).xyz,a=normalize((viewMatrix*vec4(w,0.)).xyz),s=normalize(cross(a,normalize(v))); v+=a*position.y*.62+s*position.x*(.0022-v.z*.00055); vV=v; vQ=position.xy; gl_Position=projectionMatrix*vec4(v,1.); }`,
      fragmentShader: `precision highp float; uniform highp sampler2D tD; uniform vec2 res,nf; uniform float lu; varying vec3 vV; varying vec2 vQ;
        void main(){ float dz=texture2D(tD,gl_FragCoord.xy/res).r, z=nf.x*nf.y/(nf.y-dz*(nf.y-nf.x)); if(z<-vV.z) discard; float a=.42*(1.-vQ.x*vQ.x)*smoothstep(0.,.25,vQ.y)*smoothstep(1.,.6,vQ.y)*smoothstep(.3,1.4,-vV.z); gl_FragColor=vec4(vec3(.62,.66,.72)*lu*a,a); }` }));
    this.drops.frustumCulled = false; this.drops.renderOrder = 2; R.fxScene.add(this.drops);
  }

  cover(x0, z0, x1, z1) {
    const w = G.world, a = Math.max(0, Math.floor(x0 + HALF)), b = Math.min(WORLD - 1, Math.ceil(x1 + HALF)), c = Math.max(0, Math.floor(z0 + HALF)), d = Math.min(WORLD - 1, Math.ceil(z1 + HALF));
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const x = i - HALF + 0.5, z = j - HALF + 0.5; let h = -100; w.near(x, z, 0.1, q => { if (!q.lid) return; const dx = x - q.x, dz = z - q.z; if (Math.abs(dx * q.c - dz * q.s) < q.hx + 0.3 && Math.abs(dx * q.s + dz * q.c) < q.hz + 0.3) h = Math.max(h, q.y); }); this.cov[j * WORLD + i] = h; }
    this.tex.needsUpdate = true;
  }
  roofAt(x, z) { const i = Math.floor(x + HALF), j = Math.floor(z + HALF); return i < 0 || j < 0 || i >= WORLD || j >= WORLD ? -100 : this.cov[j * WORLD + i]; }

  /** Applique un temps ; 'aleatoire' en tire un au sort. */
  set(k = settings.weather) {
    const w = (this.w = WX[k] || WX[pick(Object.keys(WX))]), R = this.R, F = G.fx.mat.uniforms; G.sight = w.vue; R.scene.fog.density = w.d; R.scene.fog.color.setRGB(...w.fog); F.fd.value = w.d; F.fc.value.setRGB(...w.fog); F.fs.value = Math.min(1, FOG.d / w.d) * FOG.sun;
    this.lum = lerp(0.42, 1, Math.min(1, w.sun / 4.1)); R.sun.intensity = w.sun; R.sunK = lerp(0.3, 1, Math.min(1.1, w.sun / 4.1)); R.rayK = Math.max(0, 1 - w.voile * 1.1); this.du.k.value = w.voile; this.dome.visible = w.voile > 0; G.terrain.wetU.value = w.sol; this.bolt = rand(4, 12); this.fl = 0; this.light(0);
  }
  light(f) { const w = this.w, R = this.R; R.scene.environmentIntensity = w.env * (1 + f * 2.6); R.scene.backgroundIntensity = w.bg * (1 + f * 5); R.scene.fog.color.setRGB(...w.fog).multiplyScalar(1 + f * 2.2); G.fx.mat.uniforms.lu.value = this.lum * (1 + f * 1.3); }

  update(dt) {
    const w = this.w, c = this.R.camera.position; if (this.stale.length) { const b = this.stale.shift(), r = Math.max(b.hx, b.hz) + 1; this.cover(b.x - r, b.z - r, b.x + r, b.z + r); }
    this.rain = damp(this.rain, w.pluie, 1.5, dt); this.drops.visible = this.rain > 0.02; this.ru.k.value = this.rain; this.ru.t.value = G.time % 600; this.ru.cam.value.copy(c); this.dry = this.roofAt(c.x, c.z) > c.y;
    if (this.rain > 0.1) { this.acc += dt * 60 * this.rain; while (this.acc > 1) { this.acc--; const a = rand(6.28), r = 1.5 + 13 * Math.random(), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y = G.terrain.height(x, z); if (this.roofAt(x, z) < y) G.fx.add(x, y + 0.02, z, { s0: 0.015, s1: rand(0.05, 0.1), r: 0.34 * this.lum, g: 0.36 * this.lum, b: 0.4 * this.lum, a: 0.4, life: 0.16, m: 5, drag: 0, fin: 0 }); } }
    if (w.eclairs && (this.bolt -= dt) < 0) { this.bolt = rand(9, 26); this.fl = 1; const p = V(c.x + rand(-1, 1) * 70, 30, c.z + rand(-1, 1) * 70), v = rand(0.5, 1.1); G.combat.after(rand(0.5, 2.6), () => G.audio.at('boom', p, v, { range: 330, rate: rand(0.3, 0.45), wet: 1.4, delay: false })); }
    if (this.fl > 0) { this.fl = Math.max(0, this.fl - dt * 2.4); this.light(this.fl > 0.72 || this.fl < 0.55 && this.fl > 0.3 ? this.fl : this.fl * 0.25); }
  }
}
