import { LocateFixed, MapPin, X } from 'lucide-react';
import type { Language } from '../types/fares';

interface LocationPermissionModalProps {
  lang: Language;
  onRetry: () => void;
  onClose: () => void;
}

export function LocationPermissionModal({
  lang,
  onRetry,
  onClose,
}: LocationPermissionModalProps) {
  const isBn = lang === 'bn';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/45 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-perm-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E8F0FE] text-[#1A73E8]">
              <LocateFixed className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="location-perm-title"
                className="text-[15px] font-bold leading-snug text-[#111827]"
              >
                {isBn ? 'লোকেশন পারমিশন বন্ধ আছে' : 'Location access is blocked'}
              </h2>
              <p className="mt-0.5 text-[11.5px] leading-snug text-[#5F6368]">
                {isBn
                  ? 'ব্রাউজার একবার ব্লক করলে অ্যাপ নিজে থেকে পপআপ আনতে পারে না।'
                  : 'Once blocked, Chrome stops showing the prompt automatically.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#5F6368] hover:bg-[#F1F3F4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="mt-4 space-y-2 rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 text-[12px] leading-snug text-[#1F2937]">
          <li className="flex items-start gap-2">
            <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#1A73E8] text-[10px] font-bold text-white">
              {isBn ? '১' : '1'}
            </span>
            <span>
              {isBn
                ? 'ফোনের ওপরের শর্টকাট থেকে Location (GPS) চালু রাখুন।'
                : 'Keep your phone Location (GPS) switch turned ON.'}
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#1A73E8] text-[10px] font-bold text-white">
              {isBn ? '২' : '2'}
            </span>
            <span>
              {isBn
                ? 'Chrome খুলে ⋮ মেনু → Settings → Site settings → All sites → এই সাইটটি খুলুন।'
                : 'Open Chrome → ⋮ → Settings → Site settings → All sites → this site.'}
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#1A73E8] text-[10px] font-bold text-white">
              {isBn ? '৩' : '3'}
            </span>
            <span>
              {isBn ? (
                <>
                  <strong>Location</strong> অপশনটি <strong>Allow</strong> করে নিচে{' '}
                  <strong>আবার চেষ্টা করুন</strong> চাপুন।
                </>
              ) : (
                <>
                  Set <strong>Location</strong> to <strong>Allow</strong>, then tap{' '}
                  <strong>Try again</strong>.
                </>
              )}
            </span>
          </li>
        </ol>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#DADCE0] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F1F3F4]"
          >
            <MapPin className="h-3.5 w-3.5 text-[#0D6B53]" />
            <span>{isBn ? 'ম্যাপে পিন দিন' : 'Tap map instead'}</span>
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#1A73E8] px-3 text-xs font-semibold text-white hover:bg-[#1557B0]"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            <span>{isBn ? 'আবার চেষ্টা করুন' : 'Try again'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
