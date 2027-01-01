package com.kartouche.offline;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.google.android.gms.common.api.ApiException;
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
    private static final int MAX_PAYLOAD_BYTES = 32768;

    private final Activity activity;
    private final WebView webView;
    private final ConnectionsClient client;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Set<String> connectedEndpoints = Collections.synchronizedSet(new HashSet<>());
    private final Set<String> pendingEndpoints = Collections.synchronizedSet(new HashSet<>());

    private volatile boolean isHost = false;
    private volatile boolean isConnecting = false;
    private volatile int sessionGen = 0;
    private volatile long lastSendErrorAtMs = 0L;
    private volatile String currentDisplayName = "Kartouche";
    private volatile String currentRoomCode = "VOL404";
    private volatile Runnable pendingAction = null;

    private final PayloadCallback payloadCallback = new PayloadCallback() {
        @Override
        public void onPayloadReceived(String endpointId, Payload payload) {
            if (payload.getType() != Payload.Type.BYTES) return;
            byte[] bytes = payload.asBytes();
            if (bytes == null || bytes.length == 0 || bytes.length > MAX_PAYLOAD_BYTES) return;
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
            pendingEndpoints.add(endpointId);
            dispatchWindowEvent("kartouche:native-status", "Connexion avec " + info.getEndpointName() + "…");
            client.acceptConnection(endpointId, payloadCallback)
                .addOnFailureListener(err -> {
                    pendingEndpoints.remove(endpointId);
                    isConnecting = false;
                    dispatchWindowEvent("kartouche:native-error", formatNearbyError("Acceptation refusée", err));
                });
        }

        @Override
        public void onConnectionResult(String endpointId, ConnectionResolution result) {
            pendingEndpoints.remove(endpointId);
            isConnecting = false;
            int code = result.getStatus().getStatusCode();
            if (code == ConnectionsStatusCodes.STATUS_OK) {
                connectedEndpoints.add(endpointId);
                int count = connectedEndpoints.size();
                emitPeerCount(count);
                dispatchWindowEvent("kartouche:native-status", "Relié à " + count + " appareil(s)");
                dispatchWindowEvent("kartouche:native-connected", endpointId);
            } else if (code == ConnectionsStatusCodes.STATUS_CONNECTION_REJECTED) {
                dispatchWindowEvent("kartouche:native-error", "Connexion refusée par l'appareil proche.");
            } else if (code == ConnectionsStatusCodes.STATUS_ENDPOINT_IO_ERROR) {
                dispatchWindowEvent("kartouche:native-error", "Liaison interrompue. Rapprochez les téléphones et réessayez.");
            } else {
                dispatchWindowEvent("kartouche:native-error", "Échec de liaison locale (code " + code + ").");
            }
        }

        @Override
        public void onDisconnected(String endpointId) {
            pendingEndpoints.remove(endpointId);
            connectedEndpoints.remove(endpointId);
            isConnecting = false;
            int count = connectedEndpoints.size();
            emitPeerCount(count);
            dispatchWindowEvent(
                "kartouche:native-status",
                count > 0 ? "Relié à " + count + " appareil(s)" : "Appareil déconnecté — en attente…"
            );
            dispatchWindowEvent("kartouche:native-disconnected", endpointId);
        }
    };

    private final EndpointDiscoveryCallback endpointDiscoveryCallback = new EndpointDiscoveryCallback() {
        @Override
        public void onEndpointFound(String endpointId, DiscoveredEndpointInfo info) {
            if (isHost || isConnecting || connectedEndpoints.contains(endpointId) || pendingEndpoints.contains(endpointId)) {
                return;
            }
            isConnecting = true;
            final int gen = sessionGen;
            dispatchWindowEvent("kartouche:native-status", "Hôte trouvé (" + info.getEndpointName() + "), connexion…");
            client.requestConnection(currentDisplayName, endpointId, connectionLifecycleCallback)
                .addOnFailureListener(err -> {
                    if (gen != sessionGen) return;
                    isConnecting = false;
                    dispatchWindowEvent("kartouche:native-error", formatNearbyError("Impossible de joindre l'hôte", err));
                });
        }

        @Override
        public void onEndpointLost(String endpointId) {
            pendingEndpoints.remove(endpointId);
            if (!connectedEndpoints.contains(endpointId)) {
                isConnecting = false;
            }
        }
    };

    public NearbyBridgePlugin(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.client = Nearby.getConnectionsClient(activity);
    }

    @JavascriptInterface
    public int getConnectedCount() {
        return connectedEndpoints.size();
    }

    @JavascriptInterface
    public void startHost(String roomCode, String displayName) {
        String safeRoom = sanitizeRoom(roomCode);
        String safeName = sanitizeName(displayName, "Hôte");
        this.currentRoomCode = safeRoom;
        this.currentDisplayName = safeName;
        this.isHost = true;
        this.isConnecting = false;
        final int gen = ++sessionGen;

        ensurePermissionsOrRun(() -> {
            if (!isBluetoothEnabled()) {
                dispatchWindowEvent(
                    "kartouche:native-error",
                    "Activez le Bluetooth sur ce téléphone puis réessayez."
                );
                return;
            }
            stopNearbyInternal();
            emitPeerCount(0);
            dispatchWindowEvent("kartouche:native-status", "Préparation du salon " + safeRoom + "…");

            // Court délai pour laisser Google Play Services terminer l'arrêt asynchrone précédent
            mainHandler.postDelayed(() -> {
                if (gen != sessionGen || !isHost) return;
                AdvertisingOptions options = new AdvertisingOptions.Builder()
                    .setStrategy(Strategy.P2P_STAR)
                    .build();
                client.startAdvertising(
                    safeName,
                    SERVICE_PREFIX + safeRoom,
                    connectionLifecycleCallback,
                    options
                ).addOnSuccessListener(unused -> {
                    if (gen != sessionGen) return;
                    dispatchWindowEvent("kartouche:native-status", "Salon " + safeRoom + " ouvert — en attente…");
                }).addOnFailureListener(err -> {
                    if (gen != sessionGen) return;
                    dispatchWindowEvent("kartouche:native-error", formatNearbyError("Échec d'ouverture du salon", err));
                });
            }, 140);
        });
    }

    @JavascriptInterface
    public void startJoin(String roomCode, String displayName) {
        String safeRoom = sanitizeRoom(roomCode);
        String safeName = sanitizeName(displayName, "Invité");
        this.currentRoomCode = safeRoom;
        this.currentDisplayName = safeName;
        this.isHost = false;
        this.isConnecting = false;
        final int gen = ++sessionGen;

        ensurePermissionsOrRun(() -> {
            if (!isBluetoothEnabled()) {
                dispatchWindowEvent(
                    "kartouche:native-error",
                    "Activez le Bluetooth sur ce téléphone puis réessayez."
                );
                return;
            }
            stopNearbyInternal();
            emitPeerCount(0);
            dispatchWindowEvent("kartouche:native-status", "Recherche du salon " + safeRoom + "…");

            mainHandler.postDelayed(() -> {
                if (gen != sessionGen || isHost) return;
                DiscoveryOptions options = new DiscoveryOptions.Builder()
                    .setStrategy(Strategy.P2P_STAR)
                    .build();
                client.startDiscovery(
                    SERVICE_PREFIX + safeRoom,
                    endpointDiscoveryCallback,
                    options
                ).addOnSuccessListener(unused -> {
                    if (gen != sessionGen) return;
                    dispatchWindowEvent("kartouche:native-status", "Recherche active pour " + safeRoom + "…");
                }).addOnFailureListener(err -> {
                    if (gen != sessionGen) return;
                    dispatchWindowEvent("kartouche:native-error", formatNearbyError("Échec de recherche Bluetooth", err));
                });
            }, 140);
        });
    }

    @JavascriptInterface
    public void send(String serializedPacket) {
        if (serializedPacket == null || serializedPacket.isEmpty()) return;
        final byte[] bytes = serializedPacket.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_PAYLOAD_BYTES) return;
        final List<String> targets;
        synchronized (connectedEndpoints) {
            if (connectedEndpoints.isEmpty()) return;
            targets = new ArrayList<>(connectedEndpoints);
        }
        activity.runOnUiThread(() -> {
            client.sendPayload(targets, Payload.fromBytes(bytes))
                .addOnFailureListener(err -> {
                    long now = System.currentTimeMillis();
                    if (now - lastSendErrorAtMs > 2500L) {
                        lastSendErrorAtMs = now;
                        dispatchWindowEvent("kartouche:native-error", formatNearbyError("Envoi interrompu", err));
                    }
                });
        });
    }

    @JavascriptInterface
    public void disconnect() {
        sessionGen += 1;
        activity.runOnUiThread(() -> {
            stopNearbyInternal();
            isHost = false;
            isConnecting = false;
            emitPeerCount(0);
            dispatchWindowEvent("kartouche:native-status", "Déconnecté");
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
            activity.runOnUiThread(action);
        } else if (!allGranted) {
            dispatchWindowEvent(
                "kartouche:native-error",
                "Autorisez le Bluetooth et les Appareils à proximité dans les réglages Android."
            );
        }
    }

    public void cleanup() {
        sessionGen += 1;
        stopNearbyInternal();
    }

    private void stopNearbyInternal() {
        try {
            client.stopAdvertising();
        } catch (Exception ignored) {
        }
        try {
            client.stopDiscovery();
        } catch (Exception ignored) {
        }
        try {
            client.stopAllEndpoints();
        } catch (Exception ignored) {
        }
        pendingEndpoints.clear();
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

    private void emitPeerCount(int count) {
        dispatchWindowEvent("kartouche:native-peer-count", String.valueOf(Math.max(0, count)));
    }

    private boolean isBluetoothEnabled() {
        try {
            BluetoothManager bm = (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
            BluetoothAdapter adapter = bm != null ? bm.getAdapter() : BluetoothAdapter.getDefaultAdapter();
            if (adapter == null) return true;
            return adapter.isEnabled();
        } catch (SecurityException ignored) {
            return true;
        }
    }

    private String formatNearbyError(String prefix, Exception err) {
        if (err instanceof ApiException) {
            int code = ((ApiException) err).getStatusCode();
            if (code == 8025) {
                return "Activez la Localisation (GPS) et le Bluetooth sur Android pour détecter les téléphones.";
            }
            if (code == ConnectionsStatusCodes.STATUS_ALREADY_ADVERTISING) {
                return "Salon déjà ouvert — touchez Déconnecter puis réessayez.";
            }
            if (code == ConnectionsStatusCodes.STATUS_ALREADY_DISCOVERING) {
                return "Recherche déjà en cours — patientez quelques secondes.";
            }
            if (code == ConnectionsStatusCodes.STATUS_BLUETOOTH_ERROR) {
                return "Erreur Bluetooth : vérifiez qu'il est activé sur les téléphones.";
            }
            if (code == 8030 || code == 8031 || code == 8032 || code == 8033 || code == 8034) {
                return "Autorisez le Bluetooth / Appareils à proximité dans les réglages Android.";
            }
            return prefix + " (code " + code + ").";
        }
        String msg = err != null ? err.getLocalizedMessage() : null;
        return prefix + " : " + (msg != null && !msg.isEmpty() ? msg : "vérifiez le Bluetooth");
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
