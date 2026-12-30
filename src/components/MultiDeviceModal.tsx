import React, { useEffect, useState } from 'react';
import { Bluetooth, Check, RefreshCw, RotateCw, Smartphone, SplitSquareHorizontal, Users, WifiOff, X } from 'lucide-react';
import type { LocalSyncClient, LocalSyncSnapshot } from '../game/localSync';
import { allocateDevices } from '../game/trackMath';
import type { MultiDeviceConfig, PlayerConfig, SplitOrientation } from '../game/types';

interface MultiDeviceModalProps {
  config: MultiDeviceConfig;
  players: PlayerConfig[];
  splitOrientation: SplitOrientation;
  syncClient: LocalSyncClient;
  onChange: (next: MultiDeviceConfig) => void;
  onSplitOrientation: (o: SplitOrientation) => void;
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
  splitOrientation,
  syncClient,
  onChange,
  onSplitOrientation,
  onOpenGarage,
  onClose,
}) => {
  const apply = (
    totalPlayers: number,
    totalDevices: number,
    preferredSplits: number[],
    myDeviceIndex = config.myDeviceIndex,
    roomCode = config.roomCode
  ) => {
    const p = Math.max(1, Math.min(6, totalPlayers));
    const d = Math.max(1, Math.min(p, totalDevices));
    const validSplits = preferredSplits.filter((i) => i >= 0 && i < d);
    const devices = allocateDevices(p, d, validSplits);
    onChange({
      totalPlayers: p,
      totalDevices: d,
      splitDeviceIndices: devices.filter((seat) => seat.split).map((seat) => seat.deviceIndex),
      myDeviceIndex: Math.max(0, Math.min(d - 1, myDeviceIndex)),
      roomCode,
      devices,
    });
  };

  const toggleSplitOnDevice = (deviceIdx: number) => {
    if (config.totalPlayers <= config.totalDevices) return;
    const isCurrentlySplit = config.splitDeviceIndices.includes(deviceIdx);
    const nextSplits = isCurrentlySplit
      ? config.splitDeviceIndices.filter((i) => i !== deviceIdx)
      : [deviceIdx, ...config.splitDeviceIndices];
    apply(config.totalPlayers, config.totalDevices, nextSplits);
  };

  const mySeat = config.devices[config.myDeviceIndex] ?? config.devices[0];
  const canSplitAny = config.totalPlayers > config.totalDevices;

  const [syncSnap, setSyncSnap] = useState<LocalSyncSnapshot>(() => syncClient.getSnapshot());

  useEffect(() => {
    const unsub = syncClient.onSnapshot(setSyncSnap);
    return () => {
      unsub();
    };
  }, [syncClient]);

  const localDisplayName = players[mySeat?.playerSlots[0] ?? 0]?.name ?? 'Joueur 1';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a12]/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="multidev-title"
      onClick={onClose}
    >
      <div
        className="kart-scroll flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1521] text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 id="multidev-title" className="font-display text-2xl font-bold">
              Joueurs & Appareils
            </h2>
            <p className="text-xs text-slate-400">
              Exemple : 4 joueurs sur 3 téléphones en choisissant quel écran se scinde
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la configuration multi-appareils"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="kart-scroll flex-1 overflow-y-auto p-6 space-y-6">
          {/* Players & Devices Selectors */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-white/12 bg-[#0b1018] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                <Users className="h-4 w-4 text-amber-400" />
                <span>Nombre de joueurs</span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => apply(n, Math.min(config.totalDevices, n), config.splitDeviceIndices)}
                    className={`min-h-[44px] rounded-lg font-mono-num text-sm font-bold transition-colors cursor-pointer ${
                      config.totalPlayers === n
                        ? 'bg-amber-400 text-slate-950'
                        : 'border border-white/12 bg-white/5 text-slate-200 hover:border-amber-400/60'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/12 bg-[#0b1018] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                <Smartphone className="h-4 w-4 text-cyan-300" />
                <span>Nombre d&apos;appareils</span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {Array.from({ length: config.totalPlayers }, (_, idx) => idx + 1).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => apply(config.totalPlayers, d, config.splitDeviceIndices)}
                    className={`min-h-[44px] rounded-lg font-mono-num text-sm font-bold transition-colors cursor-pointer ${
                      config.totalDevices === d
                        ? 'bg-cyan-400 text-slate-950'
                        : 'border border-white/12 bg-white/5 text-slate-200 hover:border-cyan-400/60'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Preset helper line for 4 players / 3 phones */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-300">
              {canSplitAny
                ? `${config.totalPlayers - config.totalDevices} joueur(s) à répartir en écran scindé — touchez « Scinder » sur le téléphone choisi.`
                : 'Un joueur par appareil (aucun écran scindé nécessaire).'}
            </span>
            <button
              type="button"
              onClick={() => apply(4, 3, [1], 1)}
              className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-400/20 cursor-pointer"
            >
              Préréglage 4J / 3 tél.
            </button>
          </div>

          {/* Device Allocation Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {config.devices.map((seat) => {
              const isMine = config.myDeviceIndex === seat.deviceIndex;
              return (
                <div
                  key={seat.deviceIndex}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition-colors ${
                    isMine
                      ? 'border-amber-400 bg-amber-400/10'
                      : 'border-white/12 bg-[#0b1018]'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        Appareil {seat.deviceIndex + 1}
                      </span>
                      {seat.split && (
                        <span className="inline-flex items-center gap-1 rounded bg-cyan-400/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">
                          <SplitSquareHorizontal className="h-3 w-3" />
                          {seat.playerSlots.length} vues
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {seat.playerSlots.map((slot) => {
                        const pName = players[slot]?.name ?? `Joueur ${slot + 1}`;
                        return (
                          <span
                            key={slot}
                            className="rounded-md border border-white/15 bg-[#080d16] px-2 py-1 text-[11px] font-semibold text-slate-100"
                          >
                            J{slot + 1} · {pName}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {canSplitAny && (
                      <button
                        type="button"
                        onClick={() => toggleSplitOnDevice(seat.deviceIndex)}
                        className={`min-h-[38px] w-full rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          seat.split
                            ? 'border-cyan-400 bg-cyan-400/20 text-cyan-200'
                            : 'border-white/15 bg-white/5 text-slate-300 hover:border-cyan-400/60'
                        }`}
                      >
                        {seat.split ? 'Écran scindé actif' : 'Scinder cet écran'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        syncClient.setLocalIdentity(localDisplayName, seat.deviceIndex);
                        onChange({
                          ...config,
                          myDeviceIndex: seat.deviceIndex,
                        });
                      }}
                      className={`inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        isMine
                          ? 'bg-amber-400 text-slate-950'
                          : 'border border-white/15 bg-white/5 text-slate-200 hover:border-amber-400'
                      }`}
                    >
                      {isMine && <Check className="h-3.5 w-3.5" />}
                      <span>{isMine ? 'C’est cet appareil' : 'Utiliser cet appareil'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Offline Room Code + Split Orientation */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-white/12 bg-[#0b1018] p-4 space-y-2.5">
              <div className="text-xs font-bold text-slate-200">Code de partie hors ligne</div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={config.roomCode}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      roomCode: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'VOL404',
                    })
                  }
                  className="w-full rounded-lg border border-white/15 bg-[#080d16] px-3 py-2 font-mono-num text-sm font-bold tracking-widest text-amber-300 outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => onChange({ ...config, roomCode: randomRoomCode() })}
                  aria-label="Générer un nouveau code"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:border-amber-400 cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Graine locale partagée pour la grille et les objets. La synchronisation en temps réel entre téléphones utilise le pont natif Bluetooth / Proximité lorsqu&apos;il est installé.
              </p>
            </div>

            <div className="rounded-xl border border-white/12 bg-[#0b1018] p-4 space-y-2.5">
              <div className="text-xs font-bold text-slate-200">Sens de l&apos;écran scindé</div>
              <button
                type="button"
                onClick={() =>
                  onSplitOrientation(splitOrientation === 'face-to-face' ? 'stacked' : 'face-to-face')
                }
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:border-cyan-400 cursor-pointer"
              >
                <RotateCw className="h-4 w-4 text-cyan-300" />
                <span>
                  {splitOrientation === 'face-to-face' ? 'Face-à-face (180°)' : 'Même sens (Empilé)'}
                </span>
              </button>
              <p className="text-[11px] text-slate-400">
                En face-à-face, le joueur du haut joue à l&apos;envers sur la table avion.
              </p>
            </div>
          </div>

          {/* Local Bluetooth / Nearby Transport Status */}
          <div className="rounded-xl border border-white/12 bg-[#0b1018] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                {syncSnap.transport === 'native-nearby' ? (
                  <Bluetooth className="h-4 w-4 text-cyan-300" />
                ) : (
                  <WifiOff className="h-4 w-4 text-amber-400" />
                )}
                <span>
                  {syncSnap.transport === 'native-nearby'
                    ? `Liaison locale native prête (${syncSnap.nativeProtocol})`
                    : 'Mode hors ligne navigateur — sans Bluetooth direct'}
                </span>
              </div>
              {syncSnap.transport === 'native-nearby' && (
                <span className="font-mono-num text-[11px] text-cyan-300">
                  {syncSnap.peers.length} appareil(s) relié(s)
                </span>
              )}
            </div>

            {syncSnap.transport === 'native-nearby' ? (
              <div className="space-y-2.5">
                {syncSnap.statusText && (
                  <p className="text-[11px] font-semibold text-cyan-200">
                    {syncSnap.statusText}
                  </p>
                )}
                {syncSnap.peers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-400/15 px-2 py-1 text-[11px] font-bold text-amber-200">
                      <Users className="h-3 w-3" />
                      Appareil {config.myDeviceIndex + 1} · {localDisplayName} ({syncSnap.role === 'host' ? 'Hôte' : 'Moi'})
                    </span>
                    {syncSnap.peers.map((peer) => (
                      <span
                        key={peer.peerId}
                        className="inline-flex items-center gap-1 rounded-md border border-cyan-400/40 bg-cyan-400/10 px-2 py-1 text-[11px] font-semibold text-cyan-200"
                      >
                        <Smartphone className="h-3 w-3" />
                        Appareil {peer.deviceIndex + 1} · {peer.name}
                      </span>
                    ))}
                  </div>
                )}
                {syncSnap.role === 'guest' && (
                  <p className="text-[11px] text-slate-300">
                    Connecté à l&apos;hôte — le circuit, le mode, les numéros d&apos;appareil et le départ se synchronisent automatiquement.
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {syncSnap.role === 'idle' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void syncClient.host(localDisplayName, config.myDeviceIndex)}
                        className="min-h-[38px] rounded-lg bg-cyan-400 px-4 text-xs font-bold text-slate-950 hover:bg-cyan-300 cursor-pointer"
                      >
                        Héberger en local
                      </button>
                      <button
                        type="button"
                        onClick={() => void syncClient.join(localDisplayName, config.myDeviceIndex)}
                        className="min-h-[38px] rounded-lg border border-cyan-400/50 bg-cyan-400/15 px-4 text-xs font-bold text-cyan-200 hover:bg-cyan-400/25 cursor-pointer"
                      >
                        Rejoindre
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void syncClient.disconnect()}
                      className="min-h-[38px] rounded-lg border border-rose-400/50 bg-rose-500/15 px-4 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                    >
                      Déconnecter ({syncSnap.role === 'host' ? 'Hôte' : 'Invité'})
                    </button>
                  )}
                  {syncSnap.lastError && (
                    <p className="w-full text-[11px] font-medium text-rose-300">
                      {syncSnap.lastError}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-slate-400">
                Les navigateurs bloquent le Bluetooth pair-à-pair entre téléphones. L&apos;écran scindé fonctionne immédiatement à 100 % hors ligne sur cet appareil ; pour relier plusieurs téléphones sans Internet, installez la version mobile empaquetée (Bluetooth / Proximité).
              </p>
            )}
          </div>
        </div>

        {/* Footer summary */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0b1018] px-6 py-4">
          <div className="text-xs text-slate-300">
            Cet écran affiche <span className="font-bold text-amber-300">{mySeat.playerSlots.length} vue(s)</span>{' '}
            ({mySeat.playerSlots.map((s) => `J${s + 1}`).join(', ')})
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenGarage}
              className={`min-h-[42px] rounded-lg px-4 text-xs font-semibold cursor-pointer ${
                mySeat.split
                  ? 'border border-cyan-400/60 bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/25'
                  : 'border border-white/15 bg-white/5 text-slate-100 hover:border-amber-400'
              }`}
            >
              {mySeat.split ? 'Choisir en écran scindé' : 'Pilotes & véhicules'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg bg-amber-400 px-5 font-display text-xs font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              Valider
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
