// Dessin groupé des soldats et de leurs armes : quelques appels pour toute la foule au lieu de deux à quatre par homme.
import * as THREE from 'three';
import { Batch, caster, shadowProxy, ombre, alleger } from './mesh.js';
import { V } from './core.js';
import { moignonGeo } from './membres.js';

const MAX = 96, NB = 13, LG = NB * 3 + 1, _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _p = new THREE.Matrix4(), _s = new THREE.Sphere(V(), 1.9), _d = V(), _q = new THREE.Quaternion(), UP = V(0, 1, 0);

/** Squelette lu dans une texture : une ligne par corps, trois texels par os. aS : ligne du corps. */
const SKIN = {
  '#include <common>': '#include <common>\nattribute float aS,aP; attribute vec4 skinIndex,skinWeight; uniform highp sampler2D bT;\nvec4 tenue(){ return texelFetch(bT,ivec2(39,int(aS+.5)),0); }\nmat4 os(float b){ int x=int(b+.5)*3,y=int(aS+.5); vec4 r=texelFetch(bT,ivec2(x,y),0),s=texelFetch(bT,ivec2(x+1,y),0),t=texelFetch(bT,ivec2(x+2,y),0); return mat4(r.x,s.x,t.x,0.,r.y,s.y,t.y,0.,r.z,s.z,t.z,0.,r.w,s.w,t.w,1.); }',
  '#include <skinbase_vertex>': 'mat4 sM=os(skinIndex.x)*skinWeight.x+os(skinIndex.y)*skinWeight.y+os(skinIndex.z)*skinWeight.z+os(skinIndex.w)*skinWeight.w;',
  '#include <skinnormal_vertex>': 'objectNormal=(sM*vec4(objectNormal,0.)).xyz;',
  '#include <skinning_vertex>': 'transformed=(sM*vec4(transformed,1.)).xyz; if(mod(floor(tenue().x/exp2(floor(aP+.5))),2.)<.5) transformed=vec3(0.,-400.,0.);',
};
const tex = new THREE.DataTexture(new Float32Array(LG * MAX * 4), LG, MAX, THREE.RGBAFormat, THREE.FloatType), bT = { value: tex };
export function skinShader(s) { s.uniforms.bT = bT; for (const k in SKIN) s.vertexShader = s.vertexShader.replace(k, SKIN[k]); }

export const Crowd = {
  bodies: new Set(), guns: {}, groups: null,
  /** Trois niveaux de détail par camp ; geo(camp, allégé), mat(camp), armes : id -> [[géométrie, matière]...], os(corps, i, sortie). */
  init(scene, geo, mat, gunParts, bone) {
    this.scene = scene; this.parts = gunParts; this.bone = bone; const mk = (g0, m) => { const g = new THREE.InstancedBufferGeometry(); for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); g.setIndex(g0.index); const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aS', a); g.instanceCount = 0; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.receiveShadow = true; o.a = a; o.g = g; scene.add(o); return o; };
    const loin = g => { const os = g.attributes.skinIndex, k = g.attributes.aB, nor = g.attributes.normal; return [alleger(g, 0.045, i => os.getX(i) + '/' + k.getX(i) + '/' + g.attributes.aP.getX(i) + (nor.getZ(i) > 0)), alleger(g, 0.045, i => os.getX(i) + '/' + g.attributes.aP.getX(i))]; }, [l0, so] = loin(geo(0, true)), [l1] = loin(geo(1, true));
    this.groups = [0, 1].flatMap(t => [geo(t, false), geo(t, true), t ? l1 : l0].map(g => mk(g, mat(t)))); const d = new THREE.MeshDepthMaterial({ colorWrite: false }); d.onBeforeCompile = skinShader; d.customProgramCacheKey = () => 'foule'; this.sh = mk(so, ombre(THREE.DoubleSide)); this.sh.castShadow = true; this.sh.customDepthMaterial = d; this.moi = new THREE.InstancedMesh(moignonGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }), 64); this.moi.frustumCulled = false; this.moi.receiveShadow = true; this.moi.count = 0; scene.add(this.moi);
  },
  /** Copie de matière réservée aux instances : partagée avec l'arme en main, Three recalculerait son programme à chaque image. */
  mat(m) { let c = (this.mats ||= new Map()).get(m); if (!c) { c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; this.mats.set(m, c); } return c; },
  gun(id) { return (this.guns[id] ||= this.parts(id).map(([g, m]) => { const o = new THREE.InstancedMesh(g, this.mat(m), MAX); o.frustumCulled = false; o.receiveShadow = true; o.count = 0; o.userData.sc = 0; caster(o); shadowProxy(o, g); this.scene.add(o); return o; })); },
  /** Range les corps visibles et ceux qui portent une ombre dans le champ, puis envoie leurs os. */
  update(cam, sun) {
    if (!this.groups) return; _f.setFromProjectionMatrix(_p.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const D = tex.image.data, c = cam.position, k = cam.fov / 78, n = [0, 0, 0, 0, 0, 0], { x, y } = sun, R = sun.R + 2.5; let row = 0, ns = 0, nm = 0; for (const id in this.guns) for (const o of this.guns[id]) o.count = o.userData.sc = 0;
    const armes = [];
    for (const b of this.bodies) {
      if (!b.mesh.visible && !b.gun?.visible) continue; const p = b.J.C; _s.center.copy(p); const vu = _f.intersectsSphere(_s), om = Math.abs(p.dot(x) - sun.a) < R && Math.abs(p.dot(y) - sun.b) < R; if (!vu && !om) continue; const d = p.distanceToSquared(c) * k * k;
      if (b.mesh.visible && row < MAX) { const o = row * LG * 4; D.set(b.look, o + NB * 12); for (let i = 0; i < NB; i++) { const z = b.cut?.[i]; if (z) { const q = o + i * 12; for (let j = 0; j < 12; j++) D[q + j] = 0; D[q + 3] = z.x; D[q + 7] = z.y; D[q + 11] = z.z; continue; } const e = this.bone(b, i, _m).elements, q = o + i * 12; D[q] = e[0]; D[q + 1] = e[4]; D[q + 2] = e[8]; D[q + 3] = e[12]; D[q + 4] = e[1]; D[q + 5] = e[5]; D[q + 6] = e[9]; D[q + 7] = e[13]; D[q + 8] = e[2]; D[q + 9] = e[6]; D[q + 10] = e[10]; D[q + 11] = e[14]; } if (vu) { const g = b.team * 3 + (d < 200 ? 0 : d < 1600 ? 1 : 2); this.groups[g].a.array[n[g]++] = row; } if (om) this.sh.a.array[ns++] = row; row++; if (b.moi && vu && d < 2500) for (const [j, p, r] of b.moi) if (nm < 64) { _q.setFromUnitVectors(UP, _d.subVectors(j, p).normalize()); this.moi.setMatrixAt(nm++, _m.compose(j, _q, _d.setScalar(r))); } }
      if (b.gun?.visible && (!b.dead || d < 3600)) { const s = om && !b.dead && d < 625; if (vu || s) armes.push([b, s]); }
    }
    for (let t = 1; t >= 0; t--) for (const [b, s] of armes) if (s === !!t) { b.gun.updateMatrix(); for (const o of this.gun(b.gunId)) if (o.count < MAX) { b.gun.matrix.toArray(o.instanceMatrix.array, o.count++ * 16); if (t) o.userData.sc++; } }
    if (Batch.all) { for (let g = 0; g < 6; g++) if (!n[g]) n[g] = 1; ns ||= 1; nm ||= 1; } this.moi.count = nm; this.moi.visible = nm > 0; if (nm) { const a = this.moi.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, nm * 16); a.needsUpdate = true; } if (row) tex.needsUpdate = true;
    this.groups.forEach((o, g) => { o.g.instanceCount = n[g]; o.visible = n[g] > 0; if (n[g]) { o.a.clearUpdateRanges(); o.a.addUpdateRange(0, n[g]); o.a.needsUpdate = true; } }); this.sh.g.instanceCount = ns; this.sh.visible = ns > 0; if (ns) { this.sh.a.clearUpdateRanges(); this.sh.a.addUpdateRange(0, ns); this.sh.a.needsUpdate = true; }
    for (const id in this.guns) for (const o of this.guns[id]) { if (Batch.all && !o.count) o.count = o.userData.sc = 1; o.visible = o.count > 0; if (o.count) { const a = o.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, o.count * 16); a.needsUpdate = true; } }
  },
};
