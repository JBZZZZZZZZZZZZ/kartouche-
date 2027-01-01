import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Lock, RotateCw, User, Wrench, X } from 'lucide-react';
import { CHARACTERS, getCharacterById, KART_CHASSIS } from '../game/catalog';
import { canUnlockKart } from '../game/save';
import { computeCombinedStats } from '../game/trackMath';
import type { CareerSave, LiveRoomState, SplitOrientation, StatBlock } from '../game/types';
import { ModelPreview360 } from './ModelPreview360';

interface PreRaceSelectModalProps {
  career: CareerSave;
  launchLabel: string;
  localSlots: number[];
  splitOrientation?: SplitOrientation;
  onSplitOrientation?: (o: SplitOrientation) => void;
  onSelectCharacter: (slotIndex: number, characterId: string) => void;
  onSelectKart: (slotIndex: number, kartId: string) => void;
  onRename: (slotIndex: number, name: string) => void;
  onUnlockKart: (kartId: string) => void;
  onCancel: () => void;
  onConfirmLaunch: () => void;
  /** Optional live Bluetooth room state for synchronized character/vehicle select */
  liveRoom?: LiveRoomState | null;
  onLivePlayerReady?: (localIndex: 0 | 1, ready: boolean) => void;
}

const STAT_LABELS: { key: keyof StatBlock; label: string; color: string }[] = [
  { key: 'topSpeed', label: 'Vitesse', color: 'bg-amber-400' },
  { key: 'accel', label: 'Accél.', color: 'bg-emerald-400' },
  { key: 'handling', label: 'Maniab.', color: 'bg-cyan-400' },
  { key: 'drift', label: 'Drift', color: 'bg-violet-400' },
  { key: 'weight', label: 'Poids', color: 'bg-rose-400' },
  { key: 'offroad', label: 'Hors-piste', color: 'bg-lime-400' },
];


interface SplitPlayerHalfProps {
  career: CareerSave;
  slotIndex: number;
  rotate: boolean;
  ready: boolean;
  onToggleReady: () => void;
  onSelectCharacter: (slotIndex: number, characterId: string) => void;
  onSelectKart: (slotIndex: number, kartId: string) => void;
  onRename: (slotIndex: number, name: string) => void;
  onUnlockKart: (kartId: string) => void;
}

const SplitPlayerHalf: React.FC<SplitPlayerHalfProps> = ({
  career,
  slotIndex,
  rotate,
  ready,
  onToggleReady,
  onSelectCharacter,
  onSelectKart,
  onRename,
  onUnlockKart,
}) => {
  const [step, setStep] = useState<'character' | 'vehicle'>('character');
  const cfg = career.players[slotIndex] ?? career.players[0];
  const chosenChar = getCharacterById(cfg.characterId);
  const combined = computeCombinedStats(cfg.kartId, cfg.characterId);

  return (
    <div
      data-split-half={slotIndex}
      data-split-rotated={rotate ? 'true' : 'false'}
      className={`flex h-full w-full flex-col overflow-hidden bg-[#0e1521] p-2 sm:p-3 text-slate-100 ${
        rotate ? 'rotate-180' : ''
      }`}
    >
      {/* Compact player header */}
      <div className="shrink-0 flex items-center justify-between gap-1.5 pb-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono-num text-[11px] font-black text-slate-950"
            style={{ backgroundColor: chosenChar.suitHex }}
          >
            J{slotIndex + 1}
          </span>
          <input
            type="text"
            maxLength={12}
            value={cfg.name}
            onChange={(e) => onRename(slotIndex, e.target.value)}
            aria-label={`Pseudo du joueur ${slotIndex + 1}`}
            placeholder={`J${slotIndex + 1}`}
            className="w-20 sm:w-28 rounded-md border border-white/15 bg-[#080d16] px-2 py-0.5 font-display text-xs font-bold text-white outline-none placeholder:text-slate-500"
          />
        </div>

        <div className="flex shrink-0 items-center gap-1 text-[10px] font-bold">
          <button
            type="button"
            onClick={() => {
              setStep('character');
              if (ready) onToggleReady();
            }}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 cursor-pointer ${
              step === 'character'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-white/10 text-slate-300'
            }`}
          >
            <User className="h-3 w-3" />
            <span>Perso</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setStep('vehicle');
              if (ready) onToggleReady();
            }}
            className={`inline-flex items-center gap-1 rounded px-2 py-1 cursor-pointer ${
              step === 'vehicle'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-white/10 text-slate-300'
            }`}
          >
            <Wrench className="h-3 w-3" />
            <span>Véhicule</span>
          </button>
        </div>
      </div>

      {/* Main split body: sticky 360° preview left + scrollable picker right */}
      <div className="grid min-h-0 flex-1 grid-cols-[40%_1fr] gap-2 sm:grid-cols-[42%_1fr]">
        <div className="flex min-h-0 flex-col gap-1.5">
          <ModelPreview360
            mode={step}
            characterId={cfg.characterId}
            kartId={cfg.kartId}
            rotated={rotate}
            className="min-h-0 flex-1"
          />
          <div className="shrink-0 grid grid-cols-3 gap-0.5 rounded-lg border border-white/10 bg-[#080d16] px-1.5 py-1 font-mono-num text-[9px] text-slate-300">
            <div className="flex items-center justify-center gap-0.5">
              <span>V</span>
              <span className="font-bold text-amber-300">{combined.topSpeed}</span>
            </div>
            <div className="flex items-center justify-center gap-0.5">
              <span>A</span>
              <span className="font-bold text-emerald-300">{combined.accel}</span>
            </div>
            <div className="flex items-center justify-center gap-0.5">
              <span>M</span>
              <span className="font-bold text-cyan-300">{combined.handling}</span>
            </div>
          </div>
        </div>

        {/* Scrollable character or vehicle list */}
        <div className="kart-scroll min-h-0 overflow-y-auto pr-0.5">
          {step === 'character' ? (
            <div className="grid grid-cols-2 gap-1.5">
              {CHARACTERS.map((ch) => {
                const selected = cfg.characterId === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onSelectCharacter(slotIndex, ch.id)}
                    className={`flex flex-col items-start rounded-lg border p-2 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-400/18'
                        : 'border-white/12 bg-[#0b1018] hover:border-white/30'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/45"
                        style={{ backgroundColor: ch.suitHex }}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/50"
                          style={{ backgroundColor: ch.helmetHex }}
                        />
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                    </div>
                    <span className="mt-1 truncate w-full font-display text-[11px] font-bold text-white">
                      {ch.name}
                    </span>
                    <span className="truncate w-full text-[9px] text-slate-400">{ch.role}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              {KART_CHASSIS.map((k) => {
                const unlocked = career.unlockedKartIds.includes(k.id);
                const selected = cfg.kartId === k.id;
                const unlockable = canUnlockKart(career, k.id);

                return (
                  <button
                    key={k.id}
                    type="button"
                    disabled={!unlocked && !unlockable}
                    onClick={() => {
                      if (unlocked) onSelectKart(slotIndex, k.id);
                      else if (unlockable) onUnlockKart(k.id);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-400/18'
                        : unlocked
                        ? 'border-white/12 bg-[#0b1018] hover:border-white/30'
                        : unlockable
                        ? 'border-emerald-400/40 bg-emerald-500/10'
                        : 'border-white/8 bg-[#0b1018]/60 opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-cyan-300">
                        {k.categoryLabel}
                      </div>
                      <div className="truncate font-display text-xs font-bold text-white">{k.name}</div>
                      <div className="font-mono-num text-[9px] text-slate-400">
                        V{k.stats.topSpeed} · A{k.stats.accel} · M{k.stats.handling}
                      </div>
                    </div>
                    {!unlocked ? (
                      unlockable ? (
                        <span className="shrink-0 rounded bg-emerald-400 px-1.5 py-0.5 text-[9px] font-bold text-slate-950">
                          Débloquer
                        </span>
                      ) : (
                        <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      )
                    ) : selected ? (
                      <Check className="h-4 w-4 shrink-0 text-amber-400" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom per-player action bar */}
      <div className="shrink-0 flex items-center justify-between gap-2 pt-1.5">
        {step === 'character' ? (
          <>
            <span className="truncate text-[10px] text-slate-400">
              {chosenChar.name} · {chosenChar.role}
            </span>
            <button
              type="button"
              onClick={() => setStep('vehicle')}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-amber-400 px-3.5 font-display text-xs font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              <span>Véhicule</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setStep('character');
                if (ready) onToggleReady();
              }}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 text-[11px] font-bold text-slate-200 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Perso</span>
            </button>
            <button
              type="button"
              data-split-ready={slotIndex}
              onClick={onToggleReady}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-4 font-display text-xs font-bold transition-colors cursor-pointer ${
                ready
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              <span>{ready ? 'PRÊT !' : 'Je suis prêt'}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export const PreRaceSelectModal: React.FC<PreRaceSelectModalProps> = ({
  career,
  launchLabel,
  localSlots,
  splitOrientation = 'face-to-face',
  onSplitOrientation,
  onSelectCharacter,
  onSelectKart,
  onRename,
  onUnlockKart,
  onCancel,
  onConfirmLaunch,
  liveRoom,
  onLivePlayerReady,
}) => {
  const [step, setStep] = useState<'character' | 'vehicle'>('character');
  const slots = localSlots.length > 0 ? localSlots : [0];
  const isSplitMode = slots.length >= 2;
  const isLive = Boolean(liveRoom);
  const [localReadySlots, setLocalReadySlots] = useState<Record<number, boolean>>({});
  const autoLaunchedRef = useRef(false);

  const isSlotReady = (slotIdx: number): boolean => {
    if (isLive && liveRoom) {
      return Boolean(liveRoom.players.find((p) => p.slot === slotIdx)?.ready);
    }
    return Boolean(localReadySlots[slotIdx]);
  };

  const toggleReady = (slotIdx: number) => {
    const localIdx = slots.indexOf(slotIdx) === 1 ? 1 : 0;
    const nextReady = !isSlotReady(slotIdx);
    if (isLive && onLivePlayerReady) {
      onLivePlayerReady(localIdx as 0 | 1, nextReady);
    } else {
      setLocalReadySlots((prev) => ({ ...prev, [slotIdx]: nextReady }));
    }
  };

  const localReadyCount = slots.slice(0, 2).filter((s) => isSlotReady(s)).length;
  const allLocalReady = isSplitMode && slots.slice(0, 2).every((s) => isSlotReady(s));
  const liveReadyCount = liveRoom ? liveRoom.players.filter((p) => p.ready).length : 0;
  const liveTotalCount = liveRoom ? liveRoom.players.length : 0;
  const allLiveReady = isLive && liveTotalCount > 0 && liveReadyCount === liveTotalCount;

  useEffect(() => {
    if (isLive) return; // Host triggers synchronized race:start in live mode!
    if (!allLocalReady) {
      autoLaunchedRef.current = false;
      return;
    }
    if (autoLaunchedRef.current) return;
    const t = window.setTimeout(() => {
      autoLaunchedRef.current = true;
      onConfirmLaunch();
    }, 380);
    return () => window.clearTimeout(t);
  }, [allLocalReady, isLive, onConfirmLaunch]);

  // --- SIMULTANEOUS 2-PLAYER FACE-TO-FACE SPLIT SELECTION ---
  if (isSplitMode) {
    const bottomSlot = slots[0] ?? 0;
    const topSlot = slots[1] ?? 1;
    const rotateTop = splitOrientation === 'face-to-face';

    return (
      <div
        className="fixed inset-0 z-40 flex flex-col bg-[#060a12]"
        role="dialog"
        aria-modal="true"
        aria-label="Sélection simultanée en écran scindé"
      >
        {/* Top half — Player 2 (rotated 180° when face-to-face to match GameHud.tsx) */}
        <div className="min-h-0 flex-1 border-b border-white/20">
          <SplitPlayerHalf
            career={career}
            slotIndex={topSlot}
            rotate={rotateTop}
            ready={isSlotReady(topSlot)}
            onToggleReady={() => toggleReady(topSlot)}
            onSelectCharacter={onSelectCharacter}
            onSelectKart={onSelectKart}
            onRename={onRename}
            onUnlockKart={onUnlockKart}
          />
        </div>

        {/* Center divider strip with Cancel, Orientation flip, Ready counter & Launch */}
        <div className="shrink-0 flex items-center justify-between gap-2 border-y border-white/25 bg-[#080d16] px-3 py-1.5 text-xs">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isLive ? 'Quitter' : 'Annuler'}</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            {onSplitOrientation && (
              <button
                type="button"
                onClick={() =>
                  onSplitOrientation(splitOrientation === 'face-to-face' ? 'stacked' : 'face-to-face')
                }
                aria-label="Basculer orientation écran scindé"
                className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-md border border-cyan-400/40 bg-cyan-400/10 px-2 text-[10px] font-bold text-cyan-200 cursor-pointer"
              >
                <RotateCw className="h-3 w-3" />
                <span>{rotateTop ? 'Vis-à-vis' : 'Même sens'}</span>
              </button>
            )}
            <span className="font-mono-num text-[11px] font-bold text-slate-200 whitespace-nowrap">
              {isLive
                ? `LIVE ${liveReadyCount}/${liveTotalCount} prêts`
                : `${localReadyCount}/2 prêts`}
            </span>
          </div>

          {isLive ? (
            <span
              className={`inline-flex min-h-[32px] shrink-0 items-center rounded-md px-2.5 text-[10px] font-bold whitespace-nowrap ${
                allLiveReady ? 'bg-emerald-400 text-slate-950' : 'bg-cyan-500/20 text-cyan-200'
              }`}
            >
              {allLiveReady ? 'Départ !' : 'En attente…'}
            </span>
          ) : (
            <button
              type="button"
              data-prerace-launch="true"
              onClick={onConfirmLaunch}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-md px-3 font-display text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                allLocalReady ? 'bg-emerald-400 text-slate-950' : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
              }`}
            >
              <span>Lancer !</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Bottom half — Player 1 (upright) */}
        <div className="min-h-0 flex-1 border-t border-white/20">
          <SplitPlayerHalf
            career={career}
            slotIndex={bottomSlot}
            rotate={false}
            ready={isSlotReady(bottomSlot)}
            onToggleReady={() => toggleReady(bottomSlot)}
            onSelectCharacter={onSelectCharacter}
            onSelectKart={onSelectKart}
            onRename={onRename}
            onUnlockKart={onUnlockKart}
          />
        </div>
      </div>
    );
  }

  // --- SINGLE-PLAYER 2-STEP MODAL ---
  const slotIndex = slots[0] ?? 0;
  const activeCfg = career.players[slotIndex] ?? career.players[0];
  const chosenChar = getCharacterById(activeCfg.characterId);
  const combined = computeCombinedStats(activeCfg.kartId, activeCfg.characterId);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a12]/88 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prerace-title"
    >
      <div className="flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1521] text-slate-100">
        {/* Header with 2-step indicator */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
              <button
                type="button"
                onClick={() => setStep('character')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 cursor-pointer ${
                  step === 'character'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <User className="h-3 w-3" />
                <span>1 · Personnage</span>
              </button>
              <ChevronRight className="h-3 w-3 text-slate-500" />
              <button
                type="button"
                onClick={() => setStep('vehicle')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 cursor-pointer ${
                  step === 'vehicle'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Wrench className="h-3 w-3" />
                <span>2 · Véhicule</span>
              </button>
            </div>
            <h2 id="prerace-title" className="font-display text-xl font-bold sm:text-2xl">
              {step === 'character' ? 'Choisissez votre personnage' : 'Choisissez votre véhicule'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label={isLive ? 'Quitter le salon' : 'Annuler le lancement'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live multi-device player ready strip */}
        {isLive && liveRoom && (
          <div className="shrink-0 flex flex-wrap items-center gap-1.5 border-b border-cyan-400/25 bg-[#0a1424] px-4 py-2 sm:px-6">
            <span className="mr-1 rounded bg-cyan-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950 uppercase">
              En live · {liveReadyCount}/{liveTotalCount}
            </span>
            {liveRoom.players.map((lp) => {
              const ch = getCharacterById(lp.characterId);
              const isMe = lp.slot === slotIndex;
              return (
                <span
                  key={lp.slot}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    lp.ready
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                      : isMe
                      ? 'border-amber-400/50 bg-amber-400/12 text-amber-100'
                      : 'border-white/12 bg-white/5 text-slate-300'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: ch.suitHex }}
                  />
                  <span>
                    J{lp.slot + 1} {lp.name}
                  </span>
                  <span className="text-[9px] font-bold uppercase">
                    {lp.ready ? 'PRÊT' : '…'}
                  </span>
                </span>
              );
            })}
          </div>
        )}

        {/* Sticky 360° 3D showcase + Pseudo bar — stays visible while scrolling */}
        <div className="shrink-0 space-y-2.5 border-b border-white/10 bg-[#0b1018]/90 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#080d16] px-2.5 py-1 text-xs text-slate-300">
              <span className="font-bold text-amber-300">Pseudo</span>
              <input
                type="text"
                maxLength={14}
                value={activeCfg.name}
                onChange={(e) => onRename(slotIndex, e.target.value)}
                aria-label={`Pseudo du joueur ${slotIndex + 1}`}
                placeholder="Votre pseudo"
                className="w-32 bg-transparent font-display text-sm font-bold text-white outline-none placeholder:text-slate-500"
              />
            </label>

            {step === 'vehicle' && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-1 text-xs">
                <span
                  className="h-3.5 w-3.5 rounded-full border border-white/40"
                  style={{ backgroundColor: chosenChar.suitHex }}
                />
                <span className="font-display font-bold text-white">{chosenChar.name}</span>
              </div>
            )}
          </div>

          <ModelPreview360
            mode={step}
            characterId={activeCfg.characterId}
            kartId={activeCfg.kartId}
            className="h-40 sm:h-48"
          />
        </div>

        {/* Scrollable selection body */}
        <div className="kart-scroll flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {step === 'character' ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {CHARACTERS.map((ch) => {
                const selected = activeCfg.characterId === ch.id;

                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onSelectCharacter(slotIndex, ch.id)}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-400/15'
                        : 'border-white/12 bg-[#0b1018] hover:border-white/30'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-white/40"
                          style={{ backgroundColor: ch.suitHex }}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-white/50"
                            style={{ backgroundColor: ch.helmetHex }}
                          />
                        </span>
                        <span className="font-display text-sm font-bold text-white">{ch.name}</span>
                      </div>
                      {selected && <Check className="h-4 w-4 shrink-0 text-amber-400" />}
                    </div>
                    <span className="mt-1.5 text-[11px] font-medium text-slate-300">{ch.role}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[11px] text-slate-300">
                <span
                  className="h-3.5 w-3.5 rounded-full border border-white/40"
                  style={{ backgroundColor: chosenChar.suitHex }}
                />
                <span>
                  Couleur automatique assortie à <strong className="text-white">{chosenChar.name}</strong>
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {KART_CHASSIS.map((k) => {
                  const unlocked = career.unlockedKartIds.includes(k.id);
                  const selected = activeCfg.kartId === k.id;
                  const unlockable = canUnlockKart(career, k.id);

                  return (
                    <div
                      key={k.id}
                      className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                        selected ? 'border-amber-400 bg-amber-400/12' : 'border-white/12 bg-[#0b1018]'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                              {k.categoryLabel}
                            </span>
                            <h4 className="font-display text-base font-bold text-white">{k.name}</h4>
                          </div>
                          {!unlocked && <Lock className="h-4 w-4 shrink-0 text-slate-500" />}
                          {selected && <Check className="h-4 w-4 shrink-0 text-amber-400" />}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-400">{k.description}</p>
                        <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1">
                          {STAT_LABELS.map(({ key, label, color }) => (
                            <div key={key} className="space-y-0.5">
                              <div className="flex justify-between text-[10px] text-slate-300">
                                <span>{label}</span>
                                <span className="font-mono-num">{k.stats[key]}</span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                <div className={`h-full ${color}`} style={{ width: `${k.stats[key] * 10}%` }} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="mt-3">
                        {unlocked ? (
                          <button
                            type="button"
                            onClick={() => onSelectKart(slotIndex, k.id)}
                            className={`min-h-[38px] w-full rounded-lg text-xs font-bold cursor-pointer ${
                              selected
                                ? 'bg-amber-400 text-slate-950'
                                : 'border border-white/15 bg-white/5 text-white hover:border-amber-400'
                            }`}
                          >
                            {selected ? 'Sélectionné' : 'Choisir'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!unlockable}
                            onClick={() => onUnlockKart(k.id)}
                            className={`min-h-[38px] w-full rounded-lg text-xs font-bold cursor-pointer ${
                              unlockable
                                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                                : 'bg-white/5 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {unlockable ? `Débloquer (${k.unlockHint})` : k.unlockHint}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-white/12 bg-[#0b1018] p-3">
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-200">Stats du véhicule ({activeCfg.name || `J${slotIndex + 1}`})</span>
              <span className="text-slate-400">Sur 10 · pilotes cosmétiques</span>
            </div>
            <div className="grid grid-cols-3 gap-x-4 gap-y-1.5 sm:grid-cols-6">
              {STAT_LABELS.map(({ key, label, color }) => (
                <div key={key} className="space-y-0.5">
                  <div className="flex justify-between text-[10px] text-slate-300">
                    <span>{label}</span>
                    <span className="font-mono-num font-bold text-white">{combined[key]}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all duration-150 ${color}`}
                      style={{ width: `${Math.min(100, (combined[key] / 10) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer navigation */}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-[#0b1018] px-4 py-3 sm:px-6 pb-safe">
          {step === 'character' ? (
            <>
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[44px] rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-bold text-slate-200 hover:border-white/35 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                data-prerace-next="true"
                onClick={() => setStep('vehicle')}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-lg bg-amber-400 px-6 font-display text-sm font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
              >
                <span>Choisir le véhicule</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  if (isLive && isSlotReady(slotIndex)) {
                    toggleReady(slotIndex);
                  }
                  setStep('character');
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-bold text-slate-200 hover:border-white/35 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Personnage</span>
              </button>
              {isLive ? (
                <button
                  type="button"
                  data-prerace-ready="true"
                  onClick={() => toggleReady(slotIndex)}
                  className={`inline-flex min-h-[46px] items-center gap-1.5 rounded-lg px-5 sm:px-7 font-display text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                    allLiveReady
                      ? 'bg-emerald-400 text-slate-950'
                      : isSlotReady(slotIndex)
                      ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  }`}
                >
                  <Check className="h-4 w-4 shrink-0" />
                  <span>
                    {allLiveReady
                      ? 'Démarrage…'
                      : isSlotReady(slotIndex)
                      ? `PRÊT ! (${liveReadyCount}/${liveTotalCount})`
                      : 'Je suis prêt'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  data-prerace-launch="true"
                  onClick={onConfirmLaunch}
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-lg bg-amber-400 px-4 sm:px-6 font-display text-sm font-bold text-slate-950 hover:bg-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{launchLabel}</span>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
