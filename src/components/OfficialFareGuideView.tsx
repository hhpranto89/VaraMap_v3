import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bus,
  Check,
  Copy,
  Download,
  FileText,
  RefreshCw,
  TrainFront,
} from 'lucide-react';
import { formatCurrency, formatDhakaDate, formatDhakaDateTime, formatNum, UI_COPY } from '../lib/i18n';
import type { CachedTariffRecord, Language, VehicleCategory, VehicleRule } from '../types/fares';
import { VehicleIcon } from './VehicleIcon';

interface OfficialFareGuideViewProps {
  tariffRecord: CachedTariffRecord;
  isOfflineFallback: boolean;
  isSyncing: boolean;
  lang: Language;
  onForceRefresh: () => Promise<void>;
  onOpenRoutes: () => void;
  onBack: () => void;
}

type GuideFilter = 'all' | VehicleCategory | 'metro';

function buildReadableFormula(rule: VehicleRule, sym: string, lang: Language): string {
  if (rule.pricingModel === 'per_km' || rule.pricingModel === 'bus_chart_or_per_km') {
    const rate = `${sym}${formatNum(rule.perKm, lang, 2)}/${lang === 'bn' ? 'কিমি' : 'km'}`;
    const min = `${sym}${formatNum(rule.minFare, lang)}`;
    if (lang === 'bn') {
      return `দূরত্ব × ${rate} (সর্বনিম্ন ${min}${rule.pricingModel === 'bus_chart_or_per_km' ? '; রুট মিললে স্টপ-টু-স্টপ চার্ট' : ''})`;
    }
    return `Distance × ${rate} (min ${min}${rule.pricingModel === 'bus_chart_or_per_km' ? '; chart override on matched routes' : ''})`;
  }

  const base = `${sym}${formatNum(rule.baseFare, lang)}`;
  const baseKm = `${formatNum(rule.baseDistanceKm, lang, rule.baseDistanceKm % 1 === 0 ? 0 : 1)}`;
  const extra = `${sym}${formatNum(rule.perKm, lang, rule.perKm % 1 === 0 ? 0 : 2)}`;
  const timePart =
    rule.perMin > 0
      ? lang === 'bn'
        ? ` + প্রতি মিনিট ${sym}${formatNum(rule.perMin, lang)}`
        : ` + ${sym}${formatNum(rule.perMin, lang)}/min`
      : '';
  const minPart =
    rule.minFare > 0 && rule.minFare !== rule.baseFare
      ? lang === 'bn'
        ? ` (সর্বনিম্ন ${sym}${formatNum(rule.minFare, lang)})`
        : ` (min ${sym}${formatNum(rule.minFare, lang)})`
      : '';

  if (lang === 'bn') {
    return `প্রথম ${baseKm} কিমি ${base} + অতিরিক্ত প্রতি কিমি ${extra}${timePart}${minPart}`;
  }
  return `First ${baseKm} km ${base} + extra ${extra}/km${timePart}${minPart}`;
}

export function OfficialFareGuideView({
  tariffRecord,
  isOfflineFallback,
  isSyncing,
  lang,
  onForceRefresh,
  onOpenRoutes,
  onBack,
}: OfficialFareGuideViewProps) {
  const copy = UI_COPY[lang];
  const { data } = tariffRecord;
  const sym = data.currencySymbol || '৳';
  const [filter, setFilter] = useState<GuideFilter>('all');
  const [copied, setCopied] = useState(false);

  const tabs: Array<{ id: GuideFilter; label: string }> = [
    { id: 'all', label: copy.tabAll },
    { id: 'bus', label: copy.catBus },
    ...(data.metroRail && data.metroRail.length > 0
      ? [{ id: 'metro' as GuideFilter, label: lang === 'bn' ? 'মেট্রো রেল' : 'Metro Rail' }]
      : []),
    { id: 'two_wheeler', label: copy.catTwoWheeler },
    { id: 'car', label: copy.catCar },
    { id: 'local', label: copy.catLocal },
  ];

  const categories: Array<{ id: VehicleCategory; titleEn: string; titleBn: string }> = [
    { id: 'bus', titleEn: 'Bus & Minibus (Per Person)', titleBn: 'বাস ও মিনিবাস (জনপ্রতি ভাড়া)' },
    {
      id: 'two_wheeler',
      titleEn: 'CNG & Motorcycle (Full Vehicle)',
      titleBn: 'সিএনজি ও বাইক (ফুল গাড়ি রিজার্ভ)',
    },
    { id: 'car', titleEn: 'Taxi / Car (Full Vehicle)', titleBn: 'ট্যাক্সি / কার (ফুল গাড়ি রিজার্ভ)' },
    {
      id: 'local',
      titleEn: 'Rickshaw & E-Rickshaw (Full Vehicle)',
      titleBn: 'রিকশা ও ই-রিকশা (ফুল গাড়ি রিজার্ভ)',
    },
  ];

  const visibleCategories =
    filter === 'all'
      ? categories
      : filter === 'metro'
        ? []
        : categories.filter((c) => c.id === filter);

  const showMetro =
    Boolean(data.metroRail && data.metroRail.length > 0) && (filter === 'all' || filter === 'metro');

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fares.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const sourceLabel =
    tariffRecord.sourceType === 'remote'
      ? copy.sourceRemote
      : tariffRecord.sourceType === 'local-override'
        ? copy.sourceOverride
        : copy.sourceSeed;

  return (
    <main className="mx-auto max-w-4xl space-y-4 px-3 pb-12 pt-4 sm:px-6">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1 rounded-full border border-[#DADCE0] bg-white px-2.5 py-1 text-xs font-medium text-[#3C4043] hover:bg-[#F1F3F4]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{copy.backToCalc}</span>
          </button>
          <h1 className="text-lg font-bold tracking-tight text-[#111827] sm:text-xl">
            {copy.fareGuideHeading}
          </h1>
          <p className="mt-0.5 text-xs leading-relaxed text-[#5F6368] sm:text-sm">
            {copy.fareGuideSub}
          </p>
        </div>

        <button
          type="button"
          disabled={isSyncing}
          onClick={() => void onForceRefresh()}
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#0D6B53] px-3.5 text-xs font-semibold text-white hover:bg-[#0A5743] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? copy.refreshing : copy.forceRefresh}</span>
        </button>
      </div>

      {/* Active tariff metadata card */}
      <div className="rounded-2xl border border-[#DADCE0] bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
            <FileText className="h-4 w-4 text-[#0D6B53]" />
            <span>{lang === 'bn' ? data.sourceLabelBn : data.sourceLabel}</span>
          </div>
          {isOfflineFallback && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
              <AlertTriangle className="h-3 w-3" />
              {copy.cachedBadge}
            </span>
          )}
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
          <div className="rounded-lg bg-[#F8F9FA] px-2.5 py-1.5">
            <div className="text-[10px] text-[#5F6368]">{copy.tariffMetaVersion}</div>
            <div className="font-mono font-semibold text-[#111827]">{data.version}</div>
          </div>
          <div className="rounded-lg bg-[#F8F9FA] px-2.5 py-1.5">
            <div className="text-[10px] text-[#5F6368]">{copy.tariffMetaEffective}</div>
            <div className="font-semibold text-[#111827]">
              {formatDhakaDate(data.effectiveDate, lang)}
            </div>
          </div>
          <div className="rounded-lg bg-[#F8F9FA] px-2.5 py-1.5">
            <div className="text-[10px] text-[#5F6368]">{copy.tariffMetaSynced}</div>
            <div className="font-semibold text-[#111827]">
              {formatDhakaDateTime(tariffRecord.fetchedAt, lang)}
            </div>
          </div>
          <div className="rounded-lg bg-[#F8F9FA] px-2.5 py-1.5">
            <div className="text-[10px] text-[#5F6368]">{copy.tariffMetaCycle}</div>
            <div className="font-mono font-semibold text-[#111827]">
              {tariffRecord.cycleKey} · {sourceLabel}
            </div>
          </div>
        </div>

        <p className="mt-2.5 rounded-lg bg-[#FFFBEB] px-2.5 py-2 text-[11px] leading-relaxed text-[#92400E]">
          {lang === 'bn' ? data.disclaimerBn : data.disclaimer}
        </p>
      </div>

      {/* Category filter tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 clean-scroll">
        {tabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors ${
                active
                  ? 'border-[#1A73E8] bg-[#E8F0FE] text-[#174EA6]'
                  : 'border-[#DADCE0] bg-white text-[#3C4043] hover:bg-[#F1F3F4]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Categorized Vehicle Rules */}
      {visibleCategories.map((cat) => {
        const rules = data.vehicles.filter((v) => v.category === cat.id);
        if (rules.length === 0) return null;

        return (
          <section key={cat.id} className="space-y-2.5">
            <h2 className="text-sm font-bold text-[#111827]">
              {lang === 'bn' ? cat.titleBn : cat.titleEn}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {rules.map((rule) => {
                const isPerPerson =
                  rule.chargeType === 'per_person' || rule.category === 'bus';
                const formulaText = buildReadableFormula(rule, sym, lang);
                const authority = lang === 'bn' ? rule.sourceAuthorityBn : rule.sourceAuthority;
                const gazette = lang === 'bn' ? rule.gazetteRefBn : rule.gazetteRef;

                return (
                  <article
                    key={rule.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#DADCE0] bg-white p-3.5 shadow-sm"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                            style={{ backgroundColor: rule.color }}
                          >
                            <VehicleIcon id={rule.id} className="h-4.5 w-4.5" />
                          </span>
                          <div>
                            <h3 className="text-sm font-bold text-[#111827]">
                              {lang === 'bn' ? rule.nameBn : rule.name}
                            </h3>
                            <span
                              className={`text-[10px] font-semibold ${
                                isPerPerson ? 'text-[#0D6B53]' : 'text-[#174EA6]'
                              }`}
                            >
                              {isPerPerson ? copy.perPersonFare : copy.fullReserveFare}
                            </span>
                          </div>
                        </div>

                        {rule.verifyGazette && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-medium text-[#92400E]">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            {copy.verifyGazette}
                          </span>
                        )}
                      </div>

                      {/* Formula box */}
                      <div className="mt-2.5 rounded-xl bg-[#F2F8F6] px-2.5 py-2">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-[#0D6B53]">
                          {copy.fareGuideFormulaLabel}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-[#111827]">
                          {formulaText}
                        </div>
                      </div>

                      {/* Structured rate specs */}
                      <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-[11px] tabular-nums">
                        <div className="rounded-lg border border-[#ECEFF1] px-2 py-1">
                          <div className="text-[9px] text-[#5F6368]">{copy.baseFare}</div>
                          <div className="font-mono font-bold text-[#111827]">
                            {formatCurrency(rule.baseFare, sym, lang)}
                          </div>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF1] px-2 py-1">
                          <div className="text-[9px] text-[#5F6368]">{copy.fareGuideIncludedKm}</div>
                          <div className="font-mono font-bold text-[#111827]">
                            {formatNum(rule.baseDistanceKm, lang, rule.baseDistanceKm % 1 === 0 ? 0 : 1)}{' '}
                            {copy.distanceUnit}
                          </div>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF1] px-2 py-1">
                          <div className="text-[9px] text-[#5F6368]">{copy.fareGuideExtraKm}</div>
                          <div className="font-mono font-bold text-[#111827]">
                            {sym}
                            {formatNum(rule.perKm, lang, rule.perKm % 1 === 0 ? 0 : 2)}
                          </div>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF1] px-2 py-1">
                          <div className="text-[9px] text-[#5F6368]">{copy.fareGuideWaitingMin}</div>
                          <div className="font-mono font-bold text-[#111827]">
                            {sym}
                            {formatNum(rule.perMin, lang, rule.perMin % 1 === 0 ? 0 : 1)}
                          </div>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF1] px-2 py-1">
                          <div className="text-[9px] text-[#5F6368]">{copy.minFare}</div>
                          <div className="font-mono font-bold text-[#111827]">
                            {formatCurrency(rule.minFare, sym, lang)}
                          </div>
                        </div>
                        <div className="rounded-lg border border-[#ECEFF1] px-2 py-1">
                          <div className="text-[9px] text-[#5F6368]">{copy.fareGuideRounding}</div>
                          <div className="font-mono font-bold text-[#111827]">
                            {formatCurrency(rule.roundingStep || 1, sym, lang)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Gazette / source note */}
                    <div className="mt-2.5 border-t border-[#F1F3F4] pt-2 text-[11px] leading-snug text-[#5F6368]">
                      {authority && (
                        <div className="font-semibold text-[#3C4043]">
                          {copy.fareGuideGazetteLabel}: {authority}
                        </div>
                      )}
                      <div>{gazette || (lang === 'bn' ? rule.noteBn : rule.note)}</div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}

      {/* Dhaka Metro Rail (MRT Line-6) Chart */}
      {showMetro &&
        data.metroRail?.map((line) => {
          const discount = line.rapidPassDiscountPct ?? 10;
          return (
            <section
              key={line.id}
              className="overflow-hidden rounded-2xl border border-[#A7F3D0] bg-white shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#ECFDF5] px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: line.color || '#008060' }}
                  >
                    <TrainFront className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-[#064E3B]">
                      {lang === 'bn' ? line.nameBn : line.name} ({line.code})
                    </h2>
                    <div className="text-[11px] text-[#047857]">
                      {copy.perPersonFare} · ~{sym}
                      {formatNum(line.perKm, lang)}/{copy.distanceUnit} · {copy.minFare}{' '}
                      {formatCurrency(line.minFare, sym, lang)} · {copy.fareGuideMaxFareCap}{' '}
                      {formatCurrency(line.maxFare, sym, lang)}
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-[#D1FAE5] px-2.5 py-1 text-[11px] font-semibold text-[#065F46]">
                  {copy.metroRapidPass} -{formatNum(discount, lang)}%
                </span>
              </div>

              {(line.noteBn || line.note || line.gazetteRefBn || line.gazetteRef) && (
                <div className="border-b border-[#D1FAE5] px-4 py-2 text-[11px] leading-relaxed text-[#3C4043]">
                  <div>{lang === 'bn' ? line.noteBn || line.note : line.note || line.noteBn}</div>
                  {(line.gazetteRefBn || line.gazetteRef) && (
                    <div className="mt-0.5 text-[10px] font-medium text-[#047857]">
                      {copy.fareGuideGazetteLabel}:{' '}
                      {lang === 'bn' ? line.gazetteRefBn : line.gazetteRef}
                    </div>
                  )}
                </div>
              )}

              <div className="px-4 py-2 text-[11px] font-semibold text-[#5F6368]">
                {copy.fareGuideMetroFromUttara}
              </div>

              <div className="max-h-72 overflow-y-auto px-3 pb-3 clean-scroll">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#F8F9FA] text-[10px] uppercase text-[#5F6368]">
                    <tr>
                      <th className="px-2 py-1.5 font-semibold">{copy.fareGuideStationCol}</th>
                      <th className="px-2 py-1.5 text-right font-semibold">{copy.distanceUnit}</th>
                      <th className="px-2 py-1.5 text-right font-semibold">
                        {copy.fareGuideSingleCol}
                      </th>
                      <th className="px-2 py-1.5 text-right font-semibold">
                        {copy.fareGuideRapidPassCol}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEFF1] tabular-nums">
                    {line.stations.map((st) => {
                      const rapidFare = Math.round(st.fareFromStart * (1 - discount / 100));
                      return (
                        <tr key={st.id} className="hover:bg-[#F8F9FA]">
                          <td className="px-2 py-1.5 font-medium text-[#111827]">
                            {lang === 'bn' ? st.nameBn : st.name}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono text-[#5F6368]">
                            {formatNum(st.kmFromStart, lang, 1)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono font-semibold text-[#111827]">
                            {st.fareFromStart === 0
                              ? '—'
                              : formatCurrency(st.fareFromStart, sym, lang)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono font-semibold text-[#0D6B53]">
                            {st.fareFromStart === 0 ? '—' : formatCurrency(rapidFare, sym, lang)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}

      {/* Bus Routes Chart Preview & Link */}
      {filter === 'all' || filter === 'bus' ? (
        <section className="rounded-2xl border border-[#DADCE0] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#111827]">
                <Bus className="h-4 w-4 text-[#0D6B53]" />
                {copy.fareGuideBusChartHeading} ({formatNum(data.busRoutes.length, lang)})
              </h2>
              <p className="mt-0.5 text-xs text-[#5F6368]">{copy.fareGuideBusChartSub}</p>
            </div>
            <button
              type="button"
              onClick={onOpenRoutes}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#0D6B53] bg-[#F2F8F6] px-3 text-xs font-semibold text-[#0D6B53] hover:bg-[#E1F1EB]"
            >
              <span>{copy.fareGuideViewBusRoutes}</span>
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {data.busRoutes.map((rt) => (
              <span
                key={rt.id}
                className="rounded-lg bg-[#F1F3F4] px-2.5 py-1 text-[11px] font-medium text-[#3C4043]"
              >
                <strong className="text-[#111827]">{rt.code}</strong> ·{' '}
                {lang === 'bn' ? rt.nameBn : rt.name}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {/* GitHub JSON Export & Sync Info */}
      <section className="rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] p-4">
        <h2 className="text-sm font-bold text-[#1E3A8A]">{copy.fareGuideGithubSyncTitle}</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#1E40AF]">{copy.fareGuideGithubSyncDesc}</p>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1A73E8] px-3.5 text-xs font-semibold text-white hover:bg-[#1557B0]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{copy.downloadJson}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyJson()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#93C5FD] bg-white px-3.5 text-xs font-semibold text-[#1E3A8A] hover:bg-[#DBEAFE]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#0D6B53]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? copy.copiedJson : copy.copyJson}</span>
          </button>
        </div>
      </section>
    </main>
  );
}
