// Compression des textures au chargement : image décodée -> niveaux de détail -> blocs BC7 (couleurs, matières) ou BC5 (reliefs).
// Quatre fois moins de mémoire graphique que du RGBA, sans décodeur ni dépendance. Tourne dans src/compress.worker.js.
const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64], PROCHE = new Uint8Array(65); // poids de BC7 et indice le plus proche
for (let w = 0; w < 65; w++) { let b = 0; for (let i = 1; i < 16; i++) if (Math.abs(W4[i] - w) < Math.abs(W4[b] - w)) b = i; PROCHE[w] = b; }
const LIN = new Float32Array(256), SRGB = new Uint8Array(4097); // passages sRGB <-> linéaire, pour moyenner les couleurs comme la carte graphique
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
for (let i = 0; i <= 4096; i++) { const c = i / 4096; SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); }

// ---------- BC7, mode 6 : une droite de couleurs par bloc, extrémités sur 7 bits + 1, seize paliers ----------
const P = new Float32Array(48), E = new Int32Array(8), IX = new Uint8Array(16), BX = new Uint8Array(16), BE = new Int32Array(8);
/** Arrondit une extrémité (k : 0 ou 4) au format 7 bits + bit commun, en gardant le bit commun qui déforme le moins. */
function borne(k, r, g, b) {
  let m = 1e9; for (let p = 0; p < 2; p++) { const R = Math.max(0, Math.min(127, Math.round((r - p) / 2))), G = Math.max(0, Math.min(127, Math.round((g - p) / 2))), B = Math.max(0, Math.min(127, Math.round((b - p) / 2))), e = (R * 2 + p - r) ** 2 + (G * 2 + p - g) ** 2 + (B * 2 + p - b) ** 2; if (e < m) { m = e; E[k] = R; E[k + 1] = G; E[k + 2] = B; E[k + 3] = p; } }
}
/** Palier de chaque pixel pour les extrémités E ; renvoie l'erreur. */
function paliers() {
  const r = E[0] * 2 + E[3], g = E[1] * 2 + E[3], b = E[2] * 2 + E[3], x = E[4] * 2 + E[7] - r, y = E[5] * 2 + E[7] - g, z = E[6] * 2 + E[7] - b, l = x * x + y * y + z * z, k = l ? 64 / l : 0; let e = 0;
  for (let i = 0, o = 0; i < 16; i++, o += 3) { const a = P[o] - r, c = P[o + 1] - g, d = P[o + 2] - b; let t = (a * x + c * y + d * z) * k; t = t < 0 ? 0 : t > 64 ? 64 : (t + 0.5) | 0; const n = PROCHE[t], w = W4[n] / 64; IX[i] = n; const u = a - x * w, v = c - y * w, s = d - z * w; e += u * u + v * v + s * s; } return e;
}
function bloc7(out, o) {
  let mr = 0, mg = 0, mb = 0; for (let i = 0; i < 48; i += 3) { mr += P[i]; mg += P[i + 1]; mb += P[i + 2]; } mr /= 16; mg /= 16; mb /= 16;
  let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0; for (let i = 0; i < 48; i += 3) { const r = P[i] - mr, g = P[i + 1] - mg, b = P[i + 2] - mb; rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b; }
  let x = rr + rg + rb, y = rg + gg + gb, z = rb + gb + bb; if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e-3) { x = rr; y = gg; z = bb; } // axe principal par itérations
  for (let n = 0; n < 4; n++) { const a = x * rr + y * rg + z * rb, b = x * rg + y * gg + z * gb, c = x * rb + y * gb + z * bb, m = Math.max(Math.abs(a), Math.abs(b), Math.abs(c)); if (m < 1e-6) break; x = a / m; y = b / m; z = c / m; }
  const l = x * x + y * y + z * z; let lo = 0, hi = 0; if (l > 1e-9) { lo = 1e9; hi = -1e9; for (let i = 0; i < 48; i += 3) { const t = ((P[i] - mr) * x + (P[i + 1] - mg) * y + (P[i + 2] - mb) * z) / l; if (t < lo) lo = t; if (t > hi) hi = t; } }
  borne(0, mr + x * lo, mg + y * lo, mb + z * lo); borne(4, mr + x * hi, mg + y * hi, mb + z * hi); let e = paliers(); BX.set(IX); BE.set(E);
  // Une passe de moindres carrés : extrémités idéales pour les paliers trouvés
  let aa = 0, ab = 0, cc = 0, ar = 0, ag = 0, az = 0, br = 0, bg = 0, bz = 0; for (let i = 0, k = 0; i < 16; i++, k += 3) { const w = W4[IX[i]] / 64, v = 1 - w; aa += v * v; ab += v * w; cc += w * w; ar += v * P[k]; ag += v * P[k + 1]; az += v * P[k + 2]; br += w * P[k]; bg += w * P[k + 1]; bz += w * P[k + 2]; }
  const d = aa * cc - ab * ab; if (d > 1e-4) { borne(0, (ar * cc - br * ab) / d, (ag * cc - bg * ab) / d, (az * cc - bz * ab) / d); borne(4, (br * aa - ar * ab) / d, (bg * aa - ag * ab) / d, (bz * aa - az * ab) / d); if (paliers() < e) { BX.set(IX); BE.set(E); } }
  const s = BX[0] > 7, p = s ? 4 : 0, q = s ? 0 : 4; if (s) for (let i = 0; i < 16; i++) BX[i] = 15 - BX[i]; // le premier palier tient sur 3 bits
  const a = BE, R0 = a[p], R1 = a[q], G0 = a[p + 1], G1 = a[q + 1], B0 = a[p + 2], B1 = a[q + 2];
  out[o] = 0x40 | R0 << 7 | R1 << 14 | G0 << 21 | G1 << 28; out[o + 1] = G1 >>> 4 | B0 << 3 | B1 << 10 | 127 << 17 | 127 << 24 | a[p + 3] << 31;
  out[o + 2] = a[q + 3] | BX[0] << 1 | BX[1] << 4 | BX[2] << 8 | BX[3] << 12 | BX[4] << 16 | BX[5] << 20 | BX[6] << 24 | BX[7] << 28; out[o + 3] = BX[8] | BX[9] << 4 | BX[10] << 8 | BX[11] << 12 | BX[12] << 16 | BX[13] << 20 | BX[14] << 24 | BX[15] << 28;
}
function bc7(px, w, h) {
  const out = new Uint32Array(Math.ceil(w / 4) * Math.ceil(h / 4) * 4); let o = 0;
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4, o += 4) { for (let j = 0, k = 0; j < 4; j++) { const l = Math.min(y + j, h - 1) * w; for (let i = 0; i < 4; i++, k += 3) { const s = (l + Math.min(x + i, w - 1)) * 4; P[k] = px[s]; P[k + 1] = px[s + 1]; P[k + 2] = px[s + 2]; } } bloc7(out, o); }
  return new Uint8Array(out.buffer);
}

// ---------- BC5 : deux canaux indépendants, huit paliers chacun ; la troisième composante du relief se déduit des deux autres ----------
const T16 = new Float32Array(16);
function bloc4(out, o) {
  let lo = 255, hi = 0; for (let i = 0; i < 16; i++) { if (T16[i] < lo) lo = T16[i]; if (T16[i] > hi) hi = T16[i]; } lo = Math.round(lo); hi = Math.round(hi); out[o] = hi; out[o + 1] = lo; if (hi <= lo) { for (let i = 2; i < 8; i++) out[o + i] = 0; return; }
  const k = 7 / (hi - lo); let a = 0, b = 0; for (let i = 0; i < 16; i++) { let t = ((hi - T16[i]) * k + 0.5) | 0; if (t > 7) t = 7; const n = t === 0 ? 0 : t === 7 ? 1 : t + 1; if (i < 8) a |= n << (i * 3); else b |= n << ((i - 8) * 3); }
  out[o + 2] = a; out[o + 3] = a >> 8; out[o + 4] = a >> 16; out[o + 5] = b; out[o + 6] = b >> 8; out[o + 7] = b >> 16;
}
function bc5(px, w, h) {
  const out = new Uint8Array(Math.ceil(w / 4) * Math.ceil(h / 4) * 16); let o = 0;
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) for (let c = 0; c < 2; c++, o += 8) { for (let j = 0, k = 0; j < 4; j++) { const l = Math.min(y + j, h - 1) * w; for (let i = 0; i < 4; i++, k++) T16[k] = px[(l + Math.min(x + i, w - 1)) * 4 + c]; } bloc4(out, o); }
  return out;
}

// ---------- Niveaux de détail ----------
/** Niveau suivant, moitié moins large. type : couleur (moyenne en linéaire), relief (vecteur) ou matiere. */
function moitie(px, w, h, type) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = type === 'relief' ? new Float32Array(W * H * 4) : new Uint8ClampedArray(W * H * 4), dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) { const a = (y * (h > 1 ? 2 : 1) * w + x * (w > 1 ? 2 : 1)) * 4, b = a + dx, c = a + dy, d = c + dx; for (let k = 0; k < 3; k++) out[o + k] = type === 'couleur' ? SRGB[((LIN[px[a + k]] + LIN[px[b + k]] + LIN[px[c + k]] + LIN[px[d + k]]) * 1024 + 0.5) | 0] : (px[a + k] + px[b + k] + px[c + k] + px[d + k]) / 4; }
  return [out, W, H];
}
/** Troisième composante d'un relief : le fichier ne garde que les deux premières. */
function relief(px) { for (let i = 0; i < px.length; i += 4) { const x = px[i] / 127.5 - 1, y = px[i + 1] / 127.5 - 1; px[i + 2] = (Math.sqrt(Math.max(0, 1 - x * x - y * y)) + 1) * 127.5; } }
/** Vecteurs ramenés à la longueur 1 avant de perdre la troisième composante. */
function unite(px) { const o = new Float32Array(px.length); for (let i = 0; i < px.length; i += 4) { const x = px[i] / 127.5 - 1, y = px[i + 1] / 127.5 - 1, z = px[i + 2] / 127.5 - 1, l = 127.5 / Math.max(1e-3, Math.sqrt(x * x + y * y + z * z)); o[i] = x * l + 127.5; o[i + 1] = y * l + 127.5; } return o; }

/**
 * Décode une image (Blob) et prépare la texture : { w, h, mips: [{ data, width, height }] }.
 * type : couleur, relief ou matiere ; flip : lignes renversées ; bc : faux si la carte graphique ne lit pas BC5/BC7 (RGBA simple, un seul niveau).
 */
export async function preparer(blob, { type, flip, bc }) {
  const im = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), w = im.width, h = im.height, c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  if (flip) { g.translate(0, h); g.scale(1, -1); } g.drawImage(im, 0, 0); im.close(); let px = g.getImageData(0, 0, w, h).data; if (type === 'relief') relief(px);
  if (!bc) return { w, h, mips: [{ data: new Uint8Array(px.buffer), width: w, height: h }] };
  const mips = []; let W = w, H = h; for (;;) { mips.push({ data: type === 'relief' ? bc5(mips.length ? unite(px) : px, W, H) : bc7(px, W, H), width: W, height: H }); if (W === 1 && H === 1) break; [px, W, H] = moitie(px, W, H, type); } return { w, h, mips };
}
