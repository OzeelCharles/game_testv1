# RASPOUTITSA

FPS de guerre de tranchées dans le navigateur : de 10 contre 10 à 32 contre 32 (vous + des bots), terrain déformable, bâtiments destructibles, fortifications à construire, blindés et drones FPV. Three.js / WebGL2, sans étape de build. Deux camps, Ukraine et Alliés contre Russie ; la bataille et le lieu sont inventés.

## Jouer

Double-cliquez sur `jouer.bat` (Node.js requis). Il ouvre le jeu dans Chrome ou Edge sur la carte graphique dédiée. Sinon, lancez `node server.mjs` puis ouvrez <http://localhost:8080>. Les commandes sont dans le menu du jeu et s'adaptent à votre clavier (AZERTY/QWERTY).

Maintenez E près d'un camarade à terre pour le relever. Vous pouvez aussi être relevé : attendez, ou appuyez sur Espace pour vous redéployer.

Menu « Bataille » : effectifs, carte (grande à cinq secteurs, ou compacte à trois ; toujours grande au-delà de 16 contre 16), durée, renforts, météo, difficulté. Le camp se choisit sur l'écran de déploiement.

Mode « Attaque / défense » (menu « Bataille ») : la Russie attaque depuis le bois, l'Ukraine et ses alliés défendent la ville. Trois secteurs à prendre dans l'ordre. L'attaque est intouchable pendant la préparation. La défense a 30 s à 2 min pour creuser et construire, puis doit tenir jusqu'à la fin du temps ou des renforts adverses.

Écran de déploiement : arme, accessoires (viseur, bouche, poignée, chargeur) et grenade (fragmentation, à impact, cocktail Molotov, antichar RKG-3).

Toutes les touches se changent dans « Commandes et touches ». L'onglet « Munitions » donne le calibre et l'effet de chaque arme.

Mode photo : touche P (caméra libre, pause/ralenti, enregistrement d'image).

## Code

| Fichier | Rôle |
| --- | --- |
| `src/main.js` | Chargement, règles (Conquête), boucle, caméra du menu |
| `src/assaut.js` | Mode Attaque / défense : secteurs, préparation, renforts |
| `src/crowd.js` | Dessin groupé de tous les soldats et de leurs armes |
| `src/render.js` | Pipeline HDR, qualité, résolution dynamique |
| `src/terrain.js` | Champ de hauteur creusable (0,5 m) |
| `src/world.js` | Obstacles, tranchées, bâtiments, fortifications, végétation |
| `src/ouvrages.js` | Gros ouvrages du génie et épaves civiles, modelés en code |
| `src/carte.js` | Plan de la carte : ville, tranchées, no man's land, bois, secteurs |
| `src/route.js` | Route en dalles de béton, destructible |
| `src/bati.js` | Bâtiments, ruines, gravats |
| `src/base.js` | Bases militaires, épaves, décors |
| `src/weather.js` | Météo |
| `src/textures.js`, `src/compress.js`, `src/compress.worker.js` | Chargement des textures, compression pour la carte graphique |
| `src/mesh.js` | Lots d'instances, fusion, ombres allégées |
| `src/soldier.js` | Corps animé (IK), mouvement, ragdoll |
| `src/bot.js` | Navigation A* dynamique et IA |
| `src/vehicle.js`, `src/roues.js` | Blindés ; 4×4 à mitrailleuse et camion-canon |
| `src/weapons.js` | Arsenal, balistique, explosions |
| `src/mods.js`, `src/pieces.js` | Accessoires et grenades ; armes et accessoires modelés en code (PKM, Vityaz, Glock, MP5) |
| `src/gestes.js` | Gestes de recharge, arme par arme |
| `src/membres.js` | Démembrement par explosion (désactivé avec le réglage « Sang ») |
| `src/player.js` | Commandes, vue subjective, construction, drone |
| `src/fx.js`, `src/audio.js`, `src/hud.js` | Effets, son synthétisé, interface |

## Tests

`npm install` puis `npm test` (joue réellement au clavier et à la souris dans Chrome). Mesures : `node tests/perf.mjs`, résultats dans `docs/`. Jouabilité : `docs/GAMEPLAY.md`. Assets Unity (facultatif) : `docs/ASSETS_UNITY.md`.

## Crédits

[Three.js](https://threejs.org) (MIT). BMP, végétation vivante, PKM, pistolet-mitrailleur, Glock, sons et effets sont générés par le code.

Textures, ciel et modèles de décor : [Poly Haven](https://polyhaven.com) ([CC0](https://polyhaven.com/license)). Modèles allégés avec Blender : [rock_09](https://polyhaven.com/a/rock_09) (Jenelle van Heerden), [cement_bag](https://polyhaven.com/a/cement_bag) (PierreB3D), [dry_branches_medium_01](https://polyhaven.com/a/dry_branches_medium_01) (Rico Cilliers), [tree_stump_01](https://polyhaven.com/a/tree_stump_01) (Rob Tuytel), [wooden_military_crate](https://polyhaven.com/a/wooden_military_crate) (Prabhjinder Singh), [rusted_spade_01](https://polyhaven.com/a/rusted_spade_01) (Blemonade). Toile des sacs : [hessian_230](https://polyhaven.com/a/hessian_230) (colormass, Rico Cilliers).

Images des textures et des modèles converties en AVIF ; auteurs et licences inchangés.

Armes, converties en glTF et allégées avec Blender :

| Dossier (`assets/models/`) | Modèle et auteur | Licence affichée sur la page |
| --- | --- | --- |
| `akm` (AKM, RPK) | [AKM](https://opengameart.org/content/akm), LonesomeDucky | CC0 |
| `m4` | [M4A1 Assault Rifle](https://opengameart.org/content/m4a1-assault-rifle), publié par nisu, qui cite 3dmodelscc0.com comme source | CC0 |
| `g3`, `svd` | [Various small arms](https://opengameart.org/content/various-small-arms-assault-rifles-sniper-pistol), Tabasco | CC0 et [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/) ; l'auteur ajoute le 15/12/2023 « Putting these in the public domain » |
| `shotgun` | [Remington 870](https://opengameart.org/content/shotgun-1), MikeMoon | CC0 |
| `l85`, `m1911` | [Various small arms](https://opengameart.org/content/various-small-arms-assault-rifles-sniper-pistol), Tabasco | Voir `g3`, `svd` |
| `benelli` | [Benelli M1](https://opengameart.org/content/benelli-m1), Jean PFP | CC0 |
| `vss` | [Soviet special sniper rifle](https://opengameart.org/content/soviet-special-sniper-rifle-3d), GGBotNet | CC0 |
| `mk2` (grenade) | [MK2 grenade](https://opengameart.org/content/mk2-grenade), LonesomeDucky | CC0 |
| `rpg` | [Low poly RPG7](https://opengameart.org/content/low-poly-rpg7), Lucian Pavel | CC0 |
| `t72` | [T-72](https://nekis5-3d.itch.io/t-72-3d-model-free), Nekis5_3D | Gratuit, usage commercial permis |
| `soldat` | Corps, peau et chaussures : [MakeHuman](https://static.makehumancommunity.org/assets/assetpacks.html) ; gilet et casque KZ45 : Mindfront ; veste et pantalon : elvaerwyn et punkduck. Assemblés et allégés avec Blender | Corps, peau, chaussures : CC0 ; gilet, casque, veste, pantalon : [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

Mobilier (`painted_wooden_*`, `barrel_stove`, `old_bed_frame`) et textures de murs et de toits : Poly Haven, CC0.
