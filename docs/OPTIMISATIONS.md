# Optimisations

Suite de `AUDIT_PERF.md`. Mesures du 31/12/2026 : RTX 5060 Laptop, 1920×1080, qualité Haute, synchro 144 Hz, 4 s par scène, ancienne et nouvelle version mesurées l'une après l'autre (`node tests/perf.mjs scenes --vsync --secs=4`).

## Avant → après, sur la RTX

| Scène | i/s moyen | 1 % low | Images > 16,7 ms | Pire image (ms) | JS par image (ms) | Appels de dessin | Triangles (M) |
|---|---|---|---|---|---|---|---|
| Tranchée | 144 → 144 | 111 → 105 | 0 → 0 % | 14 → 15 | 3,2 → 2,8 | 274 → 189 | 4,8 → 1,6 |
| Village, face au soleil | 144 → 143 | 89 → 73 | 0 → 0,17 % | 14 → 33 | 4,8 → 2,9 | 746 → 296 | 6,1 → 2,4 |
| Combat, 20 soldats | 140 → 142 | 43 → 55 | 0,52 → 0,17 % | 45 → 60 | 5,1 → 3,2 | 694 → 345 | 6,0 → 2,7 |
| Bombardement | 138 → 144 | 72 → 127 | 0,18 → 0 % | 17 → 9 | 5,3 → 3,3 | 708 → 362 | 6,0 → 2,7 |
| Lunette | 110 → 144 | 65 → 127 | 0,22 → 0 % | 18 → 10 | 3,8 → 2,9 | 561 → 302 | 5,6 → 3,2 |
| Char | 143 → 144 | 91 → 113 | 0 → 0 % | 12 → 12 | 4,9 → 3,4 | 747 → 378 | 6,1 → 2,7 |

- 0,17 % correspond à une seule image sur la fenêtre de 4 s : la pire image et le 1 % low varient beaucoup d'un passage à l'autre.
- GPU par image, sans synchro : combat 5,5 → 4,0 ms, bombardement 7,7 → 5,1 ms. « Avant » vient de l'audit, donc d'un autre passage.
- Particules en bombardement : 2,3 → 0,8 ms.

## Les 60 i/s constants sont-ils tenus ?

**En moyenne, très largement ; à l'image près, pas tout à fait.** Trois essais de partie continue :

| Essai | i/s | Images > 16,7 ms |
|---|---|---|
| 48 s | 144 | 1 (21 ms) |
| 40 s, juste après une mesure GPU | 131 puis 115 | 38 (42 ms au pire) |
| 36 s, avec relevé de charge | 144 | 1 (21 ms) |

La baisse du deuxième essai n'a pas été reproduite et sa cause n'est pas établie. D'autres programmes tournaient sur la machine.

## Appliqué

- **Lancement sur la RTX** : `jouer.bat` ouvre Chrome (sinon Edge) avec `--force_high_performance_gpu` et un profil réservé au jeu (`%LOCALAPPDATA%\Raspoutitsa`). Port occupé et double lancement gérés. Vérifié dans une vraie fenêtre avec Chrome ; Edge n'a pas été essayé (absent de la machine).
- **Puce intégrée détectée** : avertissement dans le menu, qualité Basse par défaut.
- **Gels au premier usage** : armes, outils, blindés, drone, fantômes et effets sont dessinés une fois pendant le chargement. Aucun programme graphique n'est plus compilé en jeu dans les scènes testées.
- **Gels de l'interface** : le premier affichage d'un panneau (celui du char, par exemple) bloquait jusqu'à 167 ms. L'interface est préchauffée de la même façon.
- **Appels de dessin divisés par deux** : accessoires instanciés, armes et épaves fusionnées, ombres lointaines supprimées, matériaux d'ombre partagés.
- **Sacs de sable et barbelés** : version allégée au loin et dans les ombres.
- **Fumées en demi-résolution** (sauf Ultra), recollées selon la profondeur.
- **Carte du HUD** redessinée par morceaux : 0,6 ms au plus, contre 17.
- **Résolution dynamique** fondée sur le temps GPU, sans baisse inutile quand le processeur limite.
- **Nouvelle bataille** : terrain, bâtiments et fortifications reviennent exactement à l'état d'origine, sans rechargement (0,3 à 0,6 s).

Captures avant/après comparées sur 8 vues : pas de perte visible en Haute.

## Puce Intel

Mesuré en Basse, avant le dernier lot : combat 41 → 47 i/s, bombardement 36 → 45, tranchée 57 → 57, à 60 % de résolution. **Les 60 i/s n'y sont pas tenus.** Le dernier lot n'a pas pu y être mesuré : Windows impose désormais la RTX à Chrome.

## Reste

- Une image de 50 à 76 ms apparaît parfois quand la scène d'essai « combat » fait réapparaître 19 soldats d'un coup.
- Sessions longues, batterie et autres navigateurs : non mesurés.
