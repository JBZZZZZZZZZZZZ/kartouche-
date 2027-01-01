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

interface FinishCelebrationOverlayProps {
  summary: RaceSummary;
  onContinue: () => void;
}

export const FinishCelebrationOverlay: React.FC<FinishCelebrationOverlayProps> = ({
  summary,
  onContinue,
}) => {
  const p1 = summary.entries.find((e) => e.isHuman) ?? summary.entries[0];
  const rank = p1?.rank ?? 1;
  const headline = summary.cupComplete
    ? `${summary.cupName?.toUpperCase()} !`
    : rank === 1
    ? 'VICTOIRE !'
    : rank <= 3
    ? 'PODIUM !'
    : 'ARRIVÉE !';
  const accentClass =
    rank === 1
      ? 'text-amber-300'
      : rank === 2
      ? 'text-slate-200'
      : rank === 3
      ? 'text-orange-300'
      : 'text-cyan-300';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 flex flex-col items-center justify-between p-5 sm:p-8"
      role="status"
    >
      <div className="mt-4 text-center sm:mt-8">
        <div
          className={`font-display text-5xl font-black italic tracking-wide hud-stroke sm:text-7xl ${accentClass}`}
        >
          {headline}
        </div>
        <div className="mt-2 inline-flex flex-wrap items-center justify-center gap-3 rounded-full border border-white/20 bg-[#0b1018]/72 px-4 py-1.5 text-xs font-bold text-white backdrop-blur-sm tabular-nums sm:text-sm">
          <span>
            {rank}
            {rank === 1 ? 'er' : 'e'} / {summary.entries.length}
          </span>
          {p1?.finishTimeSec !== null && p1?.finishTimeSec !== undefined && (
            <>
              <span className="text-white/35">·</span>
              <span className="font-mono-num text-amber-300">{p1.finishTimeSec.toFixed(2)}s</span>
            </>
          )}
          {summary.p1NewBestTime && (
            <>
              <span className="text-white/35">·</span>
              <span className="text-emerald-300">Nouveau record !</span>
            </>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onContinue}
        className="pointer-events-auto mb-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/25 bg-[#0b1018]/78 px-5 py-2 text-xs font-bold text-white backdrop-blur-sm transition-colors hover:border-amber-400 hover:text-amber-300 cursor-pointer"
      >
        <span>{summary.cupComplete ? 'Voir le podium' : 'Résultats'}</span>
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
};

interface ResultsModalProps {
  summary: RaceSummary;
  onNext: () => void;
  onRestart: () => void;
  onQuit: () => void;
  isLive?: boolean;
  isLiveHost?: boolean;
  onReturnToLiveLobby?: () => void;
}

const MEDAL_LABELS: Record<MedalTier, string> = {
  none: 'Aucune médaille',
  bronze: 'Médaille de Bronze',
  silver: 'Médaille d’Argent',
  gold: 'Médaille d’Or',
  platinum: 'Médaille Platine',
};

const PODIUM_BADGE_CLASS = [
  'border-amber-300/80 bg-amber-400/20 text-amber-200',
  'border-slate-300/70 bg-slate-300/15 text-slate-100',
  'border-orange-400/70 bg-orange-500/18 text-orange-200',
];

export const ResultsModal: React.FC<ResultsModalProps> = ({
  summary,
  onNext,
  onRestart,
  onQuit,
  isLive = false,
  isLiveHost = false,
  onReturnToLiveLobby,
}) => {
  const p1 = summary.entries.find((e) => e.isHuman) ?? summary.entries[0];
  const won = p1?.rank === 1;
  const isGpNext = summary.mode === 'grand-prix' && !summary.cupComplete;
  const isGpPodium = Boolean(summary.cupComplete && summary.cupStandings && summary.cupStandings.length > 0);
  const top3 = summary.entries.slice(0, 3);

  // Real 3D Grand Prix Podium view: transparent open center lets the rotating trophy & 3 winners shine!
  if (isGpPodium && summary.cupStandings) {
    const champion = summary.cupStandings[0];
    return (
      <div
        className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between p-4 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="results-title"
      >
        {/* Top floating trophy header */}
        <div className="text-center pt-1 sm:pt-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/50 bg-[#0b1018]/72 px-4 py-1 text-xs font-bold tracking-wider text-amber-300 uppercase backdrop-blur-sm">
            <Trophy className="h-3.5 w-3.5" />
            <span>Podium · {summary.cupName}</span>
          </div>
          <h2 id="results-title" className="mt-1 font-display text-3xl font-black italic text-white hud-stroke sm:text-5xl">
            {champion?.isHuman ? 'Champion !' : `${champion?.name} gagne !`}
          </h2>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-xs font-bold hud-stroke-sm tabular-nums">
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Coins className="h-3.5 w-3.5" /> +{summary.p1CoinsEarned} pièces
            </span>
            {summary.p1Medal !== 'none' && (
              <span className="inline-flex items-center gap-1 text-cyan-300">
                <Award className="h-3.5 w-3.5" /> {MEDAL_LABELS[summary.p1Medal]}
              </span>
            )}
          </div>
        </div>

        {/* Bottom compact standings card leaving full center open for 3D podium */}
        <div className="pointer-events-auto mx-auto w-full max-w-lg rounded-2xl border border-white/15 bg-[#0b1018]/86 p-4 text-white backdrop-blur-md">
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {summary.cupStandings.slice(0, 4).map((s, idx) => (
              <div
                key={s.name}
                className={`rounded-xl border px-2.5 py-2 text-center tabular-nums ${
                  idx < 3
                    ? PODIUM_BADGE_CLASS[idx]
                    : 'border-white/10 bg-white/5 text-slate-300'
                }`}
              >
                <div className="text-[10px] font-black opacity-85">
                  {idx + 1}
                  {idx === 0 ? 'er' : 'e'}
                </div>
                <div className="flex items-center justify-center gap-1 text-xs font-bold truncate">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full border border-white/40"
                    style={{ backgroundColor: s.paintHex }}
                  />
                  <span className="truncate">{s.name}</span>
                </div>
                <div className="font-mono-num text-[11px] font-extrabold">{s.points} pts</div>
              </div>
            ))}
          </div>

          {summary.newlyUnlockedAchievements.length > 0 && (
            <div className="mt-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-[11px] text-emerald-200">
              <span className="font-bold">Défis débloqués : </span>
              {summary.newlyUnlockedAchievements
                .map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.title)
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {isLive && !isLiveHost ? (
              <div className="inline-flex min-h-[46px] flex-1 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/12 px-4 text-xs font-bold text-cyan-200">
                En attente de l&apos;hôte…
              </div>
            ) : (
              <button
                type="button"
                data-start="true"
                onClick={isLive && onReturnToLiveLobby ? onReturnToLiveLobby : onNext}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2 font-display text-sm font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
              >
                <span>{isLive ? 'Retour au salon En live' : 'Rejouer la coupe'}</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onQuit}
              aria-label="Retour au menu"
              className="flex h-[46px] w-[46px] items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:border-amber-400 cursor-pointer"
            >
              <Home className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a12]/72 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="results-title"
    >
      <div className="kart-scroll flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1521]/96 text-white">
        <div className="border-b border-white/10 p-5 text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400">
            <Trophy className="h-6 w-6" />
          </div>
          <h2 id="results-title" className="font-display text-3xl font-bold italic">
            {won ? 'Victoire !' : `${p1?.rank ?? '-'}e place`}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {summary.circuitName} · {summary.engineClass}
            {p1?.finishTimeSec ? ` · ${p1.finishTimeSec.toFixed(2)}s` : ''}
          </p>

          {/* Compact Top-3 Podium Trio inside every race summary */}
          {top3.length >= 2 && (
            <div className="mt-4 grid grid-cols-3 items-end gap-2">
              {[top3[1], top3[0], top3[2]].map((r, visualIdx) => {
                if (!r) return <div key={visualIdx} />;
                const heightClass = r.rank === 1 ? 'py-3' : r.rank === 2 ? 'py-2' : 'py-1.5';
                return (
                  <div
                    key={r.id}
                    className={`rounded-xl border px-2 text-center ${heightClass} ${
                      PODIUM_BADGE_CLASS[r.rank - 1] ?? 'border-white/15 bg-white/5 text-slate-200'
                    }`}
                  >
                    <div className="font-display text-sm font-black italic">
                      {r.rank}
                      {r.rank === 1 ? 'er' : 'e'}
                    </div>
                    <div className="mt-0.5 flex items-center justify-center gap-1 text-[11px] font-bold truncate">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full border border-white/40"
                        style={{ backgroundColor: r.paintHex }}
                      />
                      <span className="truncate">{r.name}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold tabular-nums">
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
          {isLive && !isLiveHost ? (
            <div className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/12 px-4 text-xs font-bold text-cyan-200">
              En attente de l&apos;hôte…
            </div>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={
                isGpNext
                  ? onNext
                  : isLive && onReturnToLiveLobby
                  ? onReturnToLiveLobby
                  : onNext
              }
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 font-display text-sm font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              <span>
                {isGpNext
                  ? 'Circuit suivant'
                  : isLive
                  ? 'Retour au salon En live'
                  : 'Rejouer'}
              </span>
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
          {(!isLive || isLiveHost) && (
            <button
              type="button"
              onClick={onRestart}
              aria-label="Recommencer"
              className="flex h-12 w-12 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:border-amber-400 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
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
