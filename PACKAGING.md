# Empaquetage Hors Ligne — Kartouche (Android APK / Bluetooth local)

Ce dépôt inclut :
1. **Une compilation automatique de l’APK dans le cloud** (`.github/workflows/build-apk.yml`) — **aucun ordinateur ni Android Studio requis**.
2. **Le pont natif Bluetooth / Wi-Fi Direct hors ligne** en **Java pur** (`native-android/`), basé sur **Google Play Services Nearby Connections** (`Strategy.P2P_STAR` avec relais hôte).
3. **La synchronisation temps réel branchée dans le jeu** (`src/game/localSync.ts`, `src/game/KartEngine.ts`, `src/App.tsx`) : départ synchronisé (`race:start`), positions/vitesses/dérapages à 20 Hz par joueur (`kart:state`) et objets/projectiles partagés (`item:event`).

---

## Méthode 1 (sans ordinateur, depuis le téléphone) — GitHub Actions

1. **Synchroniser** ce projet vers votre dépôt GitHub (bouton GitHub dans AI Studio).
2. Ouvrir votre dépôt GitHub sur votre téléphone → onglet **Actions**.
   - Le workflow **Build Android APK (Kartouche)** se lance automatiquement à chaque envoi sur `main` (ou appuyez sur **Run workflow** pour le relancer manuellement).
3. Attendre ~3 à 5 minutes jusqu’à la coche verte.
4. Aller dans **Releases** sur votre dépôt GitHub et toucher directement **`Kartouche-debug.apk`** pour le télécharger (sans dézipper).
5. Ouvrir le fichier `.apk` téléchargé et autoriser l’installation depuis le navigateur / fichiers pour installer **Kartouche**.

> Astuce : l’APK est aussi disponible dans les **Artifacts** de l’onglet **Actions** (`kartouche-debug-apk`).

---

## Méthode 2 (locale sur ordinateur, optionnelle)

Si vous souhaitez compiler localement avec Android Studio :

```bash
git pull origin main
npm install
npm run build
npm install @capacitor/core@7 @capacitor/cli@7 @capacitor/android@7
npx cap add android
```

Puis :
1. Copier `native-android/NearbyBridgePlugin.java` et `native-android/MainActivity.java` dans `android/app/src/main/java/com/kartouche/offline/`.
2. Coller le contenu de `native-android/AndroidManifest-permissions.xml` dans `android/app/src/main/AndroidManifest.xml` (avant `<application>`).
3. Ajouter la ligne de `native-android/build-gradle-deps.txt` dans `android/app/build.gradle` (bloc `dependencies { ... }`).
4. Lancer `npx cap sync android && npx cap open android`, puis **Build → Build APK(s)**.

---

## Jouer entre plusieurs téléphones sans Internet

1. Sur chaque téléphone, ouvrir **Kartouche → Joueurs & Appareils**.
2. Choisir le **même code de partie** (ex. `VOL404`) et sélectionner quel **Appareil** correspond à chaque téléphone (ex. 4 joueurs sur 3 téléphones).
3. Sur le premier téléphone, appuyer sur **Héberger en local** et accepter les permissions Bluetooth / Appareils à proximité.
4. Sur les autres téléphones, appuyer sur **Rejoindre**.
5. Dès que les appareils apparaissent comme reliés, l’hôte lance **Grand Prix**, **Course Libre** ou **Bataille** — tous les téléphones démarrent ensemble automatiquement.

---

## Mise à jour automatique de l’APK en Wi-Fi (sécurisée par signature + SHA-256)

- Chaque compilation GitHub Actions publie l’APK (`Kartouche.apk` si signé, sinon `Kartouche-debug.apk`) et **`version.json`** (incluant son empreinte **SHA-256**) sous le même tag **`latest-apk`**.
- Au lancement ou retour au premier plan, l’APK Android vérifie **uniquement en Wi-Fi** (jamais en 4G/5G) et télécharge uniquement depuis `github.com` / `githubusercontent.com` en HTTPS.
- Avant d’afficher le bouton **« Installer MAJ »**, l’application vérifie **3 éléments** :
  1. l’empreinte **SHA-256** exacte du fichier téléchargé,
  2. le nom de paquet (`com.kartouche.offline`) et un numéro de version supérieur,
  3. la **signature cryptographique identique** à l’APK déjà installé.

### Configurer la clé de signature fixe (Secrets GitHub)

1. Générer la clé **une seule fois** (depuis un terminal — sur téléphone via **GitHub Codespaces** ou **Termux**, ou sur ordinateur) :
   ```bash
   keytool -genkeypair -v -keystore kartouche.jks -alias kartouche -keyalg RSA -keysize 2048 -validity 10000
   base64 -w 0 kartouche.jks
   ```
   *(Sur macOS, utiliser `base64 -i kartouche.jks | tr -d '\n'`.)*
2. Sur GitHub → votre dépôt → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**, ajouter ces **4 secrets** :
   - `ANDROID_KEYSTORE_BASE64` : la longue ligne retournée par `base64`
   - `ANDROID_KEYSTORE_PASSWORD` : le mot de passe du keystore choisi à l’étape 1
   - `ANDROID_KEY_ALIAS` : `kartouche`
   - `ANDROID_KEY_PASSWORD` : le mot de passe de la clé (souvent identique au précédent)
3. Relancer **Build Android APK (Kartouche)** : GitHub génère désormais **`Kartouche.apk`** signé avec votre clé fixe. Conservez une copie privée de `kartouche.jks` et du mot de passe (sans eux, vous ne pourrez plus publier de mise à jour par-dessus l’existant sans réinstaller).
