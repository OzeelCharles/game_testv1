# RASPOUTITSA

FPS de guerre de tranchées dans le navigateur : 10 contre 10 (vous + 19 bots), terrain déformable, bâtiments destructibles, fortifications à construire, blindés et drones FPV. Three.js / WebGL2, sans étape de build. Les factions sont fictives.

## Jouer

Double-cliquez sur `jouer.bat` (Node.js requis). Il ouvre le jeu dans Chrome ou Edge sur la carte graphique dédiée. Sinon, lancez `node server.mjs` puis ouvrez <http://localhost:8080>. Les commandes sont dans le menu du jeu et s'adaptent à votre clavier (AZERTY/QWERTY).

Mode photo : touche P (caméra libre, pause/ralenti, enregistrement d'image).

## Code

| Fichier | Rôle |
| --- | --- |
| `src/main.js` | Chargement, règles (Conquête), boucle, caméra du menu |
| `src/render.js` | Pipeline HDR, qualité, résolution dynamique |
| `src/terrain.js` | Champ de hauteur creusable (0,5 m) |
| `src/world.js` | Obstacles, tranchées, bâtiments, fortifications, végétation |
| `src/mesh.js` | Lots d'instances, fusion, ombres allégées |
| `src/soldier.js` | Corps animé (IK), mouvement, ragdoll |
| `src/bot.js` | Navigation A* dynamique et IA |
| `src/vehicle.js` | Blindés |
| `src/weapons.js` | Arsenal, balistique, explosions |
| `src/player.js` | Commandes, vue subjective, construction, drone |
| `src/fx.js`, `src/audio.js`, `src/hud.js` | Effets, son synthétisé, interface |

## Tests

`npm install` puis `npm test` (joue réellement au clavier et à la souris dans Chrome). Mesures : `node tests/perf.mjs`, résultats dans `docs/`.

## Crédits

Textures, ciel et quelques modèles : [Poly Haven](https://polyhaven.com) (CC0). [Three.js](https://threejs.org) (MIT). Le reste (soldats, blindés, armes, sons) est généré par le code.
