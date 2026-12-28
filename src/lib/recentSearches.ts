import type { LocationPoint } from '../types/fares';

const LS_RECENT_KEY = 'varamap_recent_searches_v1';
const MAX_RECENT_ITEMS = 10;

export interface RecentSearchItem {
  key: string;
  label: string;
  address?: string;
  lat: number;
  lng: number;
  source: 'chart' | 'place';
  timestamp: number;
}

function buildKey(label: string, lat: number, lng: number): string {
  return `${label.trim().toLowerCase()}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
}

function writeRecent(items: RecentSearchItem[]): void {
  try {
    window.localStorage.setItem(LS_RECENT_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

export function getRecentSearches(): RecentSearchItem[] {
  try {
    const raw = window.localStorage.getItem(LS_RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is RecentSearchItem =>
          x !== null &&
          typeof x === 'object' &&
          typeof x.label === 'string' &&
          x.label.trim().length > 0 &&
          typeof x.lat === 'number' &&
          Number.isFinite(x.lat) &&
          typeof x.lng === 'number' &&
          Number.isFinite(x.lng)
      )
      .map((x): RecentSearchItem => ({
        key: typeof x.key === 'string' && x.key ? x.key : buildKey(x.label, x.lat, x.lng),
        label: x.label.trim(),
        address: typeof x.address === 'string' && x.address.trim() ? x.address.trim() : undefined,
        lat: x.lat,
        lng: x.lng,
        source: x.source === 'chart' ? 'chart' : 'place',
        timestamp: typeof x.timestamp === 'number' ? x.timestamp : Date.now(),
      }))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, MAX_RECENT_ITEMS);
  } catch {
    return [];
  }
}

export function addRecentSearch(point: LocationPoint): RecentSearchItem[] {
  const label = point.label.trim();
  if (!label || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
    return getRecentSearches();
  }

  const key = buildKey(label, point.lat, point.lng);
  const entry: RecentSearchItem = {
    key,
    label,
    address: point.address?.trim() || undefined,
    lat: point.lat,
    lng: point.lng,
    source: point.source === 'chart' ? 'chart' : 'place',
    timestamp: Date.now(),
  };

  const existing = getRecentSearches().filter(
    (item) =>
      item.key !== key &&
      !(
        item.label.toLowerCase() === label.toLowerCase() &&
        Math.abs(item.lat - point.lat) < 0.0008 &&
        Math.abs(item.lng - point.lng) < 0.0008
      )
  );

  const next = [entry, ...existing].slice(0, MAX_RECENT_ITEMS);
  writeRecent(next);
  return next;
}

export function removeRecentSearch(key: string): RecentSearchItem[] {
  const next = getRecentSearches().filter((item) => item.key !== key);
  writeRecent(next);
  return next;
}

export function clearRecentSearches(): void {
  try {
    window.localStorage.removeItem(LS_RECENT_KEY);
  } catch {
    // ignore
  }
}
