import { CheckCircle2, TrendingDown, TrendingUp, X } from 'lucide-react';
import { calculateSimpleFareForRule } from '../lib/fareEngine';
import { formatCurrency, formatNum, UI_COPY } from '../lib/i18n';
import type { CompletedTripSummary, FaresConfig, Language } from '../types/fares';
import { VehicleIcon } from './VehicleIcon';

interface TripSummaryModalProps {
  summary: CompletedTripSummary;
  fares: FaresConfig;
  lang: Language;
  onClose: () => void;
  onNewTrip: () => void;
}

export function TripSummaryModal({
  summary,
  fares,
  lang,
  onClose,
  onNewTrip,
}: TripSummaryModalProps) {
  const copy = UI_COPY[lang];
  const sym = fares.currencySymbol || '৳';
  const fareDiff = Math.round(summary.actualFare - summary.plannedFare);
  const distDiff = Number((summary.actualDistanceKm - summary.plannedDistanceKm).toFixed(2));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={copy.summaryTitle}
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 clean-scroll">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#111827]">{copy.summaryTitle}</h2>
            <p className="mt-0.5 text-xs text-[#525B6B]">{copy.summarySub}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.summaryDoneBtn}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3F4F6] text-[#374151] hover:bg-[#E5E7EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-1.5 text-xs text-[#525B6B]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-[#111827]">
              {lang === 'bn' ? summary.vehicleNameBn : summary.vehicleName}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                summary.endedEarly
                  ? 'bg-[#FEF3C7] text-[#92400E]'
                  : 'bg-[#ECFDF5] text-[#065F46]'
              }`}
            >
              {summary.endedEarly
                ? lang === 'bn'
                  ? 'আগেই নেমেছেন'
                  : 'Dropped off early'
                : lang === 'bn'
                  ? 'গন্তব্যে পৌঁছেছেন'
                  : 'Reached destination'}
            </span>
          </div>
          <div className="text-[#374151]">
            <span className="font-medium">{summary.originLabel}</span>
            <span className="mx-1.5">→</span>
            <span className="font-semibold text-[#0D6B53]">
              {summary.dropoffLabel || summary.destLabel}
            </span>
          </div>
          {summary.endedEarly && summary.dropoffLabel !== summary.destLabel && (
            <div className="text-[11px] text-[#6B7280]">
              {lang === 'bn'
                ? `মূল গন্তব্য ছিল: ${summary.destLabel}`
                : `Original destination: ${summary.destLabel}`}
            </div>
          )}
          {summary.gpsPointsCount < 2 && (
            <div className="rounded-lg bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] text-[#92400E]">
              {lang === 'bn'
                ? 'পর্যাপ্ত জিপিএস চলাচল রেকর্ড হয়নি — তাই সর্বনিম্ন/পরিকল্পিত দূরত্ব অনুযায়ী হিসাব দেখানো হয়েছে।'
                : 'Not enough GPS movement was recorded — showing minimum/planned reference fare.'}
            </div>
          )}
        </div>

        {/* Side-by-side Planned vs Actual */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[#E2E6EC] bg-[#F8FAFC] p-3.5">
            <div className="text-[11px] font-medium text-[#525B6B]">
              {copy.summaryPlannedHeading}
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-[#111827] tabular-nums">
              {formatCurrency(summary.plannedFare, sym, lang)}
            </div>
            <div className="mt-1 font-mono text-xs text-[#6B7280] tabular-nums">
              {formatNum(summary.plannedDistanceKm, lang, 2)} {copy.distanceUnit} ·{' '}
              {formatNum(Math.round(summary.plannedDurationMin), lang)} {copy.minUnit}
            </div>
          </div>

          <div className="rounded-2xl border border-[#0D6B53]/40 bg-[#F2F8F6] p-3.5">
            <div className="text-[11px] font-medium text-[#0D6B53]">
              {copy.summaryActualHeading}
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-[#0D6B53] tabular-nums">
              {formatCurrency(summary.actualFare, sym, lang)}
            </div>
            <div className="mt-1 font-mono text-xs text-[#374151] tabular-nums">
              {formatNum(summary.actualDistanceKm, lang, 2)} {copy.distanceUnit} ·{' '}
              {formatNum(Math.max(1, Math.round(summary.actualDurationMin)), lang)} {copy.minUnit}
            </div>
          </div>
        </div>

        {/* Difference banner */}
        <div
          className={`mt-3 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
            fareDiff === 0
              ? 'bg-[#ECFDF5] text-[#065F46]'
              : fareDiff < 0
                ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                : 'bg-[#FEF2F2] text-[#991B1B]'
          }`}
        >
          {fareDiff === 0 ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : fareDiff < 0 ? (
            <TrendingDown className="h-4 w-4 shrink-0" />
          ) : (
            <TrendingUp className="h-4 w-4 shrink-0" />
          )}
          <span>
            {fareDiff === 0
              ? copy.summaryExactMatch
              : fareDiff < 0
                ? `${copy.summarySaved} ${formatCurrency(Math.abs(fareDiff), sym, lang)}`
                : `${copy.summaryExtra} ${formatCurrency(fareDiff, sym, lang)}`}
            {distDiff !== 0 &&
              ` (${distDiff > 0 ? '+' : ''}${formatNum(distDiff, lang, 2)} ${copy.distanceUnit})`}
          </span>
        </div>

        {/* Compare what the SAME actual distance would cost in other vehicles */}
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold text-[#374151]">
            {copy.summaryCompareOther}
          </h3>
          <div className="divide-y divide-[#F0F2F5] rounded-2xl border border-[#E5E7EB]">
            {fares.vehicles.map((rule) => {
              const { fare } = calculateSimpleFareForRule(
                rule,
                summary.actualDistanceKm,
                Math.max(1, summary.actualDurationMin)
              );
              const isCurrent = rule.id === summary.vehicleId;
              return (
                <div
                  key={rule.id}
                  className={`flex items-center justify-between px-3.5 py-2.5 text-xs ${
                    isCurrent ? 'bg-[#F2F8F6] font-semibold' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 text-[#111827]">
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-md text-white"
                      style={{ backgroundColor: rule.color }}
                    >
                      <VehicleIcon id={rule.id} className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <div>{lang === 'bn' ? rule.nameBn : rule.name}</div>
                      <div className="text-[9px] font-normal text-[#5F6368]">
                        {copy.maxFareLabel} ·{' '}
                        {rule.category === 'bus' ? copy.perPersonFare : copy.fullReserveFare}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#111827] tabular-nums">
                    {formatCurrency(fare, sym, lang)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onNewTrip}
            className="min-h-[44px] rounded-xl border border-[#D7DCE3] bg-white text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
          >
            {copy.summaryNewTripBtn}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl bg-[#0D6B53] text-xs font-semibold text-white hover:bg-[#095340]"
          >
            {copy.summaryDoneBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
