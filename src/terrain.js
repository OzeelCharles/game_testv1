// Terrain déformable : champ de hauteur 0,5 m, creusable en temps réel.
import * as THREE from 'three';
import { A } from './assets.js';
import { caster } from './mesh.js';
import { G, BIG, inBase, PLAY_X, PLAY_Z, BASE_X, BASE_Z, WORLD, HALF, clamp, lerp, sat, smooth, fbm, vnoise, hyp } from './core.js';

const N = WORLD * 2, S = N + 1, CELL = WORLD / N, CH = 64, NC = N / CH;

/** Buttes et creux [x, z, rayon, hauteur], répétés par symétrie centrale : même terrain pour chaque camp. */
const HILLS = [[-30, 47, 13, 4.6], [-29, -73, 14, 4.8], [-86, 66, 16, 6], [-90, -66, 17, 6.5], [-58, 29, 11, 3], [-57, -27, 11, 2.6], [-28, 2, 11, -2], [-8, 60, 12, -2], [0, 0, 24, 1.3], [-58, 90, 15, 4.5], ...(BIG ? [[-31, 90, 14, 5], [-30, -128, 15, 5.5], [-60, 122, 15, 3.5], [-90, 122, 16, 6], [-92, -112, 17, 6], [-4, 88, 12, -2], [-38, 150, 15, 5]] : [])].flatMap(([x, z, r, h]) => [[x, z, r, h], [-x, -z, r, h]]);
/** Talus de terre qui ferme chaque base : une sortie pour la route, deux pour l'infanterie. */
function berm(x, z) {
  const X = Math.abs(x), Z = x < 0 ? -z : z; if (X < BASE_X - 7 || Math.abs(Z) > BASE_Z + 7) return 0; const d = X < BASE_X ? hyp(X - BASE_X, Math.max(0, Math.abs(Z) - BASE_Z)) : Math.min(X - BASE_X, Math.abs(Math.abs(Z) - BASE_Z)), out = Math.abs(Z) > BASE_Z && X < BASE_X ? hyp(BASE_X - X, Math.abs(Z) - BASE_Z) : d;
  let k = 1 - smooth(0.9, 5.4, out); if (X < BASE_X + 7) { const rz = Math.sin(X * 0.028) * 5; k *= smooth(4.2, 6.4, Math.abs(Z - rz)) * smooth(1.8, 3.6, Math.abs(Math.abs(Z) - 20)); } return k * (1.25 + vnoise(x * 0.35, z * 0.35) * 0.25);
}

/** Ondulation naturelle, symétrique par rapport au centre. */
const onde = (x, z) => { const n = (x, z) => fbm(x * 0.011 + 5, z * 0.011 - 3, 3) * 4.4 + fbm(x * 0.05, z * 0.05 + 30, 3) * 0.78; return n(x, z) + n(-x, -z); }; let plat;

export class Terrain {
  constructor(scene) {
    this.h = new Float32Array(S * S); this.dur = new Uint8Array(S * S); this.mix = new Uint8Array(S * S * 4); // brûlé, humide, herbe, gravats
    this.orig = null; this.chunks = []; this.scene = scene; this.dirty = new Set(); this.listeners = [];
  }
  idx(i, j) { return j * S + i; }
  /** Relief de base, grandes ondulations. */
  static base(x, z) {
    let h = onde(x, z); for (const [a, b, r, k] of HILLS) { const q = ((x - a) ** 2 + (z - b) ** 2) / (r * r); if (q < 7) h += k * Math.exp(-q); }
    const k = smooth(BASE_X - 5, BASE_X + 3, Math.abs(x)) * (1 - smooth(BASE_Z - 1, BASE_Z + 8, Math.abs(z))); if (k > 0) h = lerp(h, (plat ??= onde(104, 0)) + fbm(x * 0.2, z * 0.2, 2) * 0.12, k); // cour de base nivelée
    return h + berm(x, z) + 3.6 * smooth(-2, 9, Math.max(Math.abs(x) - PLAY_X, Math.abs(z) - PLAY_Z));
  }

  /** Applique f(x,z,h)->h sur une région rectangulaire. */
  each(x0, z0, x1, z1, f) {
    const i0 = clamp(Math.floor((x0 + HALF) / CELL), 0, N), i1 = clamp(Math.ceil((x1 + HALF) / CELL), 0, N);
    const j0 = clamp(Math.floor((z0 + HALF) / CELL), 0, N), j1 = clamp(Math.ceil((z1 + HALF) / CELL), 0, N);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(i * CELL - HALF, j * CELL - HALF, j * S + i);
    return [i0, j0, i1, j1];
  }
  height(x, z) {
    const u = clamp((x + HALF) / CELL, 0, N - 0.001), v = clamp((z + HALF) / CELL, 0, N - 0.001);
    const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * S + i, H = this.h;
    const h00 = H[o], h10 = H[o + 1], h01 = H[o + S], h11 = H[o + S + 1];
    return a + b <= 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b);
  }
  normal(x, z, out, e = CELL) {
    return out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize();
  }
  mixAt(x, z, k) { const i = clamp(Math.round((x + HALF) / CELL), 0, N), j = clamp(Math.round((z + HALF) / CELL), 0, N); return this.mix[(j * S + i) * 4 + k] / 255; }

  /** Rayon contre le relief ; renvoie la distance ou -1. */
  raycast(o, d, max) {
    let t = 0, prev = o.y - this.height(o.x, o.z), pt = 0;
    if (prev < 0) return 0;
    while (t < max) {
      t = Math.min(max, t + clamp(prev * 0.45, 0.25, 4));
      const x = o.x + d.x * t, z = o.z + d.z * t, g = o.y + d.y * t - this.height(x, z);
      if (g < 0) { let a = pt, b = t; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (o.y + d.y * m - this.height(o.x + d.x * m, o.z + d.z * m) < 0) b = m; else a = m; } return b; }
      prev = g; pt = t;
    }
    return -1;
  }

  /**
   * Cale les sommets du maillage sur les parois (sd : distance signée au bord, négative dans la tranchée) : murs nets, sans dents de scie.
   * Seul l'affichage est déplacé, de moins d'une demi-case ; les calculs de hauteur gardent la grille régulière.
   */
  snap(sd) {
    const F = (this.off = new Float32Array(S * S * 2)), at = (u, v) => { const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * S + i; return (sd[o] * (1 - a) + sd[o + 1] * a) * (1 - b) + (sd[o + S] * (1 - a) + sd[o + S + 1] * a) * b; };
    for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
      const o = j * S + i, d = sd[o]; if (d < -0.8 || d > 0.8) continue; let bord = false; for (const q of [1, -1, S, -S, S + 1, S - 1, 1 - S, -1 - S]) if (sd[o + q] < 0 !== d < 0) { bord = true; break; } if (!bord) continue;
      const but = d < 0 ? -0.05 : 0.1, L = Math.min(0.62, Math.abs(but - d)) / CELL; let m = 1e9, bx = 0, bz = 0; for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, x = Math.cos(a) * L, z = Math.sin(a) * L, e = Math.abs(at(i + x, j + z) - but); if (e < m) { m = e; bx = x; bz = z; } } F[o * 2] = bx * CELL; F[o * 2 + 1] = bz * CELL;
    }
  }
  /** Plus bas niveau atteignable : ni puits ni tranchée plus profonde qu'un homme debout. */
  bed(px, pz, o, dp) { const l = this.orig[o]; return Math.min(l - 0.12, Math.max(l - dp, Terrain.base(px, pz) - dp - 0.2)); }
  /** Reste-t-il de quoi creuser ici ? */
  at(x, z) { return clamp(Math.round((z + HALF) / CELL), 0, N) * S + clamp(Math.round((x + HALF) / CELL), 0, N); }
  soft(x, z) { const o = this.at(x, z); return this.h[o] > this.bed(x, z, o, 1.9) + 0.06; }

  /** Rectangle de sol bâti, que rien ne creuse ni ne remblaie (socle de maison). */
  durcit(cx, cz, c, n, hx, hz) { const R = hx + hz; this.each(cx - R, cz - R, cx + R, cz + R, (x, z, o) => { const dx = x - cx, dz = z - cz; if (Math.abs(dx * c - dz * n) < hx && Math.abs(dx * n + dz * c) < hz) this.dur[o] = 1; }); }
  /** Cratère : creuse un bol, projette un bourrelet, brûle le sol. */
  crater(x, z, r, depth, { scorch = 1, live = true } = {}) {
    if (live && (inBase(0, x, z, 4) || inBase(1, x, z, 4))) return; // sol des bases : compacté, il ne se creuse pas
    const R = r * 1.9, mix = this.mix, H = this.h, lim = this.orig;
    const reg = this.each(x - R, z - R, x + R, z + R, (px, pz, o) => {
      if (live && this.dur[o]) return; const d = hyp(px - x, pz - z) / r, n = 1 + vnoise(px * 1.7, pz * 1.7) * 0.22, q = d * n; let dh = 0;
      if (q < 1) dh = -depth * (1 - q * q); else if (q < 1.9) dh = depth * 0.24 * Math.sin((q - 1) / 0.9 * Math.PI) * (1.9 - q);
      let nh = H[o] + dh; if (lim) { nh = Math.min(nh, lim[o] + 2.5); if (dh < 0 && nh < lim[o] - 0.1) nh = Math.min(H[o], Math.max(nh, this.bed(px, pz, o, 2.7))); }
      H[o] = nh; const m = o * 4;
      if (q < 1.9) {
        const k = sat(1.9 - q); mix[m] = Math.max(mix[m], 255 * scorch * sat(k * (0.75 + vnoise(px * 3, pz * 3) * 0.4)));
        mix[m + 2] *= 1 - sat(k * 1.5); mix[m + 1] = Math.max(mix[m + 1] * 0.6, q < 0.45 ? 150 : 0);
      }
    });
    if (live) this.touch(reg, x, z, R);
  }
  /** Coup de pelle : dh < 0 creuse, dh > 0 remblaie. */
  dig(x, z, r, dh) {
    const lim = this.orig;
    const reg = this.each(x - r, z - r, x + r, z + r, (px, pz, o) => {
      const q = hyp(px - x, pz - z) / r; if (q >= 1 || this.dur[o]) return;
      let nh = Math.min(this.h[o] + dh * Math.min(1, (1 - q) * 2.2), lim[o] + 1.9); if (dh < 0 && nh < lim[o] - 0.1) nh = Math.min(this.h[o], Math.max(nh, this.bed(px, pz, o, 1.9))); this.h[o] = nh; this.mix[o * 4 + 2] = 0;
    });
    this.touch(reg, x, z, r + 0.5);
  }
  /** Ajoute des gravats sous un bâtiment qui s'effondre. */
  rubble(x, z, r, dh) {
    const lim = this.orig;
    const reg = this.each(x - r, z - r, x + r, z + r, (px, pz, o) => {
      const q = hyp(px - x, pz - z) / r; if (q >= 1 || this.dur[o]) return; const k = 1 - q * q;
      this.h[o] = Math.min(this.h[o] + dh * k * (0.6 + 0.8 * Math.abs(vnoise(px * 2.3, pz * 2.3))), lim[o] + 1.3); this.mix[o * 4 + 3] = Math.min(255, this.mix[o * 4 + 3] + 210 * k); this.mix[o * 4 + 2] = 0;
    });
    this.touch(reg, x, z, r);
  }
  touch([i0, j0, i1, j1], x, z, r) {
    for (let cj = Math.max(0, Math.floor((j0 - 1) / CH)); cj <= Math.min(NC - 1, Math.floor((j1 + 1) / CH)); cj++)
      for (let ci = Math.max(0, Math.floor((i0 - 1) / CH)); ci <= Math.min(NC - 1, Math.floor((i1 + 1) / CH)); ci++) {
        const c = this.chunks[cj * NC + ci]; if (!c) continue; this.dirty.add(c);
        c.r[0] = Math.min(c.r[0], i0 - 1); c.r[1] = Math.min(c.r[1], j0 - 1); c.r[2] = Math.max(c.r[2], i1 + 1); c.r[3] = Math.max(c.r[3], j1 + 1);
      }
    for (const f of this.listeners) f(x, z, r);
  }
  /** Rend au relief et au sol leur état d'origine. */
  restore() { this.h.set(this.orig); this.mix.set(this.mix0); for (const c of this.chunks) { c.r = [c.ci * CH, c.cj * CH, (c.ci + 1) * CH, (c.cj + 1) * CH]; this.dirty.add(c); } this.flush(); }
  flush() { for (const c of this.dirty) this.fill(c); this.dirty.clear(); }

  fill(c) {
    const { pos, nor, mx, ci, cj, r, mesh } = c, H = this.h, W = CH + 1;
    const i0 = Math.max(0, r[0] - ci * CH), i1 = Math.min(CH, r[2] - ci * CH), j0 = Math.max(0, r[1] - cj * CH), j1 = Math.min(CH, r[3] - cj * CH);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const gi = ci * CH + i, gj = cj * CH + j, o = gj * S + gi, v = j * W + i;
      pos[v * 3 + 1] = H[o];
      const nx = H[o - (gi > 0 ? 1 : 0)] - H[o + (gi < N ? 1 : 0)], nz = H[o - (gj > 0 ? S : 0)] - H[o + (gj < N ? S : 0)], l = 1 / Math.sqrt(nx * nx + 4 * CELL * CELL + nz * nz);
      nor[v * 3] = nx * l; nor[v * 3 + 1] = 2 * CELL * l; nor[v * 3 + 2] = nz * l;
      for (let k = 0; k < 4; k++) mx[v * 4 + k] = this.mix[o * 4 + k];
    }
    if (i0 > i1 || j0 > j1) { c.r = [1e9, 1e9, -1e9, -1e9]; return; } const a = mesh.geometry.attributes; for (const [t, k] of [[a.position, 3], [a.normal, 3], [a.aMix, 4]]) { t.addUpdateRange(j0 * W * k, (j1 - j0 + 1) * W * k); t.needsUpdate = true; } // seules les lignes touchées sont renvoyées au GPU
    c.r = [1e9, 1e9, -1e9, -1e9]; mesh.geometry.computeBoundingSphere();
  }

  build() {
    this.orig = this.h.slice(); this.mix0 = this.mix.slice();
    const W = CH + 1, idx = [];
    for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) { const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    const index = new THREE.BufferAttribute(new Uint16Array(idx), 1); this.mat = this.material();
    for (let cj = 0; cj < NC; cj++) for (let ci = 0; ci < NC; ci++) {
      const g = new THREE.BufferGeometry(), pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), mx = new Uint8Array(W * W * 4);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const v = (j * W + i) * 3, o = ((cj * CH + j) * S + ci * CH + i) * 2, F = this.off; pos[v] = (ci * CH + i) * CELL - HALF + (F ? F[o] : 0); pos[v + 2] = (cj * CH + j) * CELL - HALF + (F ? F[o + 1] : 0); }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aMix', new THREE.BufferAttribute(mx, 4, true)); g.setIndex(index);
      const mesh = new THREE.Mesh(g, this.mat); caster(mesh); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.scene.add(mesh);
      const c = { ci, cj, pos, nor, mx, mesh, r: [ci * CH, cj * CH, (ci + 1) * CH, (cj + 1) * CH] }; this.chunks.push(c); this.fill(c);
    }
    this.outer();
  }

  /** Paysage lointain jusqu'à l'horizon. */
  outer() {
    const P = 256, K = 22, pos = [], mix = [], idx = [];
    for (let k = 0; k <= K; k++) {
      const s = (HALF - 1.5) * Math.pow(1.13, k);
      for (let p = 0; p < P; p++) {
        const q = p / P * 4, e = q | 0, f = (q - e) * 2 - 1; let x, z;
        if (e === 0) { x = f; z = -1; } else if (e === 1) { x = 1; z = f; } else if (e === 2) { x = -f; z = 1; } else { x = -1; z = -f; }
        x *= s; z *= s; const far = smooth(HALF, 700, s), y = Terrain.base(x, z) - 0.25 * (k < 2 ? 1 : 0) + far * (9 + fbm(x * 0.004, z * 0.004, 3) * 34);
        pos.push(x, y, z); mix.push(0, 40, 150 + 90 * vnoise(x * 0.03, z * 0.03), 0);
      }
    }
    for (let k = 0; k < K; k++) for (let p = 0; p < P; p++) { const a = k * P + p, b = k * P + (p + 1) % P, c = a + P, d = b + P; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aMix', new THREE.BufferAttribute(new Uint8Array(mix.map(v => clamp(v, 0, 255))), 4, true)); g.setIndex(idx); g.computeVertexNormals();
    if (g.attributes.normal.getY(P * 5) < 0) { g.setIndex(idx.reverse()); g.computeVertexNormals(); }
    const m = new THREE.Mesh(g, this.mat); m.matrixAutoUpdate = false; this.scene.add(m);
  }

  material() {
    this.wetU = { value: 0 }; const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { gDiff: { value: A.gDiff }, gNor: { value: A.gNor }, gArm: { value: A.gArm }, wetU: this.wetU });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMix; varying vec4 vMix; varying vec3 vW; varying vec3 vNW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMix=aMix; vW=(modelMatrix*vec4(position,1.)).xyz; vNW=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        precision highp sampler2DArray; uniform float wetU; uniform sampler2DArray gDiff,gNor,gArm; varying vec4 vMix; varying vec3 vW; varying vec3 vNW;
        float hsh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y);}
        float gPud,gRough; vec3 gN;
        vec2 gX,gY; void layer(float w,float l,vec2 uv,float k,inout vec3 c,inout vec3 n,inout vec3 a){ if(w<.01)return; vec2 x=gX*k,y=gY*k; c+=w*textureGrad(gDiff,vec3(uv,l),x,y).rgb; n+=w*(textureGrad(gNor,vec3(uv,l),x,y).xyz*2.-1.); a+=w*textureGrad(gArm,vec3(uv,l),x,y).rgb; }`)
        .replace('#include <map_fragment>', `
        vec3 nw=normalize(vNW); vec2 p=vW.xz; gX=dFdx(p); gY=dFdy(p); vec3 wx=dFdx(vW),wy=dFdy(vW); float big=vn(p*.07),mid=vn(p*.42),fine=vn(p*2.3);
        float steep=smoothstep(.80,.60,nw.y+(mid-.5)*.12);
        float scorch=smoothstep(.2,.75,vMix.x+(fine-.5)*.35), grass=smoothstep(.3,.62,vMix.z+(mid-.5)*.5+(fine-.5)*.25), rub=smoothstep(.25,.6,vMix.w+(fine-.5)*.3);
        float wR=rub*(1.-steep*.5), wS=steep*(1.-wR), rest=1.-wR-wS, wB=rest*scorch*.85, wG=(rest-wB)*grass, wM=rest-wB-wG;
        vec3 c=vec3(0),n=vec3(0),a=vec3(0); vec2 uv=p*.36, uv2=vec2(p.y,-p.x)*.13+.37;
        layer(wM*.62,0.,uv,.36,c,n,a); layer(wM*.38,0.,uv2,.13,c,n,a); layer(wG*.6,1.,p*.3,.3,c,n,a); layer(wG*.4,1.,uv2,.13,c,n,a); layer(wB,2.,p*.31,.31,c,n,a); layer(wR,4.,p*.42,.42,c,n,a);
        vec3 tnU=n; gN=normalize(nw*max(n.z,.15)+vec3(n.x,0.,-n.y)*1.25);
        if(wS>.01){ vec3 an=abs(nw); vec2 su=an.x>an.z?vec2(vW.z,-vW.y):vec2(vW.x,-vW.y); vec3 c2=vec3(0),n2=vec3(0),a2=vec3(0); gX=an.x>an.z?vec2(wx.z,-wx.y):vec2(wx.x,-wx.y); gY=an.x>an.z?vec2(wy.z,-wy.y):vec2(wy.x,-wy.y); layer(1.,3.,su*.4,.4,c2,n2,a2);
          vec3 t=an.x>an.z?vec3(0,0,1):vec3(1,0,0); gN=normalize(mix(gN,normalize(nw*n2.z+t*n2.x*1.2+vec3(0,1,0)*n2.y*1.2),wS)); c+=c2*vec3(.50,.52,.55)*wS; a+=a2*wS; }
        c*=mix(.72,1.12,big)*mix(.86,1.08,mid); c*=mix(vec3(1.2,1.04,.82),vec3(1.12,1.04,.8),wG); c=mix(c,vec3(dot(c,vec3(.33))),mix(.16,.68,wG)); c=mix(c,c*vec3(.62,.6,.6),scorch*(1.-rub)); c*=mix(1.,.66,rub);
        float wet=clamp(vMix.y*1.25+wetU+(big-.5)*.7+(mid-.5)*.45,0.,1.); gPud=smoothstep(.72,.88,wet)*smoothstep(.965,.99,nw.y)*(1.-rub);
        c*=mix(1.,.55,wet*.8); c=mix(c,vec3(.03,.022,.014),gPud*.84);
        gRough=clamp(mix(a.g*1.05,a.g*.84,wet),.46,1.); gRough=mix(gRough,.045,gPud); gN=normalize(mix(gN,normalize(vec3(0,1,0)+vec3(fine-.5,0,mid-.5)*.02),gPud));
        diffuseColor.rgb=c*mix(1.,a.r,.75);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
        .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);');
    };
    return m;
  }
}
