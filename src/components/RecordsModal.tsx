import React from 'react';
import { Award, CheckCircle2, Trophy, X } from 'lucide-react';
import { ACHIEVEMENTS, CIRCUITS, CUPS } from '../game/catalog';
import type { CareerSave, MedalTier } from '../game/types';

interface RecordsModalProps {
  career: CareerSave;
  onClose: () => void;
}

const MEDAL_LABEL: Record<MedalTier, string> = {
  none: '—',
  bronze: 'Bronze',
  silver: 'Argent',
  gold: 'Or',
  platinum: 'Platine',
};

const MEDAL_COLOR: Record<MedalTier, string> = {
  none: 'text-slate-500',
  bronze: 'text-amber-600',
  silver: 'text-slate-300',
  gold: 'text-amber-400',
  platinum: 'text-cyan-300',
};

export const RecordsModal: React.FC<RecordsModalProps> = ({ career, onClose }) => {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a12]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="records-title"
      onClick={onClose}
    >
      <div
        className="kart-scroll flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1521] text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 id="records-title" className="font-display text-2xl font-bold">
              Palmarès & Défis
            </h2>
            <p className="text-xs text-slate-400 font-mono-num">
              {career.totalRaces} courses · {career.totalWins} victoires · {career.totalUltraDrifts} Ultra-Turbos
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le palmarès"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="kart-scroll flex-1 overflow-y-auto p-6 space-y-6">
          {/* Cups */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CUPS.map((cup) => {
              const classes = career.cupTrophies[cup.id] ?? [];
              return (
                <div key={cup.id} className="flex items-center justify-between rounded-xl border border-white/12 bg-[#0b1018] p-4">
                  <div className="flex items-center gap-3">
                    <Trophy className={`h-6 w-6 ${classes.length > 0 ? 'text-amber-400' : 'text-slate-600'}`} />
                    <div>
                      <h3 className="font-display text-base font-bold">{cup.name}</h3>
                      <p className="text-xs text-slate-400">{cup.description}</p>
                    </div>
                  </div>
                  <div className="font-mono-num text-xs font-bold text-amber-300">
                    {classes.length > 0 ? classes.join(' · ') : 'Non gagnée'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Circuit Medals & Best Times */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-300">Records par circuit</h3>
            <div className="overflow-hidden rounded-xl border border-white/12">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#080d16] text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Circuit</th>
                    <th className="px-4 py-2.5 font-medium">Médaille</th>
                    <th className="px-4 py-2.5 font-medium text-right">Meilleur chrono</th>
                    <th className="px-4 py-2.5 font-medium text-right">Meilleur tour</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 bg-[#0b1018] font-mono-num">
                  {CIRCUITS.map((c) => {
                    const medal = career.medalsByCircuit[c.id] ?? 'none';
                    const bt = career.bestTimesByCircuit[c.id];
                    const bl = career.bestLapsByCircuit[c.id];
                    return (
                      <tr key={c.id}>
                        <td className="px-4 py-2.5 font-sans font-semibold text-white">{c.name}</td>
                        <td className={`px-4 py-2.5 font-sans font-semibold ${MEDAL_COLOR[medal]}`}>
                          {medal !== 'none' && <Award className="mr-1 inline h-3.5 w-3.5" />}
                          {MEDAL_LABEL[medal]}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-200">{bt ? `${bt.toFixed(2)}s` : '—'}</td>
                        <td className="px-4 py-2.5 text-right text-slate-400">{bl ? `${bl.toFixed(2)}s` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Achievements */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-300">
              Défis ({career.unlockedAchievements.length}/{ACHIEVEMENTS.length})
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {ACHIEVEMENTS.map((a) => {
                const done = career.unlockedAchievements.includes(a.id);
                return (
                  <div
                    key={a.id}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                      done ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-white/10 bg-[#0b1018]'
                    }`}
                  >
                    <CheckCircle2 className={`mt-0.5 h-5 w-5 shrink-0 ${done ? 'text-emerald-400' : 'text-slate-600'}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{a.title}</span>
                        <span className="font-mono-num text-[11px] text-amber-300">+{a.rewardCoins}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{a.description}</p>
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
