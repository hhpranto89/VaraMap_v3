import { useMemo, useState } from 'react';
import { ArrowRight, Bus, ChevronDown, ChevronUp, Download, Map as MapIcon, Search } from 'lucide-react';
import {
  getDirectoryItemMode,
  searchDirectoryBuses,
  useDhakaBusDirectory,
  type DhakaDirectoryBus,
  type DirectoryTransitMode,
} from '../lib/dhakaBusDirectory';
import { BusRouteTimeline } from './BusRouteTimeline';
import { formatCurrency, formatNum, UI_COPY } from '../lib/i18n';
import type { BusRoute, FaresConfig, Language, LocationPoint } from '../types/fares';

interface BusRoutesViewProps {
  fares: FaresConfig;
  lang: Language;
  onLoadRouteOnMap: (origin: LocationPoint, destination: LocationPoint) => void;
  onPreviewBusOnMap?: (bus: DhakaDirectoryBus) => void;
}

export function BusRoutesView({ fares, lang, onLoadRouteOnMap, onPreviewBusOnMap }: BusRoutesViewProps) {
  const copy = UI_COPY[lang];
  const sym = fares.currencySymbol || '৳';
  const [busQuery, setBusQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | DirectoryTransitMode>('all');
  const [expandedBusKey, setExpandedBusKey] = useState<string | null>(null);
  const [showAllDir, setShowAllDir] = useState(false);
  const [expandedChartId, setExpandedChartId] = useState<string | null>(null);
  const [showAllCharts, setShowAllCharts] = useState(false);

  const { buses: activeBuses } = useDhakaBusDirectory();
  const modeFiltered = useMemo(
    () =>
      modeFilter === 'all'
        ? activeBuses
        : activeBuses.filter((b) => getDirectoryItemMode(b) === modeFilter),
    [activeBuses, modeFilter]
  );
  const filteredDirectory = useMemo(
    () => searchDirectoryBuses(busQuery, modeFiltered),
    [busQuery, modeFiltered]
  );
  const visibleDirectory =
    showAllDir || busQuery.trim().length > 0
      ? filteredDirectory
      : filteredDirectory.slice(0, 24);

  const modeCounts = useMemo(() => {
    let bus = 0;
    let laguna = 0;
    let waterTaxi = 0;
    for (const item of activeBuses) {
      const m = getDirectoryItemMode(item);
      if (m === 'laguna') laguna += 1;
      else if (m === 'water_taxi') waterTaxi += 1;
      else bus += 1;
    }
    return { all: activeBuses.length, bus, laguna, water_taxi: waterTaxi };
  }, [activeBuses]);

  const handleDownloadStatic = (filename: 'VMbuses.json' | 'VMdata.json') => {
    const payload =
      filename === 'VMdata.json'
        ? fares
        : {
            total_routes: activeBuses.length,
            buses: activeBuses,
          };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleLoad = (route: BusRoute) => {
    if (route.stops.length < 2) return;
    const first = route.stops[0];
    const last = route.stops[route.stops.length - 1];
    onLoadRouteOnMap(
      {
        lat: first.lat,
        lng: first.lng,
        label: lang === 'bn' ? first.nameBn : first.name,
        source: 'chart',
      },
      {
        lat: last.lat,
        lng: last.lng,
        label: lang === 'bn' ? last.nameBn : last.name,
        source: 'chart',
      }
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#111827]">
          {copy.busRoutesHeading}
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-[#525B6B]">{copy.busRoutesSub}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-[#6B7280] font-mono">
          <span>{fares.version}</span>
          <span aria-hidden="true">·</span>
          <span>
            {copy.tariffMetaEffective}: {fares.effectiveDate}
          </span>
          <span aria-hidden="true">·</span>
          <span>{lang === 'bn' ? fares.sourceLabelBn : fares.sourceLabel}</span>
        </div>
      </div>

      {/* Searchable 156 Dhaka Local Bus Directory */}
      <section className="space-y-3 rounded-2xl border border-[#C6DCD4] bg-[#F2F8F6] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#064E3B]">
              {lang === 'bn'
                ? `ঢাকার নির্ধারিত রুটের তালিকা (${formatNum(activeBuses.length, lang)}টি)`
                : `Dhaka Fixed-Route Directory (${activeBuses.length} routes)`}
            </h2>
            <p className="text-xs text-[#047857]">
              {lang === 'bn'
                ? 'বাস, লেগুনা বা ওয়াটার ট্যাক্সির নাম অথবা স্টপেজ লিখে খুঁজুন।'
                : 'Search buses, Lagunas, and Water Taxi routes by name or stop.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleDownloadStatic('VMbuses.json')}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-[#B7D3C9] bg-white px-2.5 text-[11px] font-semibold text-[#0D6B53] hover:bg-[#ECFDF5]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>VMbuses.json</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadStatic('VMdata.json')}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-[#B7D3C9] bg-white px-2.5 text-[11px] font-semibold text-[#0D6B53] hover:bg-[#ECFDF5]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>VMdata.json</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([
            { id: 'all', bn: 'সব', en: 'All', count: modeCounts.all },
            { id: 'bus', bn: 'বাস', en: 'Bus', count: modeCounts.bus },
            { id: 'laguna', bn: 'লেগুনা', en: 'Laguna', count: modeCounts.laguna },
            { id: 'water_taxi', bn: 'ওয়াটার ট্যাক্সি', en: 'Water Taxi', count: modeCounts.water_taxi },
          ] as const).map((tab) => {
            const active = modeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setModeFilter(tab.id)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-[#0D6B53] bg-[#0D6B53] text-white'
                    : 'border-[#B7D3C9] bg-white text-[#064E3B] hover:bg-[#ECFDF5]'
                }`}
              >
                <span>{lang === 'bn' ? tab.bn : tab.en}</span>
                <span className="opacity-80">({formatNum(tab.count, lang)})</span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F6368]" />
          <input
            type="text"
            value={busQuery}
            onChange={(e) => setBusQuery(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'বাস, লেগুনা বা স্টপেজ খুঁজুন… (যেমন: আছিম, মিরপুর ১০, FDC)'
                : 'Search bus, Laguna, Water Taxi, or stop…'
            }
            className="h-10 w-full rounded-xl border border-[#B7D3C9] bg-white pl-9 pr-3 text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#0D6B53] focus:outline-none focus:ring-2 focus:ring-[#0D6B53]/15"
          />
        </div>

        {filteredDirectory.length === 0 ? (
          <div className="rounded-xl bg-white p-4 text-center text-xs text-[#5F6368]">
            {lang === 'bn' ? 'কোনো বাস মেলেনি।' : 'No matching buses found.'}
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {visibleDirectory.map((bus, idx) => {
              const key = `${bus.en}-${idx}`;
              const isExpanded = expandedBusKey === key;
              return (
                <div
                  key={key}
                  className="overflow-hidden rounded-xl border border-[#DCE6E2] bg-white"
                >
                  <div className="flex items-start justify-between gap-1.5 px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => setExpandedBusKey(isExpanded ? null : key)}
                      className="flex min-w-0 flex-1 items-start justify-between gap-2 text-left hover:opacity-90"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[#111827]">
                            {lang === 'bn' ? bus.bn : bus.en}
                          </span>
                          <span className="text-[11px] text-[#6B7280]">
                            ({lang === 'bn' ? bus.en : bus.bn})
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[#3C4043]">
                          {bus.stops[0]} → {bus.stops[bus.stops.length - 1]}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#5F6368]">
                          {formatNum(bus.stops.length, lang)} {copy.stopsCount}
                          {bus.svc ? ` · ${bus.svc}` : ''}
                        </div>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="mt-1 h-4 w-4 shrink-0 text-[#5F6368]" />
                      ) : (
                        <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-[#5F6368]" />
                      )}
                    </button>
                    {onPreviewBusOnMap && (
                      <button
                        type="button"
                        onClick={() => onPreviewBusOnMap(bus)}
                        title={lang === 'bn' ? 'ম্যাপে দেখুন' : 'View on map'}
                        className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#B7D3C9] bg-[#ECFDF5] px-2 py-1 text-[10.5px] font-semibold text-[#0D6B53] hover:bg-[#D1FAE5]"
                      >
                        <MapIcon className="h-3 w-3" />
                        <span>{lang === 'bn' ? 'ম্যাপ' : 'Map'}</span>
                      </button>
                    )}
                  </div>
                  {isExpanded && (() => {
                    const m = getDirectoryItemMode(bus);
                    const timelineColor =
                      m === 'water_taxi'
                        ? '#0369A1'
                        : m === 'laguna'
                          ? '#CA8A04'
                          : /\bac\b|air[- ]?con/i.test(`${bus.en} ${bus.svc ?? ''}`)
                            ? '#1D4ED8'
                            : '#0D6B53';
                    return (
                      <div className="space-y-2 border-t border-[#ECEFF1] bg-[#F8FAFC] px-3 py-2">
                        {onPreviewBusOnMap && (
                          <button
                            type="button"
                            onClick={() => onPreviewBusOnMap(bus)}
                            className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#0D6B53] px-3 text-[11.5px] font-semibold text-white hover:bg-[#095340]"
                          >
                            <MapIcon className="h-3.5 w-3.5" />
                            <span>
                              {lang === 'bn'
                                ? 'OpenStreetMap-এ পুরো রুট দেখুন'
                                : 'View full route on OpenStreetMap'}
                            </span>
                          </button>
                        )}
                        <BusRouteTimeline
                          stops={lang === 'bn' && bus.stops_bn?.length === bus.stops.length ? bus.stops_bn : bus.stops}
                          color={timelineColor}
                          lang={lang}
                        />
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}

        {!busQuery.trim() && filteredDirectory.length > 24 && (
          <button
            type="button"
            onClick={() => setShowAllDir((s) => !s)}
            className="flex min-h-[36px] w-full items-center justify-center gap-1 rounded-xl border border-[#B7D3C9] bg-white text-xs font-semibold text-[#0D6B53] hover:bg-[#ECFDF5]"
          >
            <span>
              {showAllDir
                ? lang === 'bn'
                  ? 'কম দেখুন'
                  : 'Show fewer'
                : lang === 'bn'
                  ? `সব ${formatNum(filteredDirectory.length, lang)}টি বাস দেখুন`
                  : `Show all ${filteredDirectory.length} buses`}
            </span>
            {showAllDir ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        )}
      </section>

      {/* Official stop-to-stop fare chart corridors from VMdata.json */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#111827]">
            {lang === 'bn'
              ? `স্টপ-টু-স্টপ ভাড়ার চার্ট (${formatNum(fares.busRoutes.length, lang)}টি)`
              : `Stop-to-stop fare charts (${fares.busRoutes.length})`}
          </h2>
        </div>
        {(showAllCharts ? fares.busRoutes : fares.busRoutes.slice(0, 15)).map((route) => {
          const totalKm = route.stops[route.stops.length - 1]?.kmFromStart ?? 0;
          const totalFare = route.stops[route.stops.length - 1]?.fareFromStart ?? 0;
          const isChartOpen = expandedChartId === route.id;
          return (
            <article
              key={route.id}
              className="rounded-2xl border border-[#E2E6EC] bg-white p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setExpandedChartId(isChartOpen ? null : route.id)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EDF5F2] text-[#0D6B53]">
                    <Bus className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-mono text-xs font-semibold text-[#0D6B53]">
                        {route.code}
                      </span>
                      <span className="text-[#9CA3AF]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-[#6B7280]">
                        {formatNum(route.stops.length, lang)} {copy.stopsCount} ·{' '}
                        {formatNum(totalKm, lang, 1)} {copy.distanceUnit} ·{' '}
                        {formatCurrency(totalFare, sym, lang)} max
                      </span>
                    </div>
                    <h2 className="mt-0.5 truncate text-base font-semibold text-[#111827]">
                      {lang === 'bn' ? route.nameBn : route.name}
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-[#6B7280]">{route.operators}</p>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoad(route)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-[#0D6B53] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#095340]"
                  >
                    <span>{copy.useRouteEndpoints}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedChartId(isChartOpen ? null : route.id)}
                    aria-label={isChartOpen ? 'Collapse chart' : 'Expand chart'}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE6E2] text-[#4B5563] hover:bg-[#F3F4F6]"
                  >
                    {isChartOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {isChartOpen && (
                <div className="mt-4 overflow-x-auto clean-scroll border-t border-[#F1F3F5] pt-3">
                  <table className="w-full min-w-[440px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                        <th className="py-2 pr-3 font-medium">#</th>
                        <th className="py-2 pr-3 font-medium">Stop</th>
                        <th className="py-2 pr-3 font-medium text-right">Distance</th>
                        <th className="py-2 font-medium text-right">Fare from start</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F3F5]">
                      {route.stops.map((stop, idx) => (
                        <tr key={stop.id} className="text-[#1F2937]">
                          <td className="py-2 pr-3 font-mono text-[#6B7280] tabular-nums">
                            {formatNum(idx + 1, lang)}
                          </td>
                          <td className="py-2 pr-3 font-medium">
                            {lang === 'bn' ? stop.nameBn : stop.name}
                            <span className="ml-2 font-normal text-[#6B7280]">
                              {lang === 'bn' ? stop.name : stop.nameBn}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#4B5563]">
                            {formatNum(stop.kmFromStart, lang, 1)} {copy.distanceUnit}
                          </td>
                          <td className="py-2 text-right font-mono font-medium tabular-nums text-[#111827]">
                            {formatCurrency(stop.fareFromStart, sym, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          );
        })}
        {fares.busRoutes.length > 15 && (
          <button
            type="button"
            onClick={() => setShowAllCharts((s) => !s)}
            className="flex min-h-[38px] w-full items-center justify-center gap-1 rounded-xl border border-[#DCE6E2] bg-white text-xs font-semibold text-[#0D6B53] hover:bg-[#F2F8F6]"
          >
            <span>
              {showAllCharts
                ? lang === 'bn'
                  ? 'কম চার্ট দেখুন'
                  : 'Show fewer charts'
                : lang === 'bn'
                  ? `সব ${formatNum(fares.busRoutes.length, lang)}টি চার্ট দেখুন`
                  : `Show all ${fares.busRoutes.length} charts`}
            </span>
            {showAllCharts ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}
