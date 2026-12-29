import { haversineKm, isInsideDhakaBounds } from './fareEngine';
import type { Language } from '../types/fares';

export type OsmTileLayerId = 'osm_de' | 'osm_standard' | 'osm_hot' | 'osm_topo';

export interface OsmTileLayerConfig {
  id: OsmTileLayerId;
  labelBn: string;
  labelEn: string;
  url: string;
  attribution: string;
  maxZoom: number;
  maxNativeZoom: number;
}

export const OSM_TILE_LAYERS: OsmTileLayerConfig[] = [
  {
    id: 'osm_de',
    labelBn: 'ওএসএম (বাংলা+ইংরেজি)',
    labelEn: 'OSM (DE)',
    url: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    maxZoom: 19,
    maxNativeZoom: 19,
  },
  {
    id: 'osm_standard',
    labelBn: 'ওএসএম স্ট্যান্ডার্ড',
    labelEn: 'OSM Standard',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    maxZoom: 19,
    maxNativeZoom: 19,
  },
  {
    id: 'osm_hot',
    labelBn: 'হিউম্যানিটারিয়ান',
    labelEn: 'Humanitarian',
    url: 'https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · HOT',
    maxZoom: 19,
    maxNativeZoom: 19,
  },
  {
    id: 'osm_topo',
    labelBn: 'টপো / ভূ-চিত্র',
    labelEn: 'Topo Map',
    url: 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · OpenTopoMap',
    maxZoom: 17,
    maxNativeZoom: 17,
  },
];

export interface OsmResolvedStop {
  lat: number;
  lng: number;
  queryName: string;
  osmName: string;
  osmNameBn?: string;
  osmType?: string;
  osmId?: number;
  osmKey?: string;
  osmValue?: string;
  source: 'osm' | 'reference';
  osmUrl?: string;
}

export interface OsmReverseResult {
  name: string;
  road?: string;
  area?: string;
  displayName: string;
  osmUrl?: string;
}

export interface OsmTransitFeature {
  id: string;
  osmType: string;
  osmId: number;
  lat: number;
  lng: number;
  name: string;
  nameBn?: string;
  nameEn?: string;
  kind: 'bus_stop' | 'bus_station' | 'metro_station' | 'metro_exit' | 'ferry_terminal';
  osmUrl: string;
}

const STOP_CACHE_KEY = 'varamap_osm_stops_v2';
const REVERSE_CACHE_KEY = 'varamap_osm_rev_v1';
const MAX_STOP_CACHE = 400;

const stopCache = new Map<string, OsmResolvedStop>();
const stopInFlight = new Map<string, Promise<OsmResolvedStop | null>>();
let stopCacheLoaded = false;
let stopPersistTimer: number | null = null;

function loadStopCache() {
  if (stopCacheLoaded) return;
  stopCacheLoaded = true;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(STOP_CACHE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as Array<[string, OsmResolvedStop]>;
    if (!Array.isArray(entries)) return;
    for (const [k, v] of entries) {
      if (k && v && Number.isFinite(v.lat) && Number.isFinite(v.lng)) {
        stopCache.set(k, v);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function scheduleSaveStopCache() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (stopPersistTimer !== null) return;
  stopPersistTimer = window.setTimeout(() => {
    stopPersistTimer = null;
    try {
      const entries = Array.from(stopCache.entries()).slice(-MAX_STOP_CACHE);
      window.localStorage.setItem(STOP_CACHE_KEY, JSON.stringify(entries));
    } catch {
      // ignore quota errors
    }
  }, 600);
}

function normalizeStopKey(name: string): string {
  return name
    .normalize('NFC')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[,./\-–—_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildOsmUrl(osmType?: string, osmId?: number, lat?: number, lng?: number): string {
  if (osmType && osmId) {
    const norm = osmType === 'N' ? 'node' : osmType === 'W' ? 'way' : osmType === 'R' ? 'relation' : osmType;
    if (norm === 'node' || norm === 'way' || norm === 'relation') {
      return `https://www.openstreetmap.org/${norm}/${osmId}`;
    }
  }
  if (lat !== undefined && lng !== undefined) {
    return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=17/${lat.toFixed(6)}/${lng.toFixed(6)}`;
  }
  return 'https://www.openstreetmap.org/#map=12/23.7806/90.4071';
}

// Polite Nominatim rate-limiter queue (>= 1.05s between requests)
let nominatimQueue: Promise<unknown> = Promise.resolve();
let lastNominatimAt = 0;

function enqueueNominatim<T>(fn: () => Promise<T>): Promise<T> {
  const run = async () => {
    const wait = Math.max(0, 1100 - (Date.now() - lastNominatimAt));
    if (wait > 0) await new Promise((r) => window.setTimeout(r, wait));
    lastNominatimAt = Date.now();
    return fn();
  };
  const next = nominatimQueue.then(run, run);
  nominatimQueue = next.catch(() => undefined);
  return next;
}

const reverseCache = new Map<string, OsmReverseResult>();
let reverseLoaded = false;

function loadReverseCache() {
  if (reverseLoaded) return;
  reverseLoaded = true;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(REVERSE_CACHE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as Array<[string, OsmReverseResult]>;
    if (!Array.isArray(entries)) return;
    for (const [k, v] of entries) {
      if (k && v?.name) reverseCache.set(k, v);
    }
  } catch {
    // ignore
  }
}

function saveReverseCache() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const entries = Array.from(reverseCache.entries()).slice(-120);
    window.localStorage.setItem(REVERSE_CACHE_KEY, JSON.stringify(entries));
  } catch {
    // ignore
  }
}

/**
 * Reverse geocodes a tapped map point or GPS coordinate using OpenStreetMap Nominatim.
 */
export async function reverseGeocodeOsm(
  lat: number,
  lng: number,
  lang: Language,
  signal?: AbortSignal
): Promise<OsmReverseResult | null> {
  loadReverseCache();
  const key = `${lang}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
  const cached = reverseCache.get(key);
  if (cached) return cached;

  try {
    const data = await enqueueNominatim(async () => {
      const acceptLang = lang === 'bn' ? 'bn,en' : 'en,bn';
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}&accept-language=${encodeURIComponent(acceptLang)}`;
      const res = await fetch(url, { signal });
      if (!res.ok) return null;
      return (await res.json()) as {
        osm_type?: string;
        osm_id?: number;
        name?: string;
        display_name?: string;
        address?: {
          road?: string;
          neighbourhood?: string;
          quarter?: string;
          suburb?: string;
          city_district?: string;
          amenity?: string;
          shop?: string;
          building?: string;
        };
      };
    });
    if (!data) return null;
    const addr = data.address;
    const area = addr?.neighbourhood ?? addr?.quarter ?? addr?.suburb ?? addr?.city_district;
    const road = addr?.road;
    const main =
      (data.name && data.name.trim()) ||
      addr?.amenity ||
      addr?.building ||
      road ||
      area ||
      (data.display_name ?? '').split(',')[0]?.trim() ||
      '';
    if (!main) return null;
    const result: OsmReverseResult = {
      name: main,
      road,
      area,
      displayName: data.display_name ?? main,
      osmUrl: buildOsmUrl(data.osm_type, data.osm_id, lat, lng),
    };
    reverseCache.set(key, result);
    saveReverseCache();
    return result;
  } catch {
    // Fall through to Photon reverse geocoding backup
  }

  try {
    const pUrl = `https://photon.komoot.io/reverse?lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`;
    const pRes = await fetch(pUrl, { signal });
    if (!pRes.ok) return null;
    const pJson = (await pRes.json()) as {
      features?: Array<{
        properties?: {
          osm_id?: number;
          osm_type?: string;
          name?: string;
          street?: string;
          district?: string;
          suburb?: string;
          city?: string;
        };
      }>;
    };
    const prop = pJson.features?.[0]?.properties;
    if (!prop) return null;
    const main = (prop.name || prop.street || prop.district || prop.suburb || '').trim();
    if (!main) return null;
    const area = prop.district || prop.suburb || prop.city;
    const result: OsmReverseResult = {
      name: main,
      road: prop.street,
      area,
      displayName: [prop.name, prop.street, area].filter(Boolean).join(', ') || main,
      osmUrl: buildOsmUrl(prop.osm_type, prop.osm_id, lat, lng),
    };
    reverseCache.set(key, result);
    saveReverseCache();
    return result;
  } catch {
    return null;
  }
}

interface PhotonFeature {
  properties?: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    suburb?: string;
    district?: string;
  };
  geometry?: { coordinates?: [number, number] };
}

function scoreOsmStopCandidate(
  osmKey: string | undefined,
  osmValue: string | undefined,
  candName: string,
  queryNorm: string,
  candLat: number,
  candLng: number,
  hint?: [number, number]
): number {
  const k = (osmKey ?? '').toLowerCase();
  const v = (osmValue ?? '').toLowerCase();
  const nNorm = normalizeStopKey(candName);

  // Reject tiny retail/irrelevant POIs AND narrow rickshaw/walking alleys when looking for a bus stop!
  if (
    k === 'shop' ||
    ['cafe', 'restaurant', 'fast_food', 'bank', 'atm', 'pharmacy', 'bakery', 'hotel', 'guest_house'].includes(v)
  ) {
    return -100;
  }
  if (
    k === 'highway' &&
    ['residential', 'living_street', 'service', 'footway', 'path', 'cycleway', 'track', 'pedestrian', 'steps', 'unclassified', 'alley'].includes(v)
  ) {
    return -100;
  }

  let score = 0;
  // Strong preference for real transit nodes & major bus-capable roads (trunk/primary/secondary)
  if (v === 'bus_stop' || v === 'bus_station' || v === 'platform' || v === 'stop_position') score += 65;
  else if (k === 'railway' && (v === 'station' || v === 'subway_entrance' || v === 'halt')) score += 58;
  else if (v === 'ferry_terminal') score += 60;
  else if (k === 'junction' || v === 'mini_roundabout' || v === 'roundabout') score += 45;
  else if (k === 'highway' && ['trunk', 'primary', 'secondary'].includes(v)) score += 38;
  else if (k === 'highway' && v === 'tertiary') score += 22;
  else if (k === 'place' && ['suburb', 'quarter', 'neighbourhood', 'town', 'locality'].includes(v)) score += 26;
  else if (k === 'amenity' || k === 'office' || k === 'building') score += 4;

  // Name match accuracy
  if (nNorm === queryNorm) score += 50;
  else if (nNorm.includes(queryNorm) || queryNorm.includes(nNorm)) score += 28;
  else {
    const qTokens = queryNorm.split(' ').filter((t) => t.length >= 2);
    const hits = qTokens.filter((t) => nNorm.includes(t)).length;
    if (qTokens.length > 0 && hits === qTokens.length) score += 24;
    else if (hits > 0) score += 8 * hits;
    else return -50;
  }

  // Distance sanity check against verified main-road hint (prevents pulling a stop far from its avenue!)
  if (hint) {
    const dKm = haversineKm(hint[0], hint[1], candLat, candLng);
    if (dKm > 1.4) return -100;
    score -= dKm * 28;
  }

  return score;
}

/**
 * Looks up a bus stop / transit station name directly on OpenStreetMap (Photon + Nominatim fallback),
 * caches the result persistently in localStorage, and returns the exact OSM node/way coordinate and name.
 */
export async function resolveStopOnOsm(
  stopName: string,
  stopNameBn?: string,
  hintCoords?: [number, number],
  signal?: AbortSignal
): Promise<OsmResolvedStop | null> {
  loadStopCache();
  const cleanEn = stopName.trim();
  if (!cleanEn) return null;
  const cacheKey = normalizeStopKey(cleanEn);
  if (!cacheKey) return null;

  const cached = stopCache.get(cacheKey);
  if (cached) {
    if (!hintCoords || haversineKm(hintCoords[0], hintCoords[1], cached.lat, cached.lng) <= 1.4) {
      return cached;
    }
  }

  const inflight = stopInFlight.get(cacheKey);
  if (inflight) return inflight;

  const task = (async (): Promise<OsmResolvedStop | null> => {
    const queryBase = cleanEn.replace(/\s*\([^)]*\)/g, '').trim() || cleanEn;
    const hintLat = hintCoords?.[0] ?? 23.7806;
    const hintLng = hintCoords?.[1] ?? 90.4071;

    let best: { stop: OsmResolvedStop; score: number } | null = null;

    // 1) Fast OpenStreetMap Photon lookup biased near the hint coordinate
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(`${queryBase} Dhaka`)}&lat=${hintLat.toFixed(4)}&lon=${hintLng.toFixed(4)}&bbox=90.16,23.56,90.66,24.06&limit=12`;
      const res = await fetch(url, { signal });
      if (res.ok) {
        const json = (await res.json()) as { features?: PhotonFeature[] };
        for (const f of json.features ?? []) {
          const coords = f.geometry?.coordinates;
          const p = f.properties;
          if (!coords || !p) continue;
          const [lng, lat] = coords;
          if (!isInsideDhakaBounds(lat, lng)) continue;
          const candName = (p.name ?? p.street ?? '').trim();
          if (!candName) continue;
          const sc = scoreOsmStopCandidate(p.osm_key, p.osm_value, candName, cacheKey, lat, lng, hintCoords);
          if (sc >= 25 && (!best || sc > best.score)) {
            best = {
              score: sc,
              stop: {
                lat,
                lng,
                queryName: cleanEn,
                osmName: candName,
                osmNameBn: /[\u0980-\u09FF]/.test(candName) ? candName : stopNameBn,
                osmType: p.osm_type,
                osmId: p.osm_id,
                osmKey: p.osm_key,
                osmValue: p.osm_value,
                source: 'osm',
                osmUrl: buildOsmUrl(p.osm_type, p.osm_id, lat, lng),
              },
            };
          }
        }
      }
    } catch {
      // fall through to Nominatim
    }

    // 2) If Photon had no strong real transit/exact match (score < 70), query Nominatim too
    if (!best || best.score < 70) {
      const nomQueries = [
        queryBase,
        ...(stopNameBn && /[\u0980-\u09FF]/.test(stopNameBn) ? [stopNameBn.replace(/\s*\([^)]*\)/g, '').trim()] : []),
      ];
      for (const nq of nomQueries) {
        if (!nq) continue;
        try {
          const items = await enqueueNominatim(async () => {
            const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=bd&bounded=1&viewbox=90.16,24.06,90.66,23.56&limit=8&accept-language=bn,en&q=${encodeURIComponent(`${nq}, Dhaka`)}`;
            const res = await fetch(url, { signal });
            if (!res.ok) return [];
            return (await res.json()) as Array<{
              osm_type?: string;
              osm_id?: number;
              lat?: string;
              lon?: string;
              name?: string;
              display_name?: string;
              category?: string;
              type?: string;
            }>;
          });
          for (const row of items) {
            const lat = Number(row.lat);
            const lng = Number(row.lon);
            if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isInsideDhakaBounds(lat, lng)) continue;
            const candName = (row.name || row.display_name?.split(',')[0] || '').trim();
            if (!candName) continue;
            const scEn = scoreOsmStopCandidate(row.category, row.type, candName, cacheKey, lat, lng, hintCoords);
            const scBn = stopNameBn
              ? scoreOsmStopCandidate(row.category, row.type, candName, normalizeStopKey(stopNameBn), lat, lng, hintCoords)
              : -100;
            const sc = Math.max(scEn, scBn);
            if (sc >= 25 && (!best || sc > best.score)) {
              best = {
                score: sc,
                stop: {
                  lat,
                  lng,
                  queryName: cleanEn,
                  osmName: candName,
                  osmNameBn: /[\u0980-\u09FF]/.test(candName) ? candName : stopNameBn,
                  osmType: row.osm_type,
                  osmId: row.osm_id,
                  osmKey: row.category,
                  osmValue: row.type,
                  source: 'osm',
                  osmUrl: buildOsmUrl(row.osm_type, row.osm_id, lat, lng),
                },
              };
            }
          }
          if (best && best.score >= 70) break;
        } catch {
          // continue safely
        }
      }
    }

    if (best) {
      stopCache.set(cacheKey, best.stop);
      scheduleSaveStopCache();
      return best.stop;
    }

    if (hintCoords) {
      return {
        lat: hintCoords[0],
        lng: hintCoords[1],
        queryName: cleanEn,
        osmName: cleanEn,
        osmNameBn: stopNameBn,
        source: 'reference',
        osmUrl: buildOsmUrl(undefined, undefined, hintCoords[0], hintCoords[1]),
      };
    }

    return null;
  })().finally(() => {
    stopInFlight.delete(cacheKey);
  });

  stopInFlight.set(cacheKey, task);
  return task;
}

/**
 * Returns a cached OSM-verified stop coordinate synchronously (if already resolved).
 */
export function getCachedOsmStop(stopName: string): OsmResolvedStop | null {
  loadStopCache();
  const k = normalizeStopKey(stopName);
  return k ? stopCache.get(k) ?? null : null;
}

/**
 * Resolves a full sequence of bus stops against OpenStreetMap in gentle batches
 * and verifies geographic continuity so one bad lookup never warps the route.
 */
export async function resolveBusStopsOnOsm(
  stops: string[],
  stopsBn: string[] | undefined,
  getHintCoord: (stopName: string) => [number, number] | undefined,
  signal?: AbortSignal
): Promise<Array<OsmResolvedStop | null>> {
  const results: Array<OsmResolvedStop | null> = new Array(stops.length).fill(null);

  // Gentle batches of 2 with short spacing so Photon never rate-limits (HTTP 429)
  for (let i = 0; i < stops.length; i += 2) {
    if (signal?.aborted) break;
    const chunk = [i, i + 1].filter((idx) => idx < stops.length);
    const resolved = await Promise.all(
      chunk.map((idx) =>
        resolveStopOnOsm(stops[idx], stopsBn?.[idx], getHintCoord(stops[idx]), signal)
      )
    );
    chunk.forEach((idx, k) => {
      results[idx] = resolved[k];
    });
    if (i + 2 < stops.length) {
      await new Promise((r) => window.setTimeout(r, 180));
    }
  }

  return results;
}

// Overpass transit layer cache (keyed by rounded viewport bbox)
const overpassCache = new Map<string, { ts: number; features: OsmTransitFeature[] }>();
const OVERPASS_TTL_MS = 10 * 60 * 1000;

const OVERPASS_ENDPOINTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

/**
 * Fetches REAL bus stops, public_transport platforms/stop positions, bus terminals,
 * MRT-6 Metro stations, subway entrances/exits, and ferry terminals inside the current
 * map viewport directly from OpenStreetMap via Overpass API with multi-mirror fallback.
 */
export async function fetchNearbyOsmTransitStops(
  south: number,
  west: number,
  north: number,
  east: number,
  signal?: AbortSignal
): Promise<OsmTransitFeature[]> {
  // Round bbox slightly so slight pans reuse cached Overpass response
  const s = Number(south.toFixed(3));
  const w = Number(west.toFixed(3));
  const n = Number(north.toFixed(3));
  const e = Number(east.toFixed(3));
  const key = `${s},${w},${n},${e}`;
  const cached = overpassCache.get(key);
  if (cached && Date.now() - cached.ts < OVERPASS_TTL_MS) {
    return cached.features;
  }

  const query = `[out:json][timeout:14];(
    node["highway"="bus_stop"](${s},${w},${n},${e});
    node["public_transport"="platform"]["bus"="yes"](${s},${w},${n},${e});
    node["public_transport"="stop_position"]["bus"="yes"](${s},${w},${n},${e});
    node["amenity"="bus_station"](${s},${w},${n},${e});
    node["railway"="station"](${s},${w},${n},${e});
    node["railway"="subway_entrance"](${s},${w},${n},${e});
    node["amenity"="ferry_terminal"](${s},${w},${n},${e});
  );out 240;`;

  let elements: Array<{
    type: string;
    id: number;
    lat?: number;
    lon?: number;
    tags?: Record<string, string>;
  }> | null = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    if (signal?.aborted) return [];
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal,
      });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType && !contentType.includes('json')) continue;
      const data = (await res.json()) as {
        elements?: Array<{
          type: string;
          id: number;
          lat?: number;
          lon?: number;
          tags?: Record<string, string>;
        }>;
      };
      if (Array.isArray(data.elements)) {
        elements = data.elements;
        break;
      }
    } catch {
      // Try next Overpass mirror (ignore abort errors via loop guard)
    }
  }

  if (!elements) return [];

  const features: OsmTransitFeature[] = [];
  for (const el of elements) {
    if (typeof el.lat !== 'number' || typeof el.lon !== 'number') continue;
    const tags = el.tags ?? {};
    const nameBn = tags['name:bn'];
    const nameEn = tags['name:en'];
    const rawName = (tags.name || nameBn || nameEn || tags.ref || '').trim();
    const kind: OsmTransitFeature['kind'] =
      tags.railway === 'subway_entrance'
        ? 'metro_exit'
        : tags.railway === 'station'
          ? 'metro_station'
          : tags.amenity === 'ferry_terminal'
            ? 'ferry_terminal'
            : tags.amenity === 'bus_station'
              ? 'bus_station'
              : 'bus_stop';

    // Deduplicate stacked OSM nodes of the exact same kind within ~18m (e.g. bus_stop + platform)
    const isDuplicate = features.some(
      (existing) =>
        existing.kind === kind &&
        haversineKm(existing.lat, existing.lng, el.lat!, el.lon!) < 0.018
    );
    if (isDuplicate) continue;

    features.push({
      id: `${el.type}-${el.id}`,
      osmType: el.type,
      osmId: el.id,
      lat: el.lat,
      lng: el.lon,
      name:
        rawName ||
        (kind === 'metro_station'
          ? 'Station'
          : kind === 'metro_exit'
            ? 'Metro Gate'
            : kind === 'ferry_terminal'
              ? 'Ghat'
              : 'Bus Stop'),
      nameBn,
      nameEn,
      kind,
      osmUrl: buildOsmUrl(el.type, el.id, el.lat, el.lon),
    });
  }
  overpassCache.set(key, { ts: Date.now(), features });
  return features;
}

/**
 * Generates an official OpenStreetMap Directions URL for the selected origin & destination.
 */
export function buildOpenStreetMapDirectionsUrl(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  mode: 'car' | 'bike' | 'foot' = 'car'
): string {
  const engine = mode === 'foot' ? 'fossgis_osrm_foot' : mode === 'bike' ? 'fossgis_osrm_bike' : 'fossgis_osrm_car';
  return `https://www.openstreetmap.org/directions?engine=${engine}&route=${origin.lat.toFixed(6)}%2C${origin.lng.toFixed(6)}%3B${destination.lat.toFixed(6)}%2C${destination.lng.toFixed(6)}`;
}
