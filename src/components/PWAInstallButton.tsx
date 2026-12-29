import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleAction}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#0b1018]/85 text-slate-100 font-semibold transition-colors hover:border-amber-400 hover:text-amber-300 whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'min-h-[40px] px-3 py-2 text-xs' : 'min-h-[44px] px-4 py-2 text-sm'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{isInstallable ? 'Installer sur Android' : 'Installer hors ligne'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] p-6 text-[var(--ink)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Smartphone className="h-5 w-5" />
                </span>
                <div>
                  <h3 id="pwa-guide-title" className="text-lg font-semibold leading-tight">
                    Préparer le vol hors ligne
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Installation directe sur votre écran d’accueil
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)] cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-5 space-y-3 text-sm leading-relaxed text-[var(--ink-muted)]">
                <li>
                  <strong className="text-[var(--ink)]">1.</strong> Touchez le bouton{' '}
                  <strong className="text-[var(--ink)]">Partager</strong> dans la barre de Safari.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">2.</strong> Faites défiler puis choisissez{' '}
                  <strong className="text-[var(--ink)]">Sur l’écran d’accueil</strong>.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">3.</strong> Ouvrez Kartouche une fois avant le décollage pour mettre le jeu en cache.
                </li>
              </ol>
            ) : (
              <ol className="mt-5 space-y-3 text-sm leading-relaxed text-[var(--ink-muted)]">
                <li>
                  <strong className="text-[var(--ink)]">1.</strong> Dans Chrome sur Android, ouvrez le menu{' '}
                  <strong className="text-[var(--ink)]">⋮</strong> en haut à droite.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">2.</strong> Sélectionnez{' '}
                  <strong className="text-[var(--ink)]">Ajouter à l’écran d’accueil</strong> ou{' '}
                  <strong className="text-[var(--ink)]">Installer l’application</strong>.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">3.</strong> Une fois ouverte une première fois au sol, Kartouche fonctionne sans réseau en mode avion.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 min-h-[44px] w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-[var(--accent-strong)] cursor-pointer"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};
