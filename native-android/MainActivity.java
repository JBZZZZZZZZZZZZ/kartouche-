package com.kartouche.offline;

import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

/**
 * MainActivity Capacitor exposant le pont Bluetooth / Nearby Connections au jeu Kartouche.
 * Ne remplace jamais le BridgeWebViewClient pour préserver le chargement hors ligne Capacitor.
 */
public class MainActivity extends BridgeActivity {
    private NearbyBridgePlugin nearbyBridge;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView webView = getBridge().getWebView();
        nearbyBridge = new NearbyBridgePlugin(this, webView);

        // Interface native persistante accessible par src/game/localSync.ts
        webView.addJavascriptInterface(nearbyBridge, "_KartoucheNearbyRaw");

        final String injectBridgeJs =
            "(function() {" +
            "  if (!window._KartoucheNearbyRaw || window.KartoucheNativeBridge) return;" +
            "  window.KartoucheNativeBridge = {" +
            "    transport: 'nearby-connections'," +
            "    startHost: function(r, n) { window._KartoucheNearbyRaw.startHost(String(r || 'VOL404'), String(n || 'Hôte')); }," +
            "    startJoin: function(r, n) { window._KartoucheNearbyRaw.startJoin(String(r || 'VOL404'), String(n || 'Invité')); }," +
            "    send: function(p) { window._KartoucheNearbyRaw.send(String(p || '')); }," +
            "    disconnect: function() { window._KartoucheNearbyRaw.disconnect(); }" +
            "  };" +
            "})();";

        webView.post(() -> webView.evaluateJavascript(injectBridgeJs, null));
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
        if (nearbyBridge != null) {
            nearbyBridge.cleanup();
        }
        super.onDestroy();
    }
}
