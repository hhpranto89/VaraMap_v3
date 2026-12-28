import { Pause, Play, Radio, Square, Navigation2 } from 'lucide-react';
import { formatCurrency, formatDurationClock, formatNum, UI_COPY } from '../lib/i18n';
import type { Language, VehicleRule } from '../types/fares';

interface LiveTrackerBarProps {
  vehicle: VehicleRule;
  plannedFare: number;
  plannedDistanceKm: number;
  liveFare: number;
  liveDistanceKm: number;
  elapsedSec: number;
  isPaused: boolean;
  isSimulated: boolean;
  gpsPointsCount: number;
  currencySymbol: string;
  lang: Language;
  onTogglePause: () => void;
  onToggleSimulate: () => void;
  onEndTrip: () => void;
}

export function LiveTrackerBar({
  vehicle,
  plannedFare,
  plannedDistanceKm,
  liveFare,
  liveDistanceKm,
  elapsedSec,
  isPaused,
  isSimulated,
  gpsPointsCount,
  currencySymbol,
  lang,
  onTogglePause,
  onToggleSimulate,
  onEndTrip,
}: LiveTrackerBarProps) {
  const copy = UI_COPY[lang];
  const fareDiff = Math.round(liveFare - plannedFare);

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#D7DCE3] bg-white/98 p-3 shadow-[0_-8px_30px_rgba(15,23,42,0.14)] backdrop-blur-md lg:bottom-5 lg:left-5 lg:right-auto lg:w-[410px] lg:rounded-2xl lg:border">
      {/* Status top line */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#1A73E8] text-white">
            <Radio className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="text-xs font-semibold text-[#111827]">
              {lang === 'bn' ? vehicle.nameBn : vehicle.name}
            </div>
            <div className="text-[11px] font-medium text-[#1A73E8]">
              {isPaused
                ? copy.trackingPaused
                : isSimulated
                  ? copy.trackingSimulated
                  : copy.trackingLive}
            </div>
          </div>
        </div>

        <div className="text-right font-mono text-xs text-[#525B6B] tabular-nums">
          {formatDurationClock(elapsedSec, lang)}
        </div>
      </div>

      {/* Live metrics grid */}
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F4F6F9] p-2.5 text-center">
        <div>
          <div className="text-[10px] text-[#6B7280]">{copy.liveDistanceLabel}</div>
          <div className="font-mono text-base font-bold text-[#111827] tabular-nums">
            {formatNum(liveDistanceKm, lang, 2)}
            <span className="ml-0.5 text-[10px] font-normal text-[#6B7280]">
              {copy.distanceUnit}
            </span>
          </div>
          <div className="text-[10px] text-[#6B7280] tabular-nums">
            / {formatNum(plannedDistanceKm, lang, 1)}
          </div>
        </div>

        <div className="border-x border-[#DCE1E8]">
          <div className="text-[10px] text-[#6B7280]">{copy.liveFareLabel}</div>
          <div className="font-mono text-base font-bold text-[#0D6B53] tabular-nums">
            {formatCurrency(liveFare, currencySymbol, lang)}
          </div>
          <div
            className={`text-[10px] font-medium tabular-nums ${
              fareDiff > 0 ? 'text-[#B91C1C]' : fareDiff < 0 ? 'text-[#0D6B53]' : 'text-[#6B7280]'
            }`}
          >
            {fareDiff > 0 ? `+${formatCurrency(fareDiff, currencySymbol, lang)}` : fareDiff < 0 ? `-${formatCurrency(Math.abs(fareDiff), currencySymbol, lang)}` : '±0'}
          </div>
        </div>

        <div>
          <div className="text-[10px] text-[#6B7280]">{copy.plannedFareLabel}</div>
          <div className="font-mono text-base font-semibold text-[#374151] tabular-nums">
            {formatCurrency(plannedFare, currencySymbol, lang)}
          </div>
          <div className="text-[10px] text-[#6B7280]">{copy.closestRouteBadge}</div>
        </div>
      </div>

      {gpsPointsCount <= 1 && !isSimulated && (
        <p className="mt-2 text-center text-[11px] text-[#525B6B]">{copy.gpsWaitHint}</p>
      )}

      {/* Action buttons */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={onTogglePause}
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#D7DCE3] bg-white px-2.5 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6]"
        >
          {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          <span>{isPaused ? copy.resumeBtn : copy.pauseBtn}</span>
        </button>

        <button
          type="button"
          onClick={onToggleSimulate}
          className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors ${
            isSimulated
              ? 'border-[#B45309]/40 bg-[#FFFBEB] text-[#92400E]'
              : 'border-[#D7DCE3] bg-white text-[#1A73E8] hover:bg-[#EFF6FF]'
          }`}
        >
          <Navigation2 className="h-3.5 w-3.5" />
          <span className="truncate">{isSimulated ? copy.stopSimulateBtn : copy.simulateBtn}</span>
        </button>

        <button
          type="button"
          onClick={onEndTrip}
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-2.5 text-xs font-semibold text-white hover:bg-[#B91C1C]"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
          <span className="truncate">{copy.endTripBtn}</span>
        </button>
      </div>
    </div>
  );
}
