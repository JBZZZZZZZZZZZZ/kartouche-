package com.kartouche.offline;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Vérificateur et téléchargeur de mise à jour APK strictement réservé au Wi-Fi.
 * Sécurité renforcée :
 *  - HTTPS uniquement + liste blanche d'hôtes GitHub (y compris sur les redirections)
 *  - Vérification stricte de l'empreinte SHA-256 annoncée dans version.json
 *  - Vérification du nom de paquet, du versionCode et de la signature cryptographique
 *    identique à l'application déjà installée avant de proposer l'installation.
 */
public class ApkUpdater {
    private static final long CHECK_INTERVAL_MS = 10L * 60L * 1000L; // 10 minutes
    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 30_000;
    private static final int MAX_MANIFEST_BYTES = 64 * 1024;
    private static final long MAX_APK_BYTES = 150L * 1024L * 1024L;

    private static final Set<String> ALLOWED_HOSTS = new HashSet<>(Arrays.asList(
        "github.com",
        "objects.githubusercontent.com",
        "github-releases.githubusercontent.com",
        "release-assets.githubusercontent.com"
    ));

    private final Activity activity;
    private final WebView webView;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean busy = new AtomicBoolean(false);

    private volatile long lastCheckAt = 0L;
    private volatile File pendingApk = null;
    private volatile int pendingVersionCode = 0;
    private volatile String pendingVersionName = "";

    public ApkUpdater(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    /** Retourne true si la connexion active passe par le Wi-Fi. */
    public boolean isOnWifi() {
        ConnectivityManager cm = (ConnectivityManager) activity.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network active = cm.getActiveNetwork();
        if (active == null) return false;
        NetworkCapabilities caps = cm.getNetworkCapabilities(active);
        return caps != null
            && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
            && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    /** Retourne true si la connexion active dispose d'Internet (Wi-Fi, 4G/5G ou Ethernet). */
    public boolean isOnConnectedNetwork() {
        ConnectivityManager cm = (ConnectivityManager) activity.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network active = cm.getActiveNetwork();
        if (active == null) return false;
        NetworkCapabilities caps = cm.getNetworkCapabilities(active);
        return caps != null
            && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
    }

    private String getNetworkLabel() {
        return isOnWifi() ? "Wi-Fi" : "4G/mobile";
    }

    private static boolean isAllowedHttpsUrl(String urlStr) {
        if (urlStr == null || urlStr.isEmpty()) return false;
        try {
            URL url = new URL(urlStr);
            if (!"https".equalsIgnoreCase(url.getProtocol())) return false;
            String host = url.getHost();
            return host != null && ALLOWED_HOSTS.contains(host.toLowerCase(Locale.ROOT));
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean isValidSha256Hex(String value) {
        if (value == null || value.length() != 64) return false;
        for (int i = 0; i < 64; i++) {
            char c = value.charAt(i);
            boolean hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
            if (!hex) return false;
        }
        return true;
    }

    private static String toHexLower(byte[] bytes) {
        char[] hexChars = "0123456789abcdef".toCharArray();
        char[] out = new char[bytes.length * 2];
        for (int i = 0; i < bytes.length; i++) {
            int v = bytes[i] & 0xFF;
            out[i * 2] = hexChars[v >>> 4];
            out[i * 2 + 1] = hexChars[v & 0x0F];
        }
        return new String(out);
    }

    private static String sanitizeVersionName(String raw, int fallbackCode) {
        if (raw == null || raw.isEmpty()) return "1.0." + fallbackCode;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < raw.length() && sb.length() < 32; i++) {
            char c = raw.charAt(i);
            if ((c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
                || c == '.' || c == '-' || c == '_') {
                sb.append(c);
            }
        }
        return sb.length() > 0 ? sb.toString() : "1.0." + fallbackCode;
    }

    private static long extractVersionCode(PackageInfo info) {
        if (info == null) return 0L;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return info.getLongVersionCode();
        }
        //noinspection deprecation
        return info.versionCode;
    }

    private int getInstalledVersionCode() {
        try {
            PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return (int) extractVersionCode(info);
        } catch (Exception ignored) {
            return 0;
        }
    }

    private String getInstalledVersionName() {
        try {
            PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return info.versionName != null ? info.versionName : "1.0.0";
        } catch (Exception ignored) {
            return "1.0.0";
        }
    }

    private byte[] getSigningCertDigest(PackageInfo info) {
        if (info == null) return null;
        try {
            Signature[] sigs;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                SigningInfo si = info.signingInfo;
                if (si == null) return null;
                sigs = si.hasMultipleSigners()
                    ? si.getApkContentsSigners()
                    : si.getSigningCertificateHistory();
            } else {
                //noinspection deprecation
                sigs = info.signatures;
            }
            if (sigs == null || sigs.length != 1) return null;
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return md.digest(sigs[0].toByteArray());
        } catch (Exception ignored) {
            return null;
        }
    }

    private String verifyDownloadedApkWithReason(File apkFile, int expectedVersionCode) {
        try {
            PackageManager pm = activity.getPackageManager();
            int flag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;

            PackageInfo installedInfo = pm.getPackageInfo(activity.getPackageName(), flag);
            PackageInfo archiveInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flag);
            if (archiveInfo == null) return "invalid";

            // 1. Même identifiant de paquet
            if (!activity.getPackageName().equals(archiveInfo.packageName)) return "invalid";

            // 2. Version strictement supérieure et conforme au manifeste
            long installedCode = extractVersionCode(installedInfo);
            long archiveCode = extractVersionCode(archiveInfo);
            if (archiveCode <= installedCode || archiveCode != expectedVersionCode) return "invalid";

            // 3. Signature cryptographique strictement identique à l'app installée
            byte[] installedDigest = getSigningCertDigest(installedInfo);
            byte[] archiveDigest = getSigningCertDigest(archiveInfo);
            if (installedDigest == null || archiveDigest == null) return "signature-mismatch";
            return MessageDigest.isEqual(installedDigest, archiveDigest) ? "ok" : "signature-mismatch";
        } catch (Exception ignored) {
            return "invalid";
        }
    }

    private boolean verifyDownloadedApk(File apkFile, int expectedVersionCode) {
        return "ok".equals(verifyDownloadedApkWithReason(apkFile, expectedVersionCode));
    }

    private static String escapeJsString(String raw) {
        if (raw == null) return "";
        return raw
            .replace("\\", "\\\\")
            .replace("'", "\\'")
            .replace("\r", " ")
            .replace("\n", " ");
    }

    private String getManifestUrl() {
        int resId = activity.getResources().getIdentifier("apk_update_manifest_url", "string", activity.getPackageName());
        if (resId == 0) return "";
        String value = activity.getString(resId);
        return value != null ? value.trim() : "";
    }

    public void checkOnWifi(boolean force) {
        if (!isOnConnectedNetwork()) {
            if (force) {
                notifyWebStatus("no-network", "Connectez-vous au Wi-Fi ou en 4G pour vérifier.", 0, "");
            }
            return;
        }
        String manifestUrl = getManifestUrl();
        if (!isAllowedHttpsUrl(manifestUrl)) {
            if (force) {
                notifyWebStatus("error", "URL de mise à jour non configurée.", 0, "");
            }
            return;
        }

        if (pendingApk != null && pendingApk.exists() && pendingVersionCode > getInstalledVersionCode()) {
            notifyWebUpdateReady(pendingVersionCode, pendingVersionName);
            if (!force) return;
        }

        long now = System.currentTimeMillis();
        if (!force && now - lastCheckAt < CHECK_INTERVAL_MS) {
            return;
        }

        if (!busy.compareAndSet(false, true)) {
            if (force) {
                notifyWebStatus("checking", "Vérification déjà en cours…", 0, "");
            }
            return;
        }
        lastCheckAt = now;
        if (force) {
            notifyWebStatus("checking", "Vérification sur GitHub (" + getNetworkLabel() + ")…", 0, "");
        }

        executor.execute(() -> {
            File partApk = null;
            try {
                String jsonText = fetchText(manifestUrl);
                if (jsonText == null || jsonText.isEmpty()) {
                    if (force) {
                        notifyWebStatus("error", "Impossible de lire version.json sur GitHub.", 0, "");
                    }
                    return;
                }

                JSONObject manifest = new JSONObject(jsonText);
                int remoteCode = manifest.optInt("versionCode", 0);
                String remoteName = sanitizeVersionName(manifest.optString("versionName", ""), remoteCode);
                String apkUrl = manifest.optString("apkUrl", "").trim();
                String expectedSha256 = manifest.optString("sha256", "").trim().toLowerCase(Locale.ROOT);

                int installedCode = getInstalledVersionCode();
                String installedName = getInstalledVersionName();
                if (remoteCode <= installedCode) {
                    if (force) {
                        notifyWebStatus("up-to-date", "Déjà à jour (v" + installedName + ").", installedCode, installedName);
                    }
                    return;
                }
                if (!isAllowedHttpsUrl(apkUrl) || !isValidSha256Hex(expectedSha256)) {
                    if (force) {
                        notifyWebStatus("error", "Manifeste de mise à jour invalide.", remoteCode, remoteName);
                    }
                    return;
                }

                // Vérifie que la connexion (Wi-Fi ou 4G) est toujours active avant le téléchargement
                if (!isOnConnectedNetwork()) {
                    if (force) {
                        notifyWebStatus("no-network", "Connexion interrompue avant téléchargement.", remoteCode, remoteName);
                    }
                    return;
                }

                notifyWebStatus("downloading", "Téléchargement v" + remoteName + " (" + getNetworkLabel() + ")…", remoteCode, remoteName);

                File updatesDir = new File(activity.getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    notifyWebStatus("error", "Stockage cache indisponible.", remoteCode, remoteName);
                    return;
                }

                File targetApk = new File(updatesDir, "Kartouche-update.apk");
                partApk = new File(updatesDir, "Kartouche-update.apk.part");
                if (partApk.exists()) //noinspection ResultOfMethodCallIgnored
                    partApk.delete();

                String actualSha256 = downloadFileAndComputeSha256(apkUrl, partApk);
                if (actualSha256 == null || !partApk.exists() || partApk.length() < 100_000L) {
                    safeDelete(partApk);
                    notifyWebStatus("error", "Téléchargement incomplet.", remoteCode, remoteName);
                    return;
                }

                // 1. Contrôle d'intégrité SHA-256 à temps constant
                if (!MessageDigest.isEqual(
                    expectedSha256.getBytes(StandardCharsets.US_ASCII),
                    actualSha256.getBytes(StandardCharsets.US_ASCII)
                )) {
                    safeDelete(partApk);
                    notifyWebStatus("error", "Vérification SHA-256 échouée.", remoteCode, remoteName);
                    return;
                }

                // 2. Contrôle paquet, version et signature identique à l'app installée
                String verifyResult = verifyDownloadedApkWithReason(partApk, remoteCode);
                if (!"ok".equals(verifyResult)) {
                    safeDelete(partApk);
                    if ("signature-mismatch".equals(verifyResult)) {
                        notifyWebStatus(
                            "signature-mismatch",
                            "v" + remoteName + " trouvée mais signature différente (mode debug). Installez-la depuis GitHub Releases.",
                            remoteCode,
                            remoteName
                        );
                    } else {
                        notifyWebStatus("error", "APK téléchargé invalide.", remoteCode, remoteName);
                    }
                    return;
                }

                if (targetApk.exists()) //noinspection ResultOfMethodCallIgnored
                    targetApk.delete();
                if (!partApk.renameTo(targetApk)) {
                    safeDelete(partApk);
                    notifyWebStatus("error", "Impossible d'enregistrer la mise à jour.", remoteCode, remoteName);
                    return;
                }

                pendingApk = targetApk;
                pendingVersionCode = remoteCode;
                pendingVersionName = remoteName;
                notifyWebUpdateReady(remoteCode, remoteName);
            } catch (Exception ignored) {
                safeDelete(partApk);
                if (force) {
                    notifyWebStatus("error", "Erreur réseau lors de la vérification.", 0, "");
                }
            } finally {
                busy.set(false);
            }
        });
    }

    private static void safeDelete(File f) {
        if (f != null && f.exists()) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
    }

    private String fetchText(String urlStr) throws Exception {
        HttpURLConnection conn = openConnectionFollowingRedirects(urlStr);
        if (conn == null) return null;
        try {
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) return null;
            try (InputStream in = new BufferedInputStream(conn.getInputStream());
                 ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[4096];
                int n;
                int total = 0;
                while ((n = in.read(buf)) != -1) {
                    total += n;
                    if (total > MAX_MANIFEST_BYTES) return null;
                    out.write(buf, 0, n);
                }
                return out.toString(StandardCharsets.UTF_8.name());
            }
        } finally {
            conn.disconnect();
        }
    }

    private String downloadFileAndComputeSha256(String urlStr, File dest) throws Exception {
        HttpURLConnection conn = openConnectionFollowingRedirects(urlStr);
        if (conn == null) return null;
        try {
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) return null;
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            try (InputStream in = new BufferedInputStream(conn.getInputStream());
                 FileOutputStream out = new FileOutputStream(dest)) {
                byte[] buf = new byte[16 * 1024];
                int n;
                long total = 0L;
                while ((n = in.read(buf)) != -1) {
                    if (!isOnConnectedNetwork()) {
                        return null;
                    }
                    total += n;
                    if (total > MAX_APK_BYTES) {
                        return null;
                    }
                    md.update(buf, 0, n);
                    out.write(buf, 0, n);
                }
                out.flush();
                return toHexLower(md.digest());
            }
        } finally {
            conn.disconnect();
        }
    }

    private HttpURLConnection openConnectionFollowingRedirects(String urlStr) throws Exception {
        String current = urlStr;
        for (int hops = 0; hops < 5; hops++) {
            if (!isAllowedHttpsUrl(current)) return null;
            URL url = new URL(current);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("Accept", "application/json, application/vnd.android.package-archive, */*");
            conn.setRequestProperty("User-Agent", "Kartouche-Android-Updater");
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == 307
                || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (!isAllowedHttpsUrl(loc)) return null;
                current = loc;
                continue;
            }
            return conn;
        }
        return null;
    }

    private void notifyWebStatus(String status, String message, int versionCode, String versionName) {
        final String safeStatus = escapeJsString(status);
        final String safeMsg = escapeJsString(message);
        final String safeName = sanitizeVersionName(versionName, versionCode);
        final String js = "window.dispatchEvent(new CustomEvent('kartouche:apk-update-status',{detail:{status:'"
            + safeStatus + "',message:'" + safeMsg + "',versionCode:" + versionCode
            + ",versionName:'" + escapeJsString(safeName) + "'}}));";
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private void notifyWebUpdateReady(int versionCode, String versionName) {
        final String safeName = sanitizeVersionName(versionName, versionCode);
        final String js = "window.dispatchEvent(new CustomEvent('kartouche:apk-update-ready',{detail:{versionCode:"
            + versionCode + ",versionName:'" + escapeJsString(safeName) + "'}}));"
            + "window.dispatchEvent(new CustomEvent('kartouche:apk-update-status',{detail:{status:'ready',message:'MAJ v"
            + escapeJsString(safeName) + " prête !',versionCode:" + versionCode
            + ",versionName:'" + escapeJsString(safeName) + "'}}));";
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(js, null);
            }
        });
    }

    public void launchInstaller() {
        mainHandler.post(() -> {
            File apk = pendingApk;
            if (apk == null || !apk.exists()) {
                notifyWebStatus("error", "Aucune mise à jour prête.", 0, "");
                return;
            }
            // Revérifie une dernière fois la signature juste avant d'ouvrir l'installateur système
            String verifyResult = verifyDownloadedApkWithReason(apk, pendingVersionCode);
            if (!"ok".equals(verifyResult)) {
                safeDelete(apk);
                pendingApk = null;
                notifyWebStatus(
                    "signature-mismatch".equals(verifyResult) ? "signature-mismatch" : "error",
                    "signature-mismatch".equals(verifyResult)
                        ? "Signature différente : installez l'APK manuellement sur GitHub."
                        : "APK invalide, relancez la vérification.",
                    pendingVersionCode,
                    pendingVersionName
                );
                return;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !activity.getPackageManager().canRequestPackageInstalls()) {
                Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(permIntent);
                return;
            }

            Uri apkUri = FileProvider.getUriForFile(
                activity,
                activity.getPackageName() + ".fileprovider",
                apk
            );
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
        });
    }

    public void notifyIfPending() {
        if (pendingApk != null && pendingApk.exists() && pendingVersionCode > getInstalledVersionCode()) {
            notifyWebUpdateReady(pendingVersionCode, pendingVersionName);
        }
    }

    public void shutdown() {
        executor.shutdownNow();
    }

    @JavascriptInterface
    public void checkNow() {
        checkOnWifi(true);
    }

    @JavascriptInterface
    public void installUpdate() {
        launchInstaller();
    }

    @JavascriptInterface
    public String getVersion() {
        return getInstalledVersionName();
    }

    @JavascriptInterface
    public boolean hasPendingUpdate() {
        return pendingApk != null && pendingApk.exists() && pendingVersionCode > getInstalledVersionCode();
    }

    @JavascriptInterface
    public boolean isWifiConnected() {
        return isOnWifi();
    }
}
