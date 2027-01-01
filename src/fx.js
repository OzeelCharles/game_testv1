// Effets : particules, débris physiques, décalcomanies, éclairs de lumière.
import * as THREE from 'three';
import { A, surf } from './assets.js';
import { caster, shadowProxy, poudre } from './mesh.js';
import { FOG } from './render.js';
import { G, V, rand, clamp, lerp, settings, smooth, pick } from './core.js';

const MAXP = 3600, MAXD = 420, MAXDEC = 260, RESTES = { mur: 420, bois: 320, toit: 260 };
const DEBRIS = { dirt: [0.16, 0.125, 0.09], brick: [0.36, 0.17, 0.11], concrete: [0.42, 0.4, 0.37], wood: [0.3, 0.21, 0.13], metal: [0.12, 0.12, 0.12], bag: [0.42, 0.35, 0.24] };

const _v = V(), _b = V(), _d = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _t = new THREE.Color();
export class FX {
  constructor(R) {
    this.R = R; this.p = []; this.emit = []; this.smokes = [];
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.aP = at('aP', 4); this.aC = at('aC', 4); this.aM = at('aM', 4); this.aS = at('aS', 3); this.geo = g;
    const f = R.fogCol, s = R.fogSun, sd = R.sunDir;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tP: { value: A.tex.puff }, tD: { value: null }, res: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2(0.08, 1800) }, part: { value: 0 }, fd: { value: FOG.d }, fc: { value: f.clone() }, fs: { value: FOG.sun }, lu: { value: 1 } },
      vertexShader: `uniform float part; attribute vec4 aP,aC,aM; attribute vec3 aS; varying vec2 vU,vQ; varying vec4 vC; varying vec4 vM; varying vec3 vV; varying float vR;
        void main(){ if(part>.5&&(aM.y<3.5)!=(part<1.5)){ gl_Position=vec4(2.,2.,2.,1.); return; } // 1 : bouffées seules, 2 : traits et éclats seuls
          vec3 c=(viewMatrix*vec4(aP.xyz,1.)).xyz; vec3 s=(viewMatrix*vec4(aS,0.)).xyz; vec2 p=position.xy; float l=length(s); vQ=p;
          if(l>.0001){ vec3 ax=s/l; vec3 sd=normalize(cross(ax,normalize(c))); c+=s*.5*p.y+sd*p.x*aP.w; }
          else { float a=aM.x,ca=cos(a),sa=sin(a); c.xy+=mat2(ca,sa,-sa,ca)*p*aP.w; }
          float q=aM.y; vU=(p*.49+.5+vec2(mod(q,2.),floor(q*.5)))*.5; vR=aM.x; vC=aC; vM=aM; vV=c; gl_Position=projectionMatrix*vec4(c,1.); }`,
      fragmentShader: `precision highp float; uniform sampler2D tP; uniform highp sampler2D tD; uniform vec2 res,nf; uniform float fd,fs,lu; uniform vec3 fc; varying vec2 vU,vQ; varying vec4 vC; varying vec4 vM; varying vec3 vV; varying float vR;
        void main(){ float dz=texture2D(tD,gl_FragCoord.xy/res).r; float z=nf.x*nf.y/(nf.y-dz*(nf.y-nf.x)); float my=-vV.z; if(z<my) discard;
          vec3 col; float a; float soft=1.;
          if(vM.y>=4.){ float r=vM.y>=5.?dot(vQ,vQ):vQ.x*vQ.x; a=exp(-r*4.)*vC.a*(vM.y>=5.?1.-smoothstep(.7,1.,r):smoothstep(1.,.3,abs(vQ.y))); col=vC.rgb; }
          else { vec4 t=texture2D(tP,vU); a=t.r*vC.a; soft=clamp((z-my)/max(vM.w,.01),0.,1.)*smoothstep(.15,1.1,my); a*=soft;
            float li=t.g; vec3 lit=vC.rgb*(vec3(.40,.42,.47)+vec3(1.25,.86,.56)*li*li*1.35)*lu; col=mix(lit,vC.rgb*(.4+1.5*t.r*li),vM.z); }
          vec3 wd=(vec4(vV,0.)*viewMatrix).xyz; float L=length(wd); float f=1.-exp(-pow(L*fd,1.25)); float s=pow(max(dot(wd/L,vec3(${sd.x.toFixed(4)},${(sd.y * 0.4).toFixed(4)},${sd.z.toFixed(4)})),0.),7.);
          if(vM.z<.5) col=mix(col,mix(fc,vec3(${s.r},${s.g},${s.b}),s*fs),f);
          gl_FragColor=vec4(col*a,a*(1.-vM.z)); }`,
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; R.fxScene.add(m);
    R.onFx = (D, w, h, part) => { const u = this.mat.uniforms; u.tD.value = D; u.res.value.set(w, h); u.part.value = part; };
    // Débris
    const dg = new THREE.DodecahedronGeometry(0.62, 0), dp = dg.attributes.position; for (let i = 0; i < dp.count; i++) { const x = dp.getX(i), y = dp.getY(i), z = dp.getZ(i), n = 1 + 0.32 * Math.sin(x * 31 + y * 57 + z * 19); dp.setXYZ(i, x * n, y * (1.6 - n * 0.6), z * n); } dg.computeVertexNormals();
    this.dMesh = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), MAXD); this.dMesh.receiveShadow = true; this.dMesh.frustumCulled = false;
    this.d = []; for (let i = 0; i < MAXD; i++) { this.d.push({ on: false, p: V(), v: V(), q: new THREE.Quaternion(), w: V(), s: V(), t: 0 }); this.dMesh.setColorAt(i, new THREE.Color(1, 1, 1)); } this.di = 0; caster(this.dMesh); R.scene.add(this.dMesh);
    this.m4 = new THREE.Matrix4(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < MAXD; i++) this.dMesh.setMatrixAt(i, this.zero);
    // Décalcomanies
    this.dec = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: A.tex.decal, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: 1 }), MAXDEC);
    this.dec.frustumCulled = false; this.dec.receiveShadow = true; this.decRef = []; this.deci = 0; for (let i = 0; i < MAXDEC; i++) { this.dec.setMatrixAt(i, this.zero); this.dec.setColorAt(i, new THREE.Color(1, 1, 1)); } R.scene.add(this.dec);
    // Pans de mur, planches et morceaux de toit : ils tombent, se couchent et restent là. Le plus ancien ne disparaît que quand le lot est plein
    const sm = poudre(new THREE.MeshStandardMaterial({ map: A.tex.broken_brick_wall_diff, normalMap: A.tex.broken_brick_wall_nor, roughness: 1 })), cube = new THREE.BoxGeometry(1, 1, 1), mk = (geo, mat, n, plat) => { const M = new THREE.InstancedMesh(geo, mat, n); M.frustumCulled = false; M.receiveShadow = true; M.count = 0; const c = new THREE.Color(1, 1, 1), L = []; for (let i = 0; i < n; i++) { L.push({ on: false, p: V(), v: V(), q: new THREE.Quaternion(), qt: new THREE.Quaternion(), w: V(), s: V(), e: 0 }); M.setColorAt(i, c); M.setMatrixAt(i, this.zero); } caster(M); shadowProxy(M, cube); R.scene.add(M); return { M, L, i: 0, plat, act: [] }; };
    this.restes = { mur: mk(R.slabGeo || dg, sm, RESTES.mur, true), bois: mk(R.boisGeo || cube, poudre(surf('old_planks_02', { color: 0x9c8c7c })), RESTES.bois, false), toit: mk(R.toitGeo || cube, poudre(surf('clay_roof_tiles_02', { color: 0xc8b4a8 })), RESTES.toit, false) };
    this.lights = []; for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xff9a48, 0, 45, 1.6); R.scene.add(l); this.lights.push({ l, t: 0, d: 1, i: 0 }); }
  }

  /** Vide la scène de ses effets passagers (nouvelle partie) ; les émetteurs permanents du décor restent. */
  clear() { this.p.length = this.smokes.length = 0; this.emit = this.emit.filter(e => e.life === Infinity); for (let i = 0; i < MAXD; i++) { this.d[i].on = false; this.dMesh.setMatrixAt(i, this.zero); } this.dOn = 1; for (const k in this.restes) { const P = this.restes[k]; for (let i = 0; i < P.L.length; i++) { P.L[i].on = false; P.M.setMatrixAt(i, this.zero); } P.i = P.act.length = P.M.count = 0; P.M.visible = false; } for (let i = 0; i < MAXDEC; i++) { this.dec.setMatrixAt(i, this.zero); this.decRef[i] = null; } this.dec.instanceMatrix.needsUpdate = true; }

  /** Ajoute une particule. mode : 0-3 bouffée, 4 trait, 5 disque lumineux. */
  add(x, y, z, o) {
    if (this.p.length >= MAXP) { if (!o.prio) return; this.p.splice((Math.random() * this.p.length) | 0, 1); }
    this.p.push({ x, y, z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, s0: o.s0 ?? 0.3, s1: o.s1 ?? 1, r: o.r ?? 0.3, g: o.g ?? 0.3, b: o.b ?? 0.3, a: o.a ?? 1, t: 0, life: o.life ?? 1, rot: rand(6.28), rs: o.rs ?? rand(-0.4, 0.4), m: o.m ?? ((Math.random() * 4) | 0), e: o.e ?? 0, grav: o.grav ?? 0, drag: o.drag ?? 1, st: o.st || 0, fin: o.fin ?? 0.06, soft: o.soft ?? 0.7, ground: o.ground || false });
  }

  flash(p, i, d, range = 45, col = 0xff9a48) { const L = this.lights.reduce((a, b) => (a.i * a.t / a.d < b.i * b.t / b.d ? a : b)); L.l.position.copy(p); L.l.color.set(col); L.l.distance = range; L.i = i; L.d = L.t = d; }

  debris(kind, p, n, spd, size, up = 1) {
    const c = DEBRIS[kind] || DEBRIS.dirt;
    for (let i = 0; i < n; i++) { const d = this.d[this.di]; const k = rand(0.75, 1.2); const wood = kind === 'wood'; const s = size * rand(0.5, 1.3);
      d.on = true; d.p.set(p.x + rand(-0.4, 0.4), p.y + rand(0.1, 0.6), p.z + rand(-0.4, 0.4)); d.v.set(rand(-1, 1) * spd, rand(0.3, 1.15) * spd * up, rand(-1, 1) * spd); d.w.set(rand(-9, 9), rand(-9, 9), rand(-9, 9)); d.s.set(wood ? s * 3.2 : s, s * (wood ? 0.35 : 0.8), s * (wood ? 0.5 : 0.9)); d.t = rand(7, 13); d.trail = false;
      this.dMesh.setColorAt(this.di, new THREE.Color(c[0] * k, c[1] * k, c[2] * k)); this.di = (this.di + 1) % MAXD; }
    this.dMesh.instanceColor.needsUpdate = true;
  }
  /** Gros morceau de mur ou de toit en chute libre. */
  chunk(kind, p, sx, sy, sz, v) {
    const c = DEBRIS[kind] || DEBRIS.concrete, d = this.d[this.di]; d.on = true; d.p.copy(p); d.v.copy(v); d.w.set(rand(-2.5, 2.5), rand(-2, 2), rand(-2.5, 2.5)); d.q.identity(); d.s.set(sx, sy, sz); d.t = rand(5, 9); d.big = true;
    this.dMesh.setColorAt(this.di, new THREE.Color(c[0] * 1.2, c[1] * 1.2, c[2] * 1.2)); this.dMesh.instanceColor.needsUpdate = true; this.di = (this.di + 1) % MAXD;
  }

  /** Petit objet qui tombe sans poussière (chargeur vide). */
  bit(kind, p, sx, sy, sz, v) { const i = this.di; this.chunk(kind, p, sx, sy, sz, v); this.d[i].big = false; this.d[i].t = 12; }

  /** Morceau de bâtiment qui restera au sol. lot : mur, bois ou toit ; s : tailles ; t : teinte. */
  reste(lot, p, sx, sy, sz, q, v, t) {
    const P = this.restes[lot], i = P.i, d = P.L[i]; P.i = (i + 1) % P.L.length; if (!P.act.includes(i)) P.act.push(i); d.on = true; d.t = 0; d.p.copy(p); d.v.copy(v); d.w.set(rand(-2.2, 2.2), rand(-1, 1), rand(-2.2, 2.2)); d.q.copy(q); d.s.set(sx, sy, sz); d.e = P.plat ? sz : sy; d.pose = false;
    d.qt.setFromEuler(_e.set((P.plat ? (Math.random() < 0.5 ? 1 : -1) * 1.5708 : 0) + rand(-0.2, 0.2), 0, rand(-0.2, 0.2))).premultiply(_q.setFromAxisAngle(_v.set(0, 1, 0), rand(6.28))); P.M.setColorAt(i, t.isColor ? t : _t.setScalar(t)); P.M.instanceColor.needsUpdate = true; P.M.count = Math.max(P.M.count, i + 1);
  }
  slab(kind, p, sx, sy, sz, q, v) { this.reste('mur', p, sx, sy, sz, q, v, kind === 'concrete' ? _t.setRGB(1.25, 1.35, 1.4) : rand(0.8, 1.05)); }
  /** n planches brisées. */
  planches(p, n, l = 1.2) { for (let i = 0; i < n; i++) this.reste('bois', _b.set(p.x + rand(-0.4, 0.4), p.y + rand(-0.1, 0.3), p.z + rand(-0.4, 0.4)), l * rand(0.55, 1.15), rand(0.035, 0.06), rand(0.12, 0.24), _q2.setFromAxisAngle(_v.set(0, 1, 0), rand(6.28)), _d.set(rand(-1.6, 1.6), rand(0, 2.2), rand(-1.6, 1.6)), rand(0.55, 1)); }
  /** Le sol a bougé sous des débris au repos : ils retombent. */
  reveil(x, z, r) { for (const k in this.restes) { const P = this.restes[k]; for (let i = 0; i < P.M.count; i++) { const d = P.L[i]; if (d.on && d.pose && Math.abs(d.p.x - x) < r && Math.abs(d.p.z - z) < r) { d.pose = false; d.t = 0; d.v.set(0, 0, 0); if (!P.act.includes(i)) P.act.push(i); } } } }
  /** Sol ou plancher sous un débris. */
  sous(p) { let h = G.terrain.height(p.x, p.z); G.world.near(p.x, p.z, 0.05, b => { if (!b.lid && !b.socle || b.mat === 'metal') return; const t = b.y + b.hy; if (t > h && t < p.y + 0.35 && (b.socle || b.hy < 0.2)) { const dx = p.x - b.x, dz = p.z - b.z; if (Math.abs(dx * b.c - dz * b.s) < b.hx && Math.abs(dx * b.s + dz * b.c) < b.hz) h = t; } }); return h; }
  tombe(P, dt) {
    const M = P.M, A = P.act; M.visible = M.count > 0; if (!A.length) return; const at = M.instanceMatrix; let lo = 1e9, hi = -1;
    for (let k = A.length - 1; k >= 0; k--) {
      const i = A[k], d = P.L[i]; d.t += dt; d.v.y -= 14 * dt; d.p.addScaledVector(d.v, dt); if (d.h === undefined || d.t < dt * 1.5 || (i + this.fr) % 3 === 0 || d.p.y < d.h + 0.3) d.h = this.sous(d.p); const h = d.h + d.e * 0.4;
      if (d.p.y < h + 0.25 && d.v.y <= 0) d.q.slerp(d.qt, 1 - Math.exp(-dt * 11)); else { const l = d.w.length(); if (l > 0.01) d.q.premultiply(_q.setFromAxisAngle(_v.copy(d.w).divideScalar(l), l * dt)); }
      if (d.p.y < h) { d.p.y = h; if (d.v.y < -2.5) { if (d.s.x > 0.45) this.splashDust(d.p, 0.8, 2); d.v.y *= -0.16; } else d.v.y = 0; d.v.x *= 0.55; d.v.z *= 0.55; if (d.v.lengthSq() < 0.15 && d.q.angleTo(d.qt) < 0.04) { let n = 0; for (let j = 0; j < M.count; j++) { const o = P.L[j]; if (o.pose && Math.abs(o.p.x - d.p.x) < 0.5 && Math.abs(o.p.z - d.p.z) < 0.5 && Math.abs(o.p.y - d.p.y) < 0.7) n++; } d.p.y += Math.min(0.5, n * d.e * 0.55); d.pose = true; A.splice(k, 1); } }
      this.m4.compose(d.p, d.q, d.s).toArray(at.array, i * 16); if (i < lo) lo = i; if (i > hi) hi = i;
    }
    at.addUpdateRange(lo * 16, (hi - lo + 1) * 16); // un seul envoi groupé
    at.needsUpdate = true;
  }

  decal(p, n, size, ref, blood) {
    const i = this.deci, q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n), r = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), rand(6.28));
    this.m4.compose(p.clone().addScaledVector(n, 0.012), q.multiply(r), V(size, size, size)); this.dec.setMatrixAt(i, this.m4); this.dec.setColorAt(i, blood ? new THREE.Color(0.55, 0.03, 0.02) : new THREE.Color(1, 1, 1)); this.decRef[i] = ref || null; this.deci = (i + 1) % MAXDEC; this.dec.instanceMatrix.needsUpdate = this.dec.instanceColor.needsUpdate = true;
  }

  impact(p, n, mat, ref) {
    const cam = this.R.camera.position; if (cam.distanceToSquared(p) > 150 * 150) return;
    const near = cam.distanceToSquared(p) < 45 * 45;
    if (mat === 'dirt') {
      for (let i = 0; i < (near ? 5 : 2); i++) this.add(p.x, p.y, p.z, { vx: n.x * 2 + rand(-0.7, 0.7), vy: rand(1.2, 4.2), vz: n.z * 2 + rand(-0.7, 0.7), s0: 0.05, s1: rand(0.25, 0.6), r: 0.14, g: 0.11, b: 0.08, a: 0.85, life: rand(0.4, 0.8), grav: -7, drag: 1.5, soft: 0.2 });
      if (near) for (let i = 0; i < 5; i++) this.add(p.x, p.y, p.z, { vx: rand(-1.5, 1.5), vy: rand(2, 5), vz: rand(-1.5, 1.5), s0: 0.025, s1: 0.02, r: 0.06, g: 0.045, b: 0.03, a: 1, life: 0.7, grav: -10, soft: 0.02 });
      if (near) this.decal(p, n, rand(0.12, 0.2));
    } else if (mat === 'metal') {
      for (let i = 0; i < 9; i++) this.add(p.x, p.y, p.z, { vx: n.x * 5 + rand(-4, 4), vy: n.y * 5 + rand(-1, 5), vz: n.z * 5 + rand(-4, 4), s0: 0.012, s1: 0.006, r: 14, g: 7, b: 2, a: 1, life: rand(0.12, 0.4), grav: -9, m: 4, e: 1, st: 0.03 });
      this.add(p.x, p.y, p.z, { s0: 0.18, s1: 0.05, r: 9, g: 6, b: 3, life: 0.06, m: 5, e: 1 });
    } else {
      const c = mat === 'wood' ? [0.3, 0.24, 0.17] : mat === 'bag' ? [0.4, 0.34, 0.25] : [0.48, 0.45, 0.42];
      for (let i = 0; i < (near ? 5 : 2); i++) this.add(p.x + n.x * 0.05, p.y, p.z + n.z * 0.05, { vx: n.x * rand(0.8, 3) + rand(-0.5, 0.5), vy: n.y * 2 + rand(-0.1, 1), vz: n.z * rand(0.8, 3) + rand(-0.5, 0.5), s0: 0.06, s1: rand(0.35, 0.75), r: c[0], g: c[1], b: c[2], a: 0.6, life: rand(0.5, 1.2), drag: 3, soft: 0.25 });
      if (near) { this.debris(mat === 'wood' ? 'wood' : mat === 'bag' ? 'bag' : 'concrete', p, 1, 2.2, 0.05); this.decal(p, n, rand(0.1, 0.17), ref); }
    }
  }

  blood(p, d) {
    if (!settings.blood) return;
    for (let i = 0; i < 6; i++) this.add(p.x, p.y, p.z, { vx: d.x * rand(0.5, 3) + rand(-0.8, 0.8), vy: rand(-0.3, 1.4), vz: d.z * rand(0.5, 3) + rand(-0.8, 0.8), s0: 0.05, s1: rand(0.16, 0.34), r: 0.2, g: 0.012, b: 0.01, a: 0.75, life: rand(0.25, 0.5), grav: -4, drag: 2, soft: 0.15 });
  }

  /** Gerbe de sang d'une blessure d'explosion. */
  gerbe(p, n) {
    if (!settings.blood || this.R.camera.position.distanceToSquared(p) > 90 * 90) return;
    for (let i = 0; i < n; i++) this.add(p.x, p.y, p.z, { vx: rand(-2.4, 2.4), vy: rand(0.4, 4.2), vz: rand(-2.4, 2.4), s0: 0.05, s1: rand(0.1, 0.3), r: 0.16, g: 0.009, b: 0.008, a: 0.85, life: rand(0.35, 0.8), grav: -9, drag: 0.8, soft: 0.12 });
  }
  /** Tache de sang au sol sous p. */
  flaque(p, r) { if (settings.blood) this.decal(V(p.x, G.terrain.height(p.x, p.z), p.z), G.terrain.normal(p.x, p.z, V()), r, null, true); }

  muzzle(p, d, k = 1, sup) {
    if (this.R.camera.position.distanceToSquared(p) > 170 * 170) return;
    const s = k * rand(0.8, 1.25);
    this.add(p.x + d.x * 0.1, p.y + d.y * 0.1, p.z + d.z * 0.1, { s0: 0.2 * s, s1: 0.09, r: 12, g: 6.2, b: 2.3, life: 0.045, m: 5, e: 1, fin: 0 });
    this.add(p.x + d.x * 0.22 * s, p.y + d.y * 0.22 * s, p.z + d.z * 0.22 * s, { vx: d.x * 9, vy: d.y * 9, vz: d.z * 9, s0: 0.055 * s, s1: 0.03, r: 13, g: 7, b: 3, life: 0.04, m: 4, e: 1, st: 0.05 * s, fin: 0 });
    for (let i = 0; i < 2; i++) this.add(p.x + d.x * 0.2, p.y + d.y * 0.2, p.z + d.z * 0.2, { vx: d.x * rand(1, 4) + rand(-0.3, 0.3), vy: d.y * 3 + rand(0.1, 0.5), vz: d.z * rand(1, 4) + rand(-0.3, 0.3), s0: 0.05, s1: 0.5 * s, r: 0.5, g: 0.5, b: 0.5, a: 0.13, life: rand(0.5, 1.1), drag: 3 });
    if (!sup) this.flash(p, 26 * k, 0.05, 14 * Math.sqrt(k), 0xffa860);
  }

  /** Explosion : r = rayon visuel en mètres. */
  explosion(p, r, kind = 'dirt') {
    const cam = this.R.camera.position, far = cam.distanceToSquared(p) > 220 * 220, k = far ? 0.4 : 1, { x, y, z } = p;
    this.flash(V(x, y + r * 0.5, z), 320 * r, 0.32, 18 + r * 11);
    this.add(x, y + r * 0.3, z, { s0: r * 1.5, s1: r * 0.5, r: 15, g: 8, b: 3.4, life: 0.08, m: 5, e: 1, fin: 0, prio: true });
    const n = v => Math.ceil(v * k * clamp(r / 3, 0.5, 1.7));
    for (let i = 0; i < n(13); i++) this.add(x + rand(-0.3, 0.3) * r, y + rand(0, 0.5) * r, z + rand(-0.3, 0.3) * r, { vx: rand(-1, 1) * r * 1.8, vy: rand(0.3, 1.8) * r, vz: rand(-1, 1) * r * 1.8, s0: r * 0.25, s1: r * rand(0.6, 0.95), r: 3.6, g: 1.15, b: 0.24, life: rand(0.25, 0.62), e: 0.9, drag: 3.2, fin: 0, prio: true });
    if (kind !== 'air') for (let i = 0; i < n(24); i++) { const a = rand(6.28), s = rand(0.05, 0.5), u = rand(2.6, 6.4) * Math.sqrt(r); this.add(x, y, z, { vx: Math.cos(a) * s * u, vy: u * rand(0.6, 1.5), vz: Math.sin(a) * s * u, s0: r * 0.12, s1: r * rand(0.35, 0.75), r: 0.075, g: 0.058, b: 0.042, a: 0.97, life: rand(1, 2.3), grav: -7.2, drag: 0.5, fin: 0.02, prio: true }); }
    for (let i = 0; i < n(15); i++) this.add(x + rand(-0.4, 0.4) * r, y + rand(0.1, 0.9) * r, z + rand(-0.4, 0.4) * r, { vx: rand(-0.8, 0.8) * r + 0.6, vy: rand(0.5, 1.5) * r * 0.7, vz: rand(-0.8, 0.8) * r, s0: r * 0.45, s1: r * rand(1.2, 2.1), r: 0.12, g: 0.108, b: 0.1, a: 0.8, life: rand(2.6, 6.5), drag: 1.7, grav: 0.25, soft: 1.6 });
    for (let i = 0; i < n(18); i++) { const a = i / n(18) * 6.28 + rand(0.2); this.add(x + Math.cos(a) * r * 0.4, y + 0.25, z + Math.sin(a) * r * 0.4, { vx: Math.cos(a) * r * 4.2, vy: rand(0.1, 0.9), vz: Math.sin(a) * r * 4.2, s0: r * 0.2, s1: r * rand(0.7, 1.15), r: 0.27, g: 0.235, b: 0.19, a: 0.42, life: rand(1, 2.2), drag: 3.6, soft: 1.2 }); }
    for (let i = 0; i < n(26); i++) { const a = rand(6.28), u = rand(6, 26); this.add(x, y + 0.2, z, { vx: Math.cos(a) * u, vy: rand(3, 22), vz: Math.sin(a) * u, s0: 0.035, s1: 0.012, r: 15, g: 7, b: 2, life: rand(0.35, 1.2), grav: -11, drag: 0.9, m: 4, e: 1, st: 0.035 }); }
    this.debris(kind === 'metal' ? 'metal' : 'dirt', p, n(12), 4 + r * 1.9, 0.09 + r * 0.035, 1.5);
  }

  splashDust(p, r, n = 8, c = [0.42, 0.39, 0.35]) { for (let i = 0; i < n; i++) this.add(p.x + rand(-r, r) * 0.6, p.y + rand(0, r) * 0.5, p.z + rand(-r, r) * 0.6, { vx: rand(-1.4, 1.4), vy: rand(0.2, 1.6), vz: rand(-1.4, 1.4), s0: r * 0.4, s1: r * rand(1, 1.9), r: c[0], g: c[1], b: c[2], a: 0.62, life: rand(1.5, 3.8), drag: 1.8, soft: 1.2 }); }

  smokeGrenade(p) { const s = { p: p.clone(), t: 0, life: 20, r: 0.5 }; this.smokes.push(s); this.emit.push({ t: 0, life: 16.5, acc: 0, rate: 14, f: () => this.add(p.x + rand(-1.9, 1.9), p.y + 0.3, p.z + rand(-1.9, 1.9), { vx: rand(-1.3, 1.3), vy: rand(0.2, 0.9), vz: rand(-1.3, 1.3), s0: 0.8, s1: rand(3.3, 4.8), r: 0.62, g: 0.61, b: 0.6, a: 0.85, life: rand(4, 7), drag: 1.1, soft: 1.4, prio: true }) }); }
  /** Émetteur attaché à une source ; renvoie un objet à arrêter via .life = 0. */
  emitter(f, rate, life = Infinity) { const e = { t: 0, life, acc: Math.random(), rate, f }; this.emit.push(e); return e; }
  fire(p, k = 1) { this.add(p.x + rand(-0.5, 0.5) * k, p.y, p.z + rand(-0.5, 0.5) * k, { vy: rand(1, 2.4) * k, vx: 0.4, s0: 0.35 * k, s1: 0.12 * k, r: 5, g: 1.8, b: 0.4, life: rand(0.35, 0.8), e: 0.95, drag: 0.5 }); if (Math.random() < 0.55) this.add(p.x, p.y + 0.8 * k, p.z, { vx: rand(0.4, 1.2), vy: rand(1.4, 2.8) * k, vz: rand(-0.3, 0.3), s0: 0.4 * k, s1: rand(1.6, 3) * k, r: 0.05, g: 0.046, b: 0.044, a: 0.62, life: rand(3, 6.5), drag: 0.25, soft: 1.5 }); }

  /** La fumée bloque-t-elle la vue entre a et b ? */
  blocked(a, b) { for (const s of this.smokes) { const ax = b.x - a.x, ay = b.y - a.y, az = b.z - a.z, l = ax * ax + ay * ay + az * az; const t = clamp(((s.p.x - a.x) * ax + (s.p.y + 1 - a.y) * ay + (s.p.z - a.z) * az) / l, 0, 1); const dx = a.x + ax * t - s.p.x, dy = a.y + ay * t - s.p.y - 1, dz = a.z + az * t - s.p.z; if (dx * dx + dy * dy + dz * dz < s.r * s.r) return true; } return false; }

  /** Chute, rebond et disparition d'un lot de morceaux. Renvoie le nombre d'actifs. */
  fall(L, M, dt, was) {
    const T = G.terrain;
    let on = 0;
    for (let i = 0; i < L.length; i++) {
      const d = L[i]; if (!d.on) continue; on++; d.t -= dt; if (d.t < 0) { d.on = false; M.setMatrixAt(i, this.zero); continue; }
      const h = T.height(d.p.x, d.p.z) + d.s.y * 0.35;
      if (d.p.y > h + 0.02 || d.v.lengthSq() > 0.3) {
        d.v.y -= 14 * dt; d.p.addScaledVector(d.v, dt);
        if (d.p.y < h) { d.p.y = h; if (d.big) { d.big = false; this.splashDust(d.p, 1.1, 3); } d.v.y = Math.abs(d.v.y) * 0.24; d.v.x *= 0.5; d.v.z *= 0.5; d.w.multiplyScalar(0.45); if (d.v.lengthSq() < 0.5) { d.v.set(0, 0, 0); d.w.set(0, 0, 0); } }
        const l = d.w.length(); if (l > 0.01) d.q.premultiply(_q.setFromAxisAngle(_v.copy(d.w).divideScalar(l), l * dt));
      }
      const k = Math.min(1, d.t * 1.2); this.m4.compose(d.p, d.q, _v.copy(d.s).multiplyScalar(k)); M.setMatrixAt(i, this.m4);
    }
    if (on || was) M.instanceMatrix.needsUpdate = true; M.visible = on > 0; return on;
  }

  /** Ordre de dessin du plus loin au plus près : tri par tranches de 20 cm, en temps linéaire. */
  ordre(P, n) {
    if (!this.oI || this.oI.length < n) { this.oI = new Uint16Array(n + 1024); this.oK = new Uint16Array(n + 1024); this.oC = new Uint32Array(1025); }
    const I = this.oI, K = this.oK, C = this.oC; C.fill(0); for (let i = 0; i < n; i++) C[(K[i] = (1023 - Math.min(1023, Math.sqrt(P[i].d) * 5)) | 0) + 1]++; for (let i = 1; i < 1025; i++) C[i] += C[i - 1]; for (let i = 0; i < n; i++) I[C[K[i]]++] = i; return I;
  }
  update(dt) {
    const T = G.terrain, P = this.p;
    for (let i = this.emit.length - 1; i >= 0; i--) { const e = this.emit[i]; e.t += dt; if (e.t > e.life) { this.emit.splice(i, 1); continue; } e.acc += dt * e.rate; let n = 0; while (e.acc > 1 && n++ < 6) { e.acc--; e.f(); } e.acc %= 1; }
    for (let i = this.smokes.length - 1; i >= 0; i--) { const s = this.smokes[i]; s.t += dt; s.r = Math.min(5.2, 0.5 + s.t * 1.7); if (s.t > s.life) this.smokes.splice(i, 1); }
    const cam = this.R.camera.position; let w = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i]; p.t += dt; if (p.t >= p.life) continue; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k + p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.e < 0.5) p.x += dt * 0.35; p.rot += p.rs * dt; p.d = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2; P[w++] = p; }
    P.length = w; const O = this.ordre(P, w);
    const a = this.aP.array, c = this.aC.array, m = this.aM.array, s = this.aS.array;
    for (let i = 0; i < w; i++) {
      const p = P[O[i]], t = p.t / p.life, i4 = i * 4, i3 = i * 3, g = p.m >= 4 ? t : 1 - (1 - t) * (1 - t);
      a[i4] = p.x; a[i4 + 1] = p.y; a[i4 + 2] = p.z; a[i4 + 3] = lerp(p.s0, p.s1, g);
      c[i4] = p.r; c[i4 + 1] = p.g; c[i4 + 2] = p.b; c[i4 + 3] = p.a * (p.fin ? Math.min(1, t / p.fin) : 1) * (1 - smooth(0.45, 1, t));
      m[i4] = p.rot; m[i4 + 1] = p.m; m[i4 + 2] = p.e; m[i4 + 3] = p.soft; s[i3] = p.vx * p.st; s[i3 + 1] = p.vy * p.st; s[i3 + 2] = p.vz * p.st;
    }
    // Balles traçantes ajoutées à la suite
    for (const b of G.bullets || []) { if (!b.tracer || b.age < 0.012 || w >= MAXP) continue; const i4 = w * 4, i3 = w * 3, L = Math.min(b.tracer, b.age * 700); a[i4] = b.p.x - b.d.x * L / 2; a[i4 + 1] = b.p.y - b.d.y * L / 2; a[i4 + 2] = b.p.z - b.d.z * L / 2; a[i4 + 3] = 0.022 + Math.sqrt((b.p.x - cam.x) ** 2 + (b.p.z - cam.z) ** 2) * 0.0009; const r = b.team ? [11, 4.2, 1.2] : [10, 6.4, 2.2]; c[i4] = r[0]; c[i4 + 1] = r[1]; c[i4 + 2] = r[2]; c[i4 + 3] = 1; m[i4] = 0; m[i4 + 1] = 4; m[i4 + 2] = 1; m[i4 + 3] = 0; s[i3] = b.d.x * L; s[i3 + 1] = b.d.y * L; s[i3 + 2] = b.d.z * L; w++; }
    this.geo.instanceCount = w; for (const at of [this.aP, this.aC, this.aM, this.aS]) { at.clearUpdateRanges(); at.addUpdateRange(0, w * at.itemSize); at.needsUpdate = true; }

    this.dOn = this.fall(this.d, this.dMesh, dt, this.dOn); for (const k in this.restes) this.tombe(this.restes[k], dt);
    if ((this.fr = (this.fr | 0) + 1) % 10 === 0) for (let i = 0; i < MAXDEC; i++) if (this.decRef[i] && !this.decRef[i].alive) { this.dec.setMatrixAt(i, this.zero); this.decRef[i] = null; this.dec.instanceMatrix.needsUpdate = true; }
    for (const L of this.lights) { if (L.t > 0) { L.t -= dt; L.l.intensity = L.i * Math.max(0, L.t / L.d) ** 1.5; } else L.l.intensity = 0; }
  }
}
