import { useEffect, useState } from 'react';
import { calculateSimpleFareForRule, haversineKm, lookupFareFromMatrix } from './fareEngine';
import { DHAKA_STOP_COORDS } from './dhakaStopCoords';
import { getDhakaCycleKey } from './fareSync';
import { getCachedOsmStop } from './osmServices';
import type { FaresConfig, LocationPoint } from '../types/fares';

export type DirectoryTransitMode = 'bus' | 'laguna' | 'water_taxi';

export interface DhakaDirectoryBus {
  en: string;
  bn: string;
  stops: string[];
  stops_bn?: string[];
  svc?: string;
  time?: string;
  mode?: DirectoryTransitMode | 'metro_rail';
  id?: string;
}

export interface RemoteBusDirectoryPayload {
  version?: string;
  updatedDate?: string;
  source?: string;
  note?: string;
  buses?: DhakaDirectoryBus[];
}

export interface AccessLeg {
  mode: 'walk' | 'rickshaw' | 'e_rickshaw' | 'cng';
  distKm: number;
  durationMin: number;
  fare: number;
  stopName: string;
}

export interface MatchedDirectoryBus {
  bus: DhakaDirectoryBus;
  mode: DirectoryTransitMode;
  fromStop: string;
  toStop: string;
  fromStopBn: string;
  toStopBn: string;
  stopsBetween: string[];
  stopsBetweenBn: string[];
  stopCount: number;
  estimatedFare: number;
  totalFare: number;
  isAc: boolean;
  isTerminalEnd: boolean;
  busTerminalName: string;
  originWalkKm?: number;
  destWalkKm?: number;
  originAccess?: AccessLeg;
  destAccess?: AccessLeg;
}

export interface TransferDirectoryRoute {
  id: string;
  transferStop: string;
  leg1: MatchedDirectoryBus;
  leg2: MatchedDirectoryBus;
  totalStops: number;
  totalEstimatedFare: number;
}

function normalizeGitHubRawUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.includes('github.com/') && trimmed.includes('/blob/')) {
    return trimmed
      .replace('https://github.com/', 'https://raw.githubusercontent.com/')
      .replace('/blob/', '/');
  }
  return trimmed;
}

const ENV_BUSES_URL = normalizeGitHubRawUrl(
  String((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_GITHUB_BUSES_JSON_URL ?? '')
);

export const DEFAULT_REMOTE_BUSES_URL =
  ENV_BUSES_URL ||
  'https://raw.githubusercontent.com/H2Pranto/VaraMap-data-file/main/VMbuses.json';

const LS_BUSES_KEY = 'varamap_buses_cache_v5';
const MONTHLY_BUS_CHECK_MS = 30 * 24 * 60 * 60 * 1000;

let activeMeta: {
  version: string;
  updatedDate: string;
  cycleKey?: string;
  fetchedAt?: string;
  etag?: string;
  source: 'remote' | 'cached' | 'empty';
} = {
  version: '',
  updatedDate: '',
  source: 'empty',
};
let activeBuses: DhakaDirectoryBus[] = loadCachedBuses() ?? [];
let syncPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

function isValidBusItem(item: unknown): item is DhakaDirectoryBus {
  if (!item || typeof item !== 'object') return false;
  const b = item as Record<string, unknown>;
  const id = typeof b.id === 'string' ? b.id : '';
  // Skip duplicate fare-chart rows and MRT-6 (which live in VMdata.json)
  if (id.startsWith('vara_') || b.mode === 'metro_rail' || id === 'mrt-line-6') return false;
  return (
    typeof b.en === 'string' &&
    b.en.trim().length > 0 &&
    typeof b.bn === 'string' &&
    b.bn.trim().length > 0 &&
    Array.isArray(b.stops) &&
    b.stops.length >= 2 &&
    b.stops.every((s) => typeof s === 'string' && s.trim().length > 0)
  );
}

export function getDirectoryItemMode(bus: DhakaDirectoryBus): DirectoryTransitMode {
  if (bus.mode === 'water_taxi' || /water\s*taxi|ওয়াটার\s*ট্যাক্সি/i.test(`${bus.en} ${bus.svc ?? ''}`)) {
    return 'water_taxi';
  }
  if (bus.mode === 'laguna' || /laguna|leguna|লেগুনা/i.test(`${bus.en} ${bus.svc ?? ''}`)) {
    return 'laguna';
  }
  return 'bus';
}

function parseBusPayload(data: unknown): { buses: DhakaDirectoryBus[]; version?: string; updatedDate?: string } | null {
  if (Array.isArray(data)) {
    const valid = data.filter(isValidBusItem);
    return valid.length > 0 ? { buses: valid } : null;
  }
  if (data && typeof data === 'object' && Array.isArray((data as RemoteBusDirectoryPayload).buses)) {
    const payload = data as RemoteBusDirectoryPayload;
    const valid = (payload.buses ?? []).filter(isValidBusItem);
    if (valid.length === 0) return null;
    return {
      buses: valid,
      version: typeof payload.version === 'string' ? payload.version : undefined,
      updatedDate: typeof payload.updatedDate === 'string' ? payload.updatedDate : undefined,
    };
  }
  return null;
}

function loadCachedBuses(): DhakaDirectoryBus[] | null {
  try {
    const raw = window.localStorage.getItem(LS_BUSES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      buses?: unknown;
      version?: string;
      updatedDate?: string;
      cycleKey?: string;
      fetchedAt?: string;
      etag?: string;
    };
    const validated = parseBusPayload(parsed);
    if (!validated) return null;
    activeMeta = {
      version: parsed.version ?? '',
      updatedDate: parsed.updatedDate ?? '',
      cycleKey: typeof parsed.cycleKey === 'string' ? parsed.cycleKey : undefined,
      fetchedAt: typeof parsed.fetchedAt === 'string' ? parsed.fetchedAt : undefined,
      etag: typeof parsed.etag === 'string' ? parsed.etag : undefined,
      source: 'cached',
    };
    return validated.buses;
  } catch {
    return null;
  }
}

function isBusCacheWithinMonth(): boolean {
  if (!activeMeta.fetchedAt || activeBuses.length === 0) return false;
  const ts = Date.parse(activeMeta.fetchedAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < MONTHLY_BUS_CHECK_MS;
}

function persistBusCache() {
  try {
    window.localStorage.setItem(
      LS_BUSES_KEY,
      JSON.stringify({
        version: activeMeta.version,
        updatedDate: activeMeta.updatedDate,
        cycleKey: activeMeta.cycleKey,
        fetchedAt: activeMeta.fetchedAt,
        etag: activeMeta.etag,
        buses: activeBuses,
      })
    );
  } catch {
    // ignore quota errors
  }
}

export function syncRemoteBusDirectory(force = false): Promise<void> {
  const currentCycle = getDhakaCycleKey();

  // Pure GitHub monthly sync: download immediately if cache is missing/empty;
  // otherwise keep cached data for 30 full days before checking GitHub for updates.
  if (!force && activeBuses.length > 0 && isBusCacheWithinMonth()) {
    return Promise.resolve();
  }
  if (syncPromise && !force) return syncPromise;

  const headers: Record<string, string> = {};
  if (!force && activeBuses.length > 0 && activeMeta.etag) {
    headers['If-None-Match'] = activeMeta.etag;
  }

  syncPromise = fetch(DEFAULT_REMOTE_BUSES_URL, { cache: 'no-store', headers })
    .then(async (res) => {
      const fetchedAt = new Date().toISOString();
      if (res.status === 304 && activeBuses.length > 0) {
        activeMeta = { ...activeMeta, cycleKey: currentCycle, fetchedAt };
        persistBusCache();
        return;
      }
      if (!res.ok) return;
      const json: unknown = await res.json();
      const parsed = parseBusPayload(json);
      if (!parsed) return;
      const nextEtag = res.headers.get('etag') ?? undefined;
      const isUnchanged =
        !force &&
        activeBuses.length > 0 &&
        parsed.version === activeMeta.version &&
        parsed.updatedDate === activeMeta.updatedDate &&
        parsed.buses.length === activeBuses.length;

      if (isUnchanged) {
        activeMeta = {
          ...activeMeta,
          cycleKey: currentCycle,
          fetchedAt,
          etag: nextEtag ?? activeMeta.etag,
        };
        persistBusCache();
        return;
      }

      activeBuses = parsed.buses;
      activeMeta = {
        version: parsed.version ?? activeMeta.version,
        updatedDate: parsed.updatedDate ?? activeMeta.updatedDate,
        cycleKey: currentCycle,
        fetchedAt,
        etag: nextEtag,
        source: 'remote',
      };
      persistBusCache();
      listeners.forEach((fn) => fn());
    })
    .catch(() => {
      // Keep cached directory if offline during monthly re-check
    })
    .finally(() => {
      syncPromise = null;
    });

  return syncPromise;
}

export function useDhakaBusDirectory() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const notify = () => setTick((t) => t + 1);
    listeners.add(notify);
    void syncRemoteBusDirectory(false);
    return () => {
      listeners.delete(notify);
    };
  }, []);

  return {
    buses: activeBuses,
    meta: activeMeta,
    refresh: () => syncRemoteBusDirectory(true),
  };
}

// Fast memoization caches (prevents allocating thousands of RegExps per search!)
const normalizeCache = new Map<string, string>();
const boundaryRegexCache = new Map<string, RegExp>();
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

// Convert Bangla digits (০-৯) to ASCII digits (0-9) and unify nukta variants (ড়/ঢ়/য়)
function normalizeText(raw: string): string {
  const cached = normalizeCache.get(raw);
  if (cached !== undefined) return cached;
  let out = raw.normalize('NFC').toLowerCase();
  out = out
    .replace(/\u09dc/g, '\u09a1\u09bc') // ড় -> ড+়
    .replace(/\u09dd/g, '\u09a2\u09bc') // ঢ় -> ঢ+়
    .replace(/\u09df/g, '\u09af\u09bc'); // য় -> য+়
  out = out.replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch)));
  out = out.replace(/[,./()\-–—_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (normalizeCache.size < 4000) normalizeCache.set(raw, out);
  return out;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getBoundaryRegex(normPhrase: string): RegExp {
  let re = boundaryRegexCache.get(normPhrase);
  if (!re) {
    re = new RegExp(`(?:^|\\s)${escapeRegex(normPhrase)}(?:$|\\s)`);
    boundaryRegexCache.set(normPhrase, re);
  }
  return re;
}

/**
 * Strict boundary check (zero per-call RegExp allocations via cache):
 * - "mirpur 1" MUST NOT match "mirpur 10", "mirpur 11", "mirpur 12", "mirpur 13", or "mirpur 14"
 * - "mirpur 10" MUST NOT match "mirpur 1" or "mirpur dohs"
 * - "dhanmondi 2" MUST NOT match "dhanmondi 27"
 */
function matchesWithBoundary(haystackNorm: string, phraseNorm: string): boolean {
  if (!haystackNorm || !phraseNorm) return false;
  if (haystackNorm === phraseNorm) return true;
  if (!haystackNorm.includes(phraseNorm)) return false;
  return getBoundaryRegex(phraseNorm).test(haystackNorm);
}

// Bilingual Dhaka stop & area synonyms — MOST SPECIFIC phrases listed FIRST
const AREA_SYNONYMS: Array<[string, string[]]> = [
  ['mirpur dohs', ['মিরপুর ডিওএইচএস', 'মিরপুর ডিওএইচ', 'mirpur dohs', 'dohs mirpur']],
  ['mirpur 14', ['মিরপুর 14', 'mirpur 14']],
  ['mirpur 13', ['মিরপুর 13', 'mirpur 13']],
  ['mirpur 12', ['মিরপুর 12', 'mirpur 12']],
  ['mirpur 11', ['মিরপুর 11', 'mirpur 11']],
  ['mirpur 10', ['মিরপুর 10', 'mirpur 10']],
  ['mirpur 2', ['মিরপুর 2', 'mirpur 2']],
  ['mirpur 1', ['মিরপুর 1', 'mirpur 1']],
  ['dhanmondi 32', ['ধানমন্ডি 32', 'dhanmondi 32', 'dhanmondi 32 no']],
  ['dhanmondi 27', ['ধানমন্ডি 27', 'dhanmondi 27', 'dhanmondi 27 no']],
  ['dhanmondi 15', ['ধানমন্ডি 15', 'dhanmondi 15', 'dhanmondi 15 no']],
  ['gulshan 1', ['গুলশান 1', 'gulshan 1']],
  ['gulshan 2', ['গুলশান 2', 'gulshan 2']],
  ['banasree', ['বনশ্রী', 'banasree']],
  ['uttara', ['উত্তরা', 'uttara']],
  ['house building', ['হাউজ বিল্ডিং', 'হাউস বিল্ডিং', 'house building']],
  ['azampur', ['আজমপুর', 'azampur']],
  ['rajlakshmi', ['রাজলক্ষ্মী', 'rajlakshmi', 'rajlokkhi']],
  ['jashimuddin', ['জসিমউদ্দিন', 'জসীমউদ্দীন', 'jashimuddin']],
  ['abdullahpur', ['আব্দুল্লাহপুর', 'আবদুল্লাহপুর', 'abdullahpur']],
  ['airport', ['বিমানবন্দর', 'এয়ারপোর্ট', 'এয়ারপোর্ট', 'airport', 'hazrat shahjalal']],
  ['khilkhet', ['খিলক্ষেত', 'khilkhet']],
  ['kuril chourasta', ['কুড়িল চৌরাস্তা', 'কুড়িল চৌরাস্তা', 'kuril chourasta', 'kuril chowrasta']],
  ['kuril bishwa road', ['কুড়িল বিশ্বরোড', 'কুড়িল বিশ্বরোড', 'kuril bishwa road', 'kuril biswa road', 'bishwa road', 'kuril']],
  ['jamuna future park', ['যমুনা ফিউচার পার্ক', 'jamuna future park']],
  ['bashundhara', ['বসুন্ধরা', 'bashundhara']],
  ['notun bazar', ['নতুন বাজার', 'notun bazar', 'natun bazar']],
  ['shahjadpur', ['শাহজাদপুর', 'shahjadpur']],
  ['uttar badda', ['উত্তর বাড্ডা', 'uttar badda']],
  ['madhya badda', ['মধ্য বাড্ডা', 'madhya badda']],
  ['badda link road', ['বাড্ডা লিংক রোড', 'badda link road']],
  ['badda', ['বাড্ডা', 'badda']],
  ['merul', ['মেরুল', 'merul']],
  ['rampura', ['রামপুরা', 'rampura']],
  ['malibagh', ['মালিবাগ', 'malibagh']],
  ['mouchak', ['মৌচাক', 'mouchak']],
  ['moghbazar', ['মগবাজার', 'moghbazar', 'mogbazar']],
  ['motijheel', ['মতিঝিল', 'motijheel', 'shapla chattar']],
  ['gulistan', ['গুলিস্তান', 'gulistan', 'zero point', 'জিরো পয়েন্ট']],
  ['gpo', ['জিপিও', 'gpo']],
  ['paltan', ['পল্টন', 'paltan']],
  ['kakrail', ['কাকরাইল', 'kakrail']],
  ['shahbag', ['শাহবাগ', 'shahbag', 'shahbagh']],
  ['matsya bhaban', ['মৎস্য ভবন', 'matsya bhaban']],
  ['high court', ['হাইকোর্ট', 'high court']],
  ['farmgate', ['ফার্মগেট', 'farmgate']],
  ['khamar bari', ['খামারবাড়ি', 'খামারবাড়ী', 'khamar bari', 'khamarbari']],
  ['kawran bazar', ['কারওয়ান বাজার', 'কাওরান বাজার', 'kawran bazar', 'karwan bazar']],
  ['bangla motor', ['বাংলা মোটর', 'বাংলামোটর', 'banglamotor', 'bangla motor']],
  ['mohakhali', ['মহাখালী', 'mohakhali']],
  ['jahangir gate', ['জাহাঙ্গীর গেট', 'jahangir gate']],
  ['banani', ['বনানী', 'banani']],
  ['kakali', ['কাকলী', 'কাকলি', 'kakali', 'kakoli']],
  ['agargaon', ['আগারগাঁও', 'agargaon']],
  ['bijoy sarani', ['বিজয় সরণি', 'বিজয় সরণি', 'bijoy sarani']],
  ['kazipara', ['কাজীপাড়া', 'কাজীপাড়া', 'kazipara']],
  ['shewrapara', ['শেওড়াপাড়া', 'শেওড়াপাড়া', 'shewrapara']],
  ['gabtoli', ['গাবতলী', 'gabtoli']],
  ['amin bazar', ['আমিনবাজার', 'আমিন বাজার', 'amin bazar']],
  ['technical', ['টেকনিক্যাল', 'technical']],
  ['ansar camp', ['আনসার ক্যাম্প', 'ansar camp']],
  ['sony cinema hall', ['সনি সিনেমা হল', 'সনি হল', 'sony cinema hall', 'sony square']],
  ['kallyanpur', ['কল্যাণপুর', 'kallyanpur', 'kalyanpur']],
  ['shyamoli', ['শ্যামলী', 'shyamoli']],
  ['shishu mela', ['শিশুমেলা', 'শিশু মেলা', 'shishu mela']],
  ['college gate', ['কলেজ গেট', 'college gate']],
  ['asad gate', ['আসাদ গেট', 'asad gate']],
  ['kalabagan', ['কলাবাগান', 'kalabagan']],
  ['science lab', ['সায়েন্স ল্যাব', 'সাইন্স ল্যাব', 'science lab']],
  ['jigatola', ['জিগাতলা', 'jigatola']],
  ['shankar', ['শংকর', 'শঙ্কর', 'shankar']],
  ['new market', ['নিউ মার্কেট', 'new market']],
  ['nilkhet', ['নীলক্ষেত', 'nilkhet']],
  ['azimpur', ['আজিমপুর', 'azimpur']],
  ['mohammadpur', ['মোহাম্মদপুর', 'mohammadpur']],
  ['bosila', ['বসিলা', 'বছিলা', 'bosila']],
  ['jatrabari', ['যাত্রাবাড়ী', 'যাত্রাবাড়ী', 'যাত্রাবাড়ি', 'jatrabari']],
  ['sayedabad', ['সায়েদাবাদ', 'সায়েদাবাদ', 'sayedabad']],
  ['janapath moor', ['জনপথ মোড়', 'জনপথ মোড়', 'janapath moor', 'janapath']],
  ['sadarghat', ['সদরঘাট', 'sadarghat']],
  ['kamalapur', ['কমলাপুর', 'kamalapur']],
  ['khilgaon', ['খিলগাঁও', 'khilgaon']],
  ['mugda', ['মুগদা', 'mugda']],
  ['demra', ['ডেমরা', 'demra']],
  ['staff quarter', ['স্টাফ কোয়ার্টার', 'staff quarter']],
  ['savar', ['সাভার', 'savar']],
  ['hemayetpur', ['হেমায়েতপুর', 'হেমায়েতপুর', 'hemayetpur']],
  ['tongi', ['টঙ্গী', 'tongi']],
  ['gazipur', ['গাজীপুর', 'gazipur', 'gazipur chourasta', 'gazipur chowrasta', 'জয়দেবপুর']],
  ['kalshi', ['কালশী', 'kalshi']],
  ['purobi', ['পূরবী', 'purobi']],
  ['ecb square', ['ইসিবি চত্বর', 'ইসিবি', 'ecb square', 'ecb']],
  ['chankharpul', ['চাঁনখারপুল', 'chankharpul']],
  ['press club', ['প্রেস ক্লাব', 'press club']],
  ['fulbaria', ['ফুলবাড়িয়া', 'ফুলবাড়িয়া', 'fulbaria']],
  ['tsc', ['টিএসসি', 'tsc', 'dhaka university', 'ঢাকা বিশ্ববিদ্যালয়']],
  ['bata signal', ['বাটা সিগন্যাল', 'bata signal']],
  ['katabon', ['কাঁটাবন', 'katabon']],
  ['shahbag', ['শাহবাগ', 'shahbag']],
  ['bashabo', ['বাসাবো', 'bashabo']],
  ['manda', ['মান্ডা', 'manda']],
  ['postogola', ['পোস্তগোলা', 'postogola']],
  ['jurain', ['জুরাইন', 'jurain']],
  ['narayanganj', ['নারায়ণগঞ্জ', 'নারায়ণগঞ্জ', 'narayanganj']],
  ['shanir akhra', ['শনির আখড়া', 'শনির আখড়া', 'shanir akhra']],
  ['signboard', ['সাইনবোর্ড', 'signboard']],
  ['matuail', ['মাতুয়াইল', 'মাতুয়াইল', 'matuail']],
  ['ray saheb bazar', ['রায়সাহেব বাজার', 'রায়সাহেব বাজার', 'ray saheb bazar']],
  ['babubazar', ['বাবুবাজার', 'babubazar']],
  ['keraniganj', ['কেরানীগঞ্জ', 'keraniganj']],
  ['fdc', ['এফডিসি', 'fdc']],
  ['police plaza', ['পুলিশ প্লাজা', 'police plaza']],
  ['gudaraghat', ['গুদারাঘাট', 'gudaraghat']],
  ['60 feet road', ['৬০ ফিট', '60 feet', '60 feet road']],
  ['sher-e-bangla agricultural university', ['শেরেবাংলা কৃষি বিশ্ববিদ্যালয়', 'agricultural university', 'sau']],
  ['shia masjid', ['শিয়া মসজিদ', 'শিয়া মসজিদ', 'shia masjid', 'shia mosque']],
  ['hazaribag', ['হাজারীবাগ', 'hazaribag', 'hazaribagh']],
  ['ati bazar', ['আটিবাজার', 'আটি বাজার', 'ati bazar', 'atibazar']],
  ['dhaka udyan / beribadh', ['ঢাকা উদ্যান', 'বেড়িবাঁধ', 'dhaka udyan', 'beribadh']],
  ['khilgaon railgate', ['খিলগাঁও রেলগেট', 'khilgaon railgate']],
  ['ittefaq moor', ['ইত্তেফাক মোড়', 'ইত্তেফাক', 'ittefaq moor', 'ittefaq']],
  ['mohammadpur bus stand', ['মোহাম্মদপুর বাসস্ট্যান্ড', 'mohammadpur bus stand']],
];

// Deduplicate & pre-normalize canonical keys and synonyms ONCE at module load
const UNIQUE_SYNONYMS: Array<[string, string[]]> = (() => {
  const seen = new Set<string>();
  const out: Array<[string, string[]]> = [];
  for (const [canon, syns] of AREA_SYNONYMS) {
    if (seen.has(canon)) continue;
    seen.add(canon);
    const normSyns = Array.from(new Set(syns.map((s) => normalizeText(s)).filter(Boolean)));
    out.push([canon, normSyns]);
  }
  return out;
})();

const canonicalAreasCache = new Map<string, string[]>();

function matchCanonicalAreas(text: string): string[] {
  const normalized = normalizeText(text);
  if (!normalized) return [];
  const cached = canonicalAreasCache.get(normalized);
  if (cached) return cached;
  const hits: string[] = [];

  for (const [canonical, normSyns] of UNIQUE_SYNONYMS) {
    if (normSyns.some((syn) => matchesWithBoundary(normalized, syn))) {
      hits.push(canonical);
    }
  }
  if (canonicalAreasCache.size < 2000) canonicalAreasCache.set(normalized, hits);
  return hits;
}

function findNearestStopsByCoords(
  lat: number,
  lng: number,
  maxRadiusKm = 1.8,
  maxCount = 2,
  maxDeltaFromBestKm: number | null = 0.45
): Array<{ key: string; distKm: number }> {
  const hits: Array<{ key: string; distKm: number }> = [];
  for (const [key, [sLat, sLng]] of Object.entries(DHAKA_STOP_COORDS)) {
    const d = haversineKm(lat, lng, sLat, sLng);
    if (d <= maxRadiusKm) {
      hits.push({ key, distKm: d });
    }
  }
  hits.sort((a, b) => a.distKm - b.distKm);
  if (hits.length === 0) return [];
  if (maxDeltaFromBestKm === null) {
    return hits.slice(0, maxCount);
  }
  // Keep closest stop + optional second stop only if within maxDeltaFromBestKm of the closest stop
  const best = hits[0].distKm;
  return hits.filter((h, i) => i === 0 || (i < maxCount && h.distKm - best <= maxDeltaFromBestKm));
}

export function getStopCoords(stopName: string): [number, number] | undefined {
  const osmCached = getCachedOsmStop(stopName);
  if (osmCached && osmCached.source === 'osm') {
    return [osmCached.lat, osmCached.lng];
  }
  const norm = normalizeText(stopName);
  const direct = DHAKA_STOP_COORDS[norm] ?? DHAKA_STOP_COORDS[stopName.toLowerCase()];
  if (direct) return direct;
  const canonicals = matchCanonicalAreas(stopName);
  // Prefer the most specific (longest) canonical match when a stop name contains multiple areas
  const sorted = [...canonicals].sort((a, b) => b.length - a.length);
  for (const key of sorted) {
    if (DHAKA_STOP_COORDS[key]) return DHAKA_STOP_COORDS[key];
  }
  return undefined;
}

function getStopWalkDistanceKm(stopName: string, point: LocationPoint): number | undefined {
  const coords = getStopCoords(stopName);
  if (!coords) return undefined;
  return haversineKm(point.lat, point.lng, coords[0], coords[1]);
}

/**
 * Label-first token extraction WITH GPS coordinate fallback:
 * 1) If label explicitly names a known Dhaka stop (e.g. "মিরপুর ১০"), lock strictly to it!
 * 2) Otherwise (GPS "আপনার অবস্থান", dropped pin, school/office/hospital POI), snap strictly
 *    to the closest real bus stop(s) within 1.8 km using GPS coordinates!
 * 3) Fallback to address synonyms only if coordinates are outside known stop coverage.
 */
function extractTokens(point: LocationPoint): { tokens: string[]; usedGps: boolean } {
  const isGenericLabel =
    point.source === 'gps' ||
    point.source === 'pin' ||
    /^(your location|আপনার অবস্থান|dropped pin|পিন করা জায়গা)/i.test(point.label.trim());

  if (!isGenericLabel) {
    const labelHits = matchCanonicalAreas(point.label);
    if (labelHits.length > 0) {
      return { tokens: Array.from(new Set(labelHits)), usedGps: false };
    }
  }

  // Snap via real GPS coordinates for "Your location", pins, or POIs (schools, offices, hospitals)
  const nearest = findNearestStopsByCoords(point.lat, point.lng, 1.8, 2);
  if (nearest.length > 0) {
    return { tokens: nearest.map((n) => n.key), usedGps: true };
  }

  // Address fallback for outer Dhaka POIs
  const addrHits = matchCanonicalAreas(point.address ?? '');
  if (addrHits.length > 0) {
    return { tokens: Array.from(new Set(addrHits)), usedGps: false };
  }

  const cleanLabel = normalizeText(point.label);
  if (!isGenericLabel && cleanLabel.length >= 4 && !/^\d/.test(cleanLabel)) {
    return { tokens: [cleanLabel], usedGps: false };
  }
  return { tokens: [], usedGps: false };
}

function findExactStopIndex(stops: string[], tokens: string[]): number {
  if (tokens.length === 0) return -1;

  for (let i = 0; i < stops.length; i++) {
    const s = normalizeText(stops[i]);
    if (!s) continue;
    for (const tok of tokens) {
      if (s === tok) return i;
    }
  }

  for (let i = 0; i < stops.length; i++) {
    const s = normalizeText(stops[i]);
    if (!s || s.length < 3) continue;
    for (const tok of tokens) {
      if (matchesWithBoundary(s, tok)) return i;
    }
  }

  return -1;
}

function buildAccessLeg(
  distKm: number | undefined,
  stopName: string,
  fares: FaresConfig
): AccessLeg | undefined {
  if (distKm === undefined || distKm < 0.16) return undefined;
  // Realistic road factor (~1.18x straight-line)
  const roadKm = Number((distKm * 1.18).toFixed(2));
  if (roadKm <= 1.1) {
    return {
      mode: 'walk',
      distKm: roadKm,
      durationMin: Math.max(2, Math.round((roadKm / 4.5) * 60)),
      fare: 0,
      stopName,
    };
  }
  const mode: 'rickshaw' | 'e_rickshaw' | 'cng' =
    roadKm <= 2.4 ? 'rickshaw' : roadKm <= 3.6 ? 'e_rickshaw' : 'cng';
  const speedKmh = mode === 'cng' ? 20 : mode === 'e_rickshaw' ? 12 : 9.5;
  const rule =
    fares.vehicles.find((v) => v.id === mode) ??
    fares.vehicles.find((v) => v.id === 'rickshaw');
  const durationMin = Math.max(4, Math.round((roadKm / speedKmh) * 60));
  const fare = rule
    ? calculateSimpleFareForRule(rule, roadKm, durationMin).fare
    : Math.max(20, Math.round(roadKm * 20));
  return {
    mode,
    distKm: roadKm,
    durationMin,
    fare,
    stopName,
  };
}

export function resolveWaterTaxiFare(fromStop: string, toStop: string, fares: FaresConfig): number {
  const fromNorm = normalizeText(fromStop);
  const toNorm = normalizeText(toStop);
  const svc = fares.otherServices?.find((s) => s.id === 'hatirjheel_water_taxi');
  const table = Array.isArray(svc?.routes_bdt)
    ? (svc.routes_bdt as Array<{ origin?: string; destination?: string; fare_bdt?: number }>)
    : [];

  for (const row of table) {
    const o = normalizeText(String(row.origin ?? ''));
    const d = normalizeText(String(row.destination ?? ''));
    const hitForward = fromNorm.includes(o.split(' ')[0]) && toNorm.includes(d.split(' ')[0]);
    const hitReverse = fromNorm.includes(d.split(' ')[0]) && toNorm.includes(o.split(' ')[0]);
    if ((hitForward || hitReverse) && typeof row.fare_bdt === 'number') {
      return row.fare_bdt;
    }
  }
  const hasGulshan = fromNorm.includes('gulshan') || toNorm.includes('gulshan');
  const hasFdc = fromNorm.includes('fdc') || toNorm.includes('fdc') || fromNorm.includes('kawran') || toNorm.includes('kawran');
  if (hasGulshan && hasFdc) return 30;
  if (fromNorm.includes('police plaza') && hasFdc) return 25;
  if (toNorm.includes('police plaza') && hasFdc) return 25;
  return 20;
}

export function resolveLagunaFare(distKm: number): number {
  if (distKm <= 1.5) return 10;
  if (distKm <= 3.0) return 15;
  if (distKm <= 5.0) return 20;
  return 25;
}

function normalizeChartStopKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ')
    .trim();
}

function resolveOfficialBusChartFare(
  fromStop: string,
  toStop: string,
  directoryStopCount: number,
  fares: FaresConfig
): number | null {
  const fromNorm = normalizeChartStopKey(fromStop);
  const toNorm = normalizeChartStopKey(toStop);
  if (!fromNorm || !toNorm || fromNorm === toNorm) return null;

  let bestFare: number | null = null;
  let bestScore = Infinity;

  for (const route of fares.busRoutes) {
    if (!route.fareMatrix || route.fareMatrix.length === 0) continue;
    if (route.serviceType && route.serviceType !== 'bus_non_ac') continue;

    let oIdx = -1;
    let dIdx = -1;
    for (let i = 0; i < route.stops.length; i++) {
      const s = route.stops[i];
      const candidates = [s.name, s.nameBn, ...(s.aliases ?? [])]
        .filter((x): x is string => Boolean(x))
        .map(normalizeChartStopKey);
      if (oIdx === -1 && candidates.some((c) => c === fromNorm || (c.length >= 5 && (c.includes(fromNorm) || fromNorm.includes(c))))) {
        oIdx = i;
      }
      if (dIdx === -1 && candidates.some((c) => c === toNorm || (c.length >= 5 && (c.includes(toNorm) || toNorm.includes(c))))) {
        dIdx = i;
      }
      if (oIdx !== -1 && dIdx !== -1) break;
    }

    if (oIdx === -1 || dIdx === -1 || oIdx === dIdx) continue;
    const matrixFare = lookupFareFromMatrix(route.fareMatrix, oIdx, dIdx);
    if (matrixFare === null) continue;

    const chartStopCount = Math.abs(dIdx - oIdx);
    const score = Math.abs(chartStopCount - directoryStopCount) * 10 + chartStopCount;
    if (score < bestScore) {
      bestScore = score;
      bestFare = Math.round(matrixFare);
    }
  }

  return bestFare;
}

function buildMatchedBusObject(
  bus: DhakaDirectoryBus,
  oIdx: number,
  dIdx: number,
  origin: LocationPoint,
  destination: LocationPoint,
  fares: FaresConfig,
  estBusKm: number,
  nonAcRule: FaresConfig['vehicles'][number] | undefined,
  acRule: FaresConfig['vehicles'][number] | undefined
): MatchedDirectoryBus {
  const isForward = oIdx < dIdx;
  const start = Math.min(oIdx, dIdx);
  const end = Math.max(oIdx, dIdx);
  const slice = bus.stops.slice(start, end + 1);
  const bnSource = Array.isArray(bus.stops_bn) && bus.stops_bn.length === bus.stops.length ? bus.stops_bn : bus.stops;
  const sliceBn = bnSource.slice(start, end + 1);
  if (!isForward) {
    slice.reverse();
    sliceBn.reverse();
  }

  const busTerminalName = isForward ? bus.stops[bus.stops.length - 1] : bus.stops[0];
  const isTerminalEnd = isForward ? dIdx === bus.stops.length - 1 : dIdx === 0;

  const fromStop = slice[0];
  const toStop = slice[slice.length - 1];
  const fromStopBn = sliceBn[0] || fromStop;
  const toStopBn = sliceBn[sliceBn.length - 1] || toStop;

  const mode = getDirectoryItemMode(bus);
  const isAc = mode === 'bus' && /\bac\b|air[- ]?con/i.test(`${bus.en} ${bus.svc ?? ''}`);
  let fare = 10;
  if (mode === 'water_taxi') {
    fare = resolveWaterTaxiFare(fromStop, toStop, fares);
  } else if (mode === 'laguna') {
    fare = resolveLagunaFare(estBusKm);
  } else {
    const rule = isAc ? acRule : nonAcRule;
    const estMin = Math.max(8, Math.round(estBusKm * 4));
    const chartFare =
      !isAc ? resolveOfficialBusChartFare(fromStop, toStop, slice.length - 1, fares) : null;
    if (chartFare !== null) {
      fare = Math.max(rule?.minFare ?? 10, chartFare);
    } else {
      fare = rule
        ? calculateSimpleFareForRule(rule, estBusKm, estMin).fare
        : Math.max(10, Math.round(estBusKm * 2.7));
    }
  }

  const originWalkKm = getStopWalkDistanceKm(fromStop, origin);
  const destWalkKm = getStopWalkDistanceKm(toStop, destination);
  const originAccess = buildAccessLeg(originWalkKm, fromStop, fares);
  const destAccess = buildAccessLeg(destWalkKm, toStop, fares);
  const totalFare = fare + (originAccess?.fare ?? 0) + (destAccess?.fare ?? 0);

  return {
    bus,
    mode,
    fromStop,
    toStop,
    fromStopBn,
    toStopBn,
    stopsBetween: slice,
    stopsBetweenBn: sliceBn,
    stopCount: Math.max(1, slice.length - 1),
    estimatedFare: fare,
    totalFare,
    isAc,
    isTerminalEnd,
    busTerminalName,
    originWalkKm,
    destWalkKm,
    originAccess,
    destAccess,
  };
}

export function matchDirectoryBusesForTrip(
  origin: LocationPoint | null,
  destination: LocationPoint | null,
  fares: FaresConfig,
  roadDistanceKm: number,
  busList: DhakaDirectoryBus[] = activeBuses,
  allowedModes: DirectoryTransitMode[] = ['bus']
): MatchedDirectoryBus[] {
  if (!origin || !destination) return [];

  const oInfo = extractTokens(origin);
  const dInfo = extractTokens(destination);
  if (oInfo.tokens.length === 0 || dInfo.tokens.length === 0) return [];

  if (
    oInfo.tokens.length === 1 &&
    dInfo.tokens.length === 1 &&
    oInfo.tokens[0] === dInfo.tokens[0]
  ) {
    return [];
  }

  const nonAcRule =
    fares.vehicles.find((v) => v.id === 'bus_non_ac') ??
    fares.vehicles.find((v) => v.category === 'bus') ??
    fares.vehicles[0];
  const acRule = fares.vehicles.find((v) => v.id === 'bus_ac') ?? nonAcRule;

  const estKm = roadDistanceKm > 0.4 ? roadDistanceKm : 5;

  const matches: MatchedDirectoryBus[] = [];
  const seenBus = new Set<string>();

  for (const bus of busList) {
    if (!allowedModes.includes(getDirectoryItemMode(bus))) continue;
    const oIdx = findExactStopIndex(bus.stops, oInfo.tokens);
    const dIdx = findExactStopIndex(bus.stops, dInfo.tokens);
    // Strict guard: never index outside bus.stops!
    if (oIdx < 0 || dIdx < 0 || oIdx >= bus.stops.length || dIdx >= bus.stops.length || oIdx === dIdx) {
      continue;
    }

    const dedupeKey = bus.en.toLowerCase();
    if (seenBus.has(dedupeKey)) continue;
    seenBus.add(dedupeKey);

    matches.push(
      buildMatchedBusObject(bus, oIdx, dIdx, origin, destination, fares, estKm, nonAcRule, acRule)
    );
  }

  return matches.sort((a, b) => a.stopCount - b.stopCount);
}

/**
 * Smart Google Maps-style access search:
 * When walking 300–650m or taking a short rickshaw (0.65–2.2km) to a nearby main corridor stop
 * unlocks a direct bus without detouring, return those options with exact door-to-door steps!
 */
export function findAccessBridgeBusesForTrip(
  origin: LocationPoint | null,
  destination: LocationPoint | null,
  fares: FaresConfig,
  roadDistanceKm: number,
  excludeBusNames: Set<string>,
  busList: DhakaDirectoryBus[] = activeBuses,
  allowedModes: DirectoryTransitMode[] = ['bus'],
  maxRadiusKm = 2.2
): MatchedDirectoryBus[] {
  if (!origin || !destination) return [];
  const crowKm = haversineKm(origin.lat, origin.lng, destination.lat, destination.lng);
  if (crowKm < 1.2) return [];

  const nearOrigins = findNearestStopsByCoords(origin.lat, origin.lng, maxRadiusKm, 8, null);
  const nearDests = findNearestStopsByCoords(destination.lat, destination.lng, maxRadiusKm, 8, null);
  if (nearOrigins.length === 0 || nearDests.length === 0) return [];

  const oTokens = nearOrigins.map((n) => n.key);
  const dTokens = nearDests.map((n) => n.key);

  const nonAcRule =
    fares.vehicles.find((v) => v.id === 'bus_non_ac') ??
    fares.vehicles.find((v) => v.category === 'bus') ??
    fares.vehicles[0];
  const acRule = fares.vehicles.find((v) => v.id === 'bus_ac') ?? nonAcRule;

  const estDirectKm = roadDistanceKm > 0.5 ? roadDistanceKm : crowKm * 1.25;
  const maxAllowedKm = Math.max(estDirectKm * 1.38 + 1.2, crowKm * 1.7 + 1.4);

  const results: MatchedDirectoryBus[] = [];
  const seen = new Set<string>(Array.from(excludeBusNames).map((n) => n.toLowerCase()));

  const findClosestStopIndex = (stops: string[], tokens: string[], target: LocationPoint): number => {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < stops.length; i++) {
      const s = normalizeText(stops[i]);
      if (!s || s.length < 3) continue;
      if (!tokens.some((tok) => s === tok || matchesWithBoundary(s, tok))) continue;
      const d = getStopWalkDistanceKm(stops[i], target) ?? Infinity;
      if (bestIdx === -1 || d < bestDist) {
        bestIdx = i;
        bestDist = d;
      }
    }
    return bestIdx;
  };

  for (const bus of busList) {
    if (!allowedModes.includes(getDirectoryItemMode(bus))) continue;
    const dedupeKey = bus.en.toLowerCase();
    if (seen.has(dedupeKey)) continue;

    const oIdx = findClosestStopIndex(bus.stops, oTokens, origin);
    const dIdx = findClosestStopIndex(bus.stops, dTokens, destination);
    if (oIdx < 0 || dIdx < 0 || oIdx >= bus.stops.length || dIdx >= bus.stops.length || oIdx === dIdx) {
      continue;
    }

    const fromStop = bus.stops[oIdx];
    const toStop = bus.stops[dIdx];
    const oGap = getStopWalkDistanceKm(fromStop, origin) ?? 0;
    const dGap = getStopWalkDistanceKm(toStop, destination) ?? 0;
    const busCrow = (() => {
      const a = getStopCoords(fromStop);
      const b = getStopCoords(toStop);
      return a && b ? haversineKm(a[0], a[1], b[0], b[1]) : crowKm;
    })();

    // Strict detour guard: access + bus + egress must not exceed maxAllowedKm
    if (oGap + busCrow + dGap > maxAllowedKm) continue;
    // Skip silly suggestions where walking/rickshaw is longer than the bus ride itself
    if (oGap + dGap > Math.max(1.5, busCrow * 0.85)) continue;

    const busEstKm = Math.max(1, busCrow * 1.2);
    seen.add(dedupeKey);
    results.push(
      buildMatchedBusObject(bus, oIdx, dIdx, origin, destination, fares, busEstKm, nonAcRule, acRule)
    );
  }

  return results
    .sort((a, b) => {
      const gapA = (a.originWalkKm ?? 0) + (a.destWalkKm ?? 0);
      const gapB = (b.originWalkKm ?? 0) + (b.destWalkKm ?? 0);
      return gapA - gapB || a.stopCount - b.stopCount;
    })
    .slice(0, 4);
}

const MAJOR_HUBS = [
  'farmgate',
  'shahbag',
  'paltan',
  'gulistan',
  'motijheel',
  'mohakhali',
  'mirpur 10',
  'technical',
  'science lab',
  'kuril bishwa road',
  'rampura bridge',
  'notun bazar',
  'jatrabari',
  'sayedabad',
  'banani',
];

/**
 * Finds clean 1-transfer (2-bus) routes via major Dhaka transit hubs when no direct bus exists.
 */
export function findTransferBusesForTrip(
  origin: LocationPoint | null,
  destination: LocationPoint | null,
  fares: FaresConfig,
  roadDistanceKm: number,
  busList: DhakaDirectoryBus[] = activeBuses
): TransferDirectoryRoute[] {
  if (!origin || !destination) return [];
  const oInfo = extractTokens(origin);
  const dInfo = extractTokens(destination);
  if (oInfo.tokens.length === 0 || dInfo.tokens.length === 0) return [];

  const nonAcRule =
    fares.vehicles.find((v) => v.id === 'bus_non_ac') ??
    fares.vehicles.find((v) => v.category === 'bus') ??
    fares.vehicles[0];
  const acRule = fares.vehicles.find((v) => v.id === 'bus_ac') ?? nonAcRule;
  const crowKm = haversineKm(origin.lat, origin.lng, destination.lat, destination.lng);
  const estTotalKm = roadDistanceKm > 1 ? roadDistanceKm : Math.max(2, crowKm * 1.25);
  // Strict detour guard: never suggest combos that loop far away!
  const maxAllowedKm = Math.max(estTotalKm * 1.32 + 1.0, crowKm * 1.65 + 1.2);

  const candidates: TransferDirectoryRoute[] = [];
  const seenPairs = new Set<string>();

  for (const hub of MAJOR_HUBS) {
    if (oInfo.tokens.includes(hub) || dInfo.tokens.includes(hub)) continue;

    // Geographic detour check right up front using hub coordinates!
    const hubCoords = DHAKA_STOP_COORDS[hub];
    if (hubCoords) {
      const leg1Crow = haversineKm(origin.lat, origin.lng, hubCoords[0], hubCoords[1]);
      const leg2Crow = haversineKm(hubCoords[0], hubCoords[1], destination.lat, destination.lng);
      if (leg1Crow + leg2Crow > maxAllowedKm) continue;
    }

    let bestLeg1: MatchedDirectoryBus | null = null;
    let bestLeg2: MatchedDirectoryBus | null = null;

    for (const bus of busList) {
      if (getDirectoryItemMode(bus) !== 'bus') continue;
      const oIdx = findExactStopIndex(bus.stops, oInfo.tokens);
      const hIdx = findExactStopIndex(bus.stops, [hub]);
      const dIdx = findExactStopIndex(bus.stops, dInfo.tokens);

      if (oIdx !== -1 && hIdx !== -1 && oIdx !== hIdx) {
        const count = Math.abs(hIdx - oIdx);
        if (!bestLeg1 || count < bestLeg1.stopCount) {
          const isFwd = oIdx < hIdx;
          const s = Math.min(oIdx, hIdx);
          const e = Math.max(oIdx, hIdx);
          const slice = bus.stops.slice(s, e + 1);
          const bnSrc = Array.isArray(bus.stops_bn) && bus.stops_bn.length === bus.stops.length ? bus.stops_bn : bus.stops;
          const sliceBn = bnSrc.slice(s, e + 1);
          if (!isFwd) { slice.reverse(); sliceBn.reverse(); }
          const isAc = /\bac\b|air[- ]?con/i.test(`${bus.en} ${bus.svc ?? ''}`);
          bestLeg1 = {
            bus,
            mode: 'bus',
            fromStop: slice[0],
            toStop: slice[slice.length - 1],
            fromStopBn: sliceBn[0] || slice[0],
            toStopBn: sliceBn[sliceBn.length - 1] || slice[slice.length - 1],
            stopsBetween: slice,
            stopsBetweenBn: sliceBn,
            stopCount: count,
            estimatedFare: 0,
            totalFare: 0,
            isAc,
            isTerminalEnd: isFwd ? hIdx === bus.stops.length - 1 : hIdx === 0,
            busTerminalName: isFwd ? bus.stops[bus.stops.length - 1] : bus.stops[0],
          };
        }
      }

      if (hIdx !== -1 && dIdx !== -1 && hIdx !== dIdx) {
        const count = Math.abs(dIdx - hIdx);
        if (!bestLeg2 || count < bestLeg2.stopCount) {
          const isFwd = hIdx < dIdx;
          const s = Math.min(hIdx, dIdx);
          const e = Math.max(hIdx, dIdx);
          const slice = bus.stops.slice(s, e + 1);
          const bnSrc = Array.isArray(bus.stops_bn) && bus.stops_bn.length === bus.stops.length ? bus.stops_bn : bus.stops;
          const sliceBn = bnSrc.slice(s, e + 1);
          if (!isFwd) { slice.reverse(); sliceBn.reverse(); }
          const isAc = /\bac\b|air[- ]?con/i.test(`${bus.en} ${bus.svc ?? ''}`);
          bestLeg2 = {
            bus,
            mode: 'bus',
            fromStop: slice[0],
            toStop: slice[slice.length - 1],
            fromStopBn: sliceBn[0] || slice[0],
            toStopBn: sliceBn[sliceBn.length - 1] || slice[slice.length - 1],
            stopsBetween: slice,
            stopsBetweenBn: sliceBn,
            stopCount: count,
            estimatedFare: 0,
            totalFare: 0,
            isAc,
            isTerminalEnd: isFwd ? dIdx === bus.stops.length - 1 : dIdx === 0,
            busTerminalName: isFwd ? bus.stops[bus.stops.length - 1] : bus.stops[0],
          };
        }
      }
    }

    if (!bestLeg1 || !bestLeg2) continue;
    if (bestLeg1.bus.en.toLowerCase() === bestLeg2.bus.en.toLowerCase()) continue;

    // Prevent fake teleports like "Mohakhali" -> "Mogbazar Mohakhali" or "Technical" -> "Shyamoli"
    const stop1Norm = normalizeText(bestLeg1.toStop);
    const stop2Norm = normalizeText(bestLeg2.fromStop);
    if (stop1Norm !== stop2Norm) {
      const c1 = getStopCoords(bestLeg1.toStop);
      const c2 = getStopCoords(bestLeg2.fromStop);
      const hubGapKm = c1 && c2 ? haversineKm(c1[0], c1[1], c2[0], c2[1]) : Infinity;
      if (hubGapKm > 0.35) continue;
    }

    const pairKey = `${bestLeg1.bus.en}|${bestLeg2.bus.en}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const totalStops = bestLeg1.stopCount + bestLeg2.stopCount;
    const leg1StopCoordsA = getStopCoords(bestLeg1.fromStop);
    const leg1StopCoordsB = getStopCoords(bestLeg1.toStop);
    const leg2StopCoordsA = getStopCoords(bestLeg2.fromStop);
    const leg2StopCoordsB = getStopCoords(bestLeg2.toStop);
    const km1 =
      leg1StopCoordsA && leg1StopCoordsB
        ? Math.max(1, haversineKm(leg1StopCoordsA[0], leg1StopCoordsA[1], leg1StopCoordsB[0], leg1StopCoordsB[1]) * 1.2)
        : hubCoords
          ? Math.max(1, haversineKm(origin.lat, origin.lng, hubCoords[0], hubCoords[1]) * 1.2)
          : Math.max(1, (estTotalKm * bestLeg1.stopCount) / totalStops);
    const km2 =
      leg2StopCoordsA && leg2StopCoordsB
        ? Math.max(1, haversineKm(leg2StopCoordsA[0], leg2StopCoordsA[1], leg2StopCoordsB[0], leg2StopCoordsB[1]) * 1.2)
        : hubCoords
          ? Math.max(1, haversineKm(hubCoords[0], hubCoords[1], destination.lat, destination.lng) * 1.2)
          : Math.max(1, estTotalKm - km1);

    if (km1 + km2 > maxAllowedKm) continue;

    const rule1 = bestLeg1.isAc ? acRule : nonAcRule;
    const rule2 = bestLeg2.isAc ? acRule : nonAcRule;
    bestLeg1.estimatedFare = rule1
      ? calculateSimpleFareForRule(rule1, km1, Math.round(km1 * 4)).fare
      : 10;
    bestLeg2.estimatedFare = rule2
      ? calculateSimpleFareForRule(rule2, km2, Math.round(km2 * 4)).fare
      : 10;
    bestLeg1.totalFare = bestLeg1.estimatedFare;
    bestLeg2.totalFare = bestLeg2.estimatedFare;

    candidates.push({
      id: `xfer-${hub}-${bestLeg1.bus.en}-${bestLeg2.bus.en}`,
      transferStop: bestLeg1.toStop,
      leg1: bestLeg1,
      leg2: bestLeg2,
      totalStops,
      totalEstimatedFare: bestLeg1.estimatedFare + bestLeg2.estimatedFare,
    });
  }

  return candidates.sort((a, b) => a.totalStops - b.totalStops).slice(0, 5);
}

export function searchDirectoryBuses(
  query: string,
  busList: DhakaDirectoryBus[] = activeBuses
): DhakaDirectoryBus[] {
  const q = query.trim().toLowerCase();
  if (!q) return busList;
  const qNorm = normalizeText(q);
  return busList.filter((b) => {
    if (b.en.toLowerCase().includes(q) || b.bn.toLowerCase().includes(q)) return true;
    if (b.svc && b.svc.toLowerCase().includes(q)) return true;
    return b.stops.some((s) => normalizeText(s).includes(qNorm));
  });
}
