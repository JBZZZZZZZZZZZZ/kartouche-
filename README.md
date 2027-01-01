# Kartouche

Kartouche est un jeu de course de kart arcade en 3D, conçu pour le navigateur et Android. Le jeu privilégie une conduite accessible, les dérapages et mini-turbos, les objets, les raccourcis et les circuits en relief. La progression et les réglages sont conservés localement.

## Fonctionnalités

- Courses arcade, Grand Prix, contre-la-montre et modes Bataille.
- Plusieurs circuits à thèmes, avec virages relevés, bosses, tremplins, tunnels, zones de terrain et raccourcis.
- Plusieurs archétypes de véhicules : kart léger, moto, buggy, quad, aéroglisseur et bolide.
- Dérapages, mini-turbos, figures, pièces, objets offensifs et défensifs.
- Écran partagé sur un même appareil.
- Préparation de parties locales entre appareils Android avec Nearby Connections.
- Sauvegarde locale de la carrière, des réglages et des records.
- Version web installable (PWA) et application Android Capacitor.

## Technologies

- React et TypeScript
- Three.js pour le rendu 3D
- Vite pour le développement et la compilation web
- Workbox / vite-plugin-pwa pour le cache et l'installation PWA
- Capacitor 7 pour l'enveloppe Android générée en CI
- Java pour les ponts Android Nearby Connections et mise à jour APK

## Développement web

### Prérequis

- Node.js 22
- npm

### Installation

```bash
npm install --legacy-peer-deps
```

### Démarrer le serveur de développement

```bash
npm run dev
```

Vite démarre sur le port **3000**. L'interface est en français.

### Vérifications locales

```bash
# Vérification TypeScript
npm run lint

# Tests unitaires
npm test

# Compilation web et PWA
npm run build

# Prévisualisation du build de production
npm run preview
```

Le build web est généré dans `dist/`. La PWA met en cache les ressources de l'application pour permettre de rejouer hors connexion après le premier chargement et la mise en cache des ressources nécessaires.

## Contrôles

### Clavier — joueur 1

| Action | Touche |
|---|---|
| Accélérer | Flèche haut |
| Freiner / marche arrière | Flèche bas |
| Tourner | Flèches gauche / droite |
| Déraper / saut selon le véhicule | Espace ou Maj |
| Utiliser un objet | E ou Entrée |
| Revenir sur la piste | R |

En partie solo au clavier, W/A/Q/D/S sont également acceptées pour conduire. F et X peuvent aussi servir à utiliser un objet.

### Clavier — joueur 2 en écran partagé

| Action | Touche |
|---|---|
| Accélérer | Z ou W |
| Freiner | S |
| Tourner | Q/A et D |
| Déraper | X |
| Utiliser un objet | F |
| Revenir sur la piste | V |

### Affichage mobile

Le jeu reste verrouillé en portrait sur Android. La caméra de course conserve un horizon vertical fixe : les dérapages et les mouvements du kart ne font pas pivoter toute l'image.

## Commandes générales

| Action | Touche |
|---|---|
| Mettre en pause / reprendre | Échap ou P |
| Changer la caméra | C |
| Activer / couper le son | M |

Sur écran tactile, utiliser le joystick et les boutons affichés à l'écran. L'accélération automatique et l'aide au braquage peuvent être activées dans les réglages.

## Application Android et APK

L'identifiant Android de l'application est **`com.kartouche.offline`**. La configuration Capacitor se trouve dans `capacitor.config.json`.

Le projet Android natif n'est pas conservé comme source générée dans le dépôt : le workflow GitHub Actions le recrée à partir de la compilation web, des fichiers de `native-android/` et de Capacitor.

### Générer un APK avec GitHub Actions

1. Ouvrir l'onglet **Actions** du dépôt.
2. Lancer **Build Android APK (Kartouche)** avec **Run workflow**, ou pousser/merger les changements sur `main` / `master`.
3. Ouvrir l'exécution terminée.
4. Télécharger l'artefact **kartouche-apk**.

La branche de revue `fix/gameplay-video-review` déclenche également une compilation de contrôle : elle produit un artefact téléchargeable, mais ne publie pas la release `latest-apk`. La publication reste réservée à `main` / `master`.

L'artefact contient l'APK et le manifeste `version.json`. Le nom de l'APK dépend de la configuration de signature :
- `Kartouche.apk` si la clé de signature permanente est disponible ;
- `Kartouche-debug.apk` sinon.

Le workflow publie également une release `latest-apk` lorsqu'il est exécuté depuis `main` ou `master`.

### Signature Android

Pour générer un APK Release compatible avec les mises à jour des installations existantes, configurer dans les secrets GitHub du dépôt les quatre secrets suivants :

- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

**Conserver la même clé de signature pour toutes les versions distribuées.** Ne pas remplacer ou régénérer le keystore entre deux mises à jour, sinon Android refusera l'installation par-dessus la version déjà installée.

Le workflow génère `version.json` avec le numéro de version, l'URL de l'APK, son empreinte SHA-256 et l'état de signature.

### Mise à jour intégrée

Sur Android, le pont natif de `native-android/ApkUpdater.java` :
- récupère le manifeste de mise à jour sur GitHub en HTTPS ;
- limite les téléchargements aux hôtes GitHub autorisés ;
- vérifie le SHA-256 de l'APK téléchargé ;
- vérifie le package, le numéro de version et le certificat de signature avant de proposer l'installation.

Android peut encore afficher une confirmation système avant l'installation d'une mise à jour provenant d'une source externe. Cette confirmation relève d'Android et ne peut pas être supprimée par le jeu.

## Multijoueur local Android

Les sources du pont Nearby Connections sont dans `native-android/NearbyBridgePlugin.java` et `native-android/MainActivity.java`. Elles permettent la découverte et l'échange de paquets de course entre appareils à proximité via les mécanismes Nearby de Google Play Services.

Les permissions Bluetooth et Wi-Fi Nearby sont déclarées dans `native-android/AndroidManifest-permissions.xml` puis injectées dans le manifeste Android généré par le workflow. Android peut demander l'autorisation de ces fonctions au premier lancement de la partie locale.

## Organisation du code

| Chemin | Rôle |
|---|---|
| `src/game/KartEngine.ts` | Boucle de jeu, rendu, caméra, HUD et orchestration de course |
| `src/game/physics.ts` | Accélération, direction, dérapages, collisions, chutes et récupération |
| `src/game/trackMath.ts` | Échantillonnage des circuits, géométrie logique et hauteur de piste |
| `src/game/sceneBuilder.ts` | Construction des routes, bordures, décors et éléments 3D |
| `src/game/trackModules.ts` | Raccourcis, canons, tremplins et modules de circuit |
| `src/game/localSync.ts` | Synchronisation des joueurs et des événements de course |
| `src/components/` | Interface React, menus et HUD |
| `native-android/` | Sources Java des ponts natifs Android |
| `.github/workflows/validate.yml` | Audit des dépendances, TypeScript, tests et build web |
| `.github/workflows/build-apk.yml` | Génération de l'APK Android et publication de la release |

## Qualité et validation

Le workflow **Validate Kartouche** lance, dans cet ordre :
1. installation des dépendances ;
2. audit de sécurité npm bloquant ;
3. vérification TypeScript ;
4. tests unitaires ;
5. compilation de production web/PWA.

Le workflow de validation ne génère pas d'APK. La génération Android est assurée séparément par **Build Android APK (Kartouche)**.

## Dépannage

- **Écran noir ou rendu très lent :** essayer un autre navigateur récent, fermer les applications lourdes et vérifier que l'accélération matérielle est disponible.
- **Contrôles tactiles inactifs :** vérifier que la page de course est au premier plan et qu'aucune boîte de dialogue Android ne recouvre le jeu.
- **Partie locale introuvable :** vérifier que les deux appareils ont accordé les permissions Bluetooth / appareils à proximité et que Nearby Connections est disponible.
- **Mise à jour APK refusée :** vérifier que l'APK provient bien de la release officielle et que la clé de signature n'a pas changé entre les versions.

---

Projet personnel — distribution prévue principalement pour jouer entre amis. Aucune publication sur Google Play n'est nécessaire pour lancer le jeu via le web/PWA ou installer l'APK directement.
