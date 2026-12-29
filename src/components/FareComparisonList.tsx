import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  Navigation,
} from 'lucide-react';
import {
  formatCurrency,
  formatDhakaDateTime,
  formatDuration,
  formatNum,
  toBnDigits,
  UI_COPY,
} from '../lib/i18n';
import type { MetroOperatingStatus } from '../lib/mixedRouting';
import {
  computeJourneyLegColors,
  isMainTransitMode,
} from '../lib/routeColors';
import type {
  CachedTariffRecord,
  CalculatedVehicleFare,
  ConnectedJourney,
  ConnectedLeg,
  FeederChoice,
  Language,
} from '../types/fares';
import { VehicleIcon } from './VehicleIcon';

interface FareComparisonListProps {
  items: CalculatedVehicleFare[];
  connectedJourneys: ConnectedJourney[];
  isPureStationTrip?: boolean;
  departureTime: Date;
  onChangeDepartureTime: (dt: Date) => void;
  metroStatus?: MetroOperatingStatus | null;
  onOverrideFeederLeg: (
    journeyId: string,
    legIndex: number,
    mode: Exclude<FeederChoice, 'auto'>
  ) => void;
  selectedVehicleId: string;
  selectedConnectedId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  onSelectConnected: (journeyId: string) => void;
  onStartTracking: (vehicleId: string) => void;
  tariffRecord: CachedTariffRecord;
  isOfflineFallback: boolean;
  lang: Language;
  currencySymbol: string;
  isLoading: boolean;
}

const FEEDER_MODES: Array<{
  id: Exclude<FeederChoice, 'auto'>;
  bn: string;
  en: string;
  color: string;
}> = [
  { id: 'walk', bn: 'হাঁটা', en: 'Walk', color: '#475569' },
  { id: 'rickshaw', bn: 'রিকশা', en: 'Rickshaw', color: '#D97706' },
  { id: 'e_rickshaw', bn: 'অটো', en: 'Auto', color: '#0891B2' },
  { id: 'cng', bn: 'সিএনজি', en: 'CNG', color: '#16A34A' },
  { id: 'bike', bn: 'বাইক', en: 'Bike', color: '#EA580C' },
  { id: 'taxi_car', bn: 'ট্যাক্সি/কার', en: 'Taxi/Car', color: '#2563EB' },
];

function isMainTransitLeg(leg: ConnectedLeg): boolean {
  return isMainTransitMode(leg.mode);
}

const SHORT_WEEKDAY_BN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const SHORT_WEEKDAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatShortDepartureLabel(
  dt: Date,
  lang: Language,
  isCustom: boolean
): string {
  if (!isCustom) return lang === 'bn' ? 'এখন' : 'Now';
  const dayLabel =
    lang === 'bn' ? SHORT_WEEKDAY_BN[dt.getDay()] : SHORT_WEEKDAY_EN[dt.getDay()];
  const h24 = dt.getHours();
  const mins = String(dt.getMinutes()).padStart(2, '0');
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const clock = `${h12}:${mins} ${period}`;
  return lang === 'bn' ? `${dayLabel} ${toBnDigits(clock)}` : `${dayLabel} ${clock}`;
}

function toDateInputValue(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toTimeInputValue(dt: Date): string {
  const h = String(dt.getHours()).padStart(2, '0');
  const m = String(dt.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function isDistinctRouteCode(leg: ConnectedLeg): boolean {
  if (!leg.routeCode) return false;
  const code = leg.routeCode.trim().toLowerCase();
  if (!code) return false;
  const bn = (leg.labelBn ?? '').trim().toLowerCase();
  const en = (leg.label ?? '').trim().toLowerCase();
  if (code === bn || code === en) return false;
  if (bn.includes(code) || en.includes(code)) return false;
  return true;
}

export function FareComparisonList({
  items,
  connectedJourneys,
  isPureStationTrip = false,
  departureTime,
  onChangeDepartureTime,
  metroStatus = null,
  onOverrideFeederLeg,
  selectedVehicleId,
  selectedConnectedId,
  onSelectVehicle,
  onSelectConnected,
  onStartTracking,
  tariffRecord,
  isOfflineFallback,
  lang,
  currencySymbol,
  isLoading,
}: FareComparisonListProps) {
  const copy = UI_COPY[lang];
  const [expandedConnectedId, setExpandedConnectedId] = useState<string | null>(null);
  const [openStopsMap, setOpenStopsMap] = useState<Record<string, boolean>>({});
  const [openFeederKey, setOpenFeederKey] = useState<string | null>(null);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [isCustomDeparture, setIsCustomDeparture] = useState(false);

  const hasMixedBox = connectedJourneys.length > 0;
  const showMixedSection = hasMixedBox || Boolean(metroStatus && !metroStatus.isOpen);
  // Hide standalone Bus rows below when Mixed Routes already show them — unless it's a pure station-to-station trip or no mixed route exists
  const directVehicles = items.filter((entry) => {
    if (hasMixedBox && !isPureStationTrip && entry.rule.category === 'bus') {
      return false;
    }
    return true;
  });

  const handleTapJourney = (journeyId: string) => {
    onSelectConnected(journeyId);
    setOpenFeederKey(null);
    setExpandedConnectedId((prev) => (prev === journeyId ? null : journeyId));
  };

  const toggleIntermediateStops = (stopKey: string) => {
    setOpenStopsMap((prev) => ({ ...prev, [stopKey]: !prev[stopKey] }));
  };

  const formatLegShortFare = (fare: number) =>
    fare === 0
      ? `${currencySymbol}${formatNum(0, lang)}`
      : formatCurrency(fare, currencySymbol, lang);

  return (
    <section aria-label={copy.resultsHeading} className="space-y-2.5 px-3 pb-5 pt-2.5">
      {isOfflineFallback && (
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFBEB] px-2.5 py-1 text-[10px] font-medium text-[#92400E]">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          <span>{copy.cachedBadge}</span>
        </div>
      )}

      {/* BOX 1: ALL EFFICIENT MIXED / TRANSIT ROUTES (Metro, Metro+Bus, Bus+Feeder, 2-Bus Transfer) */}
      {isLoading && connectedJourneys.length === 0 ? (
        <div className="space-y-2 rounded-2xl border border-[#DADCE0] bg-white p-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-16 animate-pulse rounded-xl bg-[#F1F3F4]" />
          ))}
        </div>
      ) : showMixedSection ? (
        <div className="overflow-visible rounded-2xl border border-[#C6DCD4] bg-white shadow-xs divide-y divide-[#ECEFF1]">
          <div className="rounded-t-2xl bg-[#F2F8F6] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-bold text-[#0D6B53]">
                {lang === 'bn' ? 'মিক্স ও নির্ধারিত রুট' : 'Mixed & Fixed Transit'}
              </span>
              <button
                type="button"
                onClick={() => setTimePickerOpen((o) => !o)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                  metroStatus && !metroStatus.isOpen
                    ? 'border-[#F59E0B] bg-[#FFFBEB] text-[#92400E]'
                    : 'border-[#B6D5C9] bg-white text-[#0D6B53] hover:bg-[#E7F3EE]'
                }`}
                aria-expanded={timePickerOpen}
              >
                <Clock className="h-3 w-3 shrink-0" />
                <span className="whitespace-nowrap">
                  {formatShortDepartureLabel(departureTime, lang, isCustomDeparture)}
                </span>
                <ChevronDown
                  className={`h-3 w-3 shrink-0 transition-transform ${
                    timePickerOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            {timePickerOpen && (
              <div className="mt-2 rounded-xl border border-[#D4E6DF] bg-white p-2.5 shadow-sm">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold text-[#111827]">
                    {lang === 'bn' ? 'যাত্রার দিন ও সময়' : 'Departure Day & Time'}
                  </span>
                  {metroStatus && (
                    <span
                      className={`text-[9.5px] font-semibold ${
                        metroStatus.isOpen ? 'text-[#0D6B53]' : 'text-[#B45309]'
                      }`}
                    >
                      {lang === 'bn' ? metroStatus.reasonBn : metroStatus.reasonEn}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomDeparture(false);
                      onChangeDepartureTime(new Date());
                    }}
                    className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                      !isCustomDeparture
                        ? 'border-[#0D6B53] bg-[#0D6B53] text-white'
                        : 'border-[#CBD5E1] bg-white text-[#334155] hover:border-[#0D6B53] hover:text-[#0D6B53]'
                    }`}
                  >
                    {lang === 'bn' ? 'এখন' : 'Now'}
                  </button>
                  <input
                    type="date"
                    aria-label={lang === 'bn' ? 'তারিখ' : 'Date'}
                    value={toDateInputValue(departureTime)}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      const [y, m, d] = val.split('-').map(Number);
                      if (!y || !m || !d) return;
                      const next = new Date(departureTime.getTime());
                      next.setFullYear(y, m - 1, d);
                      setIsCustomDeparture(true);
                      onChangeDepartureTime(next);
                    }}
                    className="min-w-0 flex-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-[#111827] focus:border-[#0D6B53] focus:outline-none"
                  />
                  <input
                    type="time"
                    aria-label={lang === 'bn' ? 'সময়' : 'Time'}
                    value={toTimeInputValue(departureTime)}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      const [h, min] = val.split(':').map(Number);
                      if (Number.isNaN(h) || Number.isNaN(min)) return;
                      const next = new Date(departureTime.getTime());
                      next.setHours(h, min, 0, 0);
                      setIsCustomDeparture(true);
                      onChangeDepartureTime(next);
                    }}
                    className="min-w-0 flex-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-[#111827] focus:border-[#0D6B53] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {metroStatus && !metroStatus.isOpen && (
            <div className="flex items-start gap-2 bg-[#FFFBEB] px-3 py-2 text-[10.5px] font-medium leading-snug text-[#92400E]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" />
              <span>{lang === 'bn' ? metroStatus.reasonBn : metroStatus.reasonEn}</span>
            </div>
          )}

          {connectedJourneys.map((journey, jIdx) => {
            const isSelected = selectedConnectedId === journey.id;
            const isExpanded = expandedConnectedId === journey.id;
            const totalBusLegs = journey.legs.filter(
              (l) => l.mode === 'bus_non_ac' || l.mode === 'bus_ac' || l.mode === 'minibus'
            ).length;

            return (
              <div
                key={journey.id}
                className={`${isSelected ? 'bg-[#F0F7FF]' : 'bg-white'} ${
                  jIdx === connectedJourneys.length - 1 ? 'rounded-b-2xl' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleTapJourney(journey.id)}
                  className="w-full px-3 py-2.5 text-left transition-colors hover:bg-[#F8FAFC]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 overflow-hidden">
                      {/* Strictly single-line concise title with ellipsis (no wrap, no slide) */}
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="min-w-0 truncate whitespace-nowrap text-[12.5px] font-bold leading-snug text-[#111827]">
                          {lang === 'bn' ? journey.titleBn : journey.title}
                        </span>
                        {jIdx === 0 && (
                          <span className="shrink-0 rounded bg-[#0D6B53] px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white">
                            {lang === 'bn' ? 'সেরা' : 'Best'}
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 truncate whitespace-nowrap text-[10.5px] font-medium leading-snug text-[#5F6368]">
                        {formatNum(journey.totalDistanceKm, lang, 1)} {copy.distanceUnit}
                        <span className="mx-1" aria-hidden="true">·</span>
                        {formatDuration(journey.totalDurationMin, lang)}
                      </div>
                    </div>

                    {/* Total fare + compact sum equation right underneath it */}
                    <div className="shrink-0 text-right">
                      <div className="text-lg font-extrabold leading-tight text-[#0D6B53]">
                        {formatCurrency(journey.totalFare, currencySymbol, lang)}
                      </div>
                      {journey.legs.length > 1 ? (
                        <div className="mt-0.5 whitespace-nowrap text-[9.5px] font-medium leading-tight text-[#5F6368]">
                          {journey.legs.map((l) => formatLegShortFare(l.fare)).join(' + ')}
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[9.5px] font-medium text-[#5F6368]">
                          {lang === 'bn' ? 'মোট ভাড়া' : 'Total'}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Full-width single-line scrollable leg summary pills when collapsed */}
                  {!isExpanded && (
                    <div className="mt-2 flex w-full flex-nowrap items-center gap-1 overflow-x-auto pb-1.5 clean-scroll">
                      {(() => {
                        const pillColors = computeJourneyLegColors(journey.legs);
                        return journey.legs.map((leg, idx) => {
                          const isMain = isMainTransitLeg(leg);
                          const color = pillColors[idx];
                          const pillLabel =
                            isDistinctRouteCode(leg) && leg.mode === 'metro'
                              ? leg.routeCode
                              : lang === 'bn'
                                ? leg.labelBn
                                : leg.label;
                          return (
                            <div
                              key={`${journey.id}-pill-${idx}`}
                              className="flex shrink-0 items-center gap-1"
                            >
                              {idx > 0 && (
                                <ArrowRight
                                  className="h-2.5 w-2.5 shrink-0 text-[#9AA0A6]"
                                  aria-hidden="true"
                                />
                              )}
                              <span
                                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-tight"
                                style={{
                                  backgroundColor: isMain ? color : '#FFFFFF',
                                  color: isMain ? '#FFFFFF' : color,
                                  border: isMain
                                    ? `1.5px solid ${color}`
                                    : `1.5px dashed ${color}`,
                                }}
                              >
                                {leg.mode === 'walk' ? (
                                  <Footprints className="h-3 w-3 shrink-0" />
                                ) : (
                                  <VehicleIcon id={leg.mode} className="h-3.5 w-3.5 shrink-0" />
                                )}
                                <span>{pillLabel}</span>
                              </span>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}

                  <div className="mt-1 inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-[#1A73E8]">
                    {isExpanded
                      ? lang === 'bn'
                        ? 'ফ্লোচার্ট বন্ধ'
                        : 'Hide flowchart'
                      : lang === 'bn'
                        ? 'ফ্লোচার্ট দেখুন'
                        : 'View flowchart'}
                    {isExpanded ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </div>
                </button>

                {/* ONE Continuous Connected Vertical Flowchart (Start Pin → Legs → Transfers → End Pin) */}
                {isExpanded && journey.legs.length > 0 && (() => {
                  const firstLeg = journey.legs[0];
                  const lastLeg = journey.legs[journey.legs.length - 1];
                  const firstIsMain = isMainTransitLeg(firstLeg);
                  const lastIsMain = isMainTransitLeg(lastLeg);

                  // Precompute exact color per leg using the shared single source of truth
                  const legColors = computeJourneyLegColors(journey.legs);

                  let busNumberCounter = 0;

                  const renderSpineLine = (color: string, solid: boolean, minH = 'min-h-[14px]') =>
                    solid ? (
                      <span
                        className={`w-[4px] flex-1 ${minH}`}
                        style={{ backgroundColor: color }}
                      />
                    ) : (
                      <span
                        className={`w-0 flex-1 ${minH}`}
                        style={{ borderLeft: `3px dashed ${color}` }}
                      />
                    );

                  return (
                    <div
                      className="border-t border-[#DBEAFE] bg-[#FAFCFF] px-3 py-3"
                      onClick={() => {
                        if (openFeederKey) setOpenFeederKey(null);
                      }}
                    >
                      {/* START NODE */}
                      <div className="flex items-stretch gap-2.5">
                        <div className="flex w-6 shrink-0 flex-col items-center">
                          <span className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-white bg-[#0D6B53] shadow-sm ring-2 ring-[#0D6B53]/25" />
                          {renderSpineLine(legColors[0], firstIsMain, 'min-h-[14px]')}
                        </div>
                        <div className="min-w-0 flex-1 pb-2">
                          <div className="text-[10px] font-bold uppercase tracking-wide text-[#0D6B53]">
                            {lang === 'bn' ? 'শুরু' : 'Start'}
                          </div>
                          <div className="text-[12px] font-bold leading-snug text-[#111827]">
                            {lang === 'bn' ? firstLeg.fromNameBn : firstLeg.fromName}
                          </div>
                        </div>
                      </div>

                      {/* CONNECTED LEGS ON THE EXACT SAME SPINE */}
                      {journey.legs.map((leg, idx) => {
                        const isMain = isMainTransitLeg(leg);
                        const isBusLeg =
                          leg.mode === 'bus_non_ac' ||
                          leg.mode === 'bus_ac' ||
                          leg.mode === 'minibus';
                        const color = legColors[idx];
                        const currentBusNum = isBusLeg ? (busNumberCounter += 1) : 0;

                        const prevLeg = idx > 0 ? journey.legs[idx - 1] : null;
                        const prevColor = idx > 0 ? legColors[idx - 1] : color;
                        const prevIsMain = prevLeg ? isMainTransitLeg(prevLeg) : false;
                        const nextLeg = idx < journey.legs.length - 1 ? journey.legs[idx + 1] : null;
                        const nextColor = nextLeg ? legColors[idx + 1] : color;
                        const nextIsMain = nextLeg ? isMainTransitLeg(nextLeg) : false;
                        const isTransferHere =
                          (prevIsMain && isMain) || (!prevIsMain && isMain && idx >= 2);

                        const stopList =
                          (lang === 'bn' ? leg.stopsBn : leg.stops) ??
                          leg.stops ??
                          leg.stopsBn ??
                          [];
                        const intermediateStops =
                          stopList.length > 2 ? stopList.slice(1, -1) : [];
                        const stopKey = `${journey.id}::stops::${idx}`;
                        const stopsExpanded =
                          Boolean(openStopsMap[stopKey]) ||
                          (intermediateStops.length > 0 && intermediateStops.length <= 2);

                        const feederKey = `${journey.id}::feeder::${idx}`;
                        const isFeederMenuOpen = openFeederKey === feederKey;

                        const vehicleTitle =
                          isBusLeg && totalBusLegs >= 2
                            ? lang === 'bn'
                              ? `${formatNum(currentBusNum, lang)}য় বাস · ${leg.labelBn}`
                              : `Bus ${currentBusNum} · ${leg.label}`
                            : lang === 'bn'
                              ? leg.labelBn
                              : leg.label;

                        if (isMain) {
                          return (
                            <div key={`${journey.id}-step-${idx}`}>
                              {/* Boarding / Transfer node (for legs after idx 0) */}
                              {idx > 0 && (
                                <div className="flex items-stretch gap-2.5">
                                  <div className="flex w-6 shrink-0 flex-col items-center">
                                    {renderSpineLine(prevColor, prevIsMain, 'h-2')}
                                    <span
                                      className={`shrink-0 rounded-full bg-white ${
                                        isTransferHere
                                          ? 'h-4 w-4 border-[3px] ring-2 ring-[#F59E0B]/40'
                                          : 'h-3.5 w-3.5 border-[2.5px]'
                                      }`}
                                      style={{ borderColor: color }}
                                    />
                                    {renderSpineLine(color, true, 'min-h-[12px]')}
                                  </div>
                                  <div className="min-w-0 flex-1 pt-0.5 pb-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-[12px] font-bold leading-snug text-[#111827]">
                                        {lang === 'bn' ? leg.fromNameBn : leg.fromName}
                                      </span>
                                      {isTransferHere && (
                                        <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[9.5px] font-bold leading-none text-[#92400E]">
                                          {lang === 'bn' ? 'এখানে বদলান' : 'Transfer here'}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Inline vehicle chip + leg distance/duration + leg fare right beside the solid spine */}
                              <div className="flex items-stretch gap-2.5">
                                <div className="flex w-6 shrink-0 flex-col items-center">
                                  {renderSpineLine(color, true, 'min-h-[24px]')}
                                </div>
                                <div className="flex min-w-0 flex-1 items-start justify-between gap-2 pb-1.5">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-bold leading-tight text-white shadow-2xs"
                                        style={{ backgroundColor: color }}
                                      >
                                        <VehicleIcon id={leg.mode} className="h-3.5 w-3.5 shrink-0" />
                                        <span>{vehicleTitle}</span>
                                        {isDistinctRouteCode(leg) &&
                                          !vehicleTitle
                                            .toLowerCase()
                                            .includes(leg.routeCode!.trim().toLowerCase()) && (
                                            <span className="ml-0.5 rounded bg-white/20 px-1 text-[9.5px] font-semibold">
                                              {leg.routeCode}
                                            </span>
                                          )}
                                      </span>
                                      <span className="whitespace-nowrap text-[10px] leading-snug text-[#64748B]">
                                        {formatNum(leg.distanceKm, lang, 1)} {copy.distanceUnit} ·{' '}
                                        {formatDuration(leg.durationMin, lang)}
                                      </span>
                                    </div>
                                    {leg.roadNames && leg.roadNames.length > 0 && (
                                      <div className="mt-0.5 truncate text-[9.5px] text-[#0D6B53]">
                                        {lang === 'bn' ? 'সড়ক: ' : 'Via: '}
                                        {leg.roadNames.slice(0, 3).join(' → ')}
                                      </div>
                                    )}
                                    {(() => {
                                      if (!isBusLeg) return null;
                                      const regList =
                                        (lang === 'bn' ? leg.operatorsBn : leg.operators) ?? [];
                                      const womenList =
                                        (lang === 'bn'
                                          ? leg.womenOnlyOperatorsBn
                                          : leg.womenOnlyOperators) ?? [];
                                      const totalOps = regList.length + womenList.length;
                                      if (totalOps <= 1 && womenList.length === 0) return null;
                                      return (
                                        <div className="mt-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5">
                                          <div className="mb-1 text-[9.5px] font-bold text-[#475569]">
                                            {lang === 'bn'
                                              ? `এই রুটের সব বাস (${formatNum(totalOps, lang)}টি):`
                                              : `All buses on this route (${totalOps}):`}
                                          </div>
                                          <div className="flex flex-wrap gap-1">
                                            {regList.map((op) => (
                                              <span
                                                key={`${journey.id}-${idx}-op-${op}`}
                                                className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[9.5px] font-medium leading-tight text-[#1E293B]"
                                              >
                                                {op}
                                              </span>
                                            ))}
                                            {womenList.map((op) => (
                                              <span
                                                key={`${journey.id}-${idx}-wop-${op}`}
                                                className="rounded border border-[#FBCFE8] bg-[#FDF2F8] px-1.5 py-0.5 text-[9.5px] font-medium leading-tight text-[#9D174D]"
                                              >
                                                {op}{' '}
                                                <span className="font-semibold">
                                                  {lang === 'bn' ? '(শুধু নারী)' : '(Women-only)'}
                                                </span>
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      );
                                    })()}
                                  </div>
                                  <div
                                    className="shrink-0 text-[12px] font-extrabold leading-tight"
                                    style={{ color }}
                                  >
                                    {formatCurrency(leg.fare, currencySymbol, lang)}
                                  </div>
                                </div>
                              </div>

                              {/* Collapsible toggle for > 2 intermediate stops/stations */}
                              {intermediateStops.length > 2 && (
                                <div className="flex items-stretch gap-2.5">
                                  <div className="flex w-6 shrink-0 flex-col items-center">
                                    {renderSpineLine(color, true, 'min-h-[20px]')}
                                  </div>
                                  <div className="min-w-0 flex-1 pb-1.5">
                                    <button
                                      type="button"
                                      onClick={() => toggleIntermediateStops(stopKey)}
                                      className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                                    >
                                      <span>
                                        {lang === 'bn'
                                          ? `মাঝখানের ${formatNum(intermediateStops.length, lang)}টি ${
                                              leg.mode === 'metro'
                                                ? 'স্টেশন'
                                                : leg.mode === 'water_taxi'
                                                  ? 'ঘাট'
                                                  : 'স্টপ'
                                            }`
                                          : `${intermediateStops.length} ${
                                              leg.mode === 'metro'
                                                ? 'stations'
                                                : leg.mode === 'water_taxi'
                                                  ? 'terminals'
                                                  : 'stops'
                                            } in between`}
                                      </span>
                                      {stopsExpanded ? (
                                        <ChevronUp className="h-3 w-3" />
                                      ) : (
                                        <ChevronDown className="h-3 w-3" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Intermediate stops/stations centered directly on the continuous colored spine */}
                              {intermediateStops.length > 0 && stopsExpanded && (
                                <ul className="space-y-0">
                                  {intermediateStops.map((stName, sIdx) => (
                                    <li
                                      key={`${stopKey}-${sIdx}`}
                                      className="flex items-stretch gap-2.5"
                                    >
                                      <div className="relative flex w-6 shrink-0 flex-col items-center">
                                        {renderSpineLine(color, true, 'min-h-[18px]')}
                                        <span
                                          className="absolute top-1.5 h-2 w-2 rounded-full border-[1.5px] bg-white"
                                          style={{ borderColor: color }}
                                        />
                                      </div>
                                      <span className="min-w-0 flex-1 truncate py-0.5 text-[10.5px] leading-snug text-[#475569]">
                                        {stName}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}

                              {/* Alighting node ONLY when followed by a feeder leg (transfer node handles transit→transit, End Pin handles last leg) */}
                              {nextLeg && !nextIsMain && (
                                <div className="flex items-stretch gap-2.5">
                                  <div className="flex w-6 shrink-0 flex-col items-center">
                                    {renderSpineLine(color, true, 'h-2')}
                                    <span
                                      className="h-3 w-3 shrink-0 rounded-full"
                                      style={{ backgroundColor: color }}
                                    />
                                    {renderSpineLine(nextColor, false, 'min-h-[10px]')}
                                  </div>
                                  <div className="min-w-0 flex-1 pt-0.5 pb-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-[11.5px] font-bold leading-snug text-[#111827]">
                                        {lang === 'bn' ? leg.toNameBn : leg.toName}
                                      </span>
                                      <span className="text-[9.5px] font-medium text-[#64748B]">
                                        · {lang === 'bn' ? 'নামুন' : 'Alight'}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        }

                        // FEEDER LEG on the exact same vertical spine (dashed colored line + tap-to-open dropdown!)
                        return (
                          <div key={`${journey.id}-step-${idx}`} className="flex items-stretch gap-2.5">
                            <div className="flex w-6 shrink-0 flex-col items-center">
                              {renderSpineLine(color, false, 'min-h-[34px]')}
                            </div>
                            <div className="relative flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5">
                              <div className="relative flex min-w-0 flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenFeederKey((prev) =>
                                      prev === feederKey ? null : feederKey
                                    );
                                  }}
                                  style={{
                                    borderColor: `${color}99`,
                                    color,
                                    backgroundColor: '#FFFFFF',
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-[11px] font-bold leading-snug shadow-2xs transition-colors hover:bg-[#F8FAFC]"
                                  aria-expanded={isFeederMenuOpen}
                                >
                                  {leg.mode === 'walk' ? (
                                    <Footprints className="h-3 w-3 shrink-0" />
                                  ) : (
                                    <VehicleIcon id={leg.mode} className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  <span>{lang === 'bn' ? leg.labelBn : leg.label}</span>
                                  <ChevronDown className="h-3 w-3 shrink-0" />
                                </button>
                                <span className="whitespace-nowrap text-[10px] leading-snug text-[#64748B]">
                                  {leg.distanceKm < 1
                                    ? lang === 'bn'
                                      ? `${formatNum(Math.round(leg.distanceKm * 1000), lang)} মি.`
                                      : `${Math.round(leg.distanceKm * 1000)} m`
                                    : `${formatNum(leg.distanceKm, lang, 1)} ${copy.distanceUnit}`}{' '}
                                  · {formatDuration(leg.durationMin, lang)}
                                </span>

                                {isFeederMenuOpen && (
                                  <div
                                    className="absolute left-0 top-7 z-30 w-40 overflow-hidden rounded-xl border border-[#CBD5E1] bg-white py-1 shadow-xl"
                                    role="menu"
                                  >
                                    {FEEDER_MODES.map((fm) => {
                                      const active = leg.mode === fm.id;
                                      return (
                                        <button
                                          key={fm.id}
                                          type="button"
                                          role="menuitem"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onOverrideFeederLeg(journey.id, idx, fm.id);
                                            setOpenFeederKey(null);
                                          }}
                                          className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11.5px] font-semibold transition-colors ${
                                            active
                                              ? 'bg-[#F0F7FF] text-[#111827]'
                                              : 'text-[#374151] hover:bg-[#F1F5F9]'
                                          }`}
                                        >
                                          <span
                                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                                            style={{ backgroundColor: fm.color }}
                                          >
                                            {fm.id === 'walk' ? (
                                              <Footprints className="h-2.5 w-2.5" />
                                            ) : (
                                              <VehicleIcon id={fm.id} className="h-3 w-3" />
                                            )}
                                          </span>
                                          <span className="flex-1">
                                            {lang === 'bn' ? fm.bn : fm.en}
                                          </span>
                                          {active && (
                                            <span
                                              className="h-2 w-2 rounded-full"
                                              style={{ backgroundColor: fm.color }}
                                            />
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>

                              <div
                                className="shrink-0 text-[12px] font-bold leading-tight"
                                style={{ color: leg.fare === 0 ? '#0D6B53' : '#111827' }}
                              >
                                {leg.fare === 0
                                  ? lang === 'bn'
                                    ? 'ফ্রি'
                                    : 'Free'
                                  : formatCurrency(leg.fare, currencySymbol, lang)}
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* END NODE */}
                      <div className="flex items-start gap-2.5">
                        <div className="flex w-6 shrink-0 flex-col items-center">
                          {renderSpineLine(
                            legColors[legColors.length - 1],
                            lastIsMain,
                            'h-2'
                          )}
                          <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-white bg-[#EA4335] shadow-sm ring-2 ring-[#EA4335]/25" />
                        </div>
                        <div className="min-w-0 flex-1 pt-0.5">
                          <div className="text-[10px] font-bold uppercase tracking-wide text-[#EA4335]">
                            {lang === 'bn' ? 'গন্তব্য' : 'Destination'}
                          </div>
                          <div className="text-[12px] font-bold leading-snug text-[#111827]">
                            {lang === 'bn' ? lastLeg.toNameBn : lastLeg.toName}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* BOX 2: DIRECT POINT-TO-POINT VEHICLES (Bike, CNG, Auto, Rickshaw, Taxi/Car...) */}
      {directVehicles.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-[#DADCE0] bg-white divide-y divide-[#ECEFF1]">
          <div className="bg-[#F8F9FA] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wide text-[#5F6368]">
            {lang === 'bn' ? 'সরাসরি গন্তব্য পর্যন্ত ভাড়া' : 'Direct Door-to-Door Fares'}
          </div>

          {directVehicles.map((entry) => {
            const { rule } = entry;
            const isSelected = !selectedConnectedId && rule.id === selectedVehicleId;
            const isBus = rule.category === 'bus';

            return (
              <div
                key={rule.id}
                className={isSelected ? 'bg-[#F2F8F6]' : 'bg-white'}
              >
                <button
                  type="button"
                  onClick={() => onSelectVehicle(rule.id)}
                  className="w-full px-3 py-2.5 text-left transition-colors hover:bg-[#F8F9FA]"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: rule.color }}
                      >
                        <VehicleIcon id={rule.id} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold leading-snug text-[#111827]">
                          {lang === 'bn' ? rule.nameBn : rule.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] leading-snug text-[#5F6368]">
                          <span>
                            {formatNum(entry.distanceKm, lang, 1)} {copy.distanceUnit}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {formatDuration(entry.durationMin, lang)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] font-medium text-[#3C4043]">
                          {copy.maxFareLabel} ·{' '}
                          <span className={isBus ? 'text-[#0D6B53]' : 'text-[#174EA6]'}>
                            {isBus ? copy.perPersonFare : copy.fullReserveFare}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="text-lg font-extrabold leading-tight text-[#111827]">
                        {formatCurrency(entry.fare, currencySymbol, lang)}
                      </div>
                      {rule.verifyGazette && (
                        <div className="mt-1 inline-flex items-center gap-0.5 rounded bg-[#FFFBEB] px-1 py-0.5 text-[9px] font-medium text-[#92400E]">
                          <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                          {copy.verifyGazette}
                        </div>
                      )}
                    </div>
                  </div>
                </button>

                {isSelected && (
                  <div className="border-t border-[#D6E6E0] px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onStartTracking(rule.id)}
                      className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#1A73E8] px-3 text-xs font-semibold text-white hover:bg-[#1557B0]"
                    >
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copy.trackRideBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Quiet tariff metadata footer */}
      <div className="flex flex-wrap items-center gap-x-2 pt-1 text-[10px] text-[#70757A]">
        <span>
          {copy.tariffMetaVersion}: {tariffRecord.data.version}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {copy.tariffMetaSynced}: {formatDhakaDateTime(tariffRecord.fetchedAt, lang)}
        </span>
      </div>
    </section>
  );
}
