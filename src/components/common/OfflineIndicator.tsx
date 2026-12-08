import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="offline-mode-indicator"
      className="fixed bottom-16 md:bottom-4 left-4 z-[85] flex items-center gap-2 rounded-xl border border-amber-400/70 bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg no-print"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Working from local IndexedDB &amp; cached app shell</span>
    </div>
  );
};
