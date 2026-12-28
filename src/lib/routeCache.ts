import type { LocationPoint, RouteGeometryData, RoutingGroup } from '../types/fares';

/**
 * STRICTLY IN-MEMORY session cache for active Origin-Destination route geometries.
 * Never persists Google Maps polylines, tiles, or route responses to localStorage/IndexedDB.
 */
const MAX_ENTRIES = 18;
const sessionCache: Record<string, RouteGeometryData> = {};
const insertionOrder: string[] = [];

export function buildTripKey(origin: LocationPoint, destination: LocationPoint): string {
  return `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}->${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`;
}

export function buildRouteCacheKey(tripKey: string, group: RoutingGroup): string {
  return `${tripKey}::${group}`;
}

export function getCachedRouteGeometry(
  tripKey: string,
  group: RoutingGroup
): RouteGeometryData | null {
  const key = buildRouteCacheKey(tripKey, group);
  return sessionCache[key] ?? null;
}

export function setCachedRouteGeometry(
  tripKey: string,
  group: RoutingGroup,
  geometry: RouteGeometryData
): void {
  const key = buildRouteCacheKey(tripKey, group);
  if (!(key in sessionCache)) {
    insertionOrder.push(key);
    if (insertionOrder.length > MAX_ENTRIES) {
      const oldest = insertionOrder.shift();
      if (oldest) delete sessionCache[oldest];
    }
  }
  sessionCache[key] = geometry;
}

export function clearSessionRouteCache(): void {
  for (const key of Object.keys(sessionCache)) {
    delete sessionCache[key];
  }
  insertionOrder.length = 0;
}
