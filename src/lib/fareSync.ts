import type { CachedTariffRecord, FaresConfig, SyncResult } from '../types/fares';
import { DHAKA_STOP_COORDS } from './dhakaStopCoords';
import { applyVerifiedMrt6Coords } from './mrt6Track';
import { getCachedOsmStop } from './osmServices';

const DB_NAME = 'dhaka-fare-tracker-db';
const DB_VERSION = 1;
const STORE_NAME = 'tariff_cache';
const CACHE_KEY = 'active_tariff';
const LS_CACHE_KEY = 'dhaka_fare_tracker_tariff_v1';
const LS_URL_OVERRIDE_KEY = 'dhaka_fare_tracker_json_url_v1';

const MONTHLY_CHECK_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;
export const DEFAULT_REMOTE_FARES_URL =
  'https://raw.githubusercontent.com/H2Pranto/VaraMap-data-file/main/VMdata.json';

/**
 * Converts a GitHub web blob URL (which returns HTML) into a CORS-safe raw JSON URL.
 * Example:
 *   https://github.com/user/repo/blob/main/VMdata.json
 *   -> https://raw.githubusercontent.com/user/repo/main/VMdata.json
 */
export function normalizeGithubJsonUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(
    /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i
  );
  if (match) {
    const [, owner, repo, rest] = match;
    return `https://raw.githubusercontent.com/${owner}/${repo}/${rest}`;
  }
  return trimmed;
}

/**
 * Returns the current cycle key in YYYY-MM format using Asia/Dhaka timezone (UTC+6).
 */
export function getDhakaCycleKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

export function getEnvFaresUrl(): string {
  const raw = import.meta.env.VITE_GITHUB_FARES_JSON_URL;
  return typeof raw === 'string' ? normalizeGithubJsonUrl(raw) : '';
}

export function getConfiguredFaresUrl(): string {
  try {
    const saved = window.localStorage.getItem(LS_URL_OVERRIDE_KEY);
    if (saved && saved.trim().length > 0) {
      return normalizeGithubJsonUrl(saved);
    }
  } catch {
    // ignore storage errors
  }
  return getEnvFaresUrl() || DEFAULT_REMOTE_FARES_URL;
}

export function saveConfiguredFaresUrl(url: string): string {
  const normalized = normalizeGithubJsonUrl(url);
  try {
    if (!normalized) {
      window.localStorage.removeItem(LS_URL_OVERRIDE_KEY);
    } else {
      window.localStorage.setItem(LS_URL_OVERRIDE_KEY, normalized);
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function validateFaresConfig(input: unknown): { valid: boolean; error?: string; data?: FaresConfig } {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'Root JSON must be an object.' };
  }
  const obj = input as Record<string, unknown>;

  if (typeof obj.version !== 'string' || !obj.version.trim()) {
    return { valid: false, error: 'Missing required string field: "version".' };
  }
  if (typeof obj.effectiveDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.effectiveDate)) {
    return { valid: false, error: '"effectiveDate" must use YYYY-MM-DD format.' };
  }
  if (!Array.isArray(obj.vehicles) || obj.vehicles.length === 0) {
    return { valid: false, error: '"vehicles" must be a non-empty array.' };
  }
  for (const v of obj.vehicles) {
    if (!v || typeof v !== 'object') {
      return { valid: false, error: 'Each entry in "vehicles" must be an object.' };
    }
    const vr = v as Record<string, unknown>;
    if (typeof vr.id !== 'string' || typeof vr.name !== 'string') {
      return { valid: false, error: 'Every vehicle rule needs string "id" and "name".' };
    }
    for (const numField of ['baseFare', 'baseDistanceKm', 'perKm', 'perMin', 'minFare']) {
      if (typeof vr[numField] !== 'number' || Number.isNaN(vr[numField] as number)) {
        return { valid: false, error: `Vehicle "${vr.id}" must have numeric "${numField}".` };
      }
    }
  }
  if (!Array.isArray(obj.busRoutes)) {
    return { valid: false, error: '"busRoutes" must be an array.' };
  }
  for (const r of obj.busRoutes) {
    if (!r || typeof r !== 'object') {
      return { valid: false, error: 'Each entry in "busRoutes" must be an object.' };
    }
    const br = r as Record<string, unknown>;
    if (typeof br.id !== 'string' || typeof br.name !== 'string' || !Array.isArray(br.stops)) {
      return { valid: false, error: 'Every bus route needs "id", "name", and "stops" array.' };
    }
    for (const s of br.stops) {
      if (!s || typeof s !== 'object') {
        return { valid: false, error: `Route "${br.id}" contains an invalid stop.` };
      }
      const st = s as Record<string, unknown>;
      if (typeof st.name !== 'string' || typeof st.fareFromStart !== 'number') {
        return {
          valid: false,
          error: `Route "${br.id}" stops require "name" and numeric "fareFromStart".`,
        };
      }
      if (typeof st.lat !== 'number' || typeof st.lng !== 'number') {
        const osmHit = getCachedOsmStop(st.name);
        if (osmHit && osmHit.source === 'osm') {
          st.lat = osmHit.lat;
          st.lng = osmHit.lng;
        } else {
          const key = st.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
          let fallback: [number, number] | undefined = DHAKA_STOP_COORDS[key];
          if (!fallback) {
            const matchedKey = Object.keys(DHAKA_STOP_COORDS)
              .filter((k) => k.length >= 4 && (` ${key} `).includes(` ${k} `))
              .sort((a, b) => b.length - a.length)[0];
            if (matchedKey) fallback = DHAKA_STOP_COORDS[matchedKey];
          }
          if (fallback) {
            st.lat = fallback[0];
            st.lng = fallback[1];
          } else {
            return {
              valid: false,
              error: `Route "${br.id}" stop "${st.name}" is missing coordinates.`,
            };
          }
        }
      }
    }
  }

  return { valid: true, data: applyVerifiedMrt6Coords(input as FaresConfig) };
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readCachedTariff(): Promise<CachedTariffRecord | null> {
  const db = await openDb();
  if (db) {
    const idbRecord = await new Promise<CachedTariffRecord | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(CACHE_KEY);
        req.onsuccess = () => resolve((req.result as CachedTariffRecord) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (idbRecord && validateFaresConfig(idbRecord.data).valid) {
      return { ...idbRecord, data: applyVerifiedMrt6Coords(idbRecord.data) };
    }
  }

  try {
    const raw = window.localStorage.getItem(LS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedTariffRecord;
    if (parsed && validateFaresConfig(parsed.data).valid) {
      return { ...parsed, data: applyVerifiedMrt6Coords(parsed.data) };
    }
  } catch {
    // ignore corrupted cache
  }
  return null;
}

async function writeCachedTariff(record: CachedTariffRecord): Promise<void> {
  // Mirror to localStorage for fast synchronous fallback and transparency
  try {
    window.localStorage.setItem(LS_CACHE_KEY, JSON.stringify(record));
  } catch {
    // ignore quota errors
  }

  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record, CACHE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearTariffCache(): Promise<void> {
  try {
    window.localStorage.removeItem(LS_CACHE_KEY);
  } catch {
    // ignore
  }
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(CACHE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveLocalOverrideTariff(data: FaresConfig): Promise<CachedTariffRecord> {
  const record: CachedTariffRecord = {
    data,
    fetchedAt: new Date().toISOString(),
    cycleKey: getDhakaCycleKey(),
    sourceUrl: 'local://admin-preview',
    sourceType: 'local-override',
  };
  await writeCachedTariff(record);
  return record;
}

interface RemoteFetchResult {
  notModified: boolean;
  data?: FaresConfig;
  etag?: string;
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 10000,
  etag?: string
): Promise<RemoteFetchResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {};
    if (etag) {
      headers['If-None-Match'] = etag;
    }
    const res = await fetch(url, {
      cache: 'no-store',
      headers,
      signal: controller.signal,
    });
    if (res.status === 304) {
      return { notModified: true, etag };
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching fare JSON`);
    }
    const json = await res.json();
    const validation = validateFaresConfig(json);
    if (!validation.valid || !validation.data) {
      throw new Error(validation.error ?? 'Invalid fare JSON schema');
    }
    return {
      notModified: false,
      data: validation.data,
      etag: res.headers.get('etag') ?? undefined,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

function isCacheWithinMonthlyWindow(fetchedAt?: string): boolean {
  if (!fetchedAt) return false;
  const ts = Date.parse(fetchedAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < MONTHLY_CHECK_INTERVAL_MS;
}

function isSameTariffPayload(a: FaresConfig, b: FaresConfig): boolean {
  return (
    a.version === b.version &&
    a.effectiveDate === b.effectiveDate &&
    a.busRoutes.length === b.busRoutes.length &&
    a.vehicles.length === b.vehicles.length &&
    (a.metroRail?.length ?? 0) === (b.metroRail?.length ?? 0)
  );
}

/**
 * Pure GitHub monthly sync engine (no bundled local data):
 * - If no cached data exists (first visit or cleared browser storage), downloads immediately from GitHub.
 * - Once cached, serves from cache for 30 days (1 month) without re-downloading.
 * - After 30 days, checks GitHub (ETag + version/effectiveDate/route count). Updates only if changed;
 *   otherwise keeps the cached copy and resets the 30-day timer.
 */
export async function syncFaresTariff(options?: {
  forceRefresh?: boolean;
  overrideUrl?: string;
}): Promise<SyncResult> {
  const forceRefresh = options?.forceRefresh ?? false;
  const currentCycleKey = getDhakaCycleKey();
  const configuredUrl = normalizeGithubJsonUrl(
    options?.overrideUrl !== undefined ? options.overrideUrl : getConfiguredFaresUrl()
  );
  const targetUrl = configuredUrl || DEFAULT_REMOTE_FARES_URL;

  const cached = await readCachedTariff();

  // Preserve manual local admin override within the 30-day window unless forced
  if (
    !forceRefresh &&
    cached?.sourceType === 'local-override' &&
    isCacheWithinMonthlyWindow(cached.fetchedAt)
  ) {
    return {
      record: cached,
      isOfflineFallback: false,
      servedFromCache: true,
      syncError: null,
    };
  }

  // Monthly rule: serve cached data for 30 full days when URL hasn't changed
  const cacheIsFresh =
    cached !== null &&
    cached.sourceUrl === targetUrl &&
    isCacheWithinMonthlyWindow(cached.fetchedAt);

  if (!forceRefresh && cacheIsFresh && cached) {
    return {
      record: cached,
      isOfflineFallback: false,
      servedFromCache: true,
      syncError: null,
    };
  }

  // Fetch / check for updates from GitHub
  try {
    const canCompare = cached !== null && cached.sourceUrl === targetUrl;
    const remote = await fetchJsonWithTimeout(
      targetUrl,
      10000,
      !forceRefresh && canCompare ? cached?.etag : undefined
    );

    const nowIso = new Date().toISOString();

    if (remote.notModified && cached) {
      const refreshedMeta: CachedTariffRecord = {
        ...cached,
        fetchedAt: nowIso,
        cycleKey: currentCycleKey,
      };
      await writeCachedTariff(refreshedMeta);
      return {
        record: refreshedMeta,
        isOfflineFallback: false,
        servedFromCache: true,
        syncError: null,
      };
    }

    const freshData = remote.data!;
    if (!forceRefresh && canCompare && isSameTariffPayload(cached.data, freshData)) {
      const refreshedMeta: CachedTariffRecord = {
        ...cached,
        fetchedAt: nowIso,
        cycleKey: currentCycleKey,
        etag: remote.etag ?? cached.etag,
      };
      await writeCachedTariff(refreshedMeta);
      return {
        record: refreshedMeta,
        isOfflineFallback: false,
        servedFromCache: true,
        syncError: null,
      };
    }

    const freshRecord: CachedTariffRecord = {
      data: freshData,
      fetchedAt: nowIso,
      cycleKey: currentCycleKey,
      sourceUrl: targetUrl,
      sourceType: 'remote',
      etag: remote.etag,
    };
    await writeCachedTariff(freshRecord);
    return {
      record: freshRecord,
      isOfflineFallback: false,
      servedFromCache: false,
      syncError: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach GitHub fare JSON.';

    if (cached) {
      return {
        record: cached,
        isOfflineFallback: true,
        servedFromCache: true,
        syncError: message,
      };
    }

    throw new Error(`Could not download fare data from GitHub (${message}). Please check your internet connection and retry.`);
  }
}
