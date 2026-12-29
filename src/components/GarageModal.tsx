import React, { useState } from 'react';
import { Check, Coins, Gauge, Lock, RotateCw, User, Wrench, X } from 'lucide-react';
import { CHARACTERS, getCharacterById, KART_CHASSIS } from '../game/catalog';
import { canUnlockKart, countTotalTrophies } from '../game/save';
import { computeCombinedStats } from '../game/trackMath';
import type { CareerSave, SplitOrientation, StatBlock } from '../game/types';
import { ModelPreview360 } from './ModelPreview360';

interface GarageModalProps {
  career: CareerSave;
  onClose: () => void;
  onSelectKart: (slotIndex: number, kartId: string) => void;
  onSelectCharacter: (slotIndex: number, characterId: string) => void;
  onRename: (slotIndex: number, name: string) => void;
  onUnlockKart: (kartId: string) => void;
  onSplitOrientation: (o: SplitOrientation) => void;
  onToggleAutoThrottle: () => void;
}

const STAT_LABELS: { key: keyof StatBlock; label: string; color: string }[] = [
  { key: 'topSpeed', label: 'Vitesse', color: 'bg-amber-400' },
  { key: 'accel', label: 'Accélération', color: 'bg-emerald-400' },
  { key: 'handling', label: 'Maniabilité', color: 'bg-cyan-400' },
  { key: 'drift', label: 'Dérapage', color: 'bg-violet-400' },
  { key: 'weight', label: 'Poids / Choc', color: 'bg-rose-400' },
  { key: 'offroad', label: 'Hors-piste', color: 'bg-lime-400' },
];

export const GarageModal: React.FC<GarageModalProps> = ({
  career,
  onClose,
  onSelectKart,
  onSelectCharacter,
  onRename,
  onUnlockKart,
  onSplitOrientation,
  onToggleAutoThrottle,
}) => {
  const activePlayerCount = Math.max(2, career.multiDevice.totalPlayers);
  const [slotIndex, setSlotIndex] = useState(0);
  const [previewMode, setPreviewMode] = useState<'character' | 'vehicle'>('vehicle');
  const safeSlot = Math.min(slotIndex, career.players.length - 1);
  const activeCfg = career.players[safeSlot] ?? career.players[0];
  const chosenChar = getCharacterById(activeCfg.characterId);
  const trophies = countTotalTrophies(career);
  const combined = computeCombinedStats(activeCfg.kartId, activeCfg.characterId);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a12]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="garage-title"
      onClick={onClose}
    >
      <div
        className="kart-scroll flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1521] text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 id="garage-title" className="font-display text-2xl font-bold">
              Garage, Pilotes & Véhicules
            </h2>
            <p className="text-xs text-slate-400">
              <span className="inline-flex items-center gap-1 font-mono-num text-amber-300">
                <Coins className="h-3.5 w-3.5" /> {career.totalCoins} pièces
              </span>
              <span className="mx-2">·</span>
              <span>{trophies} coupes remportées</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le garage"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sticky interactive 360° 3D Preview with Character / Vehicle switch */}
        <div className="shrink-0 space-y-2 border-b border-white/10 bg-[#0b1018]/90 px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#080d16] p-1">
              <button
                type="button"
                onClick={() => setPreviewMode('character')}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2.5 text-[11px] font-bold cursor-pointer ${
                  previewMode === 'character' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                <User className="h-3 w-3" />
                <span>Pilote</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('vehicle')}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2.5 text-[11px] font-bold cursor-pointer ${
                  previewMode === 'vehicle' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Wrench className="h-3 w-3" />
                <span>Véhicule</span>
              </button>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
              <span
                className="h-3.5 w-3.5 rounded-full border border-white/40"
                style={{ backgroundColor: chosenChar.suitHex }}
              />
              <span>Couleur du pilote</span>
            </div>
          </div>
          <ModelPreview360
            mode={previewMode}
            characterId={activeCfg.characterId}
            kartId={activeCfg.kartId}
            className="h-40 sm:h-48"
          />
        </div>

        <div className="kart-scroll flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Player Tabs + Name + Options */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#080d16] p-1 border border-white/10">
              {Array.from({ length: activePlayerCount }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSlotIndex(idx)}
                  className={`min-h-[38px] rounded-md px-3.5 text-xs font-bold cursor-pointer ${
                    safeSlot === idx ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  J{idx + 1}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <span>Nom</span>
                <input
                  type="text"
                  maxLength={14}
                  value={activeCfg.name}
                  onChange={(e) => onRename(safeSlot, e.target.value)}
                  className="w-32 rounded-lg border border-white/15 bg-[#080d16] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-amber-400"
                />
              </label>

              <button
                type="button"
                onClick={onToggleAutoThrottle}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs cursor-pointer ${
                  career.autoThrottle
                    ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200'
                    : 'border-white/15 bg-[#080d16] text-slate-300'
                }`}
              >
                <Gauge className="h-3.5 w-3.5" />
                <span>Auto-gaz : {career.autoThrottle ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onSplitOrientation(career.splitOrientation === 'face-to-face' ? 'stacked' : 'face-to-face')
                }
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#080d16] px-3 py-1.5 text-xs text-slate-200 hover:border-amber-400 cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5 text-cyan-300" />
                <span>
                  {career.splitOrientation === 'face-to-face' ? 'Face-à-face' : 'Même sens'}
                </span>
              </button>
            </div>
          </div>

          {/* Combined live stat readout (Vehicle + Character) */}
          <div className="rounded-xl border border-white/12 bg-[#0b1018] p-4">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200">
                Stats combinées ({activeCfg.name})
              </span>
              <span className="text-[11px] text-slate-400">
                Véhicule + bonus du pilote (sur 12)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3">
              {STAT_LABELS.map(({ key, label, color }) => (
                <div key={key} className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>{label}</span>
                    <span className="font-mono-num font-bold text-white">{combined[key]}/12</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all duration-150 ${color}`}
                      style={{ width: `${Math.min(100, (combined[key] / 12) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Character Roster (8 drivers with stat modifiers) */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-300">Pilotes (bonus de statistiques)</h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {CHARACTERS.map((ch) => {
                const selected = activeCfg.characterId === ch.id;
                const modChips = Object.entries(ch.modifiers)
                  .filter(([, v]) => v !== 0 && v !== undefined)
                  .map(([k, v]) => {
                    const short: Record<string, string> = {
                      topSpeed: 'VIT',
                      accel: 'ACC',
                      handling: 'MAN',
                      drift: 'DRF',
                      weight: 'PDS',
                      offroad: 'HP',
                    };
                    return `${short[k] ?? k} ${v! > 0 ? '+' : ''}${v}`;
                  });

                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onSelectCharacter(safeSlot, ch.id)}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-amber-400/12'
                        : 'border-white/12 bg-[#0b1018] hover:border-white/30'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-5 w-5 rounded-full border border-white/30 shrink-0"
                          style={{ backgroundColor: ch.suitHex }}
                        />
                        <span className="font-display text-sm font-bold text-white">{ch.name}</span>
                      </div>
                      {selected && <Check className="h-4 w-4 text-amber-400 shrink-0" />}
                    </div>
                    <span className="mt-1 text-[11px] text-slate-400">{ch.role}</span>
                    <div className="mt-2 flex flex-wrap gap-1 font-mono-num text-[10px]">
                      {modChips.slice(0, 4).map((txt) => (
                        <span
                          key={txt}
                          className={`rounded px-1.5 py-0.5 ${
                            txt.includes('+') ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {txt}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Vehicles Grid (6 categories) */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-300">Véhicules (6 catégories)</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {KART_CHASSIS.map((k) => {
                const unlocked = career.unlockedKartIds.includes(k.id);
                const selected = activeCfg.kartId === k.id;
                const unlockable = canUnlockKart(career, k.id);

                return (
                  <div
                    key={k.id}
                    className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                      selected
                        ? 'border-amber-400 bg-amber-400/10'
                        : 'border-white/12 bg-[#0b1018]'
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
                        {!unlocked && <Lock className="h-4 w-4 text-slate-500 shrink-0" />}
                        {selected && <Check className="h-4 w-4 text-amber-400 shrink-0" />}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">{k.description}</p>

                      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
                        {STAT_LABELS.map(({ key, label, color }) => (
                          <div key={key} className="space-y-0.5">
                            <div className="flex justify-between text-[10px] text-slate-300">
                              <span>{label}</span>
                              <span className="font-mono-num">{k.stats[key]}</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className={`h-full ${color}`}
                                style={{ width: `${k.stats[key] * 10}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4">
                      {unlocked ? (
                        <button
                          type="button"
                          onClick={() => onSelectKart(safeSlot, k.id)}
                          className={`min-h-[40px] w-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                            selected
                              ? 'bg-amber-400 text-slate-950'
                              : 'border border-white/15 bg-white/5 text-white hover:border-amber-400'
                          }`}
                        >
                          {selected ? 'Équipé' : 'Choisir ce véhicule'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!unlockable}
                          onClick={() => onUnlockKart(k.id)}
                          className={`min-h-[40px] w-full rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                            unlockable
                              ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                              : 'bg-white/5 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {unlockable ? `Débloquer (${k.unlockHint})` : `Requis : ${k.unlockHint}`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
