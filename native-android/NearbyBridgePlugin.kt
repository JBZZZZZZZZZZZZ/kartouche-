package com.kartouche.offline

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Build
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.nearby.Nearby
import com.google.android.gms.nearby.connection.AdvertisingOptions
import com.google.android.gms.nearby.connection.ConnectionInfo
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback
import com.google.android.gms.nearby.connection.ConnectionResolution
import com.google.android.gms.nearby.connection.ConnectionsClient
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo
import com.google.android.gms.nearby.connection.DiscoveryOptions
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback
import com.google.android.gms.nearby.connection.Payload
import com.google.android.gms.nearby.connection.PayloadCallback
import com.google.android.gms.nearby.connection.PayloadTransferUpdate
import com.google.android.gms.nearby.connection.Strategy
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.util.Collections

/**
 * Pont natif Android Bluetooth / Wi-Fi Direct hors ligne (Google Nearby Connections, P2P_STAR).
 * À copier dans android/app/src/main/java/com/kartouche/offline/NearbyBridgePlugin.kt
 */
class NearbyBridgePlugin(
    private val activity: Activity,
    private val webView: WebView
) {
    companion object {
        const val PERMISSION_REQUEST_CODE = 4401
        private const val SERVICE_PREFIX = "com.kartouche.offline."
    }

    private val client: ConnectionsClient = Nearby.getConnectionsClient(activity)
    private val connectedEndpoints: MutableSet<String> =
        Collections.synchronizedSet(mutableSetOf<String>())

    @Volatile
    private var isHost = false

    @Volatile
    private var currentRoomCode = ""

    @Volatile
    private var currentDisplayName = "Kartouche"

    @Volatile
    private var pendingAction: (() -> Unit)? = null

    private val payloadCallback = object : PayloadCallback() {
        override fun onPayloadReceived(endpointId: String, payload: Payload) {
            if (payload.type != Payload.Type.BYTES) return
            val bytes = payload.asBytes() ?: return
            val json = String(bytes, StandardCharsets.UTF_8)

            // Transmet le paquet au jeu (WebView)
            dispatchWindowEvent("kartouche:native-packet", json)

            // En mode P2P_STAR, l'hôte relaie les paquets aux autres téléphones connectés
            if (isHost) {
                relayBytesToOthers(endpointId, bytes)
            }
        }

        override fun onPayloadTransferUpdate(endpointId: String, update: PayloadTransferUpdate) {
            // Paquets courts (BYTES) traités dès réception
        }
    }

    private val connectionLifecycleCallback = object : ConnectionLifecycleCallback() {
        override fun onConnectionInitiated(endpointId: String, info: ConnectionInfo) {
            // Connexion automatique uniquement pour le même serviceId (code de partie identique)
            client.acceptConnection(endpointId, payloadCallback)
        }

        override fun onConnectionResult(endpointId: String, result: ConnectionResolution) {
            when (result.status.statusCode) {
                ConnectionsStatusCodes.STATUS_OK -> {
                    connectedEndpoints.add(endpointId)
                    dispatchWindowEvent("kartouche:native-connected", endpointId)
                }
                ConnectionsStatusCodes.STATUS_CONNECTION_REJECTED -> {
                    dispatchWindowEvent("kartouche:native-error", "Connexion refusée par l'appareil proche.")
                }
                else -> {
                    dispatchWindowEvent("kartouche:native-error", "Échec de liaison locale (code ${result.status.statusCode}).")
                }
            }
        }

        override fun onDisconnected(endpointId: String) {
            connectedEndpoints.remove(endpointId)
        }
    }

    private val endpointDiscoveryCallback = object : EndpointDiscoveryCallback() {
        override fun onEndpointFound(endpointId: String, info: DiscoveredEndpointInfo) {
            if (isHost) return
            client.requestConnection(currentDisplayName, endpointId, connectionLifecycleCallback)
                .addOnFailureListener { err ->
                    dispatchWindowEvent(
                        "kartouche:native-error",
                        "Impossible de joindre l'hôte : ${err.localizedMessage ?: "erreur inconnue"}"
                    )
                }
        }

        override fun onEndpointLost(endpointId: String) {
            // Géré par onDisconnected si la session était ouverte
        }
    }

    @JavascriptInterface
    fun startHost(roomCode: String, displayName: String) {
        val safeRoom = sanitizeRoom(roomCode)
        val safeName = displayName.ifBlank { "Hôte" }.take(24)
        currentRoomCode = safeRoom
        currentDisplayName = safeName
        isHost = true

        ensurePermissionsOrRun {
            stopNearbyInternal()
            val options = AdvertisingOptions.Builder()
                .setStrategy(Strategy.P2P_STAR)
                .build()
            client.startAdvertising(
                safeName,
                SERVICE_PREFIX + safeRoom,
                connectionLifecycleCallback,
                options
            ).addOnFailureListener { err ->
                dispatchWindowEvent(
                    "kartouche:native-error",
                    "Échec de création du salon local : ${err.localizedMessage ?: "vérifiez le Bluetooth"}"
                )
            }
        }
    }

    @JavascriptInterface
    fun startJoin(roomCode: String, displayName: String) {
        val safeRoom = sanitizeRoom(roomCode)
        val safeName = displayName.ifBlank { "Invité" }.take(24)
        currentRoomCode = safeRoom
        currentDisplayName = safeName
        isHost = false

        ensurePermissionsOrRun {
            stopNearbyInternal()
            val options = DiscoveryOptions.Builder()
                .setStrategy(Strategy.P2P_STAR)
                .build()
            client.startDiscovery(
                SERVICE_PREFIX + safeRoom,
                endpointDiscoveryCallback,
                options
            ).addOnFailureListener { err ->
                dispatchWindowEvent(
                    "kartouche:native-error",
                    "Échec de recherche d'appareils proches : ${err.localizedMessage ?: "vérifiez le Bluetooth"}"
                )
            }
        }
    }

    @JavascriptInterface
    fun send(serializedPacket: String) {
        if (connectedEndpoints.isEmpty()) return
        val bytes = serializedPacket.toByteArray(StandardCharsets.UTF_8)
        val payload = Payload.fromBytes(bytes)
        val targets = synchronized(connectedEndpoints) { connectedEndpoints.toList() }
        if (targets.isNotEmpty()) {
            client.sendPayload(targets, payload)
        }
    }

    @JavascriptInterface
    fun disconnect() {
        stopNearbyInternal()
        isHost = false
    }

    fun onRequestPermissionsResult(requestCode: Int, grantResults: IntArray) {
        if (requestCode != PERMISSION_REQUEST_CODE) return
        val allGranted = grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }
        val action = pendingAction
        pendingAction = null
        if (allGranted) {
            action?.invoke()
        } else {
            dispatchWindowEvent(
                "kartouche:native-error",
                "Autorisez le Bluetooth / Appareils à proximité dans les réglages Android."
            )
        }
    }

    fun cleanup() {
        stopNearbyInternal()
    }

    private fun stopNearbyInternal() {
        client.stopAdvertising()
        client.stopDiscovery()
        client.stopAllEndpoints()
        connectedEndpoints.clear()
    }

    private fun relayBytesToOthers(senderEndpointId: String, bytes: ByteArray) {
        val others = synchronized(connectedEndpoints) {
            connectedEndpoints.filter { it != senderEndpointId }
        }
        if (others.isNotEmpty()) {
            client.sendPayload(others, Payload.fromBytes(bytes))
        }
    }

    private fun ensurePermissionsOrRun(action: () -> Unit) {
        val missing = requiredPermissions().filter {
            ContextCompat.checkSelfPermission(activity, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isEmpty()) {
            action()
        } else {
            pendingAction = action
            ActivityCompat.requestPermissions(activity, missing.toTypedArray(), PERMISSION_REQUEST_CODE)
        }
    }

    private fun requiredPermissions(): List<String> {
        return when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> listOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_ADVERTISE,
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.NEARBY_WIFI_DEVICES
            )
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> listOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_ADVERTISE,
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.ACCESS_FINE_LOCATION
            )
            else -> listOf(
                Manifest.permission.ACCESS_FINE_LOCATION
            )
        }
    }

    private fun sanitizeRoom(roomCode: String): String {
        val clean = roomCode.uppercase().replace(Regex("[^A-Z0-9]"), "").take(12)
        return clean.ifEmpty { "VOL404" }
    }

    private fun dispatchWindowEvent(eventName: String, detail: String) {
        val quotedEvent = JSONObject.quote(eventName)
        val quotedDetail = JSONObject.quote(detail)
        val js = "window.dispatchEvent(new CustomEvent($quotedEvent, { detail: $quotedDetail }));"
        activity.runOnUiThread {
            webView.evaluateJavascript(js, null)
        }
    }
}
