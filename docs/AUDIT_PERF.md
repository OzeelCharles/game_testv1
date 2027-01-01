# Audit performance, fluidité et action

Mesures du 31/12/2026 sur la machine cible : MSI, Core 5 210H, RTX 5060 Laptop + Intel Graphics intégré, secteur branché, mode Haute performance, écran 1920×1080 à 144 Hz (échelle 100 %), Chrome 159, Three.js r186.

Outil : `node tests/perf.mjs <section>` (sections : `env shots scenes cpu gpu ablate sustain spikes gputrace gc leak play input real`).

- **[M]** mesuré · **[S]** supposé ou déduit du code, à vérifier après correctif.
- Sauf mention contraire : qualité Haute, sans synchro verticale, `R.adapt` neutralisé, `R.scale` = 1, hasard à graine fixe. Le pas de temps varie, donc deux passages diffèrent.
- Fenêtres de 6 s par scène : la « pire image » et le 1 % low varient beaucoup d'un passage à l'autre. Ne pas conclure sur un écart de quelques ms.
- La résolution native de l'écran est 1920×1080 : les deux cas demandés sont donc confondus. 2560×1440 est ajouté pour la marge.

## 1. Constat principal : le jeu ne tourne pas sur la RTX [M]

Lancé normalement, Chrome choisit l'Intel intégré, **malgré** `powerPreference: 'high-performance'` (render.js:19). `tests/harness.mjs` force la RTX par un drapeau, ce qui masquait le problème.

| Conditions | GPU | Scène | ips moy. | 1 % low | > 16,7 ms | R.scale |
|---|---|---|---|---|---|---|
| Fenêtre, sans drapeau, Haute | Intel | combat | **22,8** | 9,8 | 97 % | 0,6 (plancher) |
| Fenêtre, sans drapeau, Haute | Intel | bombardement | **23,2** | 20,5 | 100 % | 0,6 |
| Sans fenêtre, sans drapeau, Basse | Intel | combat | 42,1 | 29,2 | 100 % | 0,6 |
| Fenêtre, `--force_high_performance_gpu`, Haute | RTX | combat | **137,5** | 34,3 | 1,1 % | 1 |
| Fenêtre, `--force_high_performance_gpu`, Haute | RTX | bombardement | **135,8** | 46,7 | 0,4 % | 1 |

Tout le reste de l'audit porte sur la RTX.

## 2. Temps d'image sur la RTX [M]

Haute, 1920×1080, sans synchro :

| Scène | ips | moy. ms | p95 | p99 | pire | 1 % low (ips) | > 16,7 ms |
|---|---|---|---|---|---|---|---|
| Tranchée | 247 | 4,1 | 6,5 | 18,0 | 66 | 33 | 1,2 % |
| Village, face au soleil | 174 | 5,8 | 7,9 | 10,1 | 19 | 77 | 0,2 % |
| Combat, 20 soldats | 160 | 6,3 | 8,0 | 9,6 | 18 | 81 | 0,2 % |
| Bombardement | 141 | 7,1 | 10,0 | 23,3 | 44 | 36 | 1,4 % |
| Lunette (juste après le bombardement) | 115 | 8,7 | 23,6 | 39,2 | 64 | 21 | 7,3 % |
| Lunette (seule) | 183 | 5,5 | 10,0 | 23,8 | 101 | 26 | 2,1 % |
| Char | 166 | 6,0 | 8,7 | 16,0 | 27 | 46 | 1,0 % |

Haute avec synchro à 144 Hz, le cas le plus proche du jeu réel :

| Scène | ips | p95 | p99 | pire | 1 % low | > 16,7 ms |
|---|---|---|---|---|---|---|
| Tranchée | 137 | 7,8 | 25,1 | 44 | 32 | 1,6 % |
| Village | 132 | 10,6 | 26,0 | 38 | 33 | 1,6 % |
| Combat | 141 | 8,0 | 9,9 | 48 | 56 | 0,5 % |
| Bombardement | 129 | 9,7 | 18,2 | 35 | 37 | 1,1 % |
| Lunette | 113 | 13,0 | 24,2 | 39 | 32 | 1,5 % |
| Char | 139 | 8,1 | 13,9 | 63 | 35 | 0,6 % |

Autres qualités (ips moyenne / p99 ms / > 16,7 ms) :

| Scène | Moyenne | Ultra | Haute en 2560×1440 |
|---|---|---|---|
| Tranchée | 259 / 13,5 / 0,4 % | 251 / 18,5 / 1,4 % | – |
| Village | 189 / 9,4 / 0,2 % | 172 / 12,6 / 0,9 % | – |
| Combat | 169 / 10,0 / 0,1 % | 173 / 10,1 / 0 % | 151 / 14,9 / 0,7 % |
| Bombardement | 150 / 17,0 / 1,1 % | 141 / 20,0 / 1,9 % | 103 / 33,7 / 5,9 % |
| Lunette après bombardement | 127 / 37,4 / 6,5 % | 112 / 33,6 / 8,5 % | **70 / 48,4 / 29 %** |
| Char | 167 / 9,5 / 0,2 % | 169 / 10,6 / 0 % | – |

- **La moyenne est largement au-dessus de 60 ips. Les 60 ips *constants* ne sont pas tenus** : 0,5 à 1,6 % d'images dépassent 16,7 ms, avec des à-coups de 35 à 63 ms.
- Moyenne, Haute et Ultra donnent presque le même résultat : le facteur limitant est le CPU. Sur cet écran (DPR 1), Ultra rend exactement la même résolution que Haute (render.js:9-10).
- Tenue sur 42 s de combat : 180 → 166 ips, JS 4,55 → 5,34 ms, GPU à 72 °C. Pas d'effondrement thermique sur cette durée ; au-delà, non mesuré.

## 3. CPU [M]

Profileur V8 actif, temps inclusifs en ms par image (les lignes se recouvrent) :

| Poste | Combat | Bombardement | Tranchée |
|---|---|---|---|
| **Total JS** | 5,99 | 7,18 | 4,45 |
| **Rendu (`R.render`)** | **4,37** | **4,72** | 2,54 |
| – dont passe d'ombres | 1,87 | 2,00 | 1,17 |
| – dont `getProgram` | 0,77 | 0,82 | 0,26 |
| Simulation (`step`) | 1,32 | 2,17 | 1,63 |
| – bots (IA, visée, lignes de vue) | 0,48 | 0,33 | 0,41 |
| – `world.raycast` (dont `los`) | 0,36 | 0,15 | 0,26 |
| – soldats (déplacement, pose, os) | 0,26 | 0,27 | 0,34 |
| – particules et débris | 0,15 | 1,03 | 0,46 |
| – blindés | 0,15 | 0,20 | 0,16 |
| – balles | 0,13 | 0,09 | 0,07 |
| HUD | 0,17 | 0,12 | 0,16 |

Le jeu est limité par la **soumission du rendu**, pas par l'IA. Désactivations en combat, simulation en pause, médianes alternées :

| Désactivé | Gain ms | Appels en moins |
|---|---|---|
| Petits maillages non instanciés | **2,55** (sur 4,75) | 404 |
| Ombres | 1,5 | 350 |
| Soldats, armes comprises | 0,95 | 181 |
| Essai : un matériau de profondeur par type d'objet | **0,3** (JS 0,4) | 0 |
| MSAA / échelle 0,5 | ≈ 0 / 0,1 | 0 |
| Sacs, arbres, herbe, lampes | dans le bruit (± 0,6) | – |

Petits maillages visibles : accessoires 78, armes de soldats 64, **armes de cadavres 45**, divers 33, caisses 30, blindés 24, mitrailleuses fixes 16.

### Pics identifiés [M]

| Cause | Durée | Fréquence |
|---|---|---|
| Compilation de shader au premier usage (D3DCompile, 59 à 91 ms chacune) | images de 79 à 217 ms | 8 par partie : 4 ou 5 au premier déploiement (mains, armes), parfois 1 en plein combat (matériau non identifié), 3 à la première sortie du Mosin |
| `HUD.drawMap` | moy. 10,6 ms, max 17,0 | toutes les ~5,4 s en jeu ; chaque seconde sur l'écran de déploiement |
| `spawn` / `setSlot` | max 9,4 ms | premier usage d'une arme |
| A* (`Nav.path`) | moy. 1,1, max 7,8 ms | ~1 par bot toutes les 11 s |
| `onTerrain` | moy. 0,09, max 5,0 ms | par cratère |
| `explode` / `nav.update` / `support` | max 2,4 / 1,4 / 0,7 ms | négligeable |
| `R.resize` (résolution dynamique) | 0,6 ms de JS | coût GPU non isolé |

Sans synchro, d'autres images de 25 à 140 ms sont bloquées dans `rendu` sans nouveau programme. La trace GPU montre surtout une attente (file de commandes pleine, `Present` jusqu'à 60 ms). Avec synchro, `Present` retombe à 8,7 ms au plus : c'est en grande partie un effet du mode sans limite. Il reste quelques images longues avec un JS court, non expliquées.

## 4. GPU [M]

Haute, 1920×1080, ms par passe :

| Passe | Tranchée | Village | Combat | Bombardement | Char | Lunette enfumée |
|---|---|---|---|---|---|---|
| Ombres 4096² | 0,69 | 1,18 | 1,34 | 1,20 | 1,18 | 1,10 |
| Scène (MSAA ×4) | 1,60 | 2,82 | 2,53 | 2,80 | 3,38 | 2,72 |
| AO | 0,33 | 0,18 | 0,27 | 0,21 | 0,16 | 0,18 |
| Composition | 0,26 | 0,27 | 0,27 | 0,29 | 0,26 | 0,28 |
| **Particules** | 0,19 | 0,23 | 0,41 | **2,29** | 0,49 | **2,94** |
| Arme | 0,23 | 0,24 | 0,26 | 0,39 | – | – |
| Rayons | 0,07 | 0,19 | 0,13 | 0,20 | 0,18 | 0,29 |
| Bloom | 0,09 | 0,08 | 0,08 | 0,08 | 0,08 | 0,09 |
| Final | 0,16 | 0,22 | 0,21 | 0,23 | 0,21 | 0,23 |
| **Total** | 3,62 | 5,41 | 5,50 | 7,67 | 5,94 | 7,82 |
| Appels | 262 | 765 | 707 | 734 | 755 | 545 |
| Triangles (M) | 4,7 | 6,1 | 6,0 | 6,0 | 6,0 | 5,5 |

**Les sacs de sable font plus de la moitié des triangles** : 262 murs = 1,26 M, meurtrières 0,25 M, barbelés 0,14 M, dessinés deux fois (scène et ombres) sans élimination hors champ (world.js:13). Les masquer (6,0 → 2,7 M) gagne :

- RTX : **0,24 ms** de GPU seulement (5,50 → 5,26).
- Intel, qualité Basse : 42 ips à l'échelle 0,6 → **50 ips à l'échelle 0,9**.

## 5. Mémoire [M]

- Allocation en combat : **176 Mo/s**, 1,1 Mo par image. Principaux sites : `World.rayBox` 73 Mo/s, `getParameters` de Three 40 Mo/s, `setValueM4` 11, particules 9.
- Ramasse-miettes : 129 passes mineures en 12 s, 67 ms au total, 0,9 ms au plus ; 2 majeures, 4,1 ms au plus. **Ce n'est pas une cause de saccade.**
- **Aucune fuite** sur 12 min simulées : tas 17,3 → 18,6 Mo entre les minutes 1 et 12, géométries 174 → 176, textures 108-110, objets 655 → 619, sons actifs ≤ 27, DOM stable.
- Simulation seule : 0,4 à 0,9 ms par pas.

## 6. Fluidité et action

### Entrées [M]

| Mesure | Valeur |
|---|---|
| Souris → image soumise | médiane 3,3 ms, max 16,2 ms, toujours l'image suivante |
| Détente → tir | médiane 3,7 ms |
| Arrêt → 3,2 m/s | 164 ms |
| Course → arrêt | 208 ms |
| Visée complète (AK-74) | 202 ms |
| Régularité de la caméra en sprint (synchro) | écart-type 0,7 %, saut vertical ≤ 2 cm |

Ces délais s'arrêtent à la soumission : ajouter l'affichage (non mesuré). La simulation avance au pas de l'image, donc aucune interpolation n'est nécessaire. Sous 20 ips, `G.rdt` est plafonné à 50 ms (main.js:108) : le jeu passe au ralenti.

### Rythme : 20 bots, 40 min simulées, 3 graines [M]

| Mesure | Graine 7 | 1 | 2 |
|---|---|---|---|
| Éliminations/min | 29,1 | 28,7 | 28,5 |
| Apparition → première cible vue (médiane) | 0,6 s | 0,7 s | 1,6 s |
| Durée de vie (médiane) | 18,7 s | 22,1 s | 24,9 s |
| Distance d'élimination (médiane, p10-p90) | 57 m (35-83) | 60 (37-82) | 67 (43-83) |
| Morts camp 0 / 1 | 144 / 147 | 224 / 207 | 225 / 202 |
| Temps avec une cible / en mouvement | 74 % / 12 % | 74 % / 13 % | 75 % / 14 % |
| Bloqués, chemin non suivi | 3,6 % | 2,1 % | 1,5 % |
| Changements de secteur/min | 0,7 | 0,4 | 0,3 |
| Fin de la première partie | 10,0 min | 9,2 min | 8,2 min |

- **Le front est figé** : sur les graines 1 et 2 (30 min), A n'a jamais quitté le camp 0 ni C le camp 1. Seul B change de main.
- Le combat est surtout un échange de tirs statique vers 60 m. Les tranchées servent peu au corps à corps.
- Les bots réapparaissent en vue de l'ennemi.
- Ces chiffres décrivent des bots : l'expérience d'un joueur humain n'a pas été mesurée.

### Notes

| Critère | Note | Raison |
|---|---|---|
| Fluidité, telle que livrée | **3/10** | 23 ips à 60 % de résolution sur l'Intel |
| Fluidité, sur la RTX | **7,5/10** | 113-141 ips et entrées immédiates, mais ~1 % d'images longues et des gels de 79-217 ms au premier usage |
| Action | **7/10** | 29 éliminations/min et contact immédiat ; front figé, engagements lointains, morts parfois 3 s après l'apparition (p10 : 3,4 à 7,2 s) |
| Lisibilité | **6/10** | HUD, minicarte et couleurs de camp clairs (jugé sur captures). Face au soleil l'image est surexposée, les soldats lointains se perdent dans la brume et le brun, les noms d'alliés recouvrent les distances de secteur |

## 7. Correctifs par priorité

### P0

**1. Forcer la RTX** — `jouer.bat:4`, `render.js:19`. Gain [M] : 23 → 137 ips.
- `jouer.bat` : lancer Chrome avec `--force_high_performance_gpu --user-data-dir="%LOCALAPPDATA%\Raspoutitsa" --app=http://localhost:8080`. Repli sur Edge avec les mêmes options, puis sur `start "" http://localhost:8080`. Le profil séparé est nécessaire : si Chrome est déjà ouvert, le drapeau est ignoré [S]. Démarrer le serveur avant le navigateur.
- Dans le jeu : lire `UNMASKED_RENDERER_WEBGL`. S'il contient « Intel », afficher dans le menu un bandeau expliquant Paramètres Windows > Affichage > Graphiques > Chrome > Hautes performances. C'est le seul remède pour qui ouvre l'adresse directement.
- Ne pas modifier le registre Windows sans l'accord de l'utilisateur.
- Risque : faible. Les réglages du jeu repartent de zéro dans le nouveau profil. Tester Edge [S].

**2. Précompiler tous les shaders au chargement** — `main.js:119`, `player.js:59`, `weapons.js` (`buildGun`). Gain [M] : supprime 8 gels de 79 à 217 ms.
- Derrière l'écran de chargement, dessiner une fois dans `R.rt2`, avec `vmScene` et `vmCam`, les mains, les outils et chaque arme de `W`. Faire de même dans `R.scene` et `R.rt` pour chaque arme, plus un tir et une explosion.
- Dessiner réellement plutôt qu'appeler `compile()` : la clé du programme dépend de la cible (`outputColorSpace`), et le dessin envoie aussi les textures.
- Risque : faible. Chargement plus long, environ 0,6 s [S].

### P1

**3. Réduire les appels de dessin** — `weapons.js:92-96`, `soldier.js:68` et `91`, `world.js:361` et `290`. Gain : jusqu'à 2,5 ms de JS sur 4,75 [M pour la suppression totale ; un regroupement en garde une partie].
- Accessoires et caisses : un `InstancedMesh` par modèle et par matériau (`Batch` existe déjà).
- Armes de soldats : fusionner les 3 ou 4 parties en un maillage à couleurs de sommets, sans ombre au-delà de ~25 m.
- Armes de cadavres : supprimer l'ombre, et masquer au-delà de 60 m.
- Risque : moyen. Conserver `userData` (bouche, visée, chargeur), la pièce `K` animée en vue subjective et la destruction des barils.

**4. Un matériau de profondeur par type d'objet** — `world.js:13`, `soldier.js:66`, `fx.js:38`, `vehicle.js:50`. Gain [M] : 0,3 ms par image.
- Three partage un seul matériau de profondeur ; chaque alternance instancié / skinné / simple relance `getProgram`. Affecter `customDepthMaterial` : un `MeshDepthMaterial` partagé pour chaque combinaison (instancié, instancié avec couleur, skinné, simple).
- Risque : faible. Exclure les matériaux à `alphaTest`.

**5. `drawMap` étalé ou partiel** — `hud.js:16`, `33`, `53`. Gain [M] : supprime un pic de 10 à 17 ms.
- Garder l'`ImageData` et ne recalculer que les zones touchées, via `terrain.listeners`, ou traiter 16 lignes par image. `deployMap` doit réutiliser la carte au lieu de la refaire chaque seconde.
- Risque : faible.

**6. Particules en demi-résolution** — `render.js:135`, `fx.js:16-35`. Gain : 1 à 2 ms de GPU en bombardement et en lunette [S] ; coût actuel 2,3 à 2,9 ms [M].
- Rendre les bouffées (`m < 4`) dans une cible à W/2 × H/2, puis recomposer selon la profondeur. Garder traits et étincelles en pleine résolution.
- Plus simple d'abord : ignorer les bouffées qui couvrent presque tout l'écran, et réduire leur nombre en lunette.
- Risque : moyen, halos sur les bords.

**7. Résolution dynamique plus fine** — `render.js:154-158`, `main.js:108`.
- Rien ne se passe entre 48 et 58,5 ips : le jeu peut rester sous 60 indéfiniment. Ultra n'est jamais adaptée. La baisse est de 0,1 par seconde.
- Viser 60 : descendre sous 58, remonter au-dessus de 75 après 3 s stables, et décider sur le p95 plutôt que sur la moyenne. Ne pas réagir si le JS seul dépasse le budget : baisser la résolution n'aide pas quand le CPU limite [M].
- Risque : oscillations ; prévoir une hystérésis.

**8. Sacs de sable allégés** — `world.js:54` (sphère 10×7), `59`, `67-72`. Gain [M, sacs masqués] : 0,24 ms sur RTX ; sur Intel, 42 → 50 ips avec une échelle de 0,6 → 0,9.
- Sphère 6×4 au lieu de 10×7. Barbelés : 120 segments au lieu de 260. Pour les ombres, une boîte par mur.
- Risque : faible, silhouette à vérifier de près.

### P2

**9. `rayBox` sans allocation** — `world.js:118-124`. Gain : 73 Mo/s d'allocation [M] et une part des 0,23 ms/image [S]. Dérouler les trois axes et ne créer la normale que pour le meilleur impact. Risque : faible ; `vehicle.js:88` utilise aussi cette fonction.

**10. A* lissé** — `bot.js:27`, `35-38`. Pic actuel de 7,8 ms [M]. Ramener la limite de 42 000 itérations à ~12 000 et renvoyer le chemin partiel, ou répartir la recherche sur plusieurs images. Risque : moyen, chemins incomplets.

**11. Deux pas de simulation dès 26 ms** — `main.js:111`. Sous 38 ips, la simulation coûte double au pire moment. Relever le seuil à 0,034. Risque : à vérifier sur les collisions rapides.

**12. Clone de texture inutile** — `soldier.js:61`. `burlapN.clone()` est exécuté à chaque apparition avant de tester le cache. Déplacer dans le `if`. Aucune fuite GPU constatée. Risque : nul.

**13. Ultra sans effet à DPR 1** — `render.js:10`. Lui donner un vrai suréchantillonnage (1,25), ou retirer l'option. Risque : coût GPU.

## 8. Bugs et défauts de jeu

Aucune erreur JS dans les scénarios lancés. `tests/smoke.mjs` : tout passe.

1. **La carte n'est pas remise à neuf entre deux parties** (main.js:72-74) : seuls les ouvrages sont rebâtis. Les pièces de bâtiment passent de 1245 à 206 en 12 min [M] ; la partie suivante commence donc dans un village rasé. « Remettre la carte à neuf » recharge la page.
2. **Front figé** (bot.js:48) : la distance (−0,35 par mètre) et le malus par allié (−15) rendent le secteur ennemi du fond presque jamais choisi. Donner un ordre d'assaut à une partie de l'équipe.
3. **Apparition sous le feu** (main.js:56) : seul un ennemi à moins de 14 m interdit le point. Ajouter un test de ligne de vue jusqu'à ~60 m.
4. **Bots statiques au contact** (bot.js:76) : 30 % de chances d'avancer au-delà de 9 m pour la plupart des armes. Augmenter à couvert, en tranchée ou sous fumée.
5. **Lisibilité** : face au soleil, réduire `fogSun` (render.js:35) et les rayons (render.js:143) ; détacher un peu mieux les soldats du fond.

## Non mesuré

Autres navigateurs, batterie, sessions réelles de plus de 42 s sur la RTX, ressenti d'un joueur humain, coût GPU d'un `resize`, gain réel des correctifs 3 et 6.

## Résumé

- **Tel que livré, Chrome utilise l'Intel intégré : 23 ips à 60 % de résolution.** Sur la RTX : 137 ips à pleine résolution, même scène.
- RTX, Haute 1080p, synchro 144 Hz : 113 à 141 ips, 1 % low de 32 à 56 ips, 0,5 à 1,6 % d'images au-dessus de 16,7 ms. Les 60 ips *constants* ne sont pas encore tenus.
- Limite : le CPU, par les appels de dessin (4,4 ms de rendu sur 6,0 ms de JS). GPU : 3,6 à 7,8 ms. Aucune fuite.
- Notes : fluidité 3/10 telle que livrée, 7,5 sur RTX ; action 7 ; lisibilité 6.

Top 8 :
1. Forcer la RTX dans `jouer.bat` et avertir si Intel est détecté.
2. Précompiler les shaders au chargement (8 gels de 79-217 ms).
3. Regrouper accessoires et armes (jusqu'à 2,5 ms).
4. Matériaux de profondeur par type (0,3 ms).
5. `drawMap` partiel (pics de 10-17 ms).
6. Particules en demi-résolution (jusqu'à 2,9 ms de GPU aujourd'hui).
7. Résolution dynamique visant 60 ips, sans zone morte de 48 à 58,5.
8. Sacs de sable allégés (plus de la moitié des triangles).
