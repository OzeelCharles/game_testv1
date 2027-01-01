# Utiliser des assets gratuits de l'Asset Store Unity

Le jeu n'en a pas besoin et n'en contient aucun. Le téléchargement demande votre compte Unity : c'est à vous de le faire.

## Ce que permet la licence

- **Dans un autre moteur : oui.** « Unity Asset Store assets are not restricted to Unity projects » ([aide Unity](https://support.unity.com/hc/en-us/articles/34387186019988-Can-I-use-assets-from-the-Asset-Store-with-other-engines)), à condition de respecter l'[EULA](https://unity.com/legal/as-terms).
- **Jouer en local sur votre PC : convient.**
- **Publier le jeu sur une page web : non en l'état.** D'après la même aide, les joueurs ne doivent pas pouvoir extraire les fichiers bruts. Or une page web envoie les fichiers glTF et les textures tels quels au navigateur. Même problème pour un dépôt git public.
- **« Restricted Assets »** : conditions propres à chaque asset, qui priment sur l'EULA. À lire avant usage.

## Assets relevés

Pages ouvertes le 01/01/2027. Toutes affichent : gratuit, « Standard Unity Asset Store EULA », type « Extension Asset » (aucun « Restricted »).

| Asset | Éditeur | Taille | Remplacerait |
| --- | --- | --- | --- |
| [Weapons Pack - Realistic LowPoly](https://assetstore.unity.com/packages/3d/props/guns/weapons-pack-realistic-lowpoly-200967) | Maloke Games | 12,3 Mo | armes encore générées par le code |
| [FPS Gun Pack Vol. 1](https://assetstore.unity.com/packages/3d/props/guns/fps-gun-pack-vol-1-242429) | Heart State Games | 309,8 Mo | armes en vue subjective |
| [Free FPS Weapon - MP7](https://assetstore.unity.com/packages/3d/props/guns/free-fps-weapon-mp7-177246) | Delthor Games | 16,8 Mo | pistolet-mitrailleur |
| [Russian Military Vehicles LITE T90](https://assetstore.unity.com/packages/3d/vehicles/russian-military-vehicles-lite-t90-104569) | PackDev | 28,6 Mo | char |
| [Human Soldier Animations FREE](https://assetstore.unity.com/packages/3d/animations/human-soldier-animations-free-340690) | Kevin Iglesias | 17,3 Mo | mouvements (voir limite) |
| [Low Poly War Starter Pack](https://assetstore.unity.com/packages/3d/characters/low-poly-war-starter-pack-407930) | tt-3D | 0,6 Mo | soldats, style simplifié |
| [Military FREE - Low Poly](https://assetstore.unity.com/packages/3d/environments/military-free-low-poly-3d-models-pack-260358) | ithappy | 34,8 Mo | décor, style simplifié |

**Non vérifié** : contenu exact, format des fichiers, nombre de triangles et qualité, que les pages lues ne donnaient pas. La colonne « Remplacerait » se fonde sur le titre et les mots-clés. Les deux packs « low poly » risquent de jurer avec le style du jeu.

## Conversion

1. Dans Unity (gratuit) : Package Manager, *My Assets*, télécharger puis importer dans un projet vide.
2. Récupérer les modèles (souvent en FBX) et les textures dans le dossier `Assets` du projet.
3. Dans Blender : importer le FBX, appliquer les échelles, réduire au besoin (modificateur *Decimate*), rebrancher les textures, puis exporter en *glTF séparé (.gltf + .bin + textures)*. Les matériaux Unity ne suivent pas toujours.
4. Ranger le résultat dans `assets/unity/<nom>/`. Ce dossier est ignoré par git.
5. Le jeu ne charge pas ce dossier tout seul : il faut déclarer le modèle dans `src/assets.js`, et pour une arme dans `FILES` de `src/weapons.js`.

Limite : les soldats sont animés par calcul (cinématique inverse), pas par des clips. Des animations Unity demanderaient un nouveau système d'animation.
