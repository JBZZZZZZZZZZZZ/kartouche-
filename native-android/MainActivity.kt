package com.kartouche.offline

import android.os.Bundle
import android.webkit.WebView
import com.getcapacitor.BridgeActivity

/**
 * MainActivity Capacitor exposant le pont Bluetooth / Nearby Connections au jeu Kartouche.
 * À remplacer dans android/app/src/main/java/com/kartouche/offline/MainActivity.kt
 *
 * NOTE : On ne remplace jamais le BridgeWebViewClient de Capacitor pour préserver
 * le chargement des assets hors ligne depuis https://localhost.
 */
class MainActivity : BridgeActivity() {
    private var nearbyBridge: NearbyBridgePlugin? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val webView: WebView = bridge.webView
        val plugin = NearbyBridgePlugin(this, webView)
        nearbyBridge = plugin

        // Exposé dès le chargement de la WebView (persisté même après rechargement)
        webView.addJavascriptInterface(plugin, "_KartoucheNearbyRaw")

        // Enveloppe JS optionnelle (localSync.ts sait aussi lire _KartoucheNearbyRaw directement)
        val injectBridgeJs = """
            (function() {
              if (!window._KartoucheNearbyRaw || window.KartoucheNativeBridge) return;
              window.KartoucheNativeBridge = {
                transport: 'nearby-connections',
                startHost: function(roomCode, displayName) {
                  window._KartoucheNearbyRaw.startHost(String(roomCode || 'VOL404'), String(displayName || 'Hôte'));
                },
                startJoin: function(roomCode, displayName) {
                  window._KartoucheNearbyRaw.startJoin(String(roomCode || 'VOL404'), String(displayName || 'Invité'));
                },
                send: function(serializedPacket) {
                  window._KartoucheNearbyRaw.send(String(serializedPacket || ''));
                },
                disconnect: function() {
                  window._KartoucheNearbyRaw.disconnect();
                }
              };
            })();
        """.trimIndent()

        webView.post {
            webView.evaluateJavascript(injectBridgeJs, null)
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        nearbyBridge?.onRequestPermissionsResult(requestCode, grantResults)
    }

    override fun onDestroy() {
        nearbyBridge?.cleanup()
        super.onDestroy()
    }
}
