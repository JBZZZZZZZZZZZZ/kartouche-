package com.kartouche.offline;

import android.os.Build;
import android.os.Bundle;
import android.content.pm.ActivityInfo;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * MainActivity Capacitor exposant le pont Bluetooth / Nearby Connections,
 * la vérification automatique de mise à jour APK en Wi-Fi, et le plein écran
 * immersif (barres de navigation et de statut Android masquées).
 * Ne remplace jamais le BridgeWebViewClient pour préserver le chargement hors ligne Capacitor.
 */
public class MainActivity extends BridgeActivity {
    private NearbyBridgePlugin nearbyBridge;
    private ApkUpdater apkUpdater;

    private void enableImmersiveMode() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        View decorView = getWindow().getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decorView);
        if (controller != null) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
        }
        // Legacy fallback flags for older Android WebView / OEM ROMs
        decorView.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Keep Kartouche in portrait: phone tilt must never rotate the game view.
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        enableImmersiveMode();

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
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveMode();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        enableImmersiveMode();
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
