# Empaquetage Hors Ligne — Kartouche (Android APK / Bluetooth local)

Ce dépôt inclut déjà tout le nécessaire pour **jouer 100 % hors ligne entre plusieurs téléphones Android sans Internet** grâce à **Google Play Services Nearby Connections** (Bluetooth + Wi-Fi Direct automatique, topologie `P2P_STAR` avec relais hôte).

Les fichiers natifs prêts à copier se trouvent dans le dossier **`native-android/`** :
- `native-android/NearbyBridgePlugin.kt` — découverte, connexion, permissions Android 12+ et relais hôte
- `native-android/MainActivity.kt` — exposition directe du pont dans la WebView Capacitor
- `native-android/AndroidManifest-permissions.xml` — permissions Bluetooth et Wi-Fi à proximité
- `native-android/build-gradle-deps.txt` — dépendance Gradle Nearby Connections

Côté jeu, la synchronisation temps réel est **déjà branchée** (`src/game/localSync.ts`, `src/game/KartEngine.ts`, `src/App.tsx`) : lancement synchronisé (`race:start`), positions/vitesses/dérapages à 20 Hz par joueur (`kart:state`) et objets/projectiles partagés (`item:event`).

---

## 1. Récupérer le code depuis GitHub et compiler le jeu web

```bash
git pull origin main
npm install
npm run build
```

Le dossier `dist/` contient l’intégralité du jeu hors ligne.

---

## 2. Créer le projet Android avec Capacitor

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
```

---

## 3. Brancher le pont Bluetooth / Nearby Connections

1. **Copier les 2 fichiers Kotlin** dans le dossier Java/Kotlin généré par Capacitor :
   - `native-android/NearbyBridgePlugin.kt` → `android/app/src/main/java/com/kartouche/offline/NearbyBridgePlugin.kt`
   - `native-android/MainActivity.kt` → `android/app/src/main/java/com/kartouche/offline/MainActivity.kt` *(remplacer le fichier existant)*
   *(Si Android Studio a créé `MainActivity.java`, supprimez-le après avoir copié `MainActivity.kt`.)*

2. **Ajouter les permissions Bluetooth / Nearby** :
   - Ouvrir `android/app/src/main/AndroidManifest.xml`
   - Coller le contenu de `native-android/AndroidManifest-permissions.xml` à l’intérieur de `<manifest> ... </manifest>` (avant `<application>`).

3. **Ajouter la dépendance Gradle** :
   - Ouvrir `android/app/build.gradle`
   - Dans le bloc `dependencies { ... }`, ajouter la ligne de `native-android/build-gradle-deps.txt` :
     ```gradle
     implementation "com.google.android.gms:play-services-nearby:19.3.0"
     ```

---

## 4. Synchroniser et générer l’APK dans Android Studio

```bash
npx cap sync android
npx cap open android
```

Dans Android Studio :
1. Attendre la fin de la synchronisation Gradle (**Gradle Sync**).
2. Aller dans **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
3. Installer le fichier `android/app/build/outputs/apk/debug/app-debug.apk` sur chaque téléphone Android.

---

## 5. Jouer entre téléphones sans Internet

1. Sur chaque téléphone, ouvrir **Kartouche → Joueurs & Appareils**.
2. Choisir le **même code de partie** (ex. `VOL404`) et sélectionner quel **Appareil** correspond à chaque téléphone (ex. 4 joueurs sur 3 téléphones).
3. Sur le premier téléphone, appuyer sur **Héberger en local** (accepter les permissions Bluetooth / Appareils à proximité).
4. Sur les autres téléphones, appuyer sur **Rejoindre**.
5. Dès que le compteur affiche les appareils reliés, l’hôte lance **Grand Prix**, **Course Libre** ou **Bataille** — tous les téléphones démarrent ensemble automatiquement.

---

## Remarque navigateur / iOS

- Dans un **navigateur web / PWA**, le Bluetooth pair-à-pair n’est pas autorisé par le système : le menu affiche honnêtement *Mode hors ligne navigateur — sans Bluetooth direct*, et l’écran scindé local (2 à 4 joueurs) reste immédiatement jouable hors ligne.
- Sur **iOS**, il faudra un pont équivalent basé sur **Apple Multipeer Connectivity** (via Xcode sur macOS).
