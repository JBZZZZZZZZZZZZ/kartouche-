import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-lg border border-[var(--hairline)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--ink)] shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
      <span>Mode avion actif — Cache local utilisé</span>
    </div>
  );
};
