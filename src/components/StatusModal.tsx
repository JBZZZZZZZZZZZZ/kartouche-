import React from 'react';
import { Award, ChevronRight, Coins, Compass, Gauge, Home, Play, RotateCcw, Trophy } from 'lucide-react';
import { ACHIEVEMENTS } from '../game/catalog';
import type { MedalTier, RaceSummary } from '../game/types';

interface PauseModalProps {
  circuitName: string;
  autoThrottle: boolean;
  smartSteering: boolean;
  onToggleAutoThrottle: () => void;
  onToggleSmartSteering: () => void;
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  circuitName,
  autoThrottle,
  smartSteering,
  onToggleAutoThrottle,
  onToggleSmartSteering,
  onResume,
  onRestart,
  onQuit,
}) => (
  <div
    className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a12]/78 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="pause-title"
  >
    <div className="w-full max-w-sm space-y-5 rounded-2xl border border-white/15 bg-[#0e1521] p-6 text-center text-white">
      <div>
        <h2 id="pause-title" className="font-display text-3xl font-bold">
          Pause
        </h2>
        <p className="mt-1 text-xs text-slate-400">{circuitName}</p>
      </div>
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={onResume}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 font-display text-sm font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
        >
          <Play className="h-4 w-4" />
          <span>Reprendre</span>
        </button>
        <button
          type="button"
          onClick={onToggleSmartSteering}
          className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border px-5 py-2.5 text-xs font-semibold cursor-pointer ${
            smartSteering
              ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
              : 'border-white/15 bg-white/5 text-slate-300'
          }`}
        >
          <Compass className="h-4 w-4" />
          <span>Aide au braquage : {smartSteering ? 'ACTIVÉE' : 'DÉSACTIVÉE'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleAutoThrottle}
          className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border px-5 py-2.5 text-xs font-semibold cursor-pointer ${
            autoThrottle
              ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200'
              : 'border-white/15 bg-white/5 text-slate-300'
          }`}
        >
          <Gauge className="h-4 w-4" />
          <span>Auto-gaz téléphone : {autoThrottle ? 'ACTIVÉ' : 'DÉSACTIVÉ'}</span>
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white hover:border-amber-400 cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Recommencer</span>
        </button>
        <button
          type="button"
          onClick={onQuit}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-white/12 px-5 py-2.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          <Home className="h-4 w-4" />
          <span>Menu principal</span>
        </button>
      </div>
    </div>
  </div>
);

interface ResultsModalProps {
  summary: RaceSummary;
  onNext: () => void;
  onRestart: () => void;
  onQuit: () => void;
}

const MEDAL_LABELS: Record<MedalTier, string> = {
  none: 'Aucune médaille',
  bronze: 'Médaille de Bronze',
  silver: 'Médaille d’Argent',
  gold: 'Médaille d’Or',
  platinum: 'Médaille Platine',
};

export const ResultsModal: React.FC<ResultsModalProps> = ({
  summary,
  onNext,
  onRestart,
  onQuit,
}) => {
  const p1 = summary.entries.find((e) => e.isHuman) ?? summary.entries[0];
  const won = p1?.rank === 1;
  const isGpNext = summary.mode === 'grand-prix' && !summary.cupComplete;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a12]/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="results-title"
    >
      <div className="kart-scroll flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1521] text-white">
        <div className="border-b border-white/10 p-6 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400">
            <Trophy className="h-6 w-6" />
          </div>
          <h2 id="results-title" className="font-display text-3xl font-bold">
            {summary.cupComplete
              ? `${summary.cupName} terminée !`
              : won
              ? 'Victoire !'
              : `${p1?.rank ?? '-'}e place`}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {summary.circuitName} · {summary.engineClass}
            {p1?.finishTimeSec ? ` · ${p1.finishTimeSec.toFixed(2)}s` : ''}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <Coins className="h-4 w-4" /> +{summary.p1CoinsEarned} pièces
            </span>
            {summary.p1Medal !== 'none' && (
              <span className="inline-flex items-center gap-1.5 text-cyan-300">
                <Award className="h-4 w-4" /> {MEDAL_LABELS[summary.p1Medal]}
              </span>
            )}
            {summary.p1NewBestTime && (
              <span className="text-emerald-400">Nouveau record !</span>
            )}
          </div>
        </div>

        <div className="kart-scroll flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-1.5">
            {summary.entries.map((r) => (
              <div
                key={r.id}
                className={`flex items-center justify-between rounded-lg px-3.5 py-2 text-xs tabular-nums ${
                  r.isHuman ? 'bg-amber-400/15 border border-amber-400/35' : 'bg-[#080d16]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-5 font-mono-num font-bold text-slate-400">{r.rank}.</span>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.paintHex }} />
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{r.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {r.characterName} · {r.vehicleName}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 font-mono-num shrink-0">
                  {summary.mode === 'battle' ? (
                    <span className="text-slate-200">
                      {summary.battleVariant === 'balloon'
                        ? `${r.battleBalloonsLeft ?? 0} ballon${(r.battleBalloonsLeft ?? 0) > 1 ? 's' : ''}`
                        : summary.battleVariant === 'coins'
                        ? `${r.coinsCollected} pièces`
                        : `${r.battleScore ?? 0} pts`}
                    </span>
                  ) : (
                    <>
                      {r.finishTimeSec !== null && (
                        <span className="text-slate-300">{r.finishTimeSec.toFixed(2)}s</span>
                      )}
                      {summary.mode === 'grand-prix' && (
                        <span className="font-bold text-amber-300">+{r.gpPointsEarned} pts</span>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {summary.cupStandings && summary.cupStandings.length > 0 && (
            <div className="space-y-1.5 border-t border-white/10 pt-3">
              <h3 className="text-xs font-bold text-slate-400">Classement {summary.cupName}</h3>
              {summary.cupStandings.slice(0, 4).map((s, idx) => (
                <div key={s.name} className="flex items-center justify-between text-xs px-2 py-1 tabular-nums">
                  <span className={s.isHuman ? 'font-bold text-amber-300' : 'text-slate-300'}>
                    {idx + 1}. {s.name}
                  </span>
                  <span className="font-mono-num font-bold">{s.points} pts</span>
                </div>
              ))}
            </div>
          )}

          {summary.newlyUnlockedAchievements.length > 0 && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs">
              <div className="font-bold text-emerald-300">Défis débloqués :</div>
              <div className="mt-1 space-y-0.5 text-slate-200">
                {summary.newlyUnlockedAchievements.map((id) => {
                  const def = ACHIEVEMENTS.find((a) => a.id === id);
                  return def ? <div key={id}>• {def.title} (+{def.rewardCoins} pièces)</div> : null;
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5 border-t border-white/10 p-5">
          <button
            type="button"
            data-start="true"
            onClick={onNext}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 font-display text-sm font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
          >
            <span>{isGpNext ? 'Circuit suivant' : 'Rejouer'}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRestart}
            aria-label="Recommencer"
            className="flex h-12 w-12 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:border-amber-400 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onQuit}
            aria-label="Retour au menu"
            className="flex h-12 w-12 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:border-amber-400 cursor-pointer"
          >
            <Home className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
