import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bus,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  TrainFront,
} from 'lucide-react';
import { GoogleMapsIcon } from './GoogleMapsIcon';
import { buildGoogleMapsDirectionsUrl } from '../lib/googleMapsUrl';
import {
  findAccessBridgeBusesForTrip,
  findTransferBusesForTrip,
  matchDirectoryBusesForTrip,
  useDhakaBusDirectory,
  type AccessLeg,
  type MatchedDirectoryBus,
} from '../lib/dhakaBusDirectory';
import { BusRouteTimeline } from './BusRouteTimeline';
import { formatCurrency, formatNum, UI_COPY } from '../lib/i18n';
import { buildScheduledDepartures } from '../lib/transitSchedule';
import type {
  ConnectedJourney,
  FaresConfig,
  Language,
  LocationPoint,
  MetroTripMatch,
} from '../types/fares';
import { VehicleIcon } from './VehicleIcon';

interface TransitSchedulePanelProps {
  origin: LocationPoint | null;
  destination: LocationPoint | null;
  fares: FaresConfig;
  metroMatch: MetroTripMatch | null;
  connectedJourneys: ConnectedJourney[];
  primaryDistanceKm?: number;
  lang: Language;
  currencySymbol: string;
  onSelectConnected?: (journeyId: string) => void;
  onPreviewBus?: (bus: MatchedDirectoryBus | null) => void;
  precomputedDirectBuses?: MatchedDirectoryBus[];
  precomputedBridgeBuses?: MatchedDirectoryBus[];
  activePreviewBusName?: string | null;
  defaultExpanded?: boolean;
}

function toDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toTimeInputValue(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function nextWeekdayDate(targetDay: number): Date {
  const d = new Date();
  const diff = (targetDay + 7 - d.getDay()) % 7;
  d.setDate(d.getDate() + (diff === 0 ? 0 : diff));
  return d;
}

function buildGoogleMapsTransitUrl(origin: LocationPoint, destination: LocationPoint): string {
  return buildGoogleMapsDirectionsUrl(origin, destination, 'transit');
}

export function TransitSchedulePanel({
  origin,
  destination,
  fares,
  metroMatch,
  connectedJourneys,
  primaryDistanceKm = 0,
  lang,
  currencySymbol,
  onSelectConnected,
  onPreviewBus,
  precomputedDirectBuses,
  precomputedBridgeBuses,
  activePreviewBusName = null,
  defaultExpanded = false,
}: TransitSchedulePanelProps) {
  const copy = UI_COPY[lang];
  const [timeMode, setTimeMode] = useState<'now' | 'custom'>('now');
  const [pickerOpen, setPickerOpen] = useState(defaultExpanded);
  const [customDate, setCustomDate] = useState(() => toDateInputValue(new Date()));
  const [customTime, setCustomTime] = useState(() => toTimeInputValue(new Date()));
  const [showAll, setShowAll] = useState(defaultExpanded);
  const [showAllDirBuses, setShowAllDirBuses] = useState(false);
  const [expandedBusName, setExpandedBusName] = useState<string | null>(null);

  const effectiveDate = useMemo(() => {
    if (timeMode === 'now') return new Date();
    const [y, m, d] = customDate.split('-').map(Number);
    const [hh, mm] = customTime.split(':').map(Number);
    const dt = new Date();
    if (y && m && d) dt.setFullYear(y, m - 1, d);
    if (!Number.isNaN(hh) && !Number.isNaN(mm)) dt.setHours(hh, mm, 0, 0);
    return dt;
  }, [timeMode, customDate, customTime]);

  const departures = useMemo(() => {
    if (!origin || !destination) return [];
    return buildScheduledDepartures(
      origin,
      destination,
      fares,
      metroMatch,
      connectedJourneys,
      effectiveDate,
      lang
    );
  }, [origin, destination, fares, metroMatch, connectedJourneys, effectiveDate, lang]);

  const { buses: activeBuses } = useDhakaBusDirectory();

  const directoryMatches = useMemo(() => {
    if (precomputedDirectBuses) return precomputedDirectBuses;
    if (!origin || !destination) return [];
    return matchDirectoryBusesForTrip(origin, destination, fares, primaryDistanceKm, activeBuses);
  }, [precomputedDirectBuses, origin, destination, fares, primaryDistanceKm, activeBuses]);

  const accessBridgeMatches = useMemo(() => {
    if (precomputedBridgeBuses) return precomputedBridgeBuses;
    if (!origin || !destination || directoryMatches.length >= 4) return [];
    const existing = new Set(directoryMatches.map((m) => m.bus.en));
    return findAccessBridgeBusesForTrip(
      origin,
      destination,
      fares,
      primaryDistanceKm,
      existing,
      activeBuses
    );
  }, [precomputedBridgeBuses, origin, destination, fares, primaryDistanceKm, directoryMatches, activeBuses]);

  const transferMatches = useMemo(() => {
    if (!origin || !destination || directoryMatches.length >= 3) return [];
    return findTransferBusesForTrip(origin, destination, fares, primaryDistanceKm, activeBuses);
  }, [origin, destination, fares, primaryDistanceKm, activeBuses, directoryMatches.length]);

  if (!origin || !destination) return null;

  const formatAccessChip = (leg: AccessLeg) => {
    const distLabel =
      leg.distKm < 1
        ? `${formatNum(Math.round(leg.distKm * 1000), lang)} ${lang === 'bn' ? 'মি.' : 'm'}`
        : `${formatNum(leg.distKm, lang, 1)} ${copy.distanceUnit}`;
    if (leg.mode === 'walk') {
      return lang === 'bn'
        ? `হাঁটা ${formatNum(leg.durationMin, lang)} মি. (${distLabel})`
        : `Walk ${leg.durationMin}m (${distLabel})`;
    }
    return lang === 'bn'
      ? `রিকশা ${formatNum(leg.durationMin, lang)} মি. (~${formatCurrency(leg.fare, currencySymbol, lang)})`
      : `Rickshaw ${leg.durationMin}m (~${formatCurrency(leg.fare, currencySymbol, lang)})`;
  };

  const renderDirectoryBusCard = (item: MatchedDirectoryBus, keyPrefix: string) => {
    const cardKey = `${keyPrefix}-${item.bus.en}`;
    const isExpanded = expandedBusName === cardKey;
    const isPreviewActive = activePreviewBusName === item.bus.en;
    const hasAccessFare = Boolean((item.originAccess?.fare ?? 0) + (item.destAccess?.fare ?? 0));
    const displayFare = hasAccessFare ? item.totalFare : item.estimatedFare;

    return (
      <div
        key={cardKey}
        className={isPreviewActive ? 'bg-[#ECFDF5] ring-1 ring-inset ring-[#0D6B53]/40' : 'bg-white'}
      >
        <button
          type="button"
          onClick={() => {
            const nextKey = isExpanded ? null : cardKey;
            setExpandedBusName(nextKey);
            onPreviewBus?.(item);
          }}
          className="w-full px-3 py-2 text-left transition-colors hover:bg-[#F8F9FA]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              {/* Google Maps-style step strip */}
              <div className="flex flex-wrap items-center gap-1">
                {item.originAccess && (
                  <>
                    <span
                      className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-semibold ${
                        item.originAccess.mode === 'walk'
                          ? 'bg-[#F3F4F6] text-[#374151]'
                          : 'bg-[#FFFBEB] text-[#92400E]'
                      }`}
                    >
                      {item.originAccess.mode === 'walk' ? (
                        <Footprints className="h-3 w-3 shrink-0" />
                      ) : (
                        <VehicleIcon id="rickshaw" className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>
                        {item.originAccess.mode === 'walk'
                          ? `${formatNum(item.originAccess.durationMin, lang)}${lang === 'bn' ? ' মি.' : 'm'}`
                          : formatCurrency(item.originAccess.fare, currencySymbol, lang)}
                      </span>
                    </span>
                    <ArrowRight className="h-2.5 w-2.5 shrink-0 text-[#9CA3AF]" />
                  </>
                )}

                <span
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                  style={{ backgroundColor: item.isAc ? '#1D4ED8' : '#0D6B53' }}
                >
                  <Bus className="h-3 w-3 shrink-0" />
                  <span>{lang === 'bn' ? item.bus.bn : item.bus.en}</span>
                </span>

                {item.destAccess && (
                  <>
                    <ArrowRight className="h-2.5 w-2.5 shrink-0 text-[#9CA3AF]" />
                    <span
                      className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-semibold ${
                        item.destAccess.mode === 'walk'
                          ? 'bg-[#F3F4F6] text-[#374151]'
                          : 'bg-[#FFFBEB] text-[#92400E]'
                      }`}
                    >
                      {item.destAccess.mode === 'walk' ? (
                        <Footprints className="h-3 w-3 shrink-0" />
                      ) : (
                        <VehicleIcon id="rickshaw" className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>
                        {item.destAccess.mode === 'walk'
                          ? `${formatNum(item.destAccess.durationMin, lang)}${lang === 'bn' ? ' মি.' : 'm'}`
                          : formatCurrency(item.destAccess.fare, currencySymbol, lang)}
                      </span>
                    </span>
                  </>
                )}

                {item.bus.svc && (
                  <span className="truncate rounded bg-[#F1F3F4] px-1.5 py-0.5 text-[9px] text-[#3C4043]">
                    {item.bus.svc}
                  </span>
                )}
              </div>

              <div className="mt-0.5 truncate text-[11px] font-medium text-[#111827]">
                {item.fromStop} → {item.toStop}
                {item.isTerminalEnd && (
                  <span className="ml-1.5 rounded bg-[#FEE2E2] px-1 py-0.5 text-[9px] font-semibold text-[#991B1B]">
                    {lang === 'bn' ? 'শেষ স্টপেজ' : 'Terminus'}
                  </span>
                )}
              </div>

              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-[#5F6368] tabular-nums">
                <span>
                  {formatNum(item.stopCount, lang)} {lang === 'bn' ? 'টি স্টপেজ' : 'stops'}
                </span>
                <span>·</span>
                <span>{lang === 'bn' ? 'প্রতি ১০–১৫ মিনিটে' : 'Est. every 10–15 min'}</span>
              </div>

              {/* Explicit warning when bus ENDS before final destination */}
              {item.isTerminalEnd && item.destAccess && (
                <div className="mt-1 flex items-center gap-1 rounded bg-[#FFFBEB] px-1.5 py-0.5 text-[9.5px] font-medium text-[#92400E]">
                  <AlertCircle className="h-2.5 w-2.5 shrink-0" />
                  <span className="truncate">
                    {lang === 'bn'
                      ? `বাস এখানেই শেষ (${item.busTerminalName}) · এরপর ${formatAccessChip(item.destAccess)}`
                      : `Bus ends at ${item.busTerminalName} · then ${formatAccessChip(item.destAccess)}`}
                  </span>
                </div>
              )}

              {hasAccessFare && (
                <div className="mt-0.5 text-[9.5px] text-[#4B5563] tabular-nums">
                  {lang === 'bn' ? 'বাস' : 'Bus'} {formatCurrency(item.estimatedFare, currencySymbol, lang)}
                  {item.originAccess && item.originAccess.fare > 0
                    ? ` + ${lang === 'bn' ? 'রিকশা' : 'Rickshaw'} ${formatCurrency(item.originAccess.fare, currencySymbol, lang)}`
                    : ''}
                  {item.destAccess && item.destAccess.fare > 0
                    ? ` + ${lang === 'bn' ? 'রিকশা' : 'Rickshaw'} ${formatCurrency(item.destAccess.fare, currencySymbol, lang)}`
                    : ''}
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-col items-end">
              <div className="font-mono text-sm font-bold leading-none text-[#111827] tabular-nums">
                {formatCurrency(displayFare, currencySymbol, lang)}
              </div>
              <div className="mt-0.5 text-[9px] text-[#5F6368]">
                {hasAccessFare
                  ? lang === 'bn'
                    ? 'মোট ভাড়া'
                    : 'Est. total'
                  : copy.perPersonFare}
              </div>
              <div className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] font-semibold text-[#1A73E8]">
                <span>
                  {isExpanded
                    ? lang === 'bn'
                      ? 'লুকান'
                      : 'Hide'
                    : lang === 'bn'
                      ? 'রুট দেখুন'
                      : 'Route'}
                </span>
                {isExpanded ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />}
              </div>
            </div>
          </div>
        </button>

        {isExpanded && (
          <div className="space-y-1.5 border-t border-[#F1F3F4] bg-[#F8FAFC] px-3 py-2">
            <div className="text-[10px] font-semibold text-[#0D6B53]">
              {lang === 'bn' ? item.bus.en : item.bus.bn}
            </div>
            <BusRouteTimeline
              stops={item.stopsBetween}
              color={item.isAc ? '#1D4ED8' : '#0D6B53'}
              lang={lang}
              boardingLabel={lang === 'bn' ? 'এখান থেকে উঠুন' : 'Board here'}
              alightingLabel={
                item.isTerminalEnd
                  ? lang === 'bn'
                    ? 'শেষ স্টপেজ (এখানে নামুন)'
                    : 'Terminus (get off)'
                  : lang === 'bn'
                    ? 'এখানে নামুন'
                    : 'Get off here'
              }
              originAccess={item.originAccess}
              destAccess={item.destAccess}
              originLabel={origin.label}
              destLabel={destination.label}
              currencySymbol={currencySymbol}
              compact
            />
          </div>
        )}
      </div>
    );
  };

  // Keep MRT-6 metro row always visible; avoid duplicating generic corridor bus rows when real bus names already matched
  const dedupedDepartures =
    directoryMatches.length > 0
      ? departures.filter((d) => d.mode === 'metro')
      : departures;
  const visibleList = showAll ? dedupedDepartures : dedupedDepartures.slice(0, 3);
  const visibleDirBuses = showAllDirBuses ? directoryMatches : directoryMatches.slice(0, 6);
  const gmapsUrl = buildGoogleMapsTransitUrl(origin, destination);

  const selectedDayLabel = new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(effectiveDate);

  return (
    <div className="overflow-hidden rounded-xl border border-[#DADCE0] bg-white">
      {/* Compact Leave Now / Depart At bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 bg-[#F8F9FA] px-2.5 py-2">
        <button
          type="button"
          onClick={() => setPickerOpen((o) => !o)}
          className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-[#DADCE0] bg-white px-2.5 text-[11px] font-semibold text-[#174EA6] hover:bg-[#E8F0FE]"
        >
          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
          <span>{timeMode === 'now' ? copy.leaveNow : selectedDayLabel}</span>
          {pickerOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>

        <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-medium text-[#0D6B53]">
          {lang === 'bn' ? 'ভাড়া ও দূরত্ব অনুযায়ী' : 'By fare & distance'}
        </span>
      </div>

      {pickerOpen && (
        <div className="space-y-2 border-t border-[#ECEFF1] bg-[#FCFDFF] px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setTimeMode('now')}
              className={`min-h-[26px] rounded-full border px-2.5 text-[10px] font-semibold ${
                timeMode === 'now'
                  ? 'border-[#1A73E8] bg-[#1A73E8] text-white'
                  : 'border-[#DADCE0] bg-white text-[#3C4043]'
              }`}
            >
              {copy.leaveNow}
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomDate(toDateInputValue(new Date()));
                setTimeMode('custom');
              }}
              className={`min-h-[26px] rounded-full border px-2.5 text-[10px] font-medium ${
                timeMode === 'custom' && customDate === toDateInputValue(new Date())
                  ? 'border-[#0D6B53] bg-[#0D6B53] text-white'
                  : 'border-[#DADCE0] bg-white text-[#3C4043]'
              }`}
            >
              {lang === 'bn' ? 'আজ' : 'Today'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomDate(toDateInputValue(nextWeekdayDate(5)));
                setTimeMode('custom');
              }}
              className="min-h-[26px] rounded-full border border-[#DADCE0] bg-white px-2.5 text-[10px] font-medium text-[#3C4043] hover:bg-[#F1F3F4]"
            >
              {lang === 'bn' ? 'শুক্রবার' : 'Fri'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomDate(toDateInputValue(nextWeekdayDate(6)));
                setTimeMode('custom');
              }}
              className="min-h-[26px] rounded-full border border-[#DADCE0] bg-white px-2.5 text-[10px] font-medium text-[#3C4043] hover:bg-[#F1F3F4]"
            >
              {lang === 'bn' ? 'শনিবার' : 'Sat'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              value={customDate}
              onChange={(e) => {
                setCustomDate(e.target.value);
                setTimeMode('custom');
              }}
              aria-label="Departure date"
              className="h-8 rounded-lg border border-[#DADCE0] bg-white px-2 text-[11px] font-medium text-[#111827] focus:border-[#1A73E8] focus:outline-none"
            />
            <input
              type="time"
              value={customTime}
              onChange={(e) => {
                setCustomTime(e.target.value);
                setTimeMode('custom');
              }}
              aria-label="Departure time"
              className="h-8 rounded-lg border border-[#DADCE0] bg-white px-2 text-[11px] font-medium text-[#111827] focus:border-[#1A73E8] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Matched Dhaka Local Buses from bundled 156-bus open-source directory */}
      {directoryMatches.length > 0 && (
        <div className="divide-y divide-[#ECEFF1] border-t border-[#ECEFF1]">
          <div className="flex items-center justify-between bg-[#F0FDF9] px-3 py-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#0D6B53]">
              <Bus className="h-3 w-3" />
              {lang === 'bn'
                ? `এই রুটের বাস (${formatNum(directoryMatches.length, lang)}টি)`
                : `Matching Dhaka buses (${directoryMatches.length})`}
            </span>
            <span className="text-[9px] font-medium text-[#047857]">
              {lang === 'bn' ? 'সর্বোচ্চ জনপ্রতি ভাড়া' : 'Est. max/person'}
            </span>
          </div>

          {visibleDirBuses.map((item) => renderDirectoryBusCard(item, 'dir'))}

          {directoryMatches.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllDirBuses((s) => !s)}
              className="flex min-h-[28px] w-full items-center justify-center gap-1 bg-[#F8F9FA] text-[10px] font-semibold text-[#0D6B53]"
            >
              <span>
                {showAllDirBuses
                  ? lang === 'bn'
                    ? 'কম বাস দেখুন'
                    : 'Show fewer buses'
                  : lang === 'bn'
                    ? `আরও ${formatNum(directoryMatches.length - 6, lang)}টি বাস দেখুন`
                    : `Show ${directoryMatches.length - 6} more buses`}
              </span>
              {showAllDirBuses ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Scheduled Metro / Fallback Bus Corridors */}
      {dedupedDepartures.length > 0 && (
        <div className="divide-y divide-[#ECEFF1] border-t border-[#ECEFF1]">
          {visibleList.map((item) => {
            const isMetro = item.mode === 'metro';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.connectedJourneyId && onSelectConnected) {
                    onSelectConnected(item.connectedJourneyId);
                  }
                }}
                className="w-full px-3 py-2 text-left transition-colors hover:bg-[#F8F9FA]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                        style={{
                          backgroundColor: isMetro
                            ? '#008060'
                            : item.mode === 'bus_ac'
                              ? '#1D4ED8'
                              : '#0D6B53',
                        }}
                      >
                        {isMetro ? (
                          <TrainFront className="h-2.5 w-2.5" />
                        ) : (
                          <VehicleIcon id={item.mode} className="h-2.5 w-2.5" />
                        )}
                        {item.code}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                          item.status === 'running'
                            ? 'text-[#0D6B53]'
                            : item.status === 'limited'
                              ? 'text-[#B45309]'
                              : 'text-[#6B7280]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            item.status === 'running'
                              ? 'bg-[#0D6B53]'
                              : item.status === 'limited'
                                ? 'bg-[#D97706]'
                                : 'bg-[#9CA3AF]'
                          }`}
                        />
                        {lang === 'bn' ? item.statusLabelBn : item.statusLabelEn}
                      </span>
                    </div>

                    <div className="mt-0.5 truncate text-[11px] font-medium text-[#111827]">
                      {lang === 'bn' ? item.fromStopNameBn : item.fromStopName} →{' '}
                      {lang === 'bn' ? item.toStopNameBn : item.toStopName}
                    </div>

                    {item.nextDepartures.length > 0 && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-[#3C4043] tabular-nums">
                        <Clock className="h-2.5 w-2.5 shrink-0 text-[#5F6368]" />
                        <span className="font-medium">{copy.schedNext}:</span>
                        <span className="font-mono text-[#174EA6]">
                          {item.nextDepartures.join(' · ')}
                        </span>
                      </div>
                    )}

                    <div className="mt-0.5 text-[10px] text-[#70757A]">
                      {lang === 'bn' ? item.operatingWindowBn : item.operatingWindowEn}
                      {item.estimatedArrival !== '—' && (
                        <>
                          {' '}
                          · {copy.schedArrive}: <strong>{item.estimatedArrival}</strong> (
                          {formatNum(item.estimatedDurationMin, lang)} {copy.minUnit})
                        </>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="font-mono text-sm font-bold leading-none text-[#111827] tabular-nums">
                      {formatCurrency(item.fare, currencySymbol, lang)}
                    </div>
                    <div className="mt-0.5 text-[9px] text-[#5F6368]">{copy.perPersonFare}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Walk / Rickshaw to nearby main stop to catch a better direct bus */}
      {accessBridgeMatches.length > 0 && (
        <div className="divide-y divide-[#ECEFF1] border-t border-[#ECEFF1]">
          <div className="flex items-center justify-between bg-[#EFF6FF] px-3 py-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#174EA6]">
              <Footprints className="h-3 w-3" />
              {lang === 'bn'
                ? 'হেঁটে বা রিকশায় গিয়ে সরাসরি বাস'
                : 'Walk / rickshaw to direct bus'}
            </span>
            <span className="text-[9px] font-medium text-[#1D4ED8]">
              {lang === 'bn' ? 'বাস + রিকশা মোট' : 'Total est.'}
            </span>
          </div>
          {accessBridgeMatches.map((item) => renderDirectoryBusCard(item, 'bridge'))}
        </div>
      )}

      {/* 1-Transfer (Breaking / 2-Bus) Google Maps-style suggestions (strict shortest-route guard) */}
      {transferMatches.length > 0 && (
        <div className="divide-y divide-[#ECEFF1] border-t border-[#ECEFF1]">
          <div className="flex items-center justify-between bg-[#FFFBEB] px-3 py-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#B45309]">
              <Bus className="h-3 w-3" />
              {lang === 'bn'
                ? '১ বার বাস বদল করে যাওয়ার রুট'
                : '1-transfer bus routes'}
            </span>
            <span className="text-[9px] font-medium text-[#92400E]">
              {lang === 'bn' ? 'মোট আনুমানিক ভাড়া' : 'Est. total'}
            </span>
          </div>

          {transferMatches.map((xfer) => {
            const isExpanded = expandedBusName === xfer.id;
            return (
              <div key={xfer.id} className="bg-white">
                <button
                  type="button"
                  onClick={() => setExpandedBusName(isExpanded ? null : xfer.id)}
                  className="w-full px-3 py-2 text-left hover:bg-[#F8F9FA]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                          style={{ backgroundColor: xfer.leg1.isAc ? '#1D4ED8' : '#0D6B53' }}
                        >
                          <Bus className="h-2.5 w-2.5" />
                          <span>{lang === 'bn' ? xfer.leg1.bus.bn : xfer.leg1.bus.en}</span>
                        </span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-[#6B7280]" />
                        <span
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                          style={{ backgroundColor: xfer.leg2.isAc ? '#1D4ED8' : '#0D6B53' }}
                        >
                          <Bus className="h-2.5 w-2.5" />
                          <span>{lang === 'bn' ? xfer.leg2.bus.bn : xfer.leg2.bus.en}</span>
                        </span>
                      </div>
                      <div className="mt-1 truncate text-[11px] font-medium text-[#111827]">
                        {xfer.leg1.fromStop} → <strong>{xfer.transferStop}</strong> → {xfer.leg2.toStop}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#5F6368] tabular-nums">
                        {lang === 'bn'
                          ? `${xfer.transferStop}-এ বাস বদল · মোট ${formatNum(xfer.totalStops, lang)} স্টপেজ`
                          : `Transfer at ${xfer.transferStop} · ${xfer.totalStops} stops`}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end">
                      <div className="font-mono text-sm font-bold leading-none text-[#111827] tabular-nums">
                        {formatCurrency(xfer.totalEstimatedFare, currencySymbol, lang)}
                      </div>
                      <div className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] font-semibold text-[#1A73E8]">
                        <span>{isExpanded ? (lang === 'bn' ? 'লুকান' : 'Hide') : (lang === 'bn' ? 'রুট দেখুন' : 'Route')}</span>
                        {isExpanded ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />}
                      </div>
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="space-y-2 border-t border-[#F1F3F4] bg-[#F8FAFC] px-3 py-2">
                    <div>
                      <div className="mb-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-[#0D6B53]">
                        <span>
                          ১) {lang === 'bn' ? xfer.leg1.bus.bn : xfer.leg1.bus.en} ({formatCurrency(xfer.leg1.estimatedFare, currencySymbol, lang)})
                        </span>
                        {xfer.leg1.isTerminalEnd && (
                          <span className="rounded bg-[#FEE2E2] px-1 py-0.5 text-[9px] font-semibold text-[#991B1B]">
                            {lang === 'bn' ? 'শেষ স্টপেজ' : 'Terminus'}
                          </span>
                        )}
                      </div>
                      <BusRouteTimeline
                        stops={xfer.leg1.stopsBetween}
                        color={xfer.leg1.isAc ? '#1D4ED8' : '#0D6B53'}
                        lang={lang}
                        boardingLabel={lang === 'bn' ? 'উঠুন' : 'Board'}
                        alightingLabel={
                          xfer.leg1.isTerminalEnd
                            ? lang === 'bn'
                              ? 'শেষ স্টপেজ (নামুন ও বদলান)'
                              : 'Terminus (transfer)'
                            : lang === 'bn'
                              ? 'নামুন ও বদলান'
                              : 'Transfer'
                        }
                        compact
                      />
                    </div>
                    <div className="border-t border-[#E5E7EB] pt-2">
                      <div className="mb-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-[#1D4ED8]">
                        <span>
                          ২) {lang === 'bn' ? xfer.leg2.bus.bn : xfer.leg2.bus.en} ({formatCurrency(xfer.leg2.estimatedFare, currencySymbol, lang)})
                        </span>
                        {xfer.leg2.isTerminalEnd && (
                          <span className="rounded bg-[#FEE2E2] px-1 py-0.5 text-[9px] font-semibold text-[#991B1B]">
                            {lang === 'bn' ? 'শেষ স্টপেজ' : 'Terminus'}
                          </span>
                        )}
                      </div>
                      <BusRouteTimeline
                        stops={xfer.leg2.stopsBetween}
                        color={xfer.leg2.isAc ? '#1D4ED8' : '#0D6B53'}
                        lang={lang}
                        boardingLabel={lang === 'bn' ? 'এখান থেকে উঠুন' : 'Board'}
                        alightingLabel={
                          xfer.leg2.isTerminalEnd
                            ? lang === 'bn'
                              ? 'শেষ স্টপেজ (গন্তব্যে নামুন)'
                              : 'Terminus (get off)'
                            : lang === 'bn'
                              ? 'গন্তব্যে নামুন'
                              : 'Get off'
                        }
                        compact
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {dedupedDepartures.length === 0 &&
        directoryMatches.length === 0 &&
        accessBridgeMatches.length === 0 &&
        transferMatches.length === 0 && (
          <div className="border-t border-[#ECEFF1] px-3 py-2.5 text-[11px] text-[#5F6368]">
            {copy.schedNoMatches}
          </div>
        )}

      {dedupedDepartures.length > 3 && (
        <button
          type="button"
          onClick={() => setShowAll((s) => !s)}
          className="flex min-h-[30px] w-full items-center justify-center gap-1 border-t border-[#ECEFF1] bg-[#F8F9FA] text-[11px] font-medium text-[#1A73E8]"
        >
          <span>
            {showAll
              ? lang === 'bn'
                ? 'কম দেখুন'
                : 'Show less'
              : lang === 'bn'
                ? `আরও ${formatNum(dedupedDepartures.length - 3, lang)}টি রুট দেখুন`
                : `Show ${dedupedDepartures.length - 3} more`}
          </span>
          {showAll ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      )}

      {/* 100% Free external deep-link to Google Maps Transit (no API key or billing needed!) */}
      <a
        href={gmapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-[36px] items-center justify-center gap-2 border-t border-[#ECEFF1] bg-[#F8FAFC] px-3 text-[11px] font-semibold text-[#1A73E8] transition-colors hover:bg-[#EFF6FF]"
      >
        <GoogleMapsIcon className="h-4 w-4 shrink-0" />
        <span>
          {lang === 'bn'
            ? 'Google Maps-এ লাইভ বাস ও সময় দেখুন'
            : 'Open live transit in Google Maps'}
        </span>
      </a>
    </div>
  );
}
