// Plan de la carte : à l'ouest la ville et les tranchées qui la couvrent, à l'est le bois brûlé d'où part l'invasion.
import { BIG, smooth } from './core.js';

/** Axe de la route bétonnée, de base à base. */
export const roadZ = x => Math.sin(x * 0.028) * 5;
/** Poids de chaque milieu en un point : 0 dehors, 1 dedans. */
export const ville = (x, z) => (1 - smooth(-45, -39, x)) * smooth(-88, -80, x) * (1 - smooth(78, 88, Math.abs(z)));
export const bois = x => smooth(28, 40, x);
export const nomans = x => smooth(-4, 2, x) * (1 - smooth(28, 40, x));

/** Buttes et cuvettes [x, z, rayon, hauteur]. */
export const HILLS = [[-20, 47, 12, 2.6], [-20, -70, 13, 3], [-100, 66, 16, 6], [-100, -66, 17, 6.5], [100, 66, 16, 5], [100, -66, 17, 6], [15, 8, 16, -1.5], [15, -44, 15, -1.9], [14, 56, 15, -2], [48, -46, 13, 3.4], [58, 28, 14, 3.4], [70, -14, 12, 1.8], [44, 62, 13, 3], [76, 60, 14, 4], [74, -66, 14, 4],
  ...(BIG ? [[-31, 120, 14, 4.4], [-30, -128, 15, 5], [-60, 122, 15, 3], [-92, 122, 16, 6], [-92, -112, 17, 6], [60, 122, 15, 4], [56, -118, 15, 4], [92, 122, 16, 5], [92, -118, 17, 6], [2, 92, 12, -1.8], [-2, -92, 12, -1.8]] : [])];

export const FLAGS = () => [{ id: 'A', name: "Place de l'église", x: -62, z: 11 }, { id: 'B', name: 'Première ligne', x: -15, z: 13 }, { id: 'C', name: 'Bois brûlé', x: 54, z: -18 }, ...(BIG ? [{ id: 'D', name: 'Hameau Nord', x: -5, z: -106 }, { id: 'E', name: 'Hameau Sud', x: 5, z: 106 }] : [])];

/** Tranchées bleues : lignes [x, z0, z1, ampleur] face à l'est, et boyaux [x0, z0, x1, z1]. */
export const LIGNES = [[-6, 7.5, 86, 2.2], [-6, -86, -8.5, 2.2], [-34, 8, 76, 1.9], [-34, -76, -13, 1.9], ...(BIG ? [[-42, 95, 150, 2.2], [-42, -150, -95, 2.2], [-72, 92, 146, 1.8], [-72, -146, -92, 1.8]] : [])];
export const BOYAUX = [[-33, 30, -7, 28], [-33, 61, -7, 64], [-33, -35, -7, -33], [-33, -60, -7, -62], [-44, 37, -35, 36], [-44, -25, -35, -26], [-5, 45, 4, 43], [-5, -28, 4, -31], ...(BIG ? [[-41, 95, -33, 76], [-41, -95, -33, -76], [-71, 118, -43, 115], [-71, -118, -43, -116], [-41, 110, -31, 111], [-41, -106, -24, -112]] : [])];
/** Passages couverts et abris enterrés souhaités le long des lignes. */
export const ABRIS = [[-6, 40], [-6, 20], [-6, -22], [-6, -50], [-6, 72], [-34, 42], [-34, -44], [-34, 68], ...(BIG ? [[-42, 104], [-42, 128], [-42, -104], [-42, -134], [-72, 104], [-72, -126]] : [])];
export const PITS = [[-6, 54], [-6, 13], [-6, -30], [-6, -66], [-34, 20], [-34, 52], [-34, -22], [-34, -52], ...(BIG ? [[-42, 112], [-42, 138], [-42, -108], [-42, -140], [-72, 130], [-72, -106]] : [])];

/** Bâtiments [x, z, largeur, profondeur, niveaux, orientation, conservation, options]. La ville garde l'essentiel de ses murs, le front n'a plus que des ruines. */
export function batis() {
  const b = (x, z, w, d, n, a, k, st, o = {}) => [x, z, w, d, n, a, k, { st, ...o }], F = { flat: true }, L = [
    // Rive nord de la rue principale, puis deux rangées derrière
    b(-50, -18, 9, 8, 3, 0.03, 0.72, 'beton', F), b(-62, -18, 9, 8, 2, -0.02, 0.92, 'crepi'), b(-75, -18, 10, 9, 4, 0, 0.95, 'beton', F), b(-49, -34, 8, 7, 2, -0.06, 0.78, 'brique'), b(-62, -35, 12, 9, 5, 0.02, 0.9, 'beton', F), b(-76, -34, 9, 8, 2, 0.05, 1, 'enduit'),
    b(-49, -52, 8, 7, 2, 0.08, 0.84, 'crepi'), b(-61, -53, 10, 8, 3, 0, 0.94, 'beton', F), b(-75, -52, 8, 7, 1, -0.05, 1, 'brique'), b(-72, -73, 9, 15, 1, 1.52, 1, 'tole', { barn: true }), b(-52, -72, 11, 8, 4, -0.04, 0.82, 'beton', F),
    // Place de l'église au sud de la rue
    b(-62.5, 34, 8, 15, 2, 0, 0.95, 'crepi', { church: true, col: 0 }), b(-62.5, 24, 5, 5, 4, 0, 1.1, 'crepi', { tower: true, col: 0 }), b(-77, 10, 9, 9, 3, 1.57, 0.95, 'beton', F), b(-48.5, 10, 8, 8, 2, -0.04, 0.76, 'enduit'), b(-76, 28, 9, 8, 2, 0.04, 1, 'brique'), b(-47.5, 25, 8, 8, 4, 0.05, 0.74, 'beton', F),
    b(-76, 47, 8, 7, 1, -0.08, 1, 'crepi'), b(-61, 54, 12, 9, 4, 0.03, 0.92, 'beton', F), b(-48, 47, 8, 7, 2, 0.1, 0.8, 'brique'), b(-73, 70, 9, 8, 2, 0.05, 1, 'enduit'), b(-54, 72, 11, 8, 5, -0.05, 0.86, 'beton', F),
    // Entre les lignes et devant : fermes écrasées
    b(-20, -19, 8, 7, 1, 0.3, 0.6, 'brique'), b(-21, 47, 8, 7, 2, -0.2, 0.55, 'crepi'), b(-20, -75, 7, 6, 1, 0.1, 0.7, 'enduit'), b(-20, 76, 8, 7, 1, 0.3, 0.66, 'brique'),
    b(17, -19, 9, 7, 2, 0.35, 0.42, 'crepi'), b(22, 17, 8, 7, 1, -0.3, 0.5, 'brique'), b(16, 44, 9, 15, 1, 0.5, 0.55, 'tole', { barn: true }), b(20, -58, 8, 7, 1, 0.2, 0.5, 'enduit'),
    // Maisons forestières perdues dans le bois
    b(60, 27, 7, 6, 1, -0.3, 0.72, 'brique'), b(61, -47, 7, 7, 2, 0.5, 0.5, 'enduit'), b(75, 48, 5, 4, 1, 1.2, 0.85, 'brique', { shed: true })];
  if (BIG) { // deux hameaux au nord et au sud du front élargi
    const two = (...q) => { const h = b(...q); L.push(h, [-h[0], -h[1], h[2], h[3], h[4], h[5] + Math.PI, h[6], h[7]]); };
    two(0, 90, 12, 8, 5, 0.04, 0.88, 'beton', F); two(-6, 114, 14, 9, 4, 0.05, 0.74, 'beton', F); two(12, 121, 9, 7, 2, -0.1, 0.82, 'crepi'); two(-20, 126, 8, 7, 1, 0.2, 0.92, 'enduit'); two(13, 103, 7, 7, 1, 0.1, 0.8, 'brique'); two(-23, 104, 8, 7, 2, -0.2, 0.7, 'crepi'); two(4, 138, 9, 16, 1, 1.5, 0.95, 'tole', { barn: true }); two(20, 139, 8, 7, 2, 0.3, 0.7, 'enduit');
    for (const s of [1, -1]) L.push(b(-57, 104 * s, 8, 7, 2, 0.1, 0.8, 'crepi'), b(-57, 133 * s, 7, 7, 1, -0.2, 0.9, 'brique'), b(-93, 104 * s, 9, 15, 1, 0, 0.96, 'tole', { barn: true }), b(62, 112 * s, 7, 6, 1, 0.4, 0.6, 'brique'));
  }
  return L;
}
/** Murets [x, z, longueur, orientation, matière]. */
export const MURETS = [[-56, -10.6, 5, 0, 'brique'], [-69, -10.6, 4, 0, 'crepi'], [-71.5, 1.8, 5, 0, 'brique'], [-54.5, 20, 6, 1.57, 'crepi'], [-69, 20, 5, 1.57, 'crepi'], [-43.6, 3, 5, 1.5, 'brique'], [-55, -26, 7, 0.05, 'brique'], [-69, -43.5, 6, 0, 'enduit'], [-69, 61.5, 6, 0, 'brique'], [-54.5, 42, 6, 0.1, 'brique'], [14, -11.6, 6, 0.3, 'crepi'], [26, 9.5, 5, -0.3, 'brique'], [-26, -12, 5, 0.2, 'brique']];

/** Bosquets vivants, tous à l'arrière des lignes bleues : [x, z, rayon, arbres]. */
export const BOSQUETS = [[-103, 66, 17, 44], [-101, -66, 17, 46], [-88, 84, 12, 22], [-86, -84, 12, 20], [-26, 88, 9, 9], [-27, -88, 9, 8], ...(BIG ? [[-100, 112, 16, 40], [-102, -98, 16, 40], [-84, 142, 15, 30], [-86, -140, 15, 30], [-58, 148, 11, 14], [-58, -148, 11, 14], [-26, 140, 12, 16], [-28, -140, 12, 16]] : [])];
