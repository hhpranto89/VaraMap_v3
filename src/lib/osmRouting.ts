import { buildStraightLineFallback } from './fareEngine';
import type { LocationPoint, RouteGeometryData, RoutingGroup } from '../types/fares';

interface OsrmStep {
  name?: string;
  ref?: string;
}

interface OsrmLeg {
  distance?: number;
  duration?: number;
  steps?: OsrmStep[];
}

interface OsrmRoute {
  distance: number;
  duration: number;
  legs?: OsrmLeg[];
  geometry?: {
    type: string;
    coordinates: Array<[number, number]>;
  };
}

interface OsrmResponse {
  code?: string;
  routes?: OsrmRoute[];
}

function extractRoadNamesFromLegs(legs?: OsrmLeg[]): string[] {
  if (!legs || legs.length === 0) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const leg of legs) {
    for (const step of leg.steps ?? []) {
      const raw = (step.name ?? '').trim();
      if (!raw || raw.length < 2) continue;
      const key = raw.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(raw);
      if (out.length >= 16) return out;
    }
  }
  return out;
}

function buildBoundsFromPath(
  path: Array<{ lat: number; lng: number }>
): RouteGeometryData['bounds'] {
  if (path.length === 0) return null;
  let north = -Infinity;
  let south = Infinity;
  let east = -Infinity;
  let west = Infinity;
  for (const p of path) {
    if (p.lat > north) north = p.lat;
    if (p.lat < south) south = p.lat;
    if (p.lng > east) east = p.lng;
    if (p.lng < west) west = p.lng;
  }
  return { north, south, east, west };
}

async function fetchOsrmRoutes(
  baseUrl: string,
  origin: LocationPoint,
  destination: LocationPoint,
  group: RoutingGroup,
  travelModeUsed: string,
  timeoutMs = 8000
): Promise<RouteGeometryData> {
  const coords = `${origin.lng.toFixed(6)},${origin.lat.toFixed(6)};${destination.lng.toFixed(6)},${destination.lat.toFixed(6)}`;
  const url = `${baseUrl}/${coords}?overview=full&geometries=geojson&alternatives=3&steps=true`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`OSRM HTTP ${res.status}`);
    }
    const json = (await res.json()) as OsrmResponse;
    if (json.code !== 'Ok' || !json.routes || json.routes.length === 0) {
      throw new Error('No OSRM route found');
    }

    // ALWAYS sort ascending by road distance and pick the shortest/closest route
    const sorted = [...json.routes].sort((a, b) => a.distance - b.distance);
    const closest = sorted[0];

    const toLatLngPath = (r: OsrmRoute) =>
      (r.geometry?.coordinates ?? []).map(([lng, lat]) => ({ lat, lng }));

    const mainPath = toLatLngPath(closest);
    const alternatives = sorted.slice(1).map((alt) => ({
      distanceMeters: alt.distance,
      durationMillis: Math.round(alt.duration * 1000),
      path: toLatLngPath(alt),
    }));

    return {
      routingGroup: group,
      travelModeUsed,
      distanceMeters: Math.round(closest.distance),
      durationMillis: Math.round(closest.duration * 1000),
      path: mainPath,
      bounds: buildBoundsFromPath(mainPath),
      isEstimatedFallback: false,
      alternatives,
      isClosestSelected: true,
      roadNames: extractRoadNamesFromLegs(closest.legs),
    };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Fetches the strictly shortest direct road route using Valhalla (`shortest: true`).
 * Unlike OSRM (which optimizes for fastest highway/flyover time and often loops around),
 * Valhalla's `shortest: true` minimizes actual road distance along legal connecting streets.
 */
async function fetchValhallaDirectRoute(
  origin: LocationPoint,
  destination: LocationPoint,
  costing: 'auto' | 'bicycle',
  group: RoutingGroup,
  travelModeUsed: string,
  timeoutMs = 6000
): Promise<RouteGeometryData | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const costingOptions =
    costing === 'auto'
      ? {
          auto: {
            shortest: true,
            use_tolls: 0.0,
            use_ferry: 0.0,
            service_penalty: 5000,
            use_living_streets: 0.1,
            ignore_closures: true,
          },
        }
      : {
          bicycle: {
            shortest: true,
            use_ferry: 0.0,
            use_roads: 0.5,
            bicycle_type: 'City',
            ignore_closures: true,
          },
        };

  try {
    const res = await fetch('https://valhalla1.openstreetmap.de/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        locations: [
          { lat: Number(origin.lat.toFixed(6)), lon: Number(origin.lng.toFixed(6)), type: 'break' },
          {
            lat: Number(destination.lat.toFixed(6)),
            lon: Number(destination.lng.toFixed(6)),
            type: 'break',
          },
        ],
        costing,
        costing_options: costingOptions,
        directions_options: { units: 'kilometers' },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      trip?: {
        summary?: { length?: number; time?: number };
        legs?: ValhallaLeg[];
      };
    };
    const legs = json.trip?.legs;
    const summary = json.trip?.summary;
    if (!legs || legs.length === 0 || typeof summary?.length !== 'number') return null;

    const path: Array<{ lat: number; lng: number }> = [];
    const roadNames: string[] = [];
    const seen = new Set<string>();
    for (const leg of legs) {
      if (leg.shape) {
        appendUniquePath(path, decodePolyline6(leg.shape));
      }
      for (const m of leg.maneuvers ?? []) {
        for (const sn of m.street_names ?? []) {
          const clean = sn.trim();
          if (!clean) continue;
          const lk = clean.toLowerCase();
          if (!seen.has(lk)) {
            seen.add(lk);
            roadNames.push(clean);
          }
        }
      }
    }
    if (path.length < 2) return null;
    const distMeters = Math.round(summary.length * 1000);
    const durMillis = Math.max(60_000, Math.round((summary.time ?? summary.length * 180) * 1000));
    return {
      routingGroup: group,
      travelModeUsed,
      distanceMeters: distMeters,
      durationMillis: durMillis,
      path,
      bounds: buildBoundsFromPath(path),
      isEstimatedFallback: false,
      alternatives: [],
      isClosestSelected: true,
      roadNames: roadNames.slice(0, 16),
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function pickShortestValidRoute(
  candidates: Array<RouteGeometryData | null>,
  origin: LocationPoint,
  destination: LocationPoint
): RouteGeometryData | null {
  const straightM = distanceMeters(origin, destination);
  const valid = candidates.filter(
    (c): c is RouteGeometryData =>
      Boolean(
        c &&
          !c.isEstimatedFallback &&
          c.path.length >= 2 &&
          c.distanceMeters > 0 &&
          c.distanceMeters >= straightM * 0.75
      )
  );
  if (valid.length === 0) return null;
  valid.sort((a, b) => a.distanceMeters - b.distanceMeters);
  const best = valid[0];
  const mergedAlts = [
    ...(best.alternatives ?? []),
    ...valid
      .slice(1)
      .filter((other) => Math.abs(other.distanceMeters - best.distanceMeters) >= 120)
      .map((other) => ({
        distanceMeters: other.distanceMeters,
        durationMillis: other.durationMillis,
        path: other.path,
      })),
  ];
  return {
    ...best,
    alternatives: mergedAlts.slice(0, 2),
    isClosestSelected: true,
  };
}

/**
 * Computes direct shortest road routes for DRIVING, TWO_WHEELER, and LOCAL
 * using 100% free OpenStreetMap routing servers (Valhalla `shortest: true` + OSRM `alternatives=3`).
 * Always compares candidates and picks the strictly shortest valid direct road distance.
 */
export async function computeAllOsmRoutes(
  origin: LocationPoint,
  destination: LocationPoint
): Promise<Record<RoutingGroup, RouteGeometryData>> {
  const driveOsrmTask = fetchOsrmRoutes(
    'https://router.project-osrm.org/route/v1/driving',
    origin,
    destination,
    'DRIVING',
    'OSRM_DRIVING',
    5500
  ).catch(() =>
    fetchOsrmRoutes(
      'https://routing.openstreetmap.de/routed-car/route/v1/driving',
      origin,
      destination,
      'DRIVING',
      'OSM_CAR',
      5500
    ).catch(() => null)
  );

  const driveValhallaTask = fetchValhallaDirectRoute(
    origin,
    destination,
    'auto',
    'DRIVING',
    'VALHALLA_SHORTEST_AUTO',
    6000
  );

  const localOsrmTask = fetchOsrmRoutes(
    'https://routing.openstreetmap.de/routed-bike/route/v1/driving',
    origin,
    destination,
    'LOCAL',
    'OSM_BIKE_LOCAL',
    5500
  )
    .then((r) => ({
      ...r,
      durationMillis: Math.max(60_000, Math.round(r.durationMillis * 1.25)),
    }))
    .catch(() => null);

  const localValhallaTask = fetchValhallaDirectRoute(
    origin,
    destination,
    'bicycle',
    'LOCAL',
    'VALHALLA_SHORTEST_LOCAL',
    6000
  ).then((r) =>
    r
      ? {
          ...r,
          durationMillis: Math.max(60_000, Math.round((r.distanceMeters / 1000 / 11) * 3600_000)),
        }
      : null
  );

  const [driveOsrm, driveValhalla, localOsrm, localValhalla] = await Promise.all([
    driveOsrmTask,
    driveValhallaTask,
    localOsrmTask,
    localValhallaTask,
  ]);

  const driveRoute =
    pickShortestValidRoute([driveValhalla, driveOsrm], origin, destination) ??
    buildStraightLineFallback(origin, destination, 'DRIVING');

  const twoWheelerRoute: RouteGeometryData = {
    ...driveRoute,
    routingGroup: 'TWO_WHEELER',
    travelModeUsed: driveRoute.isEstimatedFallback
      ? 'ESTIMATED_ROAD'
      : 'OSM_TWO_WHEELER_SHORTEST',
    durationMillis: Math.max(60_000, Math.round(driveRoute.durationMillis * 0.82)),
  };

  // For Rickshaw / E-Rickshaw / Local, pick strictly the shortest valid direct route (comparing local bike + driving)
  const localRoute: RouteGeometryData =
    pickShortestValidRoute([localValhalla, localOsrm, driveRoute], origin, destination) ?? {
      ...driveRoute,
      routingGroup: 'LOCAL',
      travelModeUsed: driveRoute.isEstimatedFallback
        ? 'ESTIMATED_ROAD'
        : 'OSM_LOCAL_REF',
      durationMillis: Math.max(
        60_000,
        Math.round((driveRoute.distanceMeters / 1000 / 10) * 3600_000)
      ),
    };

  return {
    DRIVING: driveRoute,
    TWO_WHEELER: twoWheelerRoute,
    LOCAL: localRoute,
  };
}

export type RoadSnapProfile = 'bus' | 'driving' | 'local' | 'walk';

export interface OsrmSnapResult {
  path: Array<{ lat: number; lng: number }>;
  snappedStart: { lat: number; lng: number };
  snappedEnd: { lat: number; lng: number };
  snappedWaypoints?: Array<{ lat: number; lng: number }>;
  roadNames?: string[];
  hadMedianFix?: boolean;
}

const ROAD_SNAP_STORAGE_KEY = 'varamap_road_snaps_v7';
const MAX_MEM_SNAP_CACHE = 300;
const MAX_PERSISTED_SNAP_CACHE = 80;

const roadSnapCache = new Map<string, OsrmSnapResult>();
const roadSnapInFlight = new Map<string, Promise<OsrmSnapResult>>();
let snapCacheHydrated = false;
let persistTimer: number | null = null;

function hydrateRoadSnapCache() {
  if (snapCacheHydrated) return;
  snapCacheHydrated = true;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(ROAD_SNAP_STORAGE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as Array<[string, OsrmSnapResult]>;
    if (!Array.isArray(entries)) return;
    for (const [k, v] of entries) {
      if (k && v && Array.isArray(v.path) && v.path.length >= 2) {
        roadSnapCache.set(k, v);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function downsamplePath(
  path: Array<{ lat: number; lng: number }>,
  maxPts: number
): Array<{ lat: number; lng: number }> {
  if (path.length <= maxPts) return path;
  const out: Array<{ lat: number; lng: number }> = [path[0]];
  const step = (path.length - 1) / (maxPts - 1);
  for (let i = 1; i < maxPts - 1; i++) {
    out.push(path[Math.round(i * step)]);
  }
  out.push(path[path.length - 1]);
  return out;
}

function schedulePersistRoadSnapCache() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (persistTimer !== null) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      const entries = Array.from(roadSnapCache.entries())
        .slice(-MAX_PERSISTED_SNAP_CACHE)
        .map(([k, v]) => [
          k,
          {
            path: downsamplePath(v.path, 160).map((p) => ({
              lat: Number(p.lat.toFixed(5)),
              lng: Number(p.lng.toFixed(5)),
            })),
            snappedStart: {
              lat: Number(v.snappedStart.lat.toFixed(5)),
              lng: Number(v.snappedStart.lng.toFixed(5)),
            },
            snappedEnd: {
              lat: Number(v.snappedEnd.lat.toFixed(5)),
              lng: Number(v.snappedEnd.lng.toFixed(5)),
            },
            roadNames: v.roadNames?.slice(0, 12),
            hadMedianFix: v.hadMedianFix,
          },
        ]);
      window.localStorage.setItem(ROAD_SNAP_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // quota exceeded — ignore safely
    }
  }, 800);
}

interface OsrmWaypoint {
  location?: [number, number];
  distance?: number;
}

interface OsrmResponseWithWaypoints extends OsrmResponse {
  waypoints?: OsrmWaypoint[];
}

export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const cosLat = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((b.lng - a.lng) * cosLat * 111320, (b.lat - a.lat) * 111320);
}

function metersPerSegmentDist(
  pt: { lat: number; lng: number },
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const cosLat = Math.cos((pt.lat * Math.PI) / 180);
  const px = pt.lng * cosLat * 111320;
  const py = pt.lat * 111320;
  const ax = a.lng * cosLat * 111320;
  const ay = a.lat * 111320;
  const bx = b.lng * cosLat * 111320;
  const by = b.lat * 111320;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function bearingDeg(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const cosLat = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const brng = (Math.atan2((b.lng - a.lng) * cosLat, b.lat - a.lat) * 180) / Math.PI;
  return (brng + 360) % 360;
}

function angleDiffDeg(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Counts sharp ~145°–180° heading reversals (fake median U-turns) along a polyline
 * sampled at 25m intervals.
 */
function countUTurns(path: Array<{ lat: number; lng: number }>): number {
  if (path.length < 3) return 0;
  const sampled: Array<{ lat: number; lng: number }> = [path[0]];
  for (let i = 1; i < path.length; i++) {
    if (distanceMeters(sampled[sampled.length - 1], path[i]) >= 25) {
      sampled.push(path[i]);
    }
  }
  let uTurns = 0;
  for (let i = 1; i < sampled.length - 1; i++) {
    const b1 = bearingDeg(sampled[i - 1], sampled[i]);
    const b2 = bearingDeg(sampled[i], sampled[i + 1]);
    if (angleDiffDeg(b1, b2) >= 145) {
      uTurns += 1;
    }
  }
  return uTurns;
}

/**
 * Deduplicates consecutive near-identical points (< 25m apart).
 */
function dedupeClosePoints(
  points: Array<{ lat: number; lng: number }>
): Array<{ lat: number; lng: number }> {
  if (points.length <= 2) return points;
  const out: Array<{ lat: number; lng: number }> = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    if (distanceMeters(out[out.length - 1], points[i]) >= 25) {
      out.push(points[i]);
    }
  }
  const last = points[points.length - 1];
  if (distanceMeters(out[out.length - 1], last) >= 10) {
    out.push(last);
  }
  return out;
}

/**
 * Selects ONLY genuine road-turning corridor anchors (Ramer–Douglas–Peucker).
 *
 * Buses always drive straight along divided avenues (Begum Rokeya Sharani, Mirpur Road,
 * Kazi Nazrul Islam Ave, Airport Road, Pragati Sarani). They do NOT cross to the opposite
 * lane for an intermediate stop pin and U-turn back.
 *
 * By keeping only true turning points (deviation > 260m, spacing >= 650m) and routing each
 * corridor leg with forward travel bearings, the bus stays smoothly on its own straight
 * carriageway — while every intermediate stop dot (Kazipara, Shewrapara, Taltola, etc.)
 * is still rendered cleanly along that road!
 */
function selectStraightCorridorAnchors(
  points: Array<{ lat: number; lng: number }>,
  deviationThresholdM = 260,
  minSpacingM = 650,
  maxAnchors = 10
): Array<{ lat: number; lng: number }> {
  if (points.length <= 2) return points;

  const kept = new Set<number>([0, points.length - 1]);

  while (kept.size < maxAnchors) {
    const sorted = Array.from(kept).sort((a, b) => a - b);
    let bestIdx = -1;
    let bestDev = deviationThresholdM;

    for (let s = 0; s < sorted.length - 1; s++) {
      const iA = sorted[s];
      const iB = sorted[s + 1];
      for (let k = iA + 1; k < iB; k++) {
        if (
          distanceMeters(points[k], points[iA]) < minSpacingM ||
          distanceMeters(points[k], points[iB]) < minSpacingM
        ) {
          continue;
        }
        const dev = metersPerSegmentDist(points[k], points[iA], points[iB]);
        if (dev > bestDev) {
          bestDev = dev;
          bestIdx = k;
        }
      }
    }
    if (bestIdx === -1) break;
    kept.add(bestIdx);
  }

  return Array.from(kept)
    .sort((a, b) => a - b)
    .map((idx) => points[idx]);
}

/**
 * Drops single-stop coordinate typos that jump far off the corridor (> 3.2km detour)
 * and immediately jump right back, preventing one bad pin from dragging a bus route away.
 */
function filterSpatialOutliers(
  points: Array<{ lat: number; lng: number }>
): Array<{ lat: number; lng: number }> {
  if (points.length <= 2) return points;
  const out: Array<{ lat: number; lng: number }> = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const cur = points[i];
    const next = points[i + 1];
    const dPrev = distanceMeters(prev, cur);
    const dNext = distanceMeters(cur, next);
    const dDirect = distanceMeters(prev, next);
    const detour = dPrev + dNext - dDirect;
    if (detour > 3200 && dPrev > 1800 && dNext > 1800) {
      continue;
    }
    out.push(cur);
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Selects only genuine main-road corridor anchors for Dhaka buses.
 *
 * A bus stop like "Paltan" or "Bangla Motor" represents a neighborhood hub along the route —
 * buses do NOT turn inside Paltan to touch its midpoint pin and turn back out. They stay on
 * the shortest main road (trunk/primary) past it. Only genuine turning hubs (> 580m off the
 * straight line between adjacent anchors, >= 1150m apart) become routing anchors; every other
 * stop marker is projected onto the closest point of the main road between its neighbors.
 */
function selectMainRoadBusAnchors(
  points: Array<{ lat: number; lng: number }>
): Array<{ lat: number; lng: number }> {
  return selectStraightCorridorAnchors(points, 580, 1150, 12);
}

function buildOsrmCacheKey(
  points: Array<{ lat: number; lng: number }>,
  profile: RoadSnapProfile
): string {
  return `${profile}|${points.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join(';')}`;
}

export function getCachedRoadSnap(
  points: Array<{ lat: number; lng: number }>,
  profile: RoadSnapProfile
): OsrmSnapResult | null {
  hydrateRoadSnapCache();
  if (points.length < 2) return null;
  const cleaned = dedupeClosePoints(points);
  if (cleaned.length < 2) return null;
  const anchors =
    profile === 'bus'
      ? selectMainRoadBusAnchors(filterSpatialOutliers(cleaned))
      : profile === 'driving'
        ? selectStraightCorridorAnchors(filterSpatialOutliers(cleaned))
        : cleaned;
  return roadSnapCache.get(buildOsrmCacheKey(anchors, profile)) ?? null;
}

/**
 * Decodes Valhalla's precision-6 encoded polyline geometry into lat/lng coordinates.
 */
function decodePolyline6(encoded: string): Array<{ lat: number; lng: number }> {
  const coords: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    coords.push({ lat: lat / 1e6, lng: lng / 1e6 });
  }
  return coords;
}

interface ValhallaManeuver {
  street_names?: string[];
}

interface ValhallaLeg {
  shape?: string;
  maneuvers?: ValhallaManeuver[];
}

interface ValhallaResponse {
  trip?: {
    summary?: { length?: number };
    legs?: ValhallaLeg[];
  };
}

async function fetchValhallaBusChunk(
  chunk: Array<{ lat: number; lng: number }>,
  minRoadClass: 'primary' | 'secondary' | 'tertiary',
  timeoutMs = 7000
): Promise<{ path: Array<{ lat: number; lng: number }>; roadNames: string[] } | null> {
  if (chunk.length < 2) return null;
  const locations = chunk.map((pt, i) => {
    const prev = i > 0 ? chunk[i - 1] : null;
    const next = i < chunk.length - 1 ? chunk[i + 1] : null;
    const isEnd = i === 0 || i === chunk.length - 1;
    const loc: Record<string, unknown> = {
      lat: Number(pt.lat.toFixed(6)),
      lon: Number(pt.lng.toFixed(6)),
      type: isEnd ? 'break' : 'through',
      // Large snap radius lets neighborhood midpoints (e.g. Paltan) lock onto the nearest MAIN road
      radius: 500,
      preferred_side: 'neither',
      search_filter: {
        min_road_class: minRoadClass,
        // Keep local Dhaka buses off elevated expressways/motorways
        max_road_class: 'trunk',
      },
    };
    if (prev && next) {
      loc.heading = Math.round(bearingDeg(prev, next));
      loc.heading_tolerance = 60;
    } else if (next) {
      loc.heading = Math.round(bearingDeg(pt, next));
      loc.heading_tolerance = 60;
    } else if (prev) {
      loc.heading = Math.round(bearingDeg(prev, pt));
      loc.heading_tolerance = 60;
    }
    return loc;
  });

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('https://valhalla1.openstreetmap.de/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        locations,
        costing: 'bus',
        costing_options: {
          bus: {
            // Follow the shortest distance along Dhaka's main roads between stops
            shortest: true,
            use_highways: 1.0,
            use_tolls: 0.0,
            use_ferry: 0.0,
            use_living_streets: 0.0,
            use_tracks: 0.0,
            service_penalty: 5000,
            service_factor: 10,
            use_roads: 0.08,
            maneuver_penalty: 60,
            ignore_closures: true,
          },
        },
        directions_options: { units: 'kilometers' },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as ValhallaResponse;
    const legs = json.trip?.legs;
    if (!legs || legs.length === 0) return null;
    const path: Array<{ lat: number; lng: number }> = [];
    const roadNames: string[] = [];
    const seen = new Set<string>();
    for (const leg of legs) {
      if (leg.shape) {
        appendUniquePath(path, decodePolyline6(leg.shape));
      }
      for (const m of leg.maneuvers ?? []) {
        for (const sn of m.street_names ?? []) {
          const clean = sn.trim();
          if (!clean) continue;
          const lk = clean.toLowerCase();
          if (!seen.has(lk)) {
            seen.add(lk);
            roadNames.push(clean);
          }
        }
      }
    }
    return path.length >= 2 ? { path, roadNames } : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function runValhallaBatches(
  stops: Array<{ lat: number; lng: number }>
): Promise<{ path: Array<{ lat: number; lng: number }>; roadNames: string[]; ok: boolean }> {
  const combinedPath: Array<{ lat: number; lng: number }> = [];
  const combinedRoads: string[] = [];
  const seenRoads = new Set<string>();
  let allOk = true;

  // Valhalla accepts up to 10 locations per request -> batch by 8 step (chunk size 9, overlapping by 1)
  for (let start = 0; start < stops.length - 1; start += 8) {
    const chunk = stops.slice(start, Math.min(start + 9, stops.length));
    // Strictly prefer trunk/primary main avenues first; only relax for outer disconnected links
    let hit = await fetchValhallaBusChunk(chunk, 'primary');
    if (!hit) {
      hit = await fetchValhallaBusChunk(chunk, 'secondary');
    }
    if (!hit) {
      hit = await fetchValhallaBusChunk(chunk, 'tertiary');
    }
    if (!hit) {
      allOk = false;
      break;
    }
    appendUniquePath(combinedPath, hit.path);
    for (const rn of hit.roadNames) {
      const lk = rn.toLowerCase();
      if (!seenRoads.has(lk)) {
        seenRoads.add(lk);
        combinedRoads.push(rn);
      }
    }
  }

  return {
    path: combinedPath,
    roadNames: combinedRoads.slice(0, 16),
    ok: allOk && combinedPath.length >= 2,
  };
}

/**
 * Routes a bus stop sequence along Dhaka's shortest main-road (trunk/primary) corridor:
 * 1) Starts from ONLY true corridor turning anchors so neighborhood midpoints (like Paltan)
 *    never force the bus off the main road into inner streets.
 * 2) Checks every original stop against the routed main road. Only if a stop sits genuinely
 *    far off the corridor (> 950m — a real major hub detour) does it insert that stop as an
 *    extra anchor and re-route (at most 2 passes).
 */
async function snapBusSequenceWithValhalla(
  allStops: Array<{ lat: number; lng: number }>,
  initialAnchors: Array<{ lat: number; lng: number }>
): Promise<{ path: Array<{ lat: number; lng: number }>; roadNames: string[]; ok: boolean }> {
  const anchorIdxSet = new Set<number>([0, allStops.length - 1]);
  for (const anc of initialAnchors) {
    const idx = allStops.findIndex((p) => p === anc || distanceMeters(p, anc) < 1);
    if (idx !== -1) anchorIdxSet.add(idx);
  }

  let bestResult = await runValhallaBatches(
    Array.from(anchorIdxSet)
      .sort((a, b) => a - b)
      .map((i) => allStops[i])
  );
  if (!bestResult.ok) return bestResult;

  // At most 2 adaptive passes: insert ONLY a stop genuinely > 950m away from the main-road line
  for (let pass = 0; pass < 2; pass++) {
    let worstIdx = -1;
    let worstDist = 950;
    for (let i = 1; i < allStops.length - 1; i++) {
      if (anchorIdxSet.has(i)) continue;
      const proj = nearestPointOnPolyline(allStops[i], bestResult.path);
      const d = distanceMeters(allStops[i], proj);
      if (d > worstDist) {
        worstDist = d;
        worstIdx = i;
      }
    }
    if (worstIdx === -1) break;
    anchorIdxSet.add(worstIdx);
    const refined = await runValhallaBatches(
      Array.from(anchorIdxSet)
        .sort((a, b) => a - b)
        .map((i) => allStops[i])
    );
    if (!refined.ok) break;
    bestResult = refined;
  }

  return bestResult;
}

interface RawOsrmResult {
  path: Array<{ lat: number; lng: number }>;
  distance: number;
  waypoints: Array<{ lat: number; lng: number }>;
  legs: OsrmLeg[];
  roadNames: string[];
}

async function fetchOsrmPolyline(
  baseUrl: string,
  points: Array<{ lat: number; lng: number }>,
  timeoutMs = 5500,
  includeSteps = true,
  bearingsParam?: string
): Promise<RawOsrmResult | null> {
  if (points.length < 2) return null;
  const coords = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const params =
    `overview=full&geometries=geojson&continue_straight=true` +
    `${includeSteps ? '&steps=true' : ''}` +
    `${bearingsParam ? `&bearings=${bearingsParam}` : ''}`;
  const url = `${baseUrl}/${coords}?${params}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as OsrmResponseWithWaypoints;
    const route = json.code === 'Ok' ? json.routes?.[0] : undefined;
    const rawCoords = route?.geometry?.coordinates;
    if (!route || !rawCoords || rawCoords.length < 2) return null;
    const wps = (json.waypoints ?? []).map((w, idx) =>
      w.location && w.location.length === 2
        ? { lat: w.location[1], lng: w.location[0] }
        : points[Math.min(idx, points.length - 1)]
    );
    const legs = route.legs ?? [];
    return {
      path: rawCoords.map(([lng, lat]) => ({ lat, lng })),
      distance: route.distance ?? 0,
      waypoints: wps,
      legs,
      roadNames: extractRoadNamesFromLegs(legs),
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchOsrmPolylineRace(
  endpoints: string[],
  points: Array<{ lat: number; lng: number }>,
  includeSteps = true,
  bearingsParam?: string
): Promise<RawOsrmResult | null> {
  if (endpoints.length === 0) return null;
  if (endpoints.length === 1) {
    return fetchOsrmPolyline(endpoints[0], points, 5500, includeSteps, bearingsParam);
  }

  return new Promise((resolve) => {
    let settled = false;
    let remaining = endpoints.length;
    const timers: number[] = [];

    const finish = (val: RawOsrmResult | null) => {
      if (settled) return;
      if (val) {
        settled = true;
        for (const t of timers) window.clearTimeout(t);
        resolve(val);
        return;
      }
      remaining -= 1;
      if (remaining <= 0) {
        settled = true;
        for (const t of timers) window.clearTimeout(t);
        resolve(null);
      }
    };

    const launch = (ep: string) => {
      if (settled) return;
      void fetchOsrmPolyline(ep, points, 5500, includeSteps, bearingsParam).then(finish);
    };

    launch(endpoints[0]);
    for (let i = 1; i < endpoints.length; i++) {
      const t = window.setTimeout(() => launch(endpoints[i]), i * 750);
      timers.push(t);
    }
  });
}

function appendUniquePath(
  target: Array<{ lat: number; lng: number }>,
  chunk: Array<{ lat: number; lng: number }>
) {
  for (const pt of chunk) {
    const prev = target[target.length - 1];
    if (!prev || distanceMeters(prev, pt) >= 1.5) {
      target.push(pt);
    }
  }
}

/**
 * Routes a SINGLE straight corridor leg `a -> b` using the forward travel bearing at both ends
 * so divided dual-carriageway roads (e.g. Mirpur 10 -> Agargaon on Begum Rokeya Sharani)
 * ALWAYS snap to the forward-moving lane — NEVER crossing to the opposite side and U-turning!
 *
 * If the bearing-locked route fails or still contains a U-turn detour, compares against
 * the unconstrained driving route and median-agnostic bike route, picking the cleanest line
 * with the fewest U-turns.
 */
async function fetchValhallaPedestrianLeg(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  timeoutMs = 4500
): Promise<{
  path: Array<{ lat: number; lng: number }>;
  waypoints: Array<{ lat: number; lng: number }>;
  roadNames: string[];
  hadMedianFix: boolean;
} | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('https://valhalla1.openstreetmap.de/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        locations: [
          { lat: Number(a.lat.toFixed(6)), lon: Number(a.lng.toFixed(6)), type: 'break' },
          { lat: Number(b.lat.toFixed(6)), lon: Number(b.lng.toFixed(6)), type: 'break' },
        ],
        costing: 'pedestrian',
        costing_options: {
          pedestrian: {
            shortest: true,
            walking_speed: 4.5,
            use_ferry: 0.0,
            walkway_factor: 0.85,
            ignore_oneways: true,
          },
        },
        directions_options: { units: 'kilometers' },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as ValhallaResponse;
    const legs = json.trip?.legs;
    if (!legs || legs.length === 0) return null;
    const path: Array<{ lat: number; lng: number }> = [];
    const roadNames: string[] = [];
    const seen = new Set<string>();
    for (const leg of legs) {
      if (leg.shape) {
        appendUniquePath(path, decodePolyline6(leg.shape));
      }
      for (const m of leg.maneuvers ?? []) {
        for (const sn of m.street_names ?? []) {
          const clean = sn.trim();
          if (!clean) continue;
          const lk = clean.toLowerCase();
          if (!seen.has(lk)) {
            seen.add(lk);
            roadNames.push(clean);
          }
        }
      }
    }
    if (path.length < 2) return null;
    return {
      path,
      waypoints: [path[0], path[path.length - 1]],
      roadNames,
      hadMedianFix: false,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function snapSingleDirectionalLeg(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  endpoints: string[],
  profile: RoadSnapProfile
): Promise<{
  path: Array<{ lat: number; lng: number }>;
  waypoints: Array<{ lat: number; lng: number }>;
  roadNames: string[];
  hadMedianFix: boolean;
} | null> {
  if (profile === 'walk') {
    const valWalk = await fetchValhallaPedestrianLeg(a, b);
    if (valWalk) return valWalk;
    const res = await fetchOsrmPolylineRace(endpoints, [a, b], true);
    if (!res) return null;
    return { path: res.path, waypoints: res.waypoints, roadNames: res.roadNames, hadMedianFix: false };
  }
  if (profile === 'local') {
    const res = await fetchOsrmPolylineRace(endpoints, [a, b], true);
    if (!res) return null;
    return { path: res.path, waypoints: res.waypoints, roadNames: res.roadNames, hadMedianFix: false };
  }

  const brng = Math.round(bearingDeg(a, b));
  const brngsParam = `${brng},90;${brng},90`;

  const directed = await fetchOsrmPolylineRace(endpoints, [a, b], true, brngsParam);
  const directedUTurns = directed ? countUTurns(directed.path) : Infinity;

  // Happy fast-path: clean, straight, ZERO U-turns on driving/bus roads!
  if (directed && directedUTurns === 0) {
    return {
      path: directed.path,
      waypoints: directed.waypoints,
      roadNames: directed.roadNames,
      hadMedianFix: false,
    };
  }

  // Fallback check: ONLY compare unconstrained DRIVING roads — NEVER send buses/cars into bicycle/rickshaw alleys!
  const freeDrive = await fetchOsrmPolylineRace(endpoints, [a, b], true);

  const candidates = [directed, freeDrive].filter(
    (c): c is RawOsrmResult => Boolean(c && c.path.length >= 2)
  );
  if (candidates.length === 0) return null;

  candidates.sort((c1, c2) => {
    const u1 = countUTurns(c1.path);
    const u2 = countUTurns(c2.path);
    if (u1 !== u2) return u1 - u2;
    return c1.distance - c2.distance;
  });

  const best = candidates[0];
  return {
    path: best.path,
    waypoints: best.waypoints,
    roadNames: best.roadNames,
    hadMedianFix: best !== directed,
  };
}

/**
 * Projects a raw coordinate onto the closest point along a snapped polyline.
 * Used so stop markers sit cleanly on the bus's OWN side of the rendered road line.
 */
export function nearestPointOnPolyline(
  pt: { lat: number; lng: number },
  path: Array<{ lat: number; lng: number }>
): { lat: number; lng: number } {
  if (path.length === 0) return pt;
  if (path.length === 1) return path[0];
  let best = path[0];
  let bestDistSq = Infinity;
  const cosLat = Math.cos((pt.lat * Math.PI) / 180);
  const px = pt.lng * cosLat;
  const py = pt.lat;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const ax = a.lng * cosLat;
    const ay = a.lat;
    const bx = b.lng * cosLat;
    const by = b.lat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
    const projX = ax + t * dx;
    const projY = ay + t * dy;
    const dSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = { lat: a.lat + t * (b.lat - a.lat), lng: a.lng + t * (b.lng - a.lng) };
    }
  }
  return best;
}

/**
 * Snaps any road-based route or mixed-route leg onto real OpenStreetMap roads using OSRM.
 *
 * - Buses/lagunas/taxis (`driving`): selects ONLY real turning-point corridor anchors (RDP)
 *   and routes each corridor segment independently with forward travel bearings so divided
 *   avenues stay straight on the bus's OWN carriageway — ZERO fake lane-crossing U-turns!
 * - Rickshaw/auto/CNG (`local`): uses `routed-bike` first (supports alleys & local roads).
 * - Walking (`walk`): uses `routed-foot` first.
 * - Returns real OpenStreetMap street names (`roadNames`) from `steps=true`.
 */
export async function snapWaypointsToRoad(
  points: Array<{ lat: number; lng: number }>,
  profile: RoadSnapProfile
): Promise<OsrmSnapResult> {
  hydrateRoadSnapCache();
  const fallback: OsrmSnapResult = {
    path: points,
    snappedStart: points[0],
    snappedEnd: points[points.length - 1],
    snappedWaypoints: points,
  };
  if (points.length < 2) return fallback;

  const cleaned = dedupeClosePoints(points);
  if (cleaned.length < 2) return fallback;

  const outlierFiltered = filterSpatialOutliers(cleaned);
  const anchors =
    profile === 'bus'
      ? selectMainRoadBusAnchors(outlierFiltered)
      : profile === 'driving'
        ? selectStraightCorridorAnchors(outlierFiltered)
        : cleaned;
  const key = buildOsrmCacheKey(anchors, profile);
  const cached = roadSnapCache.get(key);
  if (cached) return cached;
  const inflight = roadSnapInFlight.get(key);
  if (inflight) return inflight;

  const task = (async (): Promise<OsrmSnapResult> => {
    // 1) For BUSES / MINIBUSES / LAGUNAS: route ONLY true main-road corridor anchors using
    //    Valhalla costing=bus (shortest: true, primary-first). Intermediate neighborhood pins
    //    (e.g. Paltan) are never forced off the main road unless > 950m away from the corridor.
    if (profile === 'bus') {
      const valhallaHit = await snapBusSequenceWithValhalla(outlierFiltered, anchors);
      if (valhallaHit.ok && valhallaHit.path.length >= 2) {
        const result: OsrmSnapResult = {
          path: valhallaHit.path,
          snappedStart: valhallaHit.path[0],
          snappedEnd: valhallaHit.path[valhallaHit.path.length - 1],
          roadNames: valhallaHit.roadNames,
          hadMedianFix: false,
        };
        if (roadSnapCache.size >= MAX_MEM_SNAP_CACHE) {
          const oldestKey = roadSnapCache.keys().next().value;
          if (oldestKey) roadSnapCache.delete(oldestKey);
        }
        roadSnapCache.set(key, result);
        schedulePersistRoadSnapCache();
        return result;
      }
    }

    const endpoints: string[] =
      profile === 'walk'
        ? [
            'https://routing.openstreetmap.de/routed-foot/route/v1/driving',
            'https://routing.openstreetmap.de/routed-bike/route/v1/driving',
            'https://router.project-osrm.org/route/v1/driving',
          ]
        : profile === 'local'
          ? [
              'https://routing.openstreetmap.de/routed-bike/route/v1/driving',
              'https://router.project-osrm.org/route/v1/driving',
              'https://routing.openstreetmap.de/routed-car/route/v1/driving',
            ]
          : [
              'https://router.project-osrm.org/route/v1/driving',
              'https://routing.openstreetmap.de/routed-car/route/v1/driving',
            ];

    // If Valhalla was unreachable for a bus route, route main-road corridor anchors on OSRM driving ONLY (never bike!)
    const osrmAnchors = anchors;
    const pairs: Array<[{ lat: number; lng: number }, { lat: number; lng: number }]> = [];
    for (let i = 0; i < osrmAnchors.length - 1; i++) {
      pairs.push([osrmAnchors[i], osrmAnchors[i + 1]]);
    }

    const legResults = await Promise.all(
      pairs.map(([a, b]) => snapSingleDirectionalLeg(a, b, endpoints, profile))
    );

    const combinedPath: Array<{ lat: number; lng: number }> = [];
    const combinedRoads: string[] = [];
    const seenRoads = new Set<string>();
    let anyMedianFix = false;
    let allLegsOk = true;

    for (let i = 0; i < legResults.length; i++) {
      const lr = legResults[i];
      if (!lr || lr.path.length < 2) {
        allLegsOk = false;
        appendUniquePath(combinedPath, pairs[i]);
        continue;
      }
      appendUniquePath(combinedPath, lr.path);
      if (lr.hadMedianFix) anyMedianFix = true;
      for (const name of lr.roadNames) {
        const lk = name.toLowerCase();
        if (!seenRoads.has(lk)) {
          seenRoads.add(lk);
          combinedRoads.push(name);
        }
      }
    }

    if (combinedPath.length < 2) return fallback;

    const firstWp = legResults[0]?.waypoints?.[0] ?? combinedPath[0];
    const lastLeg = legResults[legResults.length - 1];
    const lastWp =
      lastLeg?.waypoints?.[lastLeg.waypoints.length - 1] ??
      combinedPath[combinedPath.length - 1];

    const result: OsrmSnapResult = {
      path: combinedPath,
      snappedStart: firstWp,
      snappedEnd: lastWp,
      roadNames: combinedRoads.slice(0, 16),
      hadMedianFix: anyMedianFix,
    };

    if (allLegsOk) {
      if (roadSnapCache.size >= MAX_MEM_SNAP_CACHE) {
        const oldestKey = roadSnapCache.keys().next().value;
        if (oldestKey) roadSnapCache.delete(oldestKey);
      }
      roadSnapCache.set(key, result);
      schedulePersistRoadSnapCache();
    }
    return result;
  })().finally(() => {
    roadSnapInFlight.delete(key);
  });

  roadSnapInFlight.set(key, task);
  return task;
}

export function prewarmJourneySnaps(
  journeys: Array<{ legs: Array<{ mode: string; path?: Array<{ lat: number; lng: number }> }> }>
): void {
  if (typeof window === 'undefined') return;
  const tasks: Array<() => void> = [];
  for (const j of journeys.slice(0, 3)) {
    for (const leg of j.legs) {
      if (!leg.path || leg.path.length < 2) continue;
      if (leg.mode === 'metro' || leg.mode === 'water_taxi') continue;
      const profile: RoadSnapProfile =
        leg.mode === 'walk'
          ? 'walk'
          : leg.mode === 'rickshaw' || leg.mode === 'e_rickshaw'
            ? 'local'
            : leg.mode === 'bus_non_ac' ||
                leg.mode === 'bus_ac' ||
                leg.mode === 'minibus' ||
                leg.mode === 'laguna'
              ? 'bus'
              : 'driving';
      if (getCachedRoadSnap(leg.path, profile)) continue;
      const pts = leg.path;
      tasks.push(() => {
        void snapWaypointsToRoad(pts, profile);
      });
    }
  }
  tasks.slice(0, 6).forEach((run, i) => {
    window.setTimeout(run, 180 + i * 160);
  });
}
