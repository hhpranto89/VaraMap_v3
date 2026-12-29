import { MapPin, Pause, Play, Radio, Square } from 'lucide-react';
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
  gpsPointsCount: number;
  gpsAccuracyM?: number | null;
  boardingSpotLabel?: string | null;
  currentSpotLabel?: string | null;
  currencySymbol: string;
  lang: Language;
  onTogglePause: () => void;
  onEndTrip: () => void;
}

export function getBoardingText(vehicle: VehicleRule, lang: Language): string {
  if (lang === 'en') {
    return `You're on ${vehicle.name}`;
  }
  const n = vehicle.nameBn.trim();
  if (n.endsWith('া')) return `আপনি ${n}য় উঠেছেন`;
  if (n.endsWith('ি') || n.endsWith('ী')) return `আপনি ${n}তে উঠেছেন`;
  if (n.endsWith('স') || n.endsWith('ক') || n.endsWith('র') || n.endsWith('ন')) {
    return `আপনি ${n}ে উঠেছেন`;
  }
  return `আপনি ${n}-এ উঠেছেন`;
}

export function LiveTrackerBar({
  vehicle,
  plannedFare,
  plannedDistanceKm,
  liveFare,
  liveDistanceKm,
  elapsedSec,
  isPaused,
  gpsPointsCount,
  gpsAccuracyM = null,
  boardingSpotLabel = null,
  currentSpotLabel = null,
  currencySymbol,
  lang,
  onTogglePause,
  onEndTrip,
}: LiveTrackerBarProps) {
  const copy = UI_COPY[lang];
  const fareDiff = Math.round(liveFare - plannedFare);

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#D7DCE3] bg-white/98 p-3 shadow-[0_-8px_30px_rgba(15,23,42,0.14)] backdrop-blur-md lg:bottom-5 lg:left-5 lg:right-auto lg:w-[410px] lg:rounded-2xl lg:border">
      {/* Status top line */}
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white ${
              isPaused ? 'bg-[#6B7280]' : 'bg-[#0D6B53]'
            }`}
          >
            {!isPaused && (
              <span className="absolute inset-0 animate-ping rounded-xl bg-[#0D6B53]/35" />
            )}
            <Radio className="relative h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-[#111827]">
              {getBoardingText(vehicle, lang)}
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-[#0D6B53]">
              <span className="truncate">
                {isPaused ? copy.trackingPaused : copy.trackingLive}
              </span>
              {typeof gpsAccuracyM === 'number' && Number.isFinite(gpsAccuracyM) && (
                <span className="shrink-0 rounded bg-[#ECFDF5] px-1 py-0.2 font-mono text-[9.5px] font-semibold text-[#065F46]">
                  ±{Math.round(gpsAccuracyM)}m
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0 text-right font-mono text-xs font-semibold text-[#374151] tabular-nums">
          {formatDurationClock(elapsedSec, lang)}
        </div>
      </div>

      {/* Boarding location confirmation */}
      {boardingSpotLabel && (
        <div className="mb-1.5 flex items-center gap-1 rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-medium text-[#065F46]">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {lang === 'bn' ? `উঠেছেন: ${boardingSpotLabel}` : `Boarded: ${boardingSpotLabel}`}
          </span>
        </div>
      )}

      {/* Live resolved current spot name */}
      {currentSpotLabel && (
        <div className="mb-2 flex items-center gap-1 rounded-lg bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-medium text-[#1E40AF]">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {lang === 'bn' ? `বর্তমান স্থান: ${currentSpotLabel}` : `Now near: ${currentSpotLabel}`}
          </span>
        </div>
      )}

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
            {fareDiff > 0
              ? `+${formatCurrency(fareDiff, currencySymbol, lang)}`
              : fareDiff < 0
                ? `-${formatCurrency(Math.abs(fareDiff), currencySymbol, lang)}`
                : '±0'}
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

      {gpsPointsCount <= 1 && (
        <p className="mt-2 text-center text-[10.5px] text-[#525B6B]">{copy.gpsWaitHint}</p>
      )}

      {/* Production 2-button action row: Pause/Resume + Drop off / End */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onTogglePause}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#D7DCE3] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
        >
          {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          <span>{isPaused ? copy.resumeBtn : copy.pauseBtn}</span>
        </button>

        <button
          type="button"
          onClick={onEndTrip}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-3 text-xs font-semibold text-white shadow-sm hover:bg-[#B91C1C]"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
          <span className="truncate">{copy.endTripBtn}</span>
        </button>
      </div>
    </div>
  );
}
