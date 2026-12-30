package com.kartouche.offline;

import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

/**
 * MainActivity Capacitor exposant le pont Bluetooth / Nearby Connections
 * et la vérification automatique de mise à jour APK en Wi-Fi au jeu Kartouche.
 * Ne remplace jamais le BridgeWebViewClient pour préserver le chargement hors ligne Capacitor.
 */
public class MainActivity extends BridgeActivity {
    private NearbyBridgePlugin nearbyBridge;
    private ApkUpdater apkUpdater;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView webView = getBridge().getWebView();
        nearbyBridge = new NearbyBridgePlugin(this, webView);
        apkUpdater = new ApkUpdater(this, webView);

        // Interfaces natives accessibles par src/game/localSync.ts et src/game/apkUpdate.ts
        webView.addJavascriptInterface(nearbyBridge, "_KartoucheNearbyRaw");
        webView.addJavascriptInterface(apkUpdater, "_KartoucheUpdaterRaw");

        final String injectBridgeJs =
            "(function() {" +
            "  if (window._KartoucheNearbyRaw && !window.KartoucheNativeBridge) {" +
            "    window.KartoucheNativeBridge = {" +
            "      transport: 'nearby-connections'," +
            "      startHost: function(r, n) { window._KartoucheNearbyRaw.startHost(String(r || 'VOL404'), String(n || 'Hôte')); }," +
            "      startJoin: function(r, n) { window._KartoucheNearbyRaw.startJoin(String(r || 'VOL404'), String(n || 'Invité')); }," +
            "      send: function(p) { window._KartoucheNearbyRaw.send(String(p || '')); }," +
            "      disconnect: function() { window._KartoucheNearbyRaw.disconnect(); }" +
            "    };" +
            "  }" +
            "  if (window._KartoucheUpdaterRaw && !window.KartoucheUpdater) {" +
            "    window.KartoucheUpdater = {" +
            "      checkNow: function() { window._KartoucheUpdaterRaw.checkNow(); }," +
            "      installUpdate: function() { window._KartoucheUpdaterRaw.installUpdate(); }," +
            "      getVersion: function() { return String(window._KartoucheUpdaterRaw.getVersion() || ''); }," +
            "      hasPendingUpdate: function() { return Boolean(window._KartoucheUpdaterRaw.hasPendingUpdate()); }," +
            "      isWifiConnected: function() { return Boolean(window._KartoucheUpdaterRaw.isWifiConnected()); }" +
            "    };" +
            "  }" +
            "})();";

        webView.post(() -> {
            webView.evaluateJavascript(injectBridgeJs, null);
            apkUpdater.checkOnWifi(false);
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        if (apkUpdater != null) {
            apkUpdater.checkOnWifi(false);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (nearbyBridge != null) {
            nearbyBridge.onRequestPermissionsResult(requestCode, grantResults);
        }
    }

    @Override
    public void onDestroy() {
        if (apkUpdater != null) {
            apkUpdater.shutdown();
        }
        if (nearbyBridge != null) {
            nearbyBridge.cleanup();
        }
        super.onDestroy();
    }
}
