import React from 'react';
import { Award, ChevronRight, Coins, Compass, Gauge, Palette, Smartphone, Swords, Users, Volume2, VolumeX, Wrench } from 'lucide-react';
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
  onOpenGarage: () => void;
  onOpenMultiDevice: () => void;
  onOpenRecords: () => void;
  onToggleAudio: () => void;
  onToggleAutoThrottle: () => void;
  onToggleSmartSteering: () => void;
  onRenamePlayer: (name: string) => void;
  syncBadge?: string | null;
}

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

const MEDAL_COLORS: Record<MedalTier, string> = {
  none: 'text-slate-600',
  bronze: 'text-amber-600',
  silver: 'text-slate-300',
  gold: 'text-amber-400',
  platinum: 'text-cyan-300',
};

const MODE_OPTIONS: { id: GameMode; label: string; hint: string }[] = [
  { id: 'grand-prix', label: 'Grand Prix', hint: '4 courses' },
  { id: 'single', label: 'Course Libre', hint: '1 à 5 tours' },
  { id: 'battle', label: 'Bataille', hint: 'Arène 4 modes' },
  { id: 'split', label: 'Multi / Scindé', hint: '1–6J · Tél.' },
  { id: 'time-trial', label: 'Chrono', hint: 'Fantôme' },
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
  onOpenGarage,
  onOpenMultiDevice,
  onOpenRecords,
  onToggleAudio,
  onToggleAutoThrottle,
  onToggleSmartSteering,
  onRenamePlayer,
  syncBadge,
}) => {
  const activeCup = CUPS.find((c) => c.id === career.selectedCupId) ?? CUPS[0];
  const md = career.multiDevice;
  const mySeat = md.devices[md.myDeviceIndex] ?? md.devices[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 lg:p-10">
      {/* Subtle scrim on left side so emblem & controls stay crisp over any biome */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 left-0 w-full max-w-2xl bg-gradient-to-r from-[#080d16]/88 via-[#080d16]/52 to-transparent"
      />

      {/* Top row: bank + utility actions */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-3 text-xs font-medium text-slate-200 tabular-nums">
          <span className="inline-flex items-center gap-1.5 hud-stroke">
            <Coins className="h-4 w-4 text-amber-400" />
            <span className="font-mono-num text-sm font-bold text-amber-300">{career.totalCoins}</span>
          </span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="inline-flex items-center gap-1.5 hud-stroke text-slate-300">
            <Award className="h-4 w-4 text-cyan-300" />
            <span>{Object.values(career.cupTrophies).reduce((s, a) => s + a.length, 0)} coupes</span>
          </span>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenMultiDevice}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-[#0b1018]/85 px-3 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:border-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Appareils</span>
            {syncBadge && (
              <span className="rounded bg-cyan-400 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-slate-950">
                {syncBadge}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenGarage}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b1018]/85 px-3 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Garage</span>
          </button>
          <button
            type="button"
            onClick={onOpenRecords}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0b1018]/85 px-3 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Award className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Palmarès</span>
          </button>
          <button
            type="button"
            onClick={onToggleAudio}
            aria-label={career.audioEnabled ? 'Couper le son' : 'Activer le son'}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0b1018]/85 text-slate-200 transition-colors hover:border-amber-400 hover:text-amber-300 cursor-pointer"
          >
            {career.audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <div className="hidden md:block">
            <PWAInstallButton compact />
          </div>
        </div>
      </div>

      {/* Left-anchored focal lockup leaving center/right 3D world sweeping live */}
      <div className="relative z-10 my-auto max-w-lg space-y-4">
        <div className="space-y-2">
          <svg
            viewBox="0 0 475 86"
            className="h-12 w-auto sm:h-[74px]"
            role="img"
            aria-label="Kartouche"
          >
            <polygon points="4,14 26,14 14,72 -4,72" fill="#f5a623" transform="translate(8,0)" />
            <polygon points="28,14 42,14 30,72 16,72" fill="#f26b5b" transform="translate(8,0)" />
            <text
              x="60"
              y="60"
              fill="#f8fafc"
              stroke="#080d16"
              strokeWidth="6"
              paintOrder="stroke fill"
              fontFamily="Chakra Petch, sans-serif"
              fontStyle="italic"
              fontWeight="700"
              fontSize="58"
              letterSpacing="2"
            >
              KARTOUCHE
            </text>
            <rect x="62" y="70" width="292" height="4" fill="#f5a623" />
            <rect x="362" y="70" width="70" height="4" fill="#22d3ee" />
          </svg>
          <p className="text-xs text-slate-300 hud-stroke sm:text-sm">
            10 circuits · 4 coupes · automne, hiver, plage, ville, désert &amp; cerisiers
          </p>
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-[#0b1018]/90 px-2.5 py-1.5 text-xs text-slate-300 focus-within:border-amber-400">
              <span className="font-semibold text-amber-300">Pseudo</span>
              <input
                type="text"
                maxLength={14}
                value={career.players[mySeat.playerSlots[0] ?? 0]?.name ?? `Joueur ${(mySeat.playerSlots[0] ?? 0) + 1}`}
                onChange={(e) => onRenamePlayer(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                aria-label={`Pseudo du joueur ${(mySeat.playerSlots[0] ?? 0) + 1}`}
                placeholder="Votre pseudo"
                className="w-32 bg-transparent font-display text-xs font-bold text-white outline-none placeholder:text-slate-500 sm:w-36"
              />
            </label>
            {(md.totalPlayers > 1 || md.totalDevices > 1) && (
              <button
                type="button"
                onClick={onOpenMultiDevice}
                className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/35 bg-[#0b1018]/80 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 hover:border-cyan-300 cursor-pointer"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>
                  {md.totalPlayers}J · {md.totalDevices} tél. · App. {md.myDeviceIndex + 1} (
                  {mySeat.split ? `${mySeat.playerSlots.length} vues` : '1 vue'}) · {md.roomCode}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Mode Selector */}
        <div className="pointer-events-auto grid grid-cols-2 gap-1.5 sm:grid-cols-5">
          {MODE_OPTIONS.map((opt) => {
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onModeChange(opt.id);
                  if (opt.id === 'split' && md.totalPlayers === 1) {
                    onOpenMultiDevice();
                  }
                }}
                className={`flex min-h-[48px] flex-col items-start justify-center rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                  active
                    ? opt.id === 'battle'
                      ? 'border-rose-400 bg-rose-500/20 text-white'
                      : 'border-amber-400 bg-amber-400/20 text-white'
                    : 'border-white/15 bg-[#0b1018]/80 text-slate-300 hover:border-white/35 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1 text-[11px] font-bold whitespace-nowrap">
                  {opt.id === 'split' && <Users className="h-3.5 w-3.5 text-cyan-300" />}
                  {opt.id === 'battle' && <Swords className="h-3.5 w-3.5 text-rose-300" />}
                  {opt.label}
                </span>
                <span className="text-[10px] text-slate-400 whitespace-nowrap">{opt.hint}</span>
              </button>
            );
          })}
        </div>

        {/* Engine Class, Lap Selector & Accessibility Toggles */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/15 bg-[#0b1018]/80 p-1">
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

          {mode !== 'grand-prix' && mode !== 'time-trial' && mode !== 'battle' && (
            <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#0b1018]/80 p-1">
              {[1, 3, 5].map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => onSelectLaps(l)}
                  className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-bold font-mono-num transition-colors whitespace-nowrap cursor-pointer ${
                    career.lapsCount === l
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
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
                : 'border-white/15 bg-[#0b1018]/80 text-slate-300 hover:text-white'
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
                : 'border-white/15 bg-[#0b1018]/80 text-slate-300 hover:text-white'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            <span>Aide virage</span>
          </button>
        </div>

        {/* Cup, Battle Variant or Circuit Selector */}
        {mode === 'battle' ? (
          <div className="pointer-events-auto grid grid-cols-2 gap-2">
            {BATTLE_VARIANTS.map((v) => {
              const active = career.battleVariant === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectBattleVariant(v.id)}
                  className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-rose-400 bg-[#1c1322]/92 text-white'
                      : 'border-white/15 bg-[#0b1018]/80 text-slate-300 hover:border-white/35'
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
        ) : mode === 'grand-prix' ? (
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
                  className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-amber-400 bg-[#121a28]/92 text-white'
                      : 'border-white/15 bg-[#0b1018]/80 text-slate-300 hover:border-white/35'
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
                  className={`flex min-h-[42px] flex-col items-start justify-center rounded-lg border px-2.5 py-1 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-amber-400 bg-[#121a28]/92 text-white'
                      : 'border-white/15 bg-[#0b1018]/80 text-slate-300 hover:border-white/35'
                  }`}
                >
                  <span className="flex w-full items-center justify-between gap-1 text-xs font-semibold truncate">
                    <span className="truncate">{c.name}</span>
                    {medal !== 'none' && <Award className={`h-3.5 w-3.5 shrink-0 ${MEDAL_COLORS[medal]}`} />}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {career.bestTimesByCircuit[c.id]
                      ? `${career.bestTimesByCircuit[c.id].toFixed(1)}s · ${BIOME_LABELS[c.biome]}`
                      : BIOME_LABELS[c.biome]}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Primary Start CTA */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-lg bg-amber-400 px-8 py-3 font-display text-base font-bold tracking-wide text-slate-950 transition-colors hover:bg-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>
              {mode === 'grand-prix'
                ? `Lancer ${activeCup.name}`
                : mode === 'battle'
                ? 'Lancer Bataille'
                : mode === 'split'
                ? `Lancer (${mySeat.playerSlots.length} vue${mySeat.playerSlots.length > 1 ? 's' : ''})`
                : mode === 'time-trial'
                ? 'Contre-la-montre'
                : 'Démarrer la course'}
            </span>
            <ChevronRight className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="inline-flex min-h-[54px] items-center gap-2 rounded-lg border border-white/20 bg-[#0b1018]/85 px-4 py-3 text-xs font-semibold text-slate-200 hover:border-amber-400 hover:text-amber-300 whitespace-nowrap cursor-pointer"
          >
            <Palette className="h-4 w-4" />
            <span>Pilotes & véhicules</span>
          </button>
        </div>
      </div>

      {/* Bottom flat borderless control hint */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-white hud-stroke sm:text-xs">
        <p className="rounded bg-[#080d16]/58 px-2.5 py-1">
          Joystick 360° (avancer, reculer, tourner) / Flèches · Drift auto · E Objet (1 max) · R Route
        </p>
        <p className="rounded bg-[#080d16]/58 px-2.5 py-1 text-[11px] text-slate-200">Hors ligne · Web Audio synthétisé</p>
      </div>
    </div>
  );
};
