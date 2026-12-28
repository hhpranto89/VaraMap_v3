import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { UI_COPY } from '../lib/i18n';
import type { Language } from '../types/fares';

interface PWAInstallButtonProps {
  lang: Language;
}

export function PWAInstallButton({ lang }: PWAInstallButtonProps) {
  const copy = UI_COPY[lang];
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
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
        onClick={() => void handleClick()}
        className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#066F4E] px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#05583E]"
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{copy.installAppBtn}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#111827]">
                <Smartphone className="h-4 w-4 text-[#066F4E]" />
                <span>{copy.installGuideTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F1F3F4] text-[#3C4043]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#3C4043]">
              {isIOS ? (
                <p>{copy.installGuideIos}</p>
              ) : (
                <>
                  <p>{copy.installGuideAndroid}</p>
                  <p className="rounded-lg bg-[#F8F9FA] p-2 text-[11px] text-[#5F6368]">
                    {copy.installGuideIos}
                  </p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 min-h-[38px] w-full rounded-xl bg-[#066F4E] text-xs font-semibold text-white"
            >
              {copy.summaryDoneBtn}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
