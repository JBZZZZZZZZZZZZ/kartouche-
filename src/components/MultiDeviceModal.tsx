import React, { useEffect, useState } from 'react';
import { Bluetooth, Crown, RefreshCw, Smartphone, Users, WifiOff, X } from 'lucide-react';
import type { LocalSyncClient, LocalSyncSnapshot } from '../game/localSync';
import type { MultiDeviceConfig, PlayerConfig, SplitOrientation } from '../game/types';

interface MultiDeviceModalProps {
  config: MultiDeviceConfig;
  players: PlayerConfig[];
  splitOrientation: SplitOrientation;
  syncClient: LocalSyncClient;
  onChange: (next: MultiDeviceConfig) => void;
  onSplitOrientation: (o: SplitOrientation) => void;
  onOpenLiveLobby?: () => void;
  onHostStarted?: () => void;
  onJoinStarted?: () => void;
  onOpenGarage: () => void;
  onClose: () => void;
}

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return out;
}

export const MultiDeviceModal: React.FC<MultiDeviceModalProps> = ({
  config,
  players,
  syncClient,
  onChange,
  onOpenLiveLobby,
  onHostStarted,
  onJoinStarted,
  onClose,
}) => {
  const [syncSnap, setSyncSnap] = useState<LocalSyncSnapshot>(() => syncClient.getSnapshot());

  useEffect(() => {
    const unsub = syncClient.onSnapshot(setSyncSnap);
    return () => {
      unsub();
    };
  }, [syncClient]);

  const localDisplayName = players[0]?.name?.trim() || 'Joueur';
  const hasNative = syncSnap.transport === 'native-nearby';

  const handleHost = async () => {
    syncClient.setRoomCode(config.roomCode);
    await syncClient.host(localDisplayName, 0);
    onHostStarted?.();
  };

  const handleJoin = async () => {
    syncClient.setRoomCode(config.roomCode);
    await syncClient.join(localDisplayName, 1);
    onJoinStarted?.();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a12]/84 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="multidev-title"
      onClick={onClose}
    >
      <div
        className="kart-scroll flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1521] text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-400/20 text-cyan-300">
              <Bluetooth className="h-5 w-5" />
            </div>
            <div>
              <h2 id="multidev-title" className="font-display text-xl font-bold leading-tight">
                Multijoueur Bluetooth
              </h2>
              <p className="text-xs text-slate-400">2 à 6 téléphones proches · hors ligne</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="kart-scroll flex-1 space-y-5 overflow-y-auto p-5">
          {/* Room Code */}
          <div className="rounded-xl border border-white/12 bg-[#0b1018] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <label htmlFor="bt-room-code" className="text-xs font-bold text-slate-200">
                Code du salon
              </label>
              <span className="text-[11px] text-slate-400">Même code sur tous les téléphones</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="bt-room-code"
                type="text"
                maxLength={6}
                disabled={syncSnap.sessionActive}
                value={config.roomCode}
                onChange={(e) => {
                  const code =
                    e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'VOL404';
                  onChange({ ...config, roomCode: code });
                  syncClient.setRoomCode(code);
                }}
                className="w-full rounded-lg border border-white/15 bg-[#080d16] px-3 py-2.5 font-mono-num text-lg font-black tracking-[0.22em] text-amber-300 text-center outline-none focus:border-amber-400 disabled:opacity-70"
              />
              <button
                type="button"
                disabled={syncSnap.sessionActive}
                onClick={() => {
                  const code = randomRoomCode();
                  onChange({ ...config, roomCode: code });
                  syncClient.setRoomCode(code);
                }}
                aria-label="Générer un nouveau code"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:border-amber-400 disabled:opacity-45 cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Native Bluetooth Actions */}
          {hasNative ? (
            <div className="space-y-3">
              {!syncSnap.sessionActive ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    data-bt-host="true"
                    onClick={() => void handleHost()}
                    className="flex min-h-[76px] flex-col items-start justify-center gap-1 rounded-xl border-2 border-amber-400/90 bg-amber-400 px-4 py-3 text-left text-slate-950 hover:bg-amber-300 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-display text-base font-bold">
                      <Crown className="h-5 w-5" />
                      Créer un salon
                    </span>
                    <span className="text-[11px] font-semibold text-slate-900/80">
                      Vous choisissez le mode
                    </span>
                  </button>

                  <button
                    type="button"
                    data-bt-join="true"
                    onClick={() => void handleJoin()}
                    className="flex min-h-[76px] flex-col items-start justify-center gap-1 rounded-xl border-2 border-cyan-400/85 bg-[#102036] px-4 py-3 text-left text-white hover:border-cyan-300 hover:bg-[#142b48] cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-display text-base font-bold text-cyan-200">
                      <Users className="h-5 w-5" />
                      Rejoindre un salon
                    </span>
                    <span className="text-[11px] font-medium text-cyan-100/80">
                      Connexion à l&apos;hôte
                    </span>
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-cyan-400/40 bg-[#0b1526] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-200">
                      <Smartphone className="h-4 w-4 text-cyan-300" />
                      {syncSnap.role === 'host'
                        ? `Salon ${config.roomCode} ouvert`
                        : `Recherche du salon ${config.roomCode}…`}
                    </span>
                    <span className="font-mono-num text-[11px] font-bold text-emerald-300">
                      {Math.max(syncSnap.nativePeerCount, syncSnap.peers.length)} relié(s)
                    </span>
                  </div>

                  {syncSnap.statusText && (
                    <p className="text-xs text-slate-300">{syncSnap.statusText}</p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {onOpenLiveLobby && (
                      <button
                        type="button"
                        onClick={onOpenLiveLobby}
                        className="min-h-[40px] flex-1 rounded-lg bg-cyan-400 px-4 text-xs font-bold text-slate-950 hover:bg-cyan-300 cursor-pointer"
                      >
                        Ouvrir le salon En live
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void syncClient.disconnect()}
                      className="min-h-[40px] rounded-lg border border-rose-400/50 bg-rose-500/15 px-4 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                    >
                      Déconnecter
                    </button>
                  </div>
                </div>
              )}

              {syncSnap.lastError && (
                <div className="rounded-xl border border-rose-400/50 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
                  {syncSnap.lastError}
                </div>
              )}
              {syncSnap.connected && !syncSnap.protocolReady && !syncSnap.lastError && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-100">
                  Vérification de la version des téléphones connectés…
                </div>
              )}
              {syncSnap.legacyPeerCount > 0 && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-100">
                  Compatibilité limitée avec une ancienne version : synchronisation avancée indisponible.
                </div>
              )}

              <p className="text-[11px] leading-relaxed text-slate-400">
                1. Activez le Bluetooth sur les 2 ou 3 téléphones (et la Localisation sur Android 12).
                <br />
                2. L&apos;hôte touche <strong className="text-slate-200">Créer un salon</strong>, les autres touchent{' '}
                <strong className="text-slate-200">Rejoindre</strong> avec le même code.
                <br />
                3. Le menu <strong className="text-cyan-300">En live</strong> s&apos;ouvre automatiquement dès la connexion.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-400/35 bg-amber-400/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span>Bluetooth direct actif uniquement sur l&apos;APK Android</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-300">
                Les navigateurs ne permettent pas la liaison Bluetooth entre téléphones. Installez l&apos;APK Kartouche sur les 2 ou 3 téléphones pour jouer ensemble en live sans Internet.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-white/10 bg-[#0b1018] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-white/15 bg-white/5 px-5 text-xs font-bold text-slate-200 hover:border-white/35 cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
