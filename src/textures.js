// Chargement des textures : images AVIF décodées et compressées en parallèle (src/compress.js), puis envoyées telles quelles à la carte graphique.
import * as THREE from 'three';
import { preparer } from './compress.js';

/** GLSL : relief lu dans une texture. BC5 ne garde que deux composantes (la troisième vaut alors 0) ; l'autre s'en déduit. */
export const RELIEF = 'vec3 rz(vec4 t){ vec2 p=t.xy*2.-1.; return vec3(p,t.z>0.?t.z*2.-1.:sqrt(max(0.,1.-dot(p,p)))); }';

const suivi = [], file = [], libres = [], attente = new Map(); let bc = false, ouvriers = null, id = 0;

/** À appeler avant tout chargement : la carte graphique lit-elle BC5 et BC7 ? Si le pilote redémarre, ciel, reflets et textures sont perdus : on recharge la page. */
export function initTextures(renderer) { const x = renderer.extensions; bc = x.has('EXT_texture_compression_bptc') && x.has('EXT_texture_compression_rgtc'); renderer.domElement.addEventListener('webglcontextrestored', () => location.reload()); }

function embauche() {
  ouvriers = []; const n = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2));
  for (let i = 0; i < n; i++) {
    const w = new Worker(new URL('./compress.worker.js', import.meta.url), { type: 'module' }); ouvriers.push(w); libres.push(w);
    w.onmessage = ({ data }) => { const t = attente.get(data.id); attente.delete(data.id); libres.push(w); data.r ? t.ok(data.r) : t.ko(new Error(data.e)); sert(); };
    w.onerror = e => { e.preventDefault(); const k = ouvriers.indexOf(w); if (k < 0) return; ouvriers.splice(k, 1); const l = libres.indexOf(w); if (l >= 0) libres.splice(l, 1); for (const [i, t] of attente) if (t.w === w) { attente.delete(i); file.unshift(t); } sert(); }; // ouvrier refusé par le navigateur : le travail repart ailleurs
  }
}
function sert() {
  while (file.length && ouvriers.length === 0) { const t = file.pop(); preparer(t.blob, t.o).then(t.ok, t.ko); }
  while (file.length && libres.length) { const w = libres.pop(), t = file.shift(); t.w = w; attente.set(++id, t); w.postMessage({ id, blob: t.blob, o: t.o }); }
}
/** src : adresse ou Blob. */
async function image(src, o) {
  let blob = src; if (typeof src === 'string') { const r = await fetch(src); if (!r.ok) throw new Error('Image introuvable : ' + src); blob = await r.blob(); }
  if (!ouvriers) try { embauche(); } catch { ouvriers = []; } return new Promise((ok, ko) => { file.push({ blob, o: { ...o, bc }, ok, ko }); sert(); });
}
const habille = (t, o) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; if (o.type === 'couleur') t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = !bc; t.needsUpdate = true; return t; };
const format = o => (o.type === 'relief' ? THREE.RED_GREEN_RGTC2_Format : THREE.RGBA_BPTC_Format);

/** Texture simple. o : { type: couleur | relief | matiere, flip }. */
export async function texture(src, o) {
  const r = await image(src, o), t = habille(bc ? new THREE.CompressedTexture(r.mips, r.w, r.h, format(o)) : new THREE.DataTexture(r.mips[0].data, r.w, r.h), o); suivi.push(t); return t;
}
const empile = L => L[0].mips.map((m, i) => { const d = new Uint8Array(m.data.length * L.length); L.forEach((l, k) => d.set(l.mips[i].data, k * m.data.length)); return { data: d, width: m.width, height: m.height }; });
/** Plusieurs images de même taille en une texture tableau. */
export async function tableau(src, o, tick) {
  const L = await Promise.all(src.map(s => image(s, o).then(r => (tick(), r)))), { w, h } = L[0], m = empile(L), t = habille(bc ? new THREE.CompressedArrayTexture(m, w, h, L.length, format(o)) : new THREE.DataArrayTexture(m[0].data, w, h, L.length), o); suivi.push(t); return t;
}

/** Une fois les textures sur la carte graphique, la copie en mémoire centrale ne sert plus (appelé après le préchauffage). */
export function liberer(renderer) { for (const w of ouvriers || []) w.terminate(); ouvriers = null; libres.length = 0; if (bc) for (const t of suivi) if (renderer.properties.get(t).__webglTexture) for (const m of t.mipmaps) m.data = null; suivi.length = 0; }

/** Greffe pour GLTFLoader : ses images passent par le même chemin. Le rôle de chaque image se lit dans les matières du modèle. */
export const greffe = parser => ({
  name: 'RASP_textures',
  loadTexture(i) {
    const J = parser.json, k = J.textures[i].source, im = J.images[k], c = (parser.raspT ||= new Map()); if (c.has(k)) return c.get(k); const est = f => J.materials.some(m => { const q = f(m); return q && J.textures[q.index].source === k; }), type = est(m => m.normalTexture) ? 'relief' : est(m => m.pbrMetallicRoughness?.baseColorTexture) ? 'couleur' : 'matiere';
    const p = (im.uri ? Promise.resolve(parser.options.path + im.uri) : parser.getDependency('bufferView', im.bufferView).then(b => new Blob([b], { type: im.mimeType }))).then(s => texture(s, { type, flip: false })).then(t => { t.name = im.uri || ''; parser.associations.set(t, { textures: i }); return t; }); c.set(k, p); return p;
  },
});
