import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, Loader2, MapPin, Search, X } from 'lucide-react';
import {
  useAutocompleteSuggestions,
  type PlaceSuggestion,
} from '../hooks/useAutocompleteSuggestions';
import { isInsideDhakaBounds } from '../lib/fareEngine';
import { UI_COPY } from '../lib/i18n';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
  type RecentSearchItem,
} from '../lib/recentSearches';
import type { FaresConfig, Language, LocationPoint } from '../types/fares';

interface PlaceInputProps {
  id: string;
  label?: string;
  placeholder: string;
  markerBadge?: string;
  markerColor?: string;
  value: LocationPoint | null;
  lang: Language;
  fares?: FaresConfig | null;
  compact?: boolean;
  bare?: boolean;
  autoFocus?: boolean;
  onSelect: (point: LocationPoint | null) => void;
  onOutOfBounds?: () => void;
  onReportMissing?: (query: string) => void;
}

export function PlaceInput({
  id,
  label,
  placeholder,
  markerBadge,
  markerColor,
  value,
  lang,
  fares = null,
  compact = false,
  bare = false,
  autoFocus = false,
  onSelect,
  onOutOfBounds,
  onReportMissing,
}: PlaceInputProps) {
  const copy = UI_COPY[lang];

  const [inputValue, setInputValue] = useState(value?.label ?? '');
  const [isOpen, setIsOpen] = useState(false);
  const [recentItems, setRecentItems] = useState<RecentSearchItem[]>(() =>
    getRecentSearches()
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setInputValue(value?.label ?? '');
  }, [value?.label, value?.lat, value?.lng]);

  useEffect(() => {
    if (isOpen) {
      setRecentItems(getRecentSearches());
    }
  }, [isOpen]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  const queryEnabled = isOpen && inputValue.trim() !== (value?.label ?? '').trim();
  const {
    suggestions,
    isLoading,
    isLoadingMore,
    hasSearchedDeep,
    hasCompletedSearch,
    error,
    searchMore,
    retry,
    resetSession,
  } = useAutocompleteSuggestions(inputValue, lang, queryEnabled, fares);

  const handleSelectSuggestion = useCallback(
    (suggestion: PlaceSuggestion) => {
      if (!isInsideDhakaBounds(suggestion.lat, suggestion.lng)) {
        onOutOfBounds?.();
        setIsOpen(false);
        resetSession();
        return;
      }

      const point: LocationPoint = {
        lat: suggestion.lat,
        lng: suggestion.lng,
        label: suggestion.mainText,
        address: suggestion.secondaryText,
        source: suggestion.source === 'local-stop' ? 'chart' : 'place',
      };

      setRecentItems(addRecentSearch(point));
      setInputValue(suggestion.mainText);
      setIsOpen(false);
      onSelect(point);
      resetSession();
    },
    [onSelect, onOutOfBounds, resetSession]
  );

  const handleSelectRecent = useCallback(
    (item: RecentSearchItem) => {
      if (!isInsideDhakaBounds(item.lat, item.lng)) {
        onOutOfBounds?.();
        setIsOpen(false);
        return;
      }
      const point: LocationPoint = {
        lat: item.lat,
        lng: item.lng,
        label: item.label,
        address: item.address,
        source: item.source,
      };
      setRecentItems(addRecentSearch(point));
      setInputValue(item.label);
      setIsOpen(false);
      onSelect(point);
      resetSession();
    },
    [onSelect, onOutOfBounds, resetSession]
  );

  const trimmedInput = inputValue.trim();
  const trimmedValue = (value?.label ?? '').trim();
  const showRecentMode =
    isOpen && (trimmedInput.length < 2 || (trimmedValue.length > 0 && trimmedInput === trimmedValue));
  const visibleRecents = showRecentMode
    ? recentItems.filter((item) => {
        if (
          value &&
          item.label.toLowerCase() === trimmedValue.toLowerCase() &&
          Math.abs(item.lat - value.lat) < 0.0008 &&
          Math.abs(item.lng - value.lng) < 0.0008
        ) {
          return false;
        }
        if (trimmedInput.length === 1 && trimmedInput !== trimmedValue) {
          const q = trimmedInput.toLowerCase();
          return (
            item.label.toLowerCase().includes(q) ||
            (item.address?.toLowerCase().includes(q) ?? false)
          );
        }
        return true;
      })
    : [];

  const handleClear = () => {
    setInputValue('');
    setIsOpen(false);
    resetSession();
    onSelect(null);
  };

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      {!compact && !bare && label && (
        <label
          htmlFor={id}
          className="mb-1 flex items-center gap-2 text-xs font-medium text-[#4B5563]"
        >
          {markerBadge && markerColor && (
            <span
              className="inline-flex h-4 w-4 items-center justify-center rounded-sm text-[10px] font-bold text-white"
              style={{ backgroundColor: markerColor }}
            >
              {markerBadge}
            </span>
          )}
          <span>{label}</span>
        </label>
      )}

      <div className="relative flex items-center">
        {markerBadge && markerColor && compact && !bare ? (
          <span
            className="pointer-events-none absolute left-2.5 h-2.5 w-2.5 rounded-full ring-2 ring-white"
            style={{ backgroundColor: markerColor }}
            aria-hidden="true"
          />
        ) : !bare ? (
          <Search
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#6B7280]"
            aria-hidden="true"
          />
        ) : null}

        <input
          id={id}
          type="text"
          value={inputValue}
          autoFocus={autoFocus}
          onChange={(e) => {
            setInputValue(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && inputValue.trim().length >= 2) {
              e.preventDefault();
              setIsOpen(true);
              searchMore();
            }
          }}
          onFocus={() => {
            setRecentItems(getRecentSearches());
            setIsOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          aria-label={label ?? placeholder}
          className={
            bare
              ? 'h-10 w-full bg-transparent pl-1 pr-7 text-[14px] text-[#111827] placeholder:text-[#5F6368] focus:outline-none'
              : compact
                ? 'h-9 w-full rounded-lg border border-[#DADCE0] bg-[#F8F9FA] pl-7 pr-8 text-[13px] text-[#111827] placeholder:text-[#5F6368] focus:border-[#1A73E8] focus:bg-white focus:outline-none'
                : 'min-h-[42px] w-full rounded-xl border border-[#D7DCE3] bg-white pl-8 pr-9 text-sm text-[#111827] placeholder:text-[#8A94A6] focus:border-[#0D6B53] focus:outline-none focus:ring-2 focus:ring-[#0D6B53]/15'
          }
        />

        {(isLoading || isLoadingMore) && (
          <Loader2
            className="absolute right-2 h-3.5 w-3.5 animate-spin text-[#1A73E8]"
            aria-label="Loading"
          />
        )}
        {!isLoading && !isLoadingMore && inputValue && (
          <button
            type="button"
            onClick={handleClear}
            aria-label={copy.clearTrip}
            className="absolute right-0.5 flex h-8 w-8 items-center justify-center rounded-full text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#111827]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {showRecentMode && visibleRecents.length > 0 && (
        <div
          className={`absolute z-50 mt-2 max-h-[58vh] overflow-y-auto rounded-xl border border-[#DADCE0] bg-white shadow-xl clean-scroll ${
            bare ? '-left-10 -right-12' : 'left-0 right-0'
          }`}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#F1F3F4] bg-[#F8F9FA] px-3 py-1.5 text-[10px] font-semibold text-[#5F6368]">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-[#5F6368]" aria-hidden="true" />
              {lang === 'bn' ? 'সাম্প্রতিক সার্চ' : 'Recent searches'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                clearRecentSearches();
                setRecentItems([]);
              }}
              className="text-[10px] font-semibold text-[#DC2626] hover:underline"
            >
              {lang === 'bn' ? 'সব মুছুন' : 'Clear all'}
            </button>
          </div>
          <ul role="listbox" className="divide-y divide-[#F1F3F4]">
            {visibleRecents.map((item) => (
              <li
                key={item.key}
                role="option"
                className="flex items-center transition-colors hover:bg-[#F1F3F4]"
              >
                <button
                  type="button"
                  onClick={() => handleSelectRecent(item)}
                  className="flex min-h-[44px] min-w-0 flex-1 items-start gap-2.5 px-3 py-2 text-left"
                >
                  <Clock
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#5F6368]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-[#111827]">
                      {item.label}
                    </div>
                    {item.address && (
                      <div className="truncate text-[11px] text-[#5F6368]">
                        {item.address}
                      </div>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRecentItems(removeRecentSearch(item.key));
                  }}
                  aria-label={lang === 'bn' ? 'মুছে ফেলুন' : 'Remove'}
                  className="mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#9AA0A6] hover:bg-[#E2E8F0] hover:text-[#334155]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isOpen &&
        queryEnabled &&
        inputValue.trim().length >= 2 &&
        (error || suggestions.length > 0 || isLoading || isLoadingMore || hasCompletedSearch) && (
          <div
            className={`absolute z-50 mt-2 max-h-[58vh] overflow-y-auto rounded-xl border border-[#DADCE0] bg-white shadow-xl clean-scroll ${
              bare ? '-left-10 -right-12' : 'left-0 right-0'
            }`}
          >
            {error && (
              <div
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-[#92400E]"
                role="alert"
              >
                <span className="truncate">{copy.routeErrorHelp}</span>
                <button
                  type="button"
                  onClick={retry}
                  className="shrink-0 whitespace-nowrap rounded-md bg-[#FEF3C7] px-2 py-1 text-[11px] font-medium text-[#92400E]"
                >
                  {copy.retryBtn}
                </button>
              </div>
            )}

            {suggestions.length > 0 && (
              <>
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#F1F3F4] bg-[#F8F9FA] px-3 py-1 text-[10px] font-medium text-[#5F6368]">
                  <span>
                    {lang === 'bn'
                      ? `${suggestions.length}টি জায়গা পাওয়া গেছে`
                      : `${suggestions.length} places found`}
                  </span>
                  {(isLoading || isLoadingMore) && (
                    <span className="text-[#1A73E8]">
                      {lang === 'bn' ? 'আরও লোড হচ্ছে...' : 'Loading more...'}
                    </span>
                  )}
                </div>
                <ul role="listbox" className="divide-y divide-[#F1F3F4]">
                {suggestions.map((suggestion) => (
                  <li key={suggestion.id} role="option">
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(suggestion)}
                      className="flex min-h-[44px] w-full items-start gap-2.5 px-3 py-2 text-left transition-colors hover:bg-[#F1F3F4]"
                    >
                      <MapPin
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          suggestion.source === 'local-stop'
                            ? 'text-[#0D6B53]'
                            : 'text-[#5F6368]'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[13px] font-medium text-[#111827]">
                            {suggestion.mainText}
                          </span>
                          {suggestion.categoryLabel && (
                            <span className="shrink-0 text-[10px] font-medium text-[#0D6B53]">
                              {suggestion.categoryLabel}
                            </span>
                          )}
                        </div>
                        {suggestion.secondaryText && (
                          <div className="truncate text-[11px] text-[#5F6368]">
                            {suggestion.secondaryText}
                          </div>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
                </ul>
              </>
            )}

            {suggestions.length === 0 && (isLoading || isLoadingMore) && !error && (
              <div className="flex items-center justify-center gap-2 px-3 py-3.5 text-[12px] text-[#5F6368]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1A73E8]" />
                <span>{lang === 'bn' ? 'জায়গা খোঁজা হচ্ছে...' : 'Searching places...'}</span>
              </div>
            )}

            {suggestions.length === 0 && hasCompletedSearch && !error && !isLoading && !isLoadingMore && (
              <div className="space-y-2 px-3 py-3 text-center text-[11px] text-[#5F6368]">
                <p>
                  {lang === 'bn'
                    ? 'এই নামে কিছু পাওয়া যায়নি। ইংরেজি বা অন্য বানানে লিখুন, অথবা ম্যাপে পিন দিন।'
                    : 'No places found. Try English spelling or tap the map to drop a pin.'}
                </p>
                {onReportMissing && (
                  <button
                    type="button"
                    onClick={() => {
                      const q = inputValue.trim();
                      setIsOpen(false);
                      onReportMissing(q);
                    }}
                    className="inline-flex items-center justify-center rounded-lg border border-[#0D6B53]/30 bg-[#ECFDF5] px-3 py-1.5 text-[11px] font-semibold text-[#0D6B53] hover:bg-[#D1FAE5]"
                  >
                    {lang === 'bn'
                      ? 'ওপেনম্যাপে এই জায়গাটি যোগ / রিপোর্ট করুন'
                      : 'Add / report this place on OpenStreetMap'}
                  </button>
                )}
              </div>
            )}

            {!hasSearchedDeep && !error && (
              <div className="border-t border-[#F1F3F4] bg-[#F8F9FA] px-2 py-1.5">
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={searchMore}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold text-[#1A73E8] hover:bg-[#E8F0FE] disabled:opacity-60"
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{lang === 'bn' ? 'আরও খোঁজা হচ্ছে...' : 'Searching deeper...'}</span>
                    </>
                  ) : (
                    <>
                      <Search className="h-3.5 w-3.5" />
                      <span>
                        {lang === 'bn'
                          ? 'একই নামের আরও শাখা / প্রতিষ্ঠান খুঁজুন'
                          : 'Search more branches & places'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}

            {onReportMissing && suggestions.length > 0 && (
              <div className="border-t border-[#F1F3F4] bg-white px-2 py-1">
                <button
                  type="button"
                  onClick={() => {
                    const q = inputValue.trim();
                    setIsOpen(false);
                    onReportMissing(q);
                  }}
                  className="flex w-full items-center justify-center rounded-lg py-1.5 text-[10px] font-medium text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#0D6B53]"
                >
                  {lang === 'bn'
                    ? 'ভুল তথ্য বা বাদ পড়া জায়গা? ওপেনম্যাপে রিপোর্ট করুন'
                    : 'Wrong or missing place? Report on OpenStreetMap'}
                </button>
              </div>
            )}
          </div>
        )}
    </div>
  );
}
