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

Équilibre : sur 12 parties complètes entre bots, 5 victoires pour la Garde et 7 pour la Légion, en 6,4 à 12,4 min. C'est trop peu pour exclure un léger avantage.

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
