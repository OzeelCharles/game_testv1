# Jouabilité, carte et graphismes

## Ce qui a changé

**Front et bots**
- Chaque camp reçoit un ordre d'assaut de 45 à 75 s sur un secteur ; une partie de la section s'y concentre, fumigènes compris.
- Les bots bondissent d'un couvert à l'autre, se cachent pour recharger ou sous le feu, et repartent seuls s'ils sont coincés.
- Réapparition refusée si un ennemi peut voir le point à moins de 65 m (au bout de 66 essais sans succès, ce critère est abandonné). Un secteur menacé n'accueille plus de renforts.

**Actions**
- Réanimation par le joueur et les bots, pendant 15 s après la chute : 45 points de vie, ticket rendu. Impossible après un obus de char, un écrasement ou la destruction d'un véhicule.
- Embarquement et descente de véhicule animés, en vue extérieure comme pour le joueur.
- Pelle modélisée, geste complet, terre qui part quand le fer mord. Les bots soutien et génie creusent aussi.

**Carte** : couverts posés par paires symétriques, plus dix ouvrages entre B et C. L'église est à 47 m de A mais à 54 m de C. Part des lignes de vue dégagées sur C depuis l'ouest : 59 % avant, 50 % après (33 % pour A depuis l'est).

**Graphismes** : armes modélisées, soldats et char refaits, sacs en toile, épaves, rochers, souches, horizon boisé, lumière et brume moins blanches. Corps allégé au-delà de 14 m et dans les ombres ; les lots vides ne sont plus dessinés.

## Rythme des bots

`node tests/perf.mjs play --seed=N --min=10`, graines 7 / 1 / 2.

| | Avant | Après |
| --- | --- | --- |
| Changements de secteur par minute | 0,6 / 0,7 / 0,6 | 2,5 / 2,9 / 2,5 |
| A tenu par l'ennemi (% du temps) | 0 / 0 / 0 | 17 / 20 / 33 |
| C tenu par l'ennemi (% du temps) | 0 / 0 / 0 | 26 / 29 / 0 |
| Réapparition → premier dégât, 10 % les plus rapides (s) | 2,1 / 2,1 / 1,8 | 4,7 / 4,2 / 5,1 |
| Durée de vie médiane (s) | 20 / 25 / 22,5 | 28,7 / 29,5 / 40,2 |
| Distance médiane d'élimination (m) | 58 / 62 / 55 | 33 / 30 / 32 |
| Éliminations par minute | 28,3 / 27,7 / 28,8 | 29,9 / 30,9 / 28,5 |

Équilibre : sur 12 parties complètes entre bots, 5 victoires pour l'Ukraine et 7 pour la Russie, en 6,4 à 12,4 min. C'est trop peu pour exclure un léger avantage.

## Performances

`node tests/perf.mjs scenes --vsync --secs=4`, Haute, 1920x1080, RTX 5060 Laptop, écran à 144 Hz. Dernière mesure de chaque version.

| Scène | i/s avant | i/s après | JS avant (ms) | JS après (ms) | Images > 16,7 ms après |
| --- | --- | --- | --- | --- | --- |
| Tranchée | 143,8 | 144,0 | 2,9 | 2,2 | 0 % |
| Village face au soleil | 144,0 | 142,8 | 3,4 | 4,0 | 0 % |
| Combat | 142,4 | 130,8 | 3,7 | 5,3 | 0,36 % |
| Bombardement | 143,8 | 140,9 | 4,0 | 4,8 | 0 % |
| Lunette | 142,5 | 141,0 | 3,0 | 3,7 | 0 % |
| Char | 143,8 | 143,3 | 3,6 | 4,4 | 0 % |

Le combat coûte donc un peu plus cher qu'avant (une cinquantaine d'appels de dessin en plus). Il varie d'un essai à l'autre : 131 à 143 i/s.

## Ce qui reste

- PKM, pistolet-mitrailleur et Glock sont encore générés par le code ; mains simples, galets du char unis, planches répétitives.
- C reste parfois imprenable sur 10 minutes (graine 2).
- Le ressenti en vraie partie (difficulté, durée de réanimation, fréquence des grenades : 22 à 28 éliminations en 10 min, contre 1 à 6) est à juger en jouant : seuls des essais automatiques ont été faits.

# Deuxième lot : ruines, bases, météo, 32 contre 32

**Règles**
- Bases : aucun dégât ennemi dans sa propre base tant qu'on n'en tire pas (protection levée 8 s). Six secondes dans la base adverse déclenchent un tir de barrage. Un véhicule ne se ravitaille que s'il est protégé.
- Camp au choix entre deux vies : le joueur échange sa place avec un bot, les effectifs restent égaux.
- Plus de 16 contre 16 : carte de 384 m, cinq secteurs, quatre blindés par camp.
- Mitrailleuse fixe : 200 coups, puis 100 contre 2 matériaux. Mortier portatif : 12 obus.

**Bâtiments** : chaque destruction recalcule les appuis. Un mur doit reposer sur une assise debout, un plancher sur deux côtés, un toit sur deux murs opposés ou trois côtés. Sinon il tombe et peut enfoncer l'étage du dessous. Le soubassement reste toujours debout.

**Carte** : relief et buttes symétriques. Le secteur B, décalé de 5,5 m vers la Russie, est revenu au centre.

## Équilibrage

Mesures de l'agent (10 contre 10, parties de 10 min entre bots : 24 avant, 12 après), faites avant les nouvelles bases et le déplacement de B.

| | Avant | Après |
| --- | --- | --- |
| Première arme (AKM), % des morts | 15,9 | 13,8 |
| Mortier + artillerie, % des morts | 11,4 | 7,7 |
| RPK / PKM, % des morts | 3,9 / 4,1 | 9,4 / 7,3 |
| Soutien : temps passé à fortifier | 11,3 % | 22,8 % |
| Génie : temps passé à chasser les blindés | 19,8 % | 22,2 % |

Renforts perdus par minute, Ukraine / Russie : 21,9 / 15,1 avec l'ancien B, 19,3 / 18,5 avec le nouveau (6 parties de 10 min).

Blocage rare corrigé : un bot descendu exactement au centre d'un blindé produisait une division par zéro qui figeait la partie.

## Performances de ce lot

Haute, 1920x1080, RTX 5060 Laptop : 135 à 144 i/s en 10 contre 10 (combat et lunette), jusqu'à 103 lors d'une série isolée. En 32 contre 32 : 76 à 127 i/s en moyenne, avec des passages sous 60 i/s (7 à 8 % des images en combat et à la lunette).

## Reste à juger en jouant

Recul des armes, Mosin mortel au torse, réparation des blindés (les bots ne réparent pas), 32 contre 32 complet de 20 min.

# Troisième lot : tranchées, forêts, attaque / défense, touches

- Tranchées : parois continues calées sur le bord réel, angles fermés, caillebotis, banquettes de tir ; le relief affiché est collé aux parois.
- Ouvrages et décors posés suivant la pente. Contrôle automatique : aucun des 266 ouvrages (10 contre 10) ni des 506 (32 contre 32) ne flotte.
- Creusement limité à environ 1,9 m, cratères à 2,7 m. Plus bas, la pelle sonne sur la roche.
- Bois jouables en paires symétriques et lisières épaisses autour de la carte.
- Attaque / défense (`src/assaut.js`) : l'attaque attend dans sa base pendant la préparation ; la défense construit 2,2 fois plus vite. Un secteur ne se prend qu'avec trois hommes d'avance. Sur la grande carte, deux des trois points du centre suffisent.
- Touches : `settings.keys` associe une action (nom de sa touche d'origine) à une touche ; `actionOf` fait l'inverse.
- Fiches de munitions : chiffres calculés à partir de `W`, pas recopiés.

## Équilibre du mode Attaque / défense

Bots contre bots, derniers réglages. 10 contre 10, 10 min : 3 victoires de l'attaque, 5 de la défense. 32 contre 32, 12 min : 2 victoires de l'attaque sur 2 ; avec un peu plus de renforts, 1 partout. Échantillon petit, à confirmer en jouant.

## Performances de ce lot (Haute, 1920x1080, 144 Hz, RTX 5060 Laptop)

| Scène | 10 contre 10 | 32 contre 32 | images > 16,7 ms en 32 contre 32 |
|---|---|---|---|
| Tranchée | 144 | 143 | 0 % |
| Village | 137 | 115 | 1,1 % |
| Combat | 143 | 128 | 1,4 % |
| Bombardement | 140 | 131 | 0,4 % |
| Lunette | 127 | 107 | 0,4 % |
| Char | 144 | 126 | 0,2 % |

Tests : `node tests/smoke.mjs` prend environ 95 s. Ne pas le couper avec un délai plus court : Chrome est alors tué et le test affiche à tort « onglet planté ».

## Retouche : à-coups en 32 contre 32

- Ombres redessinées au plus 80 fois par seconde, et reportées de 25 ms au plus pendant une image longue (`Renderer.ombrer`).
- Shader des sapins et feuillus abattus préparé au chargement.
- Éboulements étalés : 2 ms de travail par image au plus (`World.pending`).
- Interface : textes écrits seulement s'ils changent, mini-carte dessinée à part.

Avant / après, 3 mesures alternées de 6 s par scène : bombardement 125 → 133 i/s, images > 16,7 ms 0,9 → 0,4 % ; combat 137 → 138 i/s, 0,5 → 0,3 % ; village 139 → 133 i/s, 0,4 → 0,5 % (écart du même ordre que la variation entre mesures). Pire image : 146 → 39 ms.

## Lot : véhicules légers, bâtiments, recharges, bots, menus

- Camps : « Ukraine et Alliés » (base ouest) et « Russie » (base est).
- Véhicules : 4×4 à mitrailleuse 12,7 mm (mitrailleur exposé) et camion-canon de 155 mm (tir courbe, à l'arrêt).
- Recharges propres à chaque arme, chargeur vide ou entamé ; démembrement par les fortes explosions proches.
- Bâtiments : socle indestructible, cloisons, portes et meubles destructibles. Débris et gravats restent jusqu'à la fin de la partie (1 000 morceaux au plus, puis les plus anciens sont remplacés ; les tas restent).
- Carte commune à la mini-carte et au déploiement (`HUD.drawMap`) : relief, courbes de niveau tous les 1,2 m, route, bâtiments, arbres. Redessinée par petits carreaux.

### Bots à couvert

`Nav.e` marque les cases à découvert : ni tranchée, ni mur, ni sacs, ni talus à moins de 2,5 m. Les chemins les évitent (surcoût 0,75), les postes d'attente (`Bot.poste`) sont choisis à l'abri, et un bot pris sous le feu court vers un poste où il est caché accroupi et voit debout (`Bot.hide`).

| 10 contre 10, 300 s | Avant | Après |
|---|---|---|
| Temps à découvert | 18,9 % | 5,8 % |
| Immobile à découvert | 5,4 % | 1,9 % |
| Morts à découvert | 30 % | 10 % |

Attaque / défense rééquilibrée en conséquence (capture plus lente, moins de renforts) : en 10 contre 10, 4 victoires de l'attaque, 5 de la défense.

### Performances

- Jamais deux images de suite avec la carte d'ombres au-dessus de 42 i/s (`Renderer.ombrer`).
- Particules triées en temps linéaire, débris envoyés en un bloc, véhicules garés calculés 20 fois par seconde, matériaux séparés par type de maillage (`demele`).

Avant / après ce lot, en 32 contre 32, qualité Haute, 1920x1080, deux mesures alternées de 6 s : tranchée 143 → 139 i/s, village 135 → 133, combat 135 → 122, bombardement 125 → 117. Images > 16,7 ms : moins de 1 %, sauf une mesure de bombardement à 2,6 % (l'ancienne version : 1,7 %).

# Cinquième lot : carte asymétrique, armes modulables, route

- **Carte** : ville et base bétonnée à l'ouest (Bleus), deux lignes de tranchées, no man's land, puis bois brûlé et bivouac de rondins à l'est (Rouges). En Conquête, les Bleus partent avec A et B.
- **Route centrale** : dalles de béton qui se fendent, sautent et cèdent sous les obus, les chars et un tir de harcèlement régulier.
- **Terrain** : la terre meuble s'éboule au lieu de rester à pic ; arbres, planches, sacs, toits, décors et épaves suivent le sol ou tombent.
- **Attaque / défense** : attaque intouchable pendant la préparation ; les bots défenseurs fortifient et tiennent leur ligne.
- **Armes** : PKM, Vityaz et Glock refaits ; L85A1, MP5, Benelli M1, VSS et M1911 ajoutés ; accessoires, choix de grenade, recul qui ne revient qu'en partie.

Équilibre, bots seuls. Conquête 10 contre 10, 3 parties de 20 min : secteur B bleu 46 %, rouge 44 %. Attaque / défense, capture à 0,3 : 1 victoire de l'attaque, 2 de la défense en 10 contre 10 ; non conclu en 32 contre 32. Petit échantillon.

Tests : quatre navigateurs à la fois au plus ; au-delà, la carte graphique perd des contextes WebGL.

## Optimisation du cinquième lot

- **Textures** : fichiers en AVIF, compressés au chargement en BC7 et BC5 pour rester compressés en mémoire vidéo (`src/textures.js`, `src/compress.js`) ; repli sans compression si la carte ne la gère pas.
- **Rendu** : arme en main seule à garder son anticrénelage après la composition, murs dessinés avant le sol, lots triés du plus proche au plus lointain et par champ de caméra, soldats allégés au-delà de 40 m et dans les ombres.
- **Sol** : un seul maillage et une seule commande de dessin par passe (`Terrain.build`) au lieu d'une centaine.
- **Images longues** : programmes compilés en parallèle au chargement, matières qui ne sont plus recalculées à chaque image, navigation limitée à environ 450 cases par image.

| 32 contre 32, Haute, 1920x1080 | Avant | Après |
|---|---|---|
| Dossier `assets` | 86 Mo | 33 Mo |
| Téléchargé au lancement | 92,7 Mo | 36,5 Mo |
| Mémoire vidéo estimée | 1 244 Mo | 662 Mo |
| Mémoire vidéo occupée au total (`nvidia-smi`) | 1 555 Mio | 949 Mio |
| Mémoire JS (tas + tableaux) | 273 Mo | 211 Mo |

Avant / après alternés, synchro verticale à 144 Hz, RTX 5060 Laptop. Chaque case : i/s, p99 en ms, part d'images > 16,7 ms.

| Scène | 32c32 avant | 32c32 après | 10c10 avant | 10c10 après |
|---|---|---|---|---|
| Tranchée | 142 / 9,7 / 0 % | 142 / 9,4 / 0 % | 144 / 8,8 / 0,1 % | 144 / 8,5 / 0 % |
| Village | 81 / 16,8 / 1,1 % | 114 / 14,1 / 0,8 % | 119 / 10,7 / 0,1 % | 134 / 11,2 / 0,1 % |
| Combat | 98 / 13,1 / 0,3 % | 123 / 12,5 / 0,2 % | 129 / 11,2 / 0,3 % | 143 / 9,5 / 0 % |
| Bombardement | 94 / 26,4 / 5,9 % | 107 / 24,4 / 4,6 % | 109 / 20,0 / 1,8 % | 135 / 15,9 / 1,0 % |
| Lunette | 79 / 17,3 / 1,7 % | 85 / 16,0 / 0,6 % | 87 / 14,4 / 0,2 % | 119 / 12,2 / 0,4 % |
| Char | 87 / 14,5 / 0,3 % | 107 / 15,9 / 0,7 % | 100 / 12,7 / 0,2 % | 134 / 10,9 / 0,4 % |

32c32 : médiane de 3 mesures de 8 s ; 10c10 : moyenne de 2 mesures de 6 s. La carte chauffait (1 à 1,5 GHz) : les deux versions perdent des images par rapport à une machine froide. La limite de navigation a été ajoutée après la série 32c32.

Puce Intel intégrée, 10c10, 1920x1080 sans résolution dynamique : Basse, village 30 → 37 i/s, combat 34 → 42 ; Moyenne, combat 17 → 24. Avec la résolution dynamique, en Basse : combat 45 → 50 i/s (échelle 0,6 → 0,8), bombardement 41 → 52 (échelle 0,6). Les 60 i/s n'y sont pas atteints.

`RASP_INTEL=1` ne choisit pas la puce Intel sur cette machine (le jeu demande la carte rapide) : il faut lancer Chrome avec `--use-adapter-luid=<haut>,<bas>`, valeur `AdapterLuid` lue dans `HKLM\SOFTWARE\Microsoft\DirectX`.

# Sixième lot : plus dur, plus grand, plus modulable

- **Vue** : champ de vision de l'arme élargi, place réglée arme par arme (`VUE`), crosses de la M4 et du FAL affinées à l'écran (`CROSSE`), recul visuel réduit en visée.
- **Dégâts** : une balle dans la tête tue (plomb de chasse : sous 18 m ; le casque du joueur le protège encore en Recrue) ; torse x 1,3 (`TORSE`).
- **Artillerie** : camion 155 mm 6,5 -> 14 s entre deux tirs, mise en batterie et vol de l'obus plus longs, barrage toutes les 65 à 110 s au lieu de 26 à 48, mortier 2,8 -> 5 s ; bots ralentis en proportion.
- **Ouvrages** : dents de dragon, mur en T, casemate, poste d'observation, tranchée express. Les bots posent tout sauf le poste d'observation.
- **Carte** : cinq secteurs en Conquête à tout effectif (réglage « Carte »). L'attaque / défense en petit effectif garde la carte compacte.
- **Bots** : postes choisis près des murs, pause à l'abri après un découvert, et montée à l'étage des immeubles par l'escalier (`Bot.grimpe`, `etage`, `monte`).
- **Soldats** : pièces d'équipement affichées selon la classe et le soldat, quatre teintes de treillis et de matériel (`tenue`), sans commande de dessin en plus.
- **Épaves civiles** : berline et fourgon de plusieurs couleurs, rouillés, à la place de la voiture noire.

Bots seuls, 10 contre 10, parties de 10 min : avant 3 parties, après 3 puis 4 parties. La carte a changé aussi, l'écart ne vient donc pas que des bots.

| | Avant | Après |
|---|---|---|
| Temps à découvert | 8,2 à 9,5 % | 3,8 à 4,8 % |
| À découvert au contact | 9,1 à 11,9 % | 5,5 à 6,4 % |
| À l'étage | 0,8 à 1,5 % | 2,9 à 4,6 % |
| Dans ou contre un bâtiment | 11 à 19 % | 20 à 29 % |

Équilibre sur les 4 dernières parties, cinq secteurs cumulés : 10 580 relevés bleus, 11 320 rouges.

Haute, 1920x1080, une mesure de 3 s par scène, carte graphique chaude (environ 950 MHz) :

| Scène | 10c10, grande carte | 32c32 |
|---|---|---|
| Tranchée | 130 i/s | 141 i/s |
| Village | 96 | 105 |
| Combat | 96 | 122 |
| Bombardement | 115 | 111 |
| Lunette | 100 | 89 |
| Char | 116 | 114 |

Des images isolées de 20 à 60 ms restent (jusqu'à 6 % au-dessus de 16,7 ms à la lunette).
