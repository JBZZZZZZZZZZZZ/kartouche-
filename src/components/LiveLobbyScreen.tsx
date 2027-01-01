import React from 'react';
import {
  ArrowLeft,
  Bluetooth,
  Check,
  ChevronRight,
  Crown,
  Flag,
  Lock,
  LogOut,
  RotateCw,
  Smartphone,
  SplitSquareHorizontal,
  Swords,
  Trophy,
} from 'lucide-react';
import { BATTLE_VARIANTS, CIRCUITS, CUPS, ENGINE_CLASSES } from '../game/catalog';
import { canDeviceSplitInRoom, getTotalLivePlayersRequested } from '../game/liveRoom';
import type {
  BattleVariant,
  BiomeId,
  CupId,
  EngineClass,
  LiveLobbyMode,
  LiveRoomState,
  SplitOrientation,
} from '../game/types';

interface LiveLobbyScreenProps {
  room: LiveRoomState;
  localPeerId: string;
  isHost: boolean;
  splitOrientation: SplitOrientation;
  statusText?: string | null;
  lastError?: string | null;
  protocolReady: boolean;
  legacyPeerCount: number;
  onUpdateMode: (mode: LiveLobbyMode) => void;
  onUpdateCup: (cupId: CupId) => void;
  onUpdateCircuit: (circuitId: string) => void;
  onUpdateEngineClass: (cls: EngineClass) => void;
  onUpdateLaps: (laps: number) => void;
  onUpdateBattleVariant: (variant: BattleVariant) => void;
  onHostContinueToSplit: () => void;
  onHostBackToMode: () => void;
  onDeviceSplitChoice: (splitCount: 1 | 2, confirmed: boolean) => void;
  onSplitOrientation: (o: SplitOrientation) => void;
  onLeave: () => void;
}

const BIOME_SWATCH: Record<BiomeId, string> = {
  canyon: '#e07a3d',
  coast: '#06b6d4',
  city: '#ec4899',
  alpine: '#7dd3fc',
  volcano: '#f97316',
  stadium: '#22c55e',
  autumn: '#f59e0b',
  desert: '#eab308',
  beach: '#2dd4bf',
  sakura: '#f472b6',
};

const BIOME_LABELS: Record<BiomeId, string> = {
  canyon: 'Canyon',
  coast: 'Côte',
  city: 'Ville',
  alpine: 'Hiver',
  volcano: 'Volcan',
  stadium: 'Stade',
  autumn: 'Automne',
  desert: 'Désert',
  beach: 'Plage',
  sakura: 'Cerisiers',
};

const LIVE_MODES: {
  id: LiveLobbyMode;
  label: string;
  hint: string;
  accent: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'battle',
    label: 'Bataille',
    hint: 'Arène 4 modes',
    accent: 'border-rose-400 bg-rose-500/20 text-white',
    icon: <Swords className="h-5 w-5 text-rose-300" />,
  },
  {
    id: 'grand-prix',
    label: 'Grand Prix',
    hint: '4 courses · Podium',
    accent: 'border-amber-400 bg-amber-400/20 text-white',
    icon: <Trophy className="h-5 w-5 text-amber-300" />,
  },
  {
    id: 'single',
    label: 'Course Libre',
    hint: '1 à 5 tours',
    accent: 'border-emerald-400 bg-emerald-500/20 text-white',
    icon: <Flag className="h-5 w-5 text-emerald-300" />,
  },
];

export const LiveLobbyScreen: React.FC<LiveLobbyScreenProps> = ({
  room,
  localPeerId,
  isHost,
  splitOrientation,
  statusText,
  lastError,
  protocolReady,
  legacyPeerCount,
  onUpdateMode,
  onUpdateCup,
  onUpdateCircuit,
  onUpdateEngineClass,
  onUpdateLaps,
  onUpdateBattleVariant,
  onHostContinueToSplit,
  onHostBackToMode,
  onDeviceSplitChoice,
  onSplitOrientation,
  onLeave,
}) => {
  const myDevice = room.devices.find((d) => d.peerId === localPeerId) ?? room.devices[0];
  const mySplitAllowed = canDeviceSplitInRoom(room, localPeerId);
  const confirmedCount = room.devices.filter((d) => d.splitConfirmed).length;
  const totalRequestedPlayers = getTotalLivePlayersRequested(room.devices);
  const activeCup = CUPS.find((c) => c.id === room.selectedCupId) ?? CUPS[0];

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col bg-[#060a12]/94 text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-lobby-title"
      data-live-phase={room.phase}
      data-live-role={isHost ? 'host' : 'guest'}
    >
      {/* Top persistent LIVE header */}
      <header className="shrink-0 border-b border-white/12 bg-[#0b1018]/95 px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-400 px-2.5 py-1 text-[11px] font-black tracking-wider text-slate-950 uppercase whitespace-nowrap">
              <Bluetooth className="h-3.5 w-3.5" />
              En live
            </span>
            <h1
              id="live-lobby-title"
              className="font-display text-lg font-bold tracking-wide text-white truncate sm:text-xl"
            >
              Salon {room.roomCode}
            </h1>
            <span
              className={`hidden sm:inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                isHost
                  ? 'border-amber-400/60 bg-amber-400/15 text-amber-300'
                  : 'border-cyan-400/40 bg-cyan-400/10 text-cyan-200'
              }`}
            >
              {isHost ? <Crown className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              {isHost ? 'Hôte' : 'Invité'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-lg border border-white/15 bg-[#080d16] px-2.5 py-1 font-mono-num text-[11px] font-bold text-cyan-300 whitespace-nowrap">
              {room.devices.length} tél. connecté{room.devices.length > 1 ? 's' : ''}
            </span>
            <button
              type="button"
              onClick={onLeave}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-400/45 bg-rose-500/15 px-3 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quitter</span>
            </button>
          </div>
        </div>

        {/* Connected phones strip */}
        <div className="mx-auto mt-2.5 flex max-w-4xl flex-wrap items-center gap-1.5">
          {room.devices.map((dev) => {
            const isMe = dev.peerId === localPeerId;
            return (
              <span
                key={dev.peerId}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold ${
                  isMe
                    ? 'border-amber-400/60 bg-amber-400/15 text-amber-100'
                    : 'border-white/15 bg-white/5 text-slate-200'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {dev.isHost && <Crown className="h-3 w-3 text-amber-300" />}
                <span>
                  {dev.label}
                  {isMe ? ' (Moi)' : ''}
                </span>
                {room.phase === 'split-choice' && (
                  <span
                    className={`rounded px-1 text-[10px] font-bold ${
                      dev.splitConfirmed
                        ? 'bg-emerald-400/25 text-emerald-200'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {dev.splitConfirmed ? `${dev.splitCount}J OK` : `${dev.splitCount}J…`}
                  </span>
                )}
              </span>
            );
          })}
          {statusText && (
            <span className="ml-auto text-[11px] font-medium text-cyan-200/90">{statusText}</span>
          )}
        </div>
        {lastError && (
          <div className="mx-auto mt-2 max-w-4xl rounded-lg border border-rose-400/50 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-200">
            {lastError}
          </div>
        )}
        {!protocolReady && !lastError && (
          <div className="mx-auto mt-2 max-w-4xl rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-100">
            Vérification de la version des téléphones connectés…
          </div>
        )}
        {legacyPeerCount > 0 && (
          <div className="mx-auto mt-2 max-w-4xl rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-100">
            Compatibilité limitée avec {legacyPeerCount} ancienne(s) version(s) : départ et impacts non garantis en direct.
          </div>
        )}
      </header>

      {/* Main step area */}
      <main className="kart-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-5">
          {/* Step indicator */}
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider sm:gap-2 sm:text-[11px]">
            <span
              className={`rounded-md px-2 py-1 whitespace-nowrap sm:px-2.5 ${
                room.phase === 'mode-select'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              1 · Mode
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span
              className={`rounded-md px-2 py-1 whitespace-nowrap sm:px-2.5 ${
                room.phase === 'split-choice'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-white/10 text-slate-400'
              }`}
            >
              2 · Scindé
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="rounded-md bg-white/10 px-2 py-1 text-slate-400 whitespace-nowrap sm:px-2.5">
              3 · Pilotes & Prêt
            </span>
          </div>

          {/* === STEP 1: MODE SELECT (EXACTLY 3 modes: Bataille / Grand Prix / Course Libre) === */}
          {room.phase === 'mode-select' && (
            <div className="space-y-4">
              {!isHost ? (
                <div
                  className="flex items-center gap-2.5 rounded-xl border border-cyan-400/50 bg-cyan-500/12 px-4 py-3 text-xs font-bold text-cyan-200 sm:text-sm"
                  data-live-readonly-banner="true"
                >
                  <Lock className="h-4 w-4 shrink-0 text-cyan-300" />
                  <span>
                    L&apos;hôte choisit le mode de jeu… Vous voyez son écran en direct (lecture seule).
                  </span>
                </div>
              ) : (
                <p className="text-xs text-slate-300 sm:text-sm">
                  Choisissez le mode pour tous les téléphones connectés, puis validez.
                </p>
              )}

              {/* Read-only lock container for guests */}
              <div
                aria-disabled={!isHost}
                className={`space-y-4 ${!isHost ? 'pointer-events-none select-none opacity-85' : ''}`}
              >
                {/* STRICTLY 3 MODE CARDS */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {LIVE_MODES.map((opt) => {
                    const active = room.mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!isHost}
                        data-live-mode={opt.id}
                        onClick={() => onUpdateMode(opt.id)}
                        className={`flex min-h-[82px] flex-col items-start justify-center rounded-2xl border-2 px-4 py-3 text-left transition-colors ${
                          active
                            ? opt.accent
                            : 'border-white/15 bg-[#0e1521] text-slate-300 hover:border-white/35 hover:text-white'
                        } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="flex items-center gap-2 font-display text-lg font-bold">
                            {opt.icon}
                            {opt.label}
                          </span>
                          {active && <Check className="h-4 w-4 shrink-0" />}
                        </div>
                        <span className="mt-1 text-xs text-slate-300/85">{opt.hint}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Engine class + laps */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-[#0e1521] p-1">
                    {(['50cc', '100cc', '150cc', 'mirror', '200cc'] as EngineClass[]).map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateEngineClass(cls)}
                        className={`min-h-[36px] rounded-lg px-3 text-xs font-bold font-mono-num whitespace-nowrap ${
                          room.engineClass === cls
                            ? cls === 'mirror'
                              ? 'bg-violet-400 text-slate-950'
                              : 'bg-amber-400 text-slate-950'
                            : 'text-slate-300 hover:text-white'
                        } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                      >
                        {ENGINE_CLASSES[cls].label}
                      </button>
                    ))}
                  </div>

                  {room.mode === 'single' && (
                    <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-[#0e1521] p-1">
                      {[1, 3, 5].map((l) => (
                        <button
                          key={l}
                          type="button"
                          disabled={!isHost}
                          onClick={() => onUpdateLaps(l)}
                          className={`min-h-[36px] rounded-lg px-3 text-xs font-bold font-mono-num whitespace-nowrap ${
                            room.lapsCount === l ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
                          } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                        >
                          {l}T
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Mode-specific selector */}
                {room.mode === 'battle' ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {BATTLE_VARIANTS.map((v) => {
                      const active = room.battleVariant === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={!isHost}
                          onClick={() => onUpdateBattleVariant(v.id)}
                          className={`rounded-xl border p-3.5 text-left transition-colors ${
                            active
                              ? 'border-rose-400 bg-[#1e1324] text-white'
                              : 'border-white/15 bg-[#0e1521] text-slate-300 hover:border-white/35'
                          } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-sm font-bold">{v.label}</span>
                            <span className="font-mono-num text-[11px] text-rose-300">{v.short}</span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400">{v.description}</p>
                        </button>
                      );
                    })}
                  </div>
                ) : room.mode === 'grand-prix' ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {CUPS.map((cup) => {
                      const active = room.selectedCupId === cup.id;
                      return (
                        <button
                          key={cup.id}
                          type="button"
                          disabled={!isHost}
                          onClick={() => {
                            onUpdateCup(cup.id);
                            onUpdateCircuit(cup.circuitIds[0]);
                          }}
                          className={`rounded-xl border p-3.5 text-left transition-colors ${
                            active
                              ? 'border-amber-400 bg-[#172235] text-white'
                              : 'border-white/15 bg-[#0e1521] text-slate-300 hover:border-white/35'
                          } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-base font-bold">{cup.name}</span>
                            {active && <Check className="h-4 w-4 text-amber-400" />}
                          </div>
                          <p className="mt-1 text-xs text-slate-400">{cup.description}</p>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                    {CIRCUITS.map((c) => {
                      const active = room.circuitId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={!isHost}
                          onClick={() => onUpdateCircuit(c.id)}
                          className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                            active
                              ? 'border-emerald-400 bg-[#112622] text-white'
                              : 'border-white/15 bg-[#0e1521] text-slate-300 hover:border-white/35'
                          } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                        >
                          <span className="inline-flex w-full items-center gap-1.5 text-xs font-bold truncate">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: BIOME_SWATCH[c.biome] }}
                            />
                            <span className="truncate">{c.name}</span>
                          </span>
                          <span className="pl-4 text-[10px] text-slate-400">{BIOME_LABELS[c.biome]}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* === STEP 2: PER-DEVICE SPLIT CHOICE === */}
          {room.phase === 'split-choice' && myDevice && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-bold text-white">
                  Cet écran se scinde-t-il ?
                </h2>
                <p className="text-xs text-slate-300 sm:text-sm">
                  Chaque téléphone choisit indépendamment 1 joueur ou 2 joueurs en écran scindé. Dès que tout le monde a validé, la sélection des pilotes démarre.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  data-live-split="1"
                  onClick={() => onDeviceSplitChoice(1, false)}
                  className={`flex min-h-[104px] flex-col items-start justify-between rounded-2xl border-2 p-4 text-left transition-colors cursor-pointer ${
                    myDevice.splitCount === 1
                      ? 'border-amber-400 bg-amber-400/18 text-white'
                      : 'border-white/15 bg-[#0e1521] text-slate-300 hover:border-white/35'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <Smartphone className="h-6 w-6 text-amber-300" />
                    {myDevice.splitCount === 1 && <Check className="h-5 w-5 text-amber-400" />}
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold">1 joueur · Plein écran</div>
                    <div className="text-xs text-slate-300/85">Un seul pilote sur ce téléphone</div>
                  </div>
                </button>

                <button
                  type="button"
                  data-live-split="2"
                  disabled={!mySplitAllowed && myDevice.splitCount !== 2}
                  onClick={() => onDeviceSplitChoice(2, false)}
                  className={`flex min-h-[104px] flex-col items-start justify-between rounded-2xl border-2 p-4 text-left transition-colors ${
                    myDevice.splitCount === 2
                      ? 'border-cyan-400 bg-cyan-500/20 text-white cursor-pointer'
                      : mySplitAllowed
                      ? 'border-white/15 bg-[#0e1521] text-slate-300 hover:border-cyan-400/60 cursor-pointer'
                      : 'border-white/10 bg-[#0e1521]/55 text-slate-500 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <SplitSquareHorizontal className="h-6 w-6 text-cyan-300" />
                    {myDevice.splitCount === 2 && <Check className="h-5 w-5 text-cyan-300" />}
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold">2 joueurs · Écran scindé</div>
                    <div className="text-xs text-slate-300/85">
                      {mySplitAllowed || myDevice.splitCount === 2
                        ? 'Deux pilotes partagent ce téléphone'
                        : 'Limite de 6 joueurs humains atteinte'}
                    </div>
                  </div>
                </button>
              </div>

              {myDevice.splitCount === 2 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/35 bg-[#0b1526] px-4 py-3">
                  <span className="text-xs font-semibold text-cyan-100">
                    Sens de l&apos;écran scindé sur cet appareil
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onSplitOrientation(splitOrientation === 'face-to-face' ? 'stacked' : 'face-to-face')
                    }
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-cyan-400/50 bg-cyan-400/15 px-3.5 text-xs font-bold text-cyan-200 cursor-pointer"
                  >
                    <RotateCw className="h-4 w-4" />
                    <span>{splitOrientation === 'face-to-face' ? 'Vis-à-vis (180°)' : 'Même sens (Empilé)'}</span>
                  </button>
                </div>
              )}

              {/* Live table of all devices' split choices */}
              <div className="rounded-2xl border border-white/12 bg-[#0e1521] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                  <span className="font-bold text-slate-200 whitespace-nowrap">
                    Téléphones ({confirmedCount}/{room.devices.length} validé{confirmedCount > 1 ? 's' : ''})
                  </span>
                  <span className="font-mono-num text-cyan-300 whitespace-nowrap">
                    {Math.min(6, totalRequestedPlayers)} joueur(s) au total
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {room.devices.map((dev) => {
                    const isMe = dev.peerId === localPeerId;
                    return (
                      <div
                        key={dev.peerId}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs ${
                          dev.splitConfirmed
                            ? 'border-emerald-400/45 bg-emerald-500/10'
                            : 'border-white/12 bg-[#080d16]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {dev.isHost ? (
                            <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                          ) : (
                            <Smartphone className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                          )}
                          <span className="font-bold text-white truncate">
                            {dev.label}
                            {isMe ? ' (Moi)' : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono-num text-[11px] text-slate-300">
                            {dev.splitCount === 2 ? '2J scindé' : '1J'}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              dev.splitConfirmed
                                ? 'bg-emerald-400 text-slate-950'
                                : 'bg-white/10 text-slate-300'
                            }`}
                          >
                            {dev.splitConfirmed ? 'Validé' : 'En attente'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Bottom action bar */}
      <footer className="shrink-0 border-t border-white/12 bg-[#0b1018]/95 px-4 py-3 sm:px-6 pb-safe">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2.5">
          {room.phase === 'mode-select' ? (
            isHost ? (
              <>
                <div className="text-xs text-slate-300">
                  Mode choisi :{' '}
                  <strong className="text-white">
                    {room.mode === 'battle'
                      ? 'Bataille'
                      : room.mode === 'grand-prix'
                      ? `Grand Prix (${activeCup.name})`
                      : 'Course Libre'}
                  </strong>
                  {' · '}
                  <span className="font-mono-num text-amber-300">{ENGINE_CLASSES[room.engineClass].label}</span>
                </div>
                <button
                  type="button"
                  data-live-confirm-mode="true"
                  disabled={!protocolReady}
                  onClick={onHostContinueToSplit}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-6 font-display text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer sm:w-auto"
                >
                  <span>Valider le mode</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="flex w-full items-center justify-center gap-2 py-1.5 text-xs font-bold text-cyan-200">
                <Lock className="h-4 w-4 text-cyan-300" />
                <span>En attente que l&apos;hôte valide le mode…</span>
              </div>
            )
          ) : (
            <>
              <div className="flex items-center gap-2">
                {isHost && (
                  <button
                    type="button"
                    onClick={onHostBackToMode}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-bold text-slate-200 hover:border-white/35 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Mode</span>
                  </button>
                )}
                <span className="text-xs text-slate-300">
                  {confirmedCount}/{room.devices.length} appareil(s) prêt(s)
                </span>
              </div>
              {myDevice && (
                <button
                  type="button"
                  data-live-confirm-split="true"
                  disabled={!protocolReady}
                  onClick={() => onDeviceSplitChoice(myDevice.splitCount, !myDevice.splitConfirmed)}
                  className={`inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-6 font-display text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer sm:w-auto ${
                    myDevice.splitConfirmed
                      ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                      : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                  }`}
                >
                  <Check className="h-4 w-4" />
                  <span>{myDevice.splitConfirmed ? 'Écran validé ✓' : 'Valider mon écran'}</span>
                </button>
              )}
            </>
          )}
        </div>
      </footer>
    </div>
  );
};
