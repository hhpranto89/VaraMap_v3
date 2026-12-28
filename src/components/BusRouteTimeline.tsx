import { Footprints } from 'lucide-react';
import type { AccessLeg } from '../lib/dhakaBusDirectory';
import { formatCurrency, formatNum } from '../lib/i18n';
import type { Language } from '../types/fares';
import { VehicleIcon } from './VehicleIcon';

interface BusRouteTimelineProps {
  stops: string[];
  color?: string;
  lang: Language;
  boardingLabel?: string;
  alightingLabel?: string;
  compact?: boolean;
  originAccess?: AccessLeg;
  destAccess?: AccessLeg;
  originLabel?: string;
  destLabel?: string;
  currencySymbol?: string;
}

/**
 * Google Maps-inspired vertical transit timeline for bus stop sequences,
 * including dotted walk/rickshaw connectors seamlessly attached before boarding
 * and after alighting.
 */
export function BusRouteTimeline({
  stops,
  color = '#0D6B53',
  lang,
  boardingLabel,
  alightingLabel,
  compact = false,
  originAccess,
  destAccess,
  originLabel,
  destLabel,
  currencySymbol = '৳',
}: BusRouteTimelineProps) {
  if (stops.length === 0) return null;

  const startText = boardingLabel ?? (lang === 'bn' ? 'শুরু / উঠুন' : 'Start / Board');
  const endText = alightingLabel ?? (lang === 'bn' ? 'শেষ / নামুন' : 'End / Get off');

  const formatLegMeta = (leg: AccessLeg) => {
    const dist =
      leg.distKm < 1
        ? `${formatNum(Math.round(leg.distKm * 1000), lang)} ${lang === 'bn' ? 'মি.' : 'm'}`
        : `${formatNum(leg.distKm, lang, 1)} ${lang === 'bn' ? 'কিমি' : 'km'}`;
    if (leg.mode === 'walk') {
      return lang === 'bn'
        ? `হাঁটা ${formatNum(leg.durationMin, lang)} মি. · ${dist} · ফ্রি`
        : `Walk ${leg.durationMin}m · ${dist} · Free`;
    }
    return lang === 'bn'
      ? `রিকশা ${formatNum(leg.durationMin, lang)} মি. · ${dist} · ~${formatCurrency(leg.fare, currencySymbol, lang)}`
      : `Rickshaw ${leg.durationMin}m · ${dist} · ~${formatCurrency(leg.fare, currencySymbol, lang)}`;
  };

  return (
    <div className={compact ? 'space-y-0.5 py-1' : 'space-y-0.5 py-1.5'}>
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-medium text-[#5F6368]">
        <span>
          {lang === 'bn'
            ? `মোট ${formatNum(stops.length, lang)}টি স্টপেজ`
            : `${stops.length} stops`}
        </span>
        {stops.length >= 2 && (
          <span className="truncate pl-2 text-[#374151]">
            {stops[0]} → {stops[stops.length - 1]}
          </span>
        )}
      </div>

      <ol className="relative space-y-0">
        {/* Seamless pre-boarding dotted walk / rickshaw segment */}
        {originAccess && (
          <>
            <li className="relative flex items-start gap-2.5 pl-0.5">
              <div className="relative flex w-4 shrink-0 flex-col items-center self-stretch">
                <span className="h-1.5 shrink-0" aria-hidden="true" />
                <span
                  className="relative z-10 h-3 w-3 shrink-0 rounded-full border-[2px] border-white shadow-sm"
                  style={{
                    backgroundColor: originAccess.mode === 'walk' ? '#4B5563' : '#D97706',
                  }}
                  aria-hidden="true"
                />
                <span
                  className="min-h-[16px] flex-1 border-l-[3px] border-dotted"
                  style={{
                    borderColor: originAccess.mode === 'walk' ? '#6B7280' : '#D97706',
                  }}
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0 flex-1 pb-2 pt-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[11px] font-semibold text-[#111827]">
                    {originLabel || (lang === 'bn' ? 'আপনার অবস্থান / শুরু' : 'Your start')}
                  </span>
                  <span
                    className="shrink-0 text-[9px] font-semibold"
                    style={{ color: originAccess.mode === 'walk' ? '#4B5563' : '#B45309' }}
                  >
                    {lang === 'bn' ? 'শুরু' : 'Start'}
                  </span>
                </div>
                <div
                  className="mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-medium"
                  style={{
                    backgroundColor: originAccess.mode === 'walk' ? '#F3F4F6' : '#FFFBEB',
                    color: originAccess.mode === 'walk' ? '#374151' : '#92400E',
                  }}
                >
                  {originAccess.mode === 'walk' ? (
                    <Footprints className="h-2.5 w-2.5 shrink-0" />
                  ) : (
                    <VehicleIcon id="rickshaw" className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{formatLegMeta(originAccess)}</span>
                </div>
              </div>
            </li>
          </>
        )}

        {/* Solid bus route stop sequence */}
        {stops.map((stop, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === stops.length - 1;
          const isEndpoint = isFirst || isLast;
          const hasDottedAbove = isFirst && Boolean(originAccess);
          const hasDottedBelow = isLast && Boolean(destAccess);

          return (
            <li
              key={`${stop}-${idx}`}
              className="relative flex items-start gap-2.5 pl-0.5"
            >
              {/* Vertical transit rail column */}
              <div className="relative flex w-4 shrink-0 flex-col items-center self-stretch">
                {!isFirst && (
                  <span
                    className="h-2.5 w-[2.5px] shrink-0"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                )}
                {hasDottedAbove && (
                  <span
                    className="h-2.5 shrink-0 border-l-[3px] border-dotted"
                    style={{
                      borderColor: originAccess?.mode === 'walk' ? '#6B7280' : '#D97706',
                    }}
                    aria-hidden="true"
                  />
                )}
                {isFirst && !hasDottedAbove && (
                  <span className="h-2 w-[2.5px] shrink-0" aria-hidden="true" />
                )}

                <span
                  className={`relative z-10 shrink-0 rounded-full ${
                    isEndpoint
                      ? 'h-3.5 w-3.5 border-[2.5px] border-white shadow-sm'
                      : 'h-2 w-2 border-[1.5px] bg-white'
                  }`}
                  style={
                    isEndpoint
                      ? { backgroundColor: isLast ? '#EA4335' : color }
                      : { borderColor: color }
                  }
                  aria-hidden="true"
                />

                {!isLast && (
                  <span
                    className="min-h-[14px] w-[2.5px] flex-1"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                )}
                {hasDottedBelow && (
                  <span
                    className="min-h-[16px] flex-1 border-l-[3px] border-dotted"
                    style={{
                      borderColor: destAccess?.mode === 'walk' ? '#6B7280' : '#D97706',
                    }}
                    aria-hidden="true"
                  />
                )}
              </div>

              {/* Stop label */}
              <div
                className={`min-w-0 flex-1 ${
                  isLast && !hasDottedBelow ? 'pb-0.5' : 'pb-1.5'
                } ${hasDottedAbove ? 'pt-1' : 'pt-0.5'}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={`truncate ${
                      isEndpoint
                        ? compact
                          ? 'text-[11.5px] font-bold text-[#111827]'
                          : 'text-[12.5px] font-bold text-[#111827]'
                        : compact
                          ? 'text-[11px] font-medium text-[#374151]'
                          : 'text-[12px] font-medium text-[#374151]'
                    }`}
                  >
                    {stop}
                  </span>
                  {isFirst && (
                    <span
                      className="shrink-0 text-[9px] font-semibold"
                      style={{ color }}
                    >
                      {startText}
                    </span>
                  )}
                  {isLast && (
                    <span className="shrink-0 text-[9px] font-semibold text-[#DC2626]">
                      {endText}
                    </span>
                  )}
                </div>

                {/* Inline dotted-leg chip right after alighting stop */}
                {hasDottedBelow && destAccess && (
                  <div
                    className="mt-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-medium"
                    style={{
                      backgroundColor: destAccess.mode === 'walk' ? '#F3F4F6' : '#FFFBEB',
                      color: destAccess.mode === 'walk' ? '#374151' : '#92400E',
                    }}
                  >
                    {destAccess.mode === 'walk' ? (
                      <Footprints className="h-2.5 w-2.5 shrink-0" />
                    ) : (
                      <VehicleIcon id="rickshaw" className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{formatLegMeta(destAccess)}</span>
                  </div>
                )}
              </div>
            </li>
          );
        })}

        {/* Final destination node attached to dotted walk / rickshaw egress */}
        {destAccess && (
          <li className="relative flex items-start gap-2.5 pl-0.5">
            <div className="relative flex w-4 shrink-0 flex-col items-center self-stretch">
              <span
                className="h-2 shrink-0 border-l-[3px] border-dotted"
                style={{
                  borderColor: destAccess.mode === 'walk' ? '#6B7280' : '#D97706',
                }}
                aria-hidden="true"
              />
              <span
                className="relative z-10 h-3 w-3 shrink-0 rounded-full border-[2px] border-white bg-[#EA4335] shadow-sm"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[11px] font-semibold text-[#111827]">
                  {destLabel || (lang === 'bn' ? 'আপনার গন্তব্য' : 'Your destination')}
                </span>
                <span className="shrink-0 text-[9px] font-semibold text-[#DC2626]">
                  {lang === 'bn' ? 'গন্তব্য' : 'Finish'}
                </span>
              </div>
            </div>
          </li>
        )}
      </ol>
    </div>
  );
}
