import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { UI_COPY } from '../lib/i18n';
import type { Language } from '../types/fares';

export function OfflineIndicator({ lang }: { lang: Language }) {
  const isOnline = useOnlineStatus();
  const copy = UI_COPY[lang];

  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 z-[55] flex items-center gap-1.5 rounded-full bg-[#92400E] px-3 py-1.5 text-[11px] font-medium text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{copy.offlineBanner}</span>
    </div>
  );
}
