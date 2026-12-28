import { useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { calculateSplitLegFare } from '../lib/fareEngine';
import { formatCurrency, formatNum, UI_COPY } from '../lib/i18n';
import type { CustomSplitLeg, FaresConfig, Language, SplitLegMode } from '../types/fares';

interface SplitTripBuilderProps {
  totalTripDistanceKm: number;
  fares: FaresConfig;
  lang: Language;
  currencySymbol: string;
}

const MODE_OPTIONS: Array<{ id: SplitLegMode; en: string; bn: string; isPerPerson: boolean }> = [
  { id: 'bus_non_ac', en: 'Local Bus', bn: 'লোকাল বাস', isPerPerson: true },
  { id: 'minibus', en: 'Minibus', bn: 'মিনিবাস', isPerPerson: true },
  { id: 'bus_ac', en: 'AC Bus', bn: 'এসি বাস', isPerPerson: true },
  { id: 'laguna', en: 'Laguna', bn: 'লেগুনা', isPerPerson: true },
  { id: 'water_taxi', en: 'Water Taxi', bn: 'ওয়াটার ট্যাক্সি', isPerPerson: true },
  { id: 'metro', en: 'Metro Rail', bn: 'মেট্রো রেল', isPerPerson: true },
  { id: 'rickshaw', en: 'Rickshaw', bn: 'রিকশা', isPerPerson: false },
  { id: 'e_rickshaw', en: 'E-Rickshaw', bn: 'ই-রিকশা', isPerPerson: false },
  { id: 'cng', en: 'CNG', bn: 'সিএনজি', isPerPerson: false },
  { id: 'bike', en: 'Bike', bn: 'বাইক', isPerPerson: false },
  { id: 'taxi_car', en: 'Taxi / Car', bn: 'ট্যাক্সি / কার', isPerPerson: false },
  { id: 'walk', en: 'Walk', bn: 'হাঁটা', isPerPerson: true },
];

function createDefaultLegs(totalKm: number): CustomSplitLeg[] {
  const safe = Math.max(1, Number(totalKm.toFixed(1)));
  if (safe <= 2) {
    return [
      { id: 'leg-1', mode: 'rickshaw', distanceKm: safe },
    ];
  }
  const leg1 = Number(Math.min(1.5, safe * 0.25).toFixed(1));
  const leg2 = Number(Math.max(0.5, safe - leg1).toFixed(1));
  return [
    { id: 'leg-1', mode: 'rickshaw', distanceKm: leg1 },
    { id: 'leg-2', mode: 'bus_non_ac', distanceKm: leg2 },
  ];
}

export function SplitTripBuilder({
  totalTripDistanceKm,
  fares,
  lang,
  currencySymbol,
}: SplitTripBuilderProps) {
  const copy = UI_COPY[lang];
  const [legs, setLegs] = useState<CustomSplitLeg[]>(() =>
    createDefaultLegs(totalTripDistanceKm)
  );

  const usedKm = legs.reduce((s, l) => s + (Number(l.distanceKm) || 0), 0);
  const remainingKm = Number((totalTripDistanceKm - usedKm).toFixed(1));

  const calculatedLegs = legs.map((leg) => ({
    leg,
    result: calculateSplitLegFare(leg.mode, Math.max(0, leg.distanceKm), fares),
  }));

  const totalFare = calculatedLegs.reduce((s, x) => s + x.result.fare, 0);
  const totalMin = calculatedLegs.reduce((s, x) => s + x.result.durationMin, 0);

  const updateLeg = (id: string, patch: Partial<CustomSplitLeg>) => {
    setLegs((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const addLeg = () => {
    const nextDist = remainingKm > 0.2 ? remainingKm : 1.0;
    setLegs((prev) => [
      ...prev,
      { id: `leg-${Date.now()}`, mode: 'bus_non_ac', distanceKm: nextDist },
    ]);
  };

  const removeLeg = (id: string) => {
    setLegs((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
  };

  const fillRemaining = (id: string) => {
    if (remainingKm <= 0) return;
    setLegs((prev) =>
      prev.map((l) =>
        l.id === id ? { ...l, distanceKm: Number((l.distanceKm + remainingKm).toFixed(1)) } : l
      )
    );
  };

  const handleReset = () => {
    setLegs(createDefaultLegs(totalTripDistanceKm));
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-[#DADCE0] bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-[#111827]">{copy.splitHeading}</h3>
          <p className="mt-0.5 text-[11px] leading-snug text-[#5F6368]">{copy.splitSub}</p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          aria-label={copy.splitReset}
          title={copy.splitReset}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#DADCE0] text-[#5F6368] hover:bg-[#F1F3F4]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Remaining vs Total Trip Distance status bar */}
      <div className="flex items-center justify-between rounded-lg bg-[#F8F9FA] px-2.5 py-1.5 text-[11px] tabular-nums">
        <span className="text-[#5F6368]">
          {copy.actualDistanceLabel}:{' '}
          <strong className="text-[#111827]">
            {formatNum(totalTripDistanceKm, lang, 1)} {copy.distanceUnit}
          </strong>
        </span>
        <span
          className={`font-semibold ${
            Math.abs(remainingKm) < 0.2
              ? 'text-[#0D6B53]'
              : remainingKm > 0
                ? 'text-[#B45309]'
                : 'text-[#B91C1C]'
          }`}
        >
          {copy.splitRemaining}: {remainingKm > 0 ? '+' : ''}
          {formatNum(remainingKm, lang, 1)} {copy.distanceUnit}
        </span>
      </div>

      {/* Editable broken-journey legs */}
      <div className="space-y-2">
        {calculatedLegs.map(({ leg, result }, idx) => {
          const modeMeta = MODE_OPTIONS.find((m) => m.id === leg.mode);
          return (
            <div
              key={leg.id}
              className="rounded-lg border border-[#E6EAF0] bg-[#FCFDFF] p-2"
            >
              <div className="flex items-center gap-1.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1A73E8] text-[10px] font-bold text-white">
                  {formatNum(idx + 1, lang)}
                </span>

                <select
                  value={leg.mode}
                  onChange={(e) => updateLeg(leg.id, { mode: e.target.value as SplitLegMode })}
                  aria-label={`${copy.splitLegLabel} ${idx + 1} vehicle`}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-[#DADCE0] bg-white px-2 text-xs font-medium text-[#111827] focus:border-[#1A73E8] focus:outline-none"
                >
                  {MODE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {lang === 'bn' ? opt.bn : opt.en}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="number"
                    min="0.1"
                    step="0.5"
                    value={leg.distanceKm}
                    onChange={(e) =>
                      updateLeg(leg.id, { distanceKm: Math.max(0, Number(e.target.value) || 0) })
                    }
                    aria-label={`${copy.splitLegLabel} ${idx + 1} km`}
                    className="h-8 w-16 rounded-lg border border-[#DADCE0] bg-white px-2 text-right font-mono text-xs text-[#111827] tabular-nums focus:border-[#1A73E8] focus:outline-none"
                  />
                  <span className="text-[10px] text-[#5F6368]">{copy.distanceUnit}</span>
                </div>

                {legs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeLeg(leg.id)}
                    aria-label="Remove leg"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-1.5 flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2 text-[#5F6368]">
                  <span>
                    {modeMeta?.isPerPerson ? copy.perPersonFare : copy.fullReserveFare}
                  </span>
                  {remainingKm > 0.2 && idx === legs.length - 1 && (
                    <button
                      type="button"
                      onClick={() => fillRemaining(leg.id)}
                      className="rounded bg-[#E8F0FE] px-1.5 py-0.5 text-[10px] font-medium text-[#174EA6]"
                    >
                      {copy.splitAutoFill}
                    </button>
                  )}
                </div>

                <div className="font-mono font-semibold text-[#111827] tabular-nums">
                  {result.fare === 0
                    ? lang === 'bn'
                      ? 'ফ্রি'
                      : 'Free'
                    : formatCurrency(result.fare, currencySymbol, lang)}
                  <span className="ml-1 text-[10px] font-normal text-[#70757A]">
                    ({formatNum(Math.round(result.durationMin), lang)} {copy.minUnit})
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={addLeg}
        className="inline-flex min-h-[34px] w-full items-center justify-center gap-1 rounded-lg border border-dashed border-[#1A73E8]/50 bg-[#F8FBFF] text-xs font-medium text-[#1A73E8] hover:bg-[#E8F0FE]"
      >
        <Plus className="h-3.5 w-3.5" />
        <span>{copy.splitAddLeg}</span>
      </button>

      {/* Combined total strip */}
      <div className="flex items-center justify-between rounded-xl bg-[#0D6B53] px-3 py-2.5 text-white">
        <div>
          <div className="text-[11px] font-medium opacity-90">{copy.splitTotal}</div>
          <div className="font-mono text-[11px] opacity-90 tabular-nums">
            {formatNum(usedKm, lang, 1)} {copy.distanceUnit} ·{' '}
            {formatNum(Math.round(totalMin), lang)} {copy.minUnit}
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono text-xl font-bold leading-none tabular-nums">
            {formatCurrency(totalFare, currencySymbol, lang)}
          </div>
          <div className="mt-0.5 text-[9px] opacity-90">{copy.maxTotalFare}</div>
        </div>
      </div>
    </div>
  );
}
