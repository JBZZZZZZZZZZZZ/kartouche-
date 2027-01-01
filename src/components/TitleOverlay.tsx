import React, { useState } from 'react';
import {
  ArrowLeft,
  Award,
  ChevronRight,
  Coins,
  Compass,
  Download,
  Flag,
  Gauge,
  RefreshCw,
  Smartphone,
  Swords,
  Timer,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import type { ApkUpdateInfo, ApkUpdateState } from '../game/apkUpdate';
import { BATTLE_VARIANTS, CIRCUITS, CUPS, ENGINE_CLASSES } from '../game/catalog';
import type { BattleVariant, BiomeId, CareerSave, CupId, EngineClass, GameMode, MedalTier } from '../game/types';
import { PWAInstallButton } from './PWAInstallButton';

interface TitleOverlayProps {
  career: CareerSave;
  mode: GameMode;
  onModeChange: (mode: GameMode) => void;
  onSelectCircuit: (id: string) => void;
  onSelectCup: (id: CupId) => void;
  onSelectEngineClass: (cls: EngineClass) => void;
  onSelectBattleVariant: (variant: BattleVariant) => void;
  onSelectLaps: (laps: number) => void;
  onStart: () => void;
  onEnterSolo: () => void;
  onSelectSplitLocal: () => void;
  onOpenGarage: () => void;
  onOpenMultiDevice: () => void;
  onOpenRecords: () => void;
  onToggleAudio: () => void;
  onToggleAutoThrottle: () => void;
  onToggleSmartSteering: () => void;
  onRenamePlayer: (name: string) => void;
  syncBadge?: string | null;
  apkUpdate?: ApkUpdateInfo | null;
  apkStatus?: ApkUpdateState | null;
  onCheckApkUpdate?: () => void;
  onInstallApkUpdate?: () => void;
}

type MenuView = 'home' | 'solo' | 'multi';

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

const MEDAL_COLORS: Record<MedalTier, string> = {
  none: 'text-slate-600',
  bronze: 'text-amber-600',
  silver: 'text-slate-300',
  gold: 'text-amber-400',
  platinum: 'text-cyan-300',
};

const SOLO_MODES: { id: GameMode; label: string; hint: string; icon: React.ReactNode }[] = [
  { id: 'grand-prix', label: 'Grand Prix', hint: '4 courses', icon: <Trophy className="h-4 w-4 text-amber-300" /> },
  { id: 'single', label: 'Course Libre', hint: '1 à 5 tours', icon: <Flag className="h-4 w-4 text-emerald-300" /> },
  { id: 'time-trial', label: 'Chrono', hint: 'Fantôme', icon: <Timer className="h-4 w-4 text-sky-300" /> },
];

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  career,
  mode,
  onModeChange,
  onSelectCircuit,
  onSelectCup,
  onSelectEngineClass,
  onSelectBattleVariant,
  onSelectLaps,
  onStart,
  onEnterSolo,
  onSelectSplitLocal,
  onOpenGarage,
  onOpenMultiDevice,
  onOpenRecords,
  onToggleAudio,
  onToggleAutoThrottle,
  onToggleSmartSteering,
  onRenamePlayer,
  syncBadge,
  apkUpdate,
  apkStatus,
  onCheckApkUpdate,
  onInstallApkUpdate,
}) => {
  const [menuView, setMenuView] = useState<MenuView>('home');
  const activeCup = CUPS.find((c) => c.id === career.selectedCupId) ?? CUPS[0];
  const md = career.multiDevice;
  const mySeat = md.devices[md.myDeviceIndex] ?? md.devices[0];
  const trophyCount = Object.values(career.cupTrophies).reduce((s, a) => s + a.length, 0);

  const openSolo = () => {
    onEnterSolo();
    setMenuView('solo');
  };

  const openMulti = () => {
    if (mode !== 'split' && mode !== 'battle') {
      onSelectSplitLocal();
    }
    setMenuView('multi');
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-7 lg:p-10">
      {/* Soft edge scrim: light on home so the sunlit 3D world breathes wide open */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 transition-opacity duration-300 ${
          menuView === 'home'
            ? 'bg-gradient-to-t from-[#080d16]/72 via-transparent to-[#080d16]/35'
            : 'bg-gradient-to-r from-[#080d16]/90 via-[#080d16]/68 to-[#080d16]/25'
        }`}
      />

      {/* Minimal Top Utility Bar */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex shrink-0 items-center gap-2.5 sm:gap-3 text-xs font-medium text-white tabular-nums whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5 hud-stroke">
            <Coins className="h-4 w-4 shrink-0 text-amber-400" />
            <span className="font-mono-num text-sm font-bold text-amber-300">{career.totalCoins}</span>
          </span>
          <span aria-hidden="true" className="text-white/40">·</span>
          <span className="inline-flex items-center gap-1.5 hud-stroke text-slate-100">
            <Award className="h-4 w-4 shrink-0 text-cyan-300" />
            <span className="font-mono-num sm:font-sans">{trophyCount}<span className="hidden sm:inline"> coupes</span></span>
          </span>
          {syncBadge && (
            <button
              type="button"
              onClick={onOpenMultiDevice}
              className="rounded-md bg-cyan-400 px-2 py-0.5 font-mono-num text-[10px] font-bold text-slate-950 whitespace-nowrap cursor-pointer"
            >
              {syncBadge}
            </button>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenGarage}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/20 bg-[#0b1018]/82 px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Garage</span>
          </button>
          <button
            type="button"
            onClick={onOpenRecords}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/20 bg-[#0b1018]/82 px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Award className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Palmarès</span>
          </button>
          {onCheckApkUpdate && (
            <button
              type="button"
              onClick={apkUpdate && onInstallApkUpdate ? onInstallApkUpdate : onCheckApkUpdate}
              disabled={apkStatus?.status === 'checking' || apkStatus?.status === 'downloading'}
              aria-label={
                apkUpdate
                  ? `Installer la mise à jour v${apkUpdate.versionName}`
                  : 'Vérifier les mises à jour'
              }
              title={
                apkUpdate
                  ? `Installer la mise à jour v${apkUpdate.versionName}`
                  : 'Vérifier les mises à jour APK (Wi-Fi / 4G)'
              }
              className={`inline-flex h-10 min-w-[40px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-75 disabled:cursor-wait ${
                apkUpdate
                  ? 'border-emerald-300 bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  : apkStatus?.status === 'checking' || apkStatus?.status === 'downloading'
                  ? 'border-amber-400/70 bg-[#0b1018]/88 text-amber-300'
                  : 'border-white/20 bg-[#0b1018]/82 text-white hover:border-emerald-400 hover:text-emerald-300'
              }`}
            >
              {apkUpdate ? (
                <>
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>v{apkUpdate.versionName}</span>
                </>
              ) : (
                <>
                  <RefreshCw
                    className={`h-3.5 w-3.5 shrink-0 ${
                      apkStatus?.status === 'checking' || apkStatus?.status === 'downloading' ? 'animate-spin' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">MAJ</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleAudio}
            aria-label={career.audioEnabled ? 'Couper le son' : 'Activer le son'}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 bg-[#0b1018]/82 text-white transition-colors hover:border-amber-400 hover:text-amber-300 cursor-pointer"
          >
            {career.audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <div className="hidden md:block">
            <PWAInstallButton compact />
          </div>
        </div>
      </div>

      {/* Compact APK update feedback toast under the utility bar */}
      {apkStatus?.message && apkStatus.status !== 'idle' && (
        <div className="pointer-events-none relative z-10 mt-2 flex justify-end">
          <div
            role="status"
            className={`max-w-[300px] rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold shadow-lg ${
              apkStatus.status === 'ready'
                ? 'border-emerald-400/70 bg-emerald-950/90 text-emerald-200'
                : apkStatus.status === 'checking' || apkStatus.status === 'downloading'
                ? 'border-amber-400/60 bg-[#0b1018]/92 text-amber-200'
                : apkStatus.status === 'signature-mismatch' || apkStatus.status === 'no-wifi' || apkStatus.status === 'no-network'
                ? 'border-amber-400/60 bg-[#1a1308]/92 text-amber-200'
                : apkStatus.status === 'error'
                ? 'border-rose-400/60 bg-[#1c0c10]/92 text-rose-200'
                : 'border-white/20 bg-[#0b1018]/90 text-slate-200'
            }`}
          >
            {apkStatus.message}
          </div>
        </div>
      )}

      {/* VIEW 1: CLEAN HERO HOME SCREEN (Live 3D world + Emblem + 2 Bold Mode Buttons!) */}
      {menuView === 'home' && (
        <div className="relative z-10 mt-auto mb-3 sm:my-auto sm:max-w-xl space-y-6">
          <div className="space-y-2.5 text-center sm:text-left">
            <svg
              viewBox="0 0 475 86"
              className="mx-auto h-14 w-auto sm:mx-0 sm:h-[82px]"
              role="img"
              aria-label="Kartouche"
            >
              <polygon points="4,14 26,14 14,72 -4,72" fill="#f5a623" transform="translate(8,0)" />
              <polygon points="28,14 42,14 30,72 16,72" fill="#f26b5b" transform="translate(8,0)" />
              <text
                x="60"
                y="60"
                fill="#ffffff"
                stroke="#080d16"
                strokeWidth="7"
                paintOrder="stroke fill"
                fontFamily="Chakra Petch, sans-serif"
                fontStyle="italic"
                fontWeight="700"
                fontSize="58"
                letterSpacing="2"
              >
                KARTOUCHE
              </text>
              <rect x="62" y="70" width="292" height="5" fill="#f5a623" />
              <rect x="362" y="70" width="70" height="5" fill="#22d3ee" />
            </svg>
            <p className="text-xs font-medium text-white hud-stroke sm:text-sm">
              10 circuits · 4 coupes · arcade 3D hors ligne
            </p>
          </div>

          <div className="pointer-events-auto grid grid-cols-1 gap-3 sm:grid-cols-2 sm:max-w-[640px]">
            <button
              type="button"
              data-menu="solo"
              onClick={openSolo}
              className="group flex min-h-[78px] w-full items-center justify-between gap-2.5 overflow-hidden rounded-xl border-2 border-amber-300/90 bg-amber-400 px-4 py-4 text-left text-slate-950 shadow-xl transition-transform hover:-translate-y-0.5 hover:bg-amber-300 cursor-pointer"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-950/15">
                  <User className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xl font-bold leading-tight tracking-wide">SOLO</div>
                  <div className="truncate text-[11px] font-semibold text-slate-900/80">
                    Grand Prix · Libre · Chrono
                  </div>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-0.5" />
            </button>

            <button
              type="button"
              data-menu="multi"
              onClick={openMulti}
              className="group flex min-h-[78px] w-full items-center justify-between gap-2.5 overflow-hidden rounded-xl border-2 border-cyan-300/85 bg-[#0b1526]/92 px-4 py-4 text-left text-white shadow-xl transition-transform hover:-translate-y-0.5 hover:border-cyan-200 hover:bg-[#10203a] cursor-pointer"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-cyan-400/20 text-cyan-300">
                  <Users className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xl font-bold leading-tight tracking-wide">MULTIJOUEUR</div>
                  <div className="truncate text-[11px] font-semibold text-cyan-200/85">
                    Scindé · Bataille · Bluetooth
                  </div>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-cyan-300 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW 2: SOLO SUB-MENU */}
      {menuView === 'solo' && (
        <div className="relative z-10 my-auto w-full max-w-lg space-y-3.5">
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMenuView('home')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/20 bg-[#0b1018]/88 px-3 py-1.5 text-xs font-bold text-white hover:border-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Accueil</span>
            </button>
            <h2 className="font-display text-lg font-bold tracking-wide text-amber-300 hud-stroke">
              MODE SOLO
            </h2>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-[#0b1018]/90 px-2.5 py-1.5 text-xs text-slate-300 focus-within:border-amber-400">
              <input
                type="text"
                maxLength={14}
                value={career.players[0]?.name ?? 'Joueur 1'}
                onChange={(e) => onRenamePlayer(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                aria-label="Pseudo du joueur 1"
                placeholder="Pseudo"
                className="w-24 bg-transparent font-display text-xs font-bold text-white outline-none placeholder:text-slate-500 sm:w-28"
              />
            </label>
          </div>

          {/* Solo Mode Cards */}
          <div className="pointer-events-auto grid grid-cols-3 gap-2">
            {SOLO_MODES.map((opt) => {
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onModeChange(opt.id)}
                  className={`flex min-h-[60px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-amber-400 bg-amber-400/20 text-white'
                      : 'border-white/15 bg-[#0b1018]/84 text-slate-300 hover:border-white/35 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap">
                    {opt.icon}
                    {opt.label}
                  </span>
                  <span className="mt-0.5 text-[10px] text-slate-400 whitespace-nowrap">{opt.hint}</span>
                </button>
              );
            })}
          </div>

          {/* Engine Class, Laps & Assists */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#0b1018]/84 p-1">
              {(['50cc', '100cc', '150cc', 'mirror', '200cc'] as EngineClass[]).map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => onSelectEngineClass(cls)}
                  className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-bold font-mono-num transition-colors whitespace-nowrap cursor-pointer ${
                    career.engineClass === cls
                      ? cls === 'mirror'
                        ? 'bg-violet-400 text-slate-950'
                        : 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {ENGINE_CLASSES[cls].label}
                </button>
              ))}
            </div>

            {mode === 'single' && (
              <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#0b1018]/84 p-1">
                {[1, 3, 5].map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => onSelectLaps(l)}
                    className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-bold font-mono-num transition-colors whitespace-nowrap cursor-pointer ${
                      career.lapsCount === l ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {l}T
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={onToggleAutoThrottle}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                career.autoThrottle
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/15 bg-[#0b1018]/84 text-slate-300 hover:text-white'
              }`}
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>Auto-gaz</span>
            </button>

            <button
              type="button"
              onClick={onToggleSmartSteering}
              className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                career.smartSteering
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                  : 'border-white/15 bg-[#0b1018]/84 text-slate-300 hover:text-white'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Aide virage</span>
            </button>
          </div>

          {/* Cup or Circuit Grid */}
          {mode === 'grand-prix' ? (
            <div className="pointer-events-auto grid grid-cols-2 gap-2">
              {CUPS.map((cup) => {
                const active = career.selectedCupId === cup.id;
                const wonClasses = career.cupTrophies[cup.id] ?? [];
                return (
                  <button
                    key={cup.id}
                    type="button"
                    onClick={() => {
                      onSelectCup(cup.id);
                      onSelectCircuit(cup.circuitIds[0]);
                    }}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-amber-400 bg-[#141e30]/95 text-white'
                        : 'border-white/15 bg-[#0b1018]/84 text-slate-300 hover:border-white/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display text-sm font-bold">{cup.name}</span>
                      {wonClasses.length > 0 && (
                        <span className="text-[10px] font-mono-num text-amber-400">
                          {wonClasses.join('·')}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{cup.description}</p>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="pointer-events-auto kart-scroll grid max-h-[214px] grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
              {CIRCUITS.map((c) => {
                const active = career.selectedCircuitId === c.id;
                const medal = career.medalsByCircuit[c.id] ?? 'none';
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCircuit(c.id)}
                    className={`flex min-h-[46px] flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-amber-400 bg-[#141e30]/95 text-white'
                        : 'border-white/15 bg-[#0b1018]/84 text-slate-300 hover:border-white/35'
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-1 text-xs font-semibold truncate">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: BIOME_SWATCH[c.biome] }}
                        />
                        <span className="truncate">{c.name}</span>
                      </span>
                      {medal !== 'none' && <Award className={`h-3.5 w-3.5 shrink-0 ${MEDAL_COLORS[medal]}`} />}
                    </span>
                    <span className="text-[10px] text-slate-400 pl-4">
                      {career.bestTimesByCircuit[c.id]
                        ? `${career.bestTimesByCircuit[c.id].toFixed(1)}s · ${BIOME_LABELS[c.biome]}`
                        : BIOME_LABELS[c.biome]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="pointer-events-auto pt-1">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-8 py-3 font-display text-base font-bold tracking-wide text-slate-950 transition-colors hover:bg-amber-300 cursor-pointer sm:w-auto"
            >
              <span>
                {mode === 'grand-prix'
                  ? `Choisir pilote · ${activeCup.name}`
                  : mode === 'time-trial'
                  ? 'Choisir pilote · Chrono'
                  : 'Choisir pilote & kart'}
              </span>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW 3: LOCAL MULTIPLAYER SUB-MENU */}
      {menuView === 'multi' && (
        <div className="relative z-10 my-auto w-full max-w-lg space-y-3.5">
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMenuView('home')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/20 bg-[#0b1018]/88 px-3 py-1.5 text-xs font-bold text-white hover:border-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Accueil</span>
            </button>
            <h2 className="font-display text-lg font-bold tracking-wide text-cyan-300 hud-stroke">
              MULTIJOUEUR LOCAL
            </h2>
            <span className="font-mono-num text-[11px] font-bold text-slate-300 hud-stroke">
              {md.totalPlayers}J · {md.totalDevices} tél.
            </span>
          </div>

          {/* 3 Dedicated Multi Cards */}
          <div className="pointer-events-auto grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={onSelectSplitLocal}
              className={`flex min-h-[64px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                mode === 'split'
                  ? 'border-cyan-400 bg-cyan-500/20 text-white'
                  : 'border-white/15 bg-[#0b1018]/84 text-slate-300 hover:border-white/35 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap">
                <Users className="h-4 w-4 text-cyan-300" />
                Écran scindé
              </span>
              <span className="mt-0.5 text-[10px] text-slate-400 whitespace-nowrap">2J vis-à-vis</span>
            </button>

            <button
              type="button"
              onClick={() => onModeChange('battle')}
              className={`flex min-h-[64px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                mode === 'battle'
                  ? 'border-rose-400 bg-rose-500/20 text-white'
                  : 'border-white/15 bg-[#0b1018]/84 text-slate-300 hover:border-white/35 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap">
                <Swords className="h-4 w-4 text-rose-300" />
                Bataille
              </span>
              <span className="mt-0.5 text-[10px] text-slate-400 whitespace-nowrap">Arène 4 modes</span>
            </button>

            <button
              type="button"
              onClick={onOpenMultiDevice}
              className="flex min-h-[64px] flex-col items-start justify-center rounded-xl border border-white/20 bg-[#0b1018]/84 px-3 py-2 text-left text-slate-200 transition-colors hover:border-cyan-300 hover:text-white cursor-pointer"
            >
              <span className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap">
                <Smartphone className="h-4 w-4 text-emerald-300" />
                Bluetooth
              </span>
              <span className="mt-0.5 text-[10px] text-slate-400 whitespace-nowrap">
                {syncBadge ? `Connecté · ${md.roomCode}` : '2–6 appareils'}
              </span>
            </button>
          </div>

          {/* Engine Class & Laps */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#0b1018]/84 p-1">
              {(['50cc', '100cc', '150cc', 'mirror', '200cc'] as EngineClass[]).map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => onSelectEngineClass(cls)}
                  className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-bold font-mono-num transition-colors whitespace-nowrap cursor-pointer ${
                    career.engineClass === cls
                      ? cls === 'mirror'
                        ? 'bg-violet-400 text-slate-950'
                        : 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {ENGINE_CLASSES[cls].label}
                </button>
              ))}
            </div>

            {mode === 'split' && (
              <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#0b1018]/84 p-1">
                {[1, 3, 5].map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => onSelectLaps(l)}
                    className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-bold font-mono-num transition-colors whitespace-nowrap cursor-pointer ${
                      career.lapsCount === l ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {l}T
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Battle Variant or Circuit Selector */}
          {mode === 'battle' ? (
            <div className="pointer-events-auto grid grid-cols-2 gap-2">
              {BATTLE_VARIANTS.map((v) => {
                const active = career.battleVariant === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onSelectBattleVariant(v.id)}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-rose-400 bg-[#1e1324]/95 text-white'
                        : 'border-white/15 bg-[#0b1018]/84 text-slate-300 hover:border-white/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold">{v.label}</span>
                      <span className="text-[10px] font-mono-num text-rose-300">{v.short}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{v.description}</p>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="pointer-events-auto kart-scroll grid max-h-[214px] grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
              {CIRCUITS.map((c) => {
                const active = career.selectedCircuitId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCircuit(c.id)}
                    className={`flex min-h-[46px] flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-cyan-400 bg-[#102036]/95 text-white'
                        : 'border-white/15 bg-[#0b1018]/84 text-slate-300 hover:border-white/35'
                    }`}
                  >
                    <span className="inline-flex w-full items-center gap-1.5 text-xs font-semibold truncate">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: BIOME_SWATCH[c.biome] }}
                      />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 pl-4">{BIOME_LABELS[c.biome]}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="pointer-events-auto pt-1">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-8 py-3 font-display text-base font-bold tracking-wide text-slate-950 transition-colors hover:bg-cyan-300 cursor-pointer sm:w-auto"
            >
              <span>
                {mode === 'battle'
                  ? 'Choisir pilotes · Bataille'
                  : `Choisir pilotes (${mySeat.playerSlots.length} vue${mySeat.playerSlots.length > 1 ? 's' : ''})`}
              </span>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Subtle flat footer */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-white hud-stroke">
        <p className="rounded bg-[#080d16]/52 px-2.5 py-1">
          Joystick 360° / Flèches · Drift auto · E Objet (1 max)
        </p>
        <p className="hidden rounded bg-[#080d16]/52 px-2.5 py-1 text-slate-200 sm:block">
          Hors ligne · Web Audio
        </p>
      </div>
    </div>
  );
};
