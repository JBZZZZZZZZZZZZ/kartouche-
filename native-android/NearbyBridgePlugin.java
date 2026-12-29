package com.kartouche.offline;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Pont natif Android Bluetooth / Wi-Fi Direct hors ligne (Google Nearby Connections, P2P_STAR).
 * En Java pur pour compiler directement dans Capacitor sans configuration Kotlin supplémentaire.
 */
public class NearbyBridgePlugin {
    public static final int PERMISSION_REQUEST_CODE = 4401;
    private static final String SERVICE_PREFIX = "com.kartouche.offline.";

    private final Activity activity;
    private final WebView webView;
    private final ConnectionsClient client;
    private final Set<String> connectedEndpoints = Collections.synchronizedSet(new HashSet<>());

    private volatile boolean isHost = false;
    private volatile String currentDisplayName = "Kartouche";
    private volatile Runnable pendingAction = null;

    private final PayloadCallback payloadCallback = new PayloadCallback() {
        @Override
        public void onPayloadReceived(String endpointId, Payload payload) {
            if (payload.getType() != Payload.Type.BYTES) return;
            byte[] bytes = payload.asBytes();
            if (bytes == null) return;
            String json = new String(bytes, StandardCharsets.UTF_8);

            dispatchWindowEvent("kartouche:native-packet", json);

            if (isHost) {
                relayBytesToOthers(endpointId, bytes);
            }
        }

        @Override
        public void onPayloadTransferUpdate(String endpointId, PayloadTransferUpdate update) {
            // Paquets courts (BYTES) traités dès réception
        }
    };

    private final ConnectionLifecycleCallback connectionLifecycleCallback = new ConnectionLifecycleCallback() {
        @Override
        public void onConnectionInitiated(String endpointId, ConnectionInfo info) {
            client.acceptConnection(endpointId, payloadCallback);
        }

        @Override
        public void onConnectionResult(String endpointId, ConnectionResolution result) {
            int code = result.getStatus().getStatusCode();
            if (code == ConnectionsStatusCodes.STATUS_OK) {
                connectedEndpoints.add(endpointId);
                dispatchWindowEvent("kartouche:native-connected", endpointId);
            } else if (code == ConnectionsStatusCodes.STATUS_CONNECTION_REJECTED) {
                dispatchWindowEvent("kartouche:native-error", "Connexion refusée par l'appareil proche.");
            } else {
                dispatchWindowEvent("kartouche:native-error", "Échec de liaison locale (code " + code + ").");
            }
        }

        @Override
        public void onDisconnected(String endpointId) {
            connectedEndpoints.remove(endpointId);
        }
    };

    private final EndpointDiscoveryCallback endpointDiscoveryCallback = new EndpointDiscoveryCallback() {
        @Override
        public void onEndpointFound(String endpointId, DiscoveredEndpointInfo info) {
            if (isHost) return;
            client.requestConnection(currentDisplayName, endpointId, connectionLifecycleCallback)
                .addOnFailureListener(err -> {
                    String msg = err.getLocalizedMessage();
                    dispatchWindowEvent(
                        "kartouche:native-error",
                        "Impossible de joindre l'hôte : " + (msg != null ? msg : "erreur inconnue")
                    );
                });
        }

        @Override
        public void onEndpointLost(String endpointId) {
            // Géré par onDisconnected
        }
    };

    public NearbyBridgePlugin(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.client = Nearby.getConnectionsClient(activity);
    }

    @JavascriptInterface
    public void startHost(String roomCode, String displayName) {
        String safeRoom = sanitizeRoom(roomCode);
        String safeName = sanitizeName(displayName, "Hôte");
        this.currentDisplayName = safeName;
        this.isHost = true;

        ensurePermissionsOrRun(() -> {
            stopNearbyInternal();
            AdvertisingOptions options = new AdvertisingOptions.Builder()
                .setStrategy(Strategy.P2P_STAR)
                .build();
            client.startAdvertising(
                safeName,
                SERVICE_PREFIX + safeRoom,
                connectionLifecycleCallback,
                options
            ).addOnFailureListener(err -> {
                String msg = err.getLocalizedMessage();
                dispatchWindowEvent(
                    "kartouche:native-error",
                    "Échec de création du salon local : " + (msg != null ? msg : "vérifiez le Bluetooth")
                );
            });
        });
    }

    @JavascriptInterface
    public void startJoin(String roomCode, String displayName) {
        String safeRoom = sanitizeRoom(roomCode);
        String safeName = sanitizeName(displayName, "Invité");
        this.currentDisplayName = safeName;
        this.isHost = false;

        ensurePermissionsOrRun(() -> {
            stopNearbyInternal();
            DiscoveryOptions options = new DiscoveryOptions.Builder()
                .setStrategy(Strategy.P2P_STAR)
                .build();
            client.startDiscovery(
                SERVICE_PREFIX + safeRoom,
                endpointDiscoveryCallback,
                options
            ).addOnFailureListener(err -> {
                String msg = err.getLocalizedMessage();
                dispatchWindowEvent(
                    "kartouche:native-error",
                    "Échec de recherche d'appareils proches : " + (msg != null ? msg : "vérifiez le Bluetooth")
                );
            });
        });
    }

    @JavascriptInterface
    public void send(String serializedPacket) {
        if (serializedPacket == null || serializedPacket.isEmpty()) return;
        List<String> targets;
        synchronized (connectedEndpoints) {
            if (connectedEndpoints.isEmpty()) return;
            targets = new ArrayList<>(connectedEndpoints);
        }
        byte[] bytes = serializedPacket.getBytes(StandardCharsets.UTF_8);
        client.sendPayload(targets, Payload.fromBytes(bytes));
    }

    @JavascriptInterface
    public void disconnect() {
        activity.runOnUiThread(() -> {
            stopNearbyInternal();
            isHost = false;
        });
    }

    public void onRequestPermissionsResult(int requestCode, int[] grantResults) {
        if (requestCode != PERMISSION_REQUEST_CODE) return;
        boolean allGranted = grantResults != null && grantResults.length > 0;
        if (allGranted) {
            for (int r : grantResults) {
                if (r != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    break;
                }
            }
        }
        Runnable action = pendingAction;
        pendingAction = null;
        if (allGranted && action != null) {
            action.run();
        } else if (!allGranted) {
            dispatchWindowEvent(
                "kartouche:native-error",
                "Autorisez le Bluetooth / Appareils à proximité dans les réglages Android."
            );
        }
    }

    public void cleanup() {
        stopNearbyInternal();
    }

    private void stopNearbyInternal() {
        client.stopAdvertising();
        client.stopDiscovery();
        client.stopAllEndpoints();
        connectedEndpoints.clear();
    }

    private void relayBytesToOthers(String senderEndpointId, byte[] bytes) {
        List<String> others = new ArrayList<>();
        synchronized (connectedEndpoints) {
            for (String id : connectedEndpoints) {
                if (!id.equals(senderEndpointId)) {
                    others.add(id);
                }
            }
        }
        if (!others.isEmpty()) {
            client.sendPayload(others, Payload.fromBytes(bytes));
        }
    }

    private void ensurePermissionsOrRun(Runnable action) {
        activity.runOnUiThread(() -> {
            List<String> missing = new ArrayList<>();
            for (String perm : requiredPermissions()) {
                if (ContextCompat.checkSelfPermission(activity, perm) != PackageManager.PERMISSION_GRANTED) {
                    missing.add(perm);
                }
            }
            if (missing.isEmpty()) {
                action.run();
            } else {
                pendingAction = action;
                ActivityCompat.requestPermissions(
                    activity,
                    missing.toArray(new String[0]),
                    PERMISSION_REQUEST_CODE
                );
            }
        });
    }

    private List<String> requiredPermissions() {
        List<String> perms = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.BLUETOOTH_SCAN);
            perms.add(Manifest.permission.BLUETOOTH_ADVERTISE);
            perms.add(Manifest.permission.BLUETOOTH_CONNECT);
            perms.add(Manifest.permission.NEARBY_WIFI_DEVICES);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            perms.add(Manifest.permission.BLUETOOTH_SCAN);
            perms.add(Manifest.permission.BLUETOOTH_ADVERTISE);
            perms.add(Manifest.permission.BLUETOOTH_CONNECT);
            perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        } else {
            perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        return perms;
    }

    private String sanitizeRoom(String roomCode) {
        if (roomCode == null) return "VOL404";
        String clean = roomCode.toUpperCase().replaceAll("[^A-Z0-9]", "");
        if (clean.length() > 12) clean = clean.substring(0, 12);
        return clean.isEmpty() ? "VOL404" : clean;
    }

    private String sanitizeName(String name, String fallback) {
        if (name == null) return fallback;
        String trimmed = name.trim();
        if (trimmed.isEmpty()) return fallback;
        return trimmed.length() > 24 ? trimmed.substring(0, 24) : trimmed;
    }

    private void dispatchWindowEvent(String eventName, String detail) {
        String quotedEvent = JSONObject.quote(eventName);
        String quotedDetail = JSONObject.quote(detail != null ? detail : "");
        String js = "window.dispatchEvent(new CustomEvent(" + quotedEvent + ", { detail: " + quotedDetail + " }));";
        activity.runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }
}
