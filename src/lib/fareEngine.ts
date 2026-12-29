import type {
  BusRoute,
  BusSegment,
  BusStop,
  CalculatedVehicleFare,
  ConnectedJourney,
  ConnectedLeg,
  FaresConfig,
  FeederChoice,
  LocationPoint,
  MatchedBusFare,
  MetroLine,
  MetroTripMatch,
  RouteGeometryData,
  RoutingGroup,
  SplitLegMode,
  TrackedPoint,
  VehicleRule,
} from '../types/fares';
import { formatNum } from './i18n';
import { sliceMrt6Track } from './mrt6Track';

/** Greater Dhaka service bounding box used to restrict search, pin-drops, and map viewport */
export const DHAKA_BOUNDS = {
  north: 24.06,
  south: 23.56,
  east: 90.66,
  west: 90.16,
};

export const DHAKA_CENTER = {
  lat: 23.7806,
  lng: 90.4071,
};

export function isInsideDhakaBounds(lat: number, lng: number): boolean {
  return (
    lat >= DHAKA_BOUNDS.south &&
    lat <= DHAKA_BOUNDS.north &&
    lng >= DHAKA_BOUNDS.west &&
    lng <= DHAKA_BOUNDS.east
  );
}

/** Haversine distance in kilometers */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/** Compute cumulative traveled distance in km from a GPS breadcrumb list */
export function computeTrackedDistanceKm(points: TrackedPoint[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const seg = haversineKm(
      points[i - 1].lat,
      points[i - 1].lng,
      points[i].lat,
      points[i].lng
    );
    // Filter out tiny GPS jitter (< 5m) and impossible jumps (> 2km in single tick)
    if (seg >= 0.005 && seg < 2) {
      total += seg;
    }
  }
  return total;
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function matchStopByName(point: LocationPoint, stop: BusStop): boolean {
  const haystack = normalizeText(`${point.label} ${point.address ?? ''}`);
  if (!haystack) return false;
  const candidates = [stop.name, stop.nameBn, ...(stop.aliases ?? [])]
    .map(normalizeText)
    .filter((s) => s.length >= 3);
  return candidates.some((c) => haystack.includes(c));
}

function findBestStopForPoint(
  point: LocationPoint,
  stops: BusStop[],
  maxKm: number
): { stop: BusStop; index: number; distanceKm: number; method: 'name' | 'proximity' } | null {
  let best: { stop: BusStop; index: number; distanceKm: number; method: 'name' | 'proximity' } | null = null;

  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    const dist = haversineKm(point.lat, point.lng, stop.lat, stop.lng);
    const nameMatch = matchStopByName(point, stop);

    if (dist <= maxKm || (nameMatch && dist <= maxKm * 2.5)) {
      const scoreDist = nameMatch ? dist * 0.4 : dist;
      const bestScore = best ? (best.method === 'name' ? best.distanceKm * 0.4 : best.distanceKm) : Infinity;
      if (scoreDist < bestScore) {
        best = {
          stop,
          index: i,
          distanceKm: dist,
          method: nameMatch ? 'name' : 'proximity',
        };
      }
    }
  }

  return best;
}

function findNearestStop(point: LocationPoint, stops: BusStop[]): { stop: BusStop; index: number; distanceKm: number } {
  let best = { stop: stops[0], index: 0, distanceKm: Infinity };
  for (let i = 0; i < stops.length; i++) {
    const dist = haversineKm(point.lat, point.lng, stops[i].lat, stops[i].lng);
    if (dist < best.distanceKm) {
      best = { stop: stops[i], index: i, distanceKm: dist };
    }
  }
  return best;
}

/**
 * Looks up exact non-additive fare from a bus (lower-triangular) or metro (full square) fareMatrix.
 * Returns null if the matrix is missing or out of bounds so callers can safely fall back.
 */
export function lookupFareFromMatrix(
  matrix: number[][] | undefined,
  fromIdx: number,
  toIdx: number
): number | null {
  if (!matrix || fromIdx === toIdx) return null;
  const hi = Math.max(fromIdx, toIdx);
  const lo = Math.min(fromIdx, toIdx);
  const direct = matrix[fromIdx]?.[toIdx];
  if (typeof direct === 'number' && !Number.isNaN(direct) && direct > 0) return direct;
  const tri = matrix[hi]?.[lo];
  if (typeof tri === 'number' && !Number.isNaN(tri) && tri > 0) return tri;
  return null;
}

/**
 * Finds the best overlapping bus route from the JSON fare chart for a given vehicle service type.
 */
export function matchBusRouteForTrip(
  origin: LocationPoint,
  destination: LocationPoint,
  busRoutes: BusRoute[],
  serviceType: string,
  maxStopMatchKm: number
): MatchedBusFare | null {
  const candidates = busRoutes.filter(
    (rt) => rt.serviceType === serviceType || (serviceType === 'minibus' && rt.serviceType === 'bus_non_ac')
  );

  let bestMatch: { match: MatchedBusFare; totalPenalty: number } | null = null;

  for (const route of candidates) {
    if (route.stops.length < 2) continue;
    const oHit = findBestStopForPoint(origin, route.stops, maxStopMatchKm);
    const dHit = findBestStopForPoint(destination, route.stops, maxStopMatchKm);
    if (!oHit || !dHit || oHit.index === dHit.index) continue;

    const reversed = oHit.index > dHit.index;
    const step = reversed ? -1 : 1;
    const segments: BusSegment[] = [];

    for (let i = oHit.index; i !== dHit.index; i += step) {
      const fromStop = route.stops[i];
      const toStop = route.stops[i + step];
      const segDist = Math.abs(toStop.kmFromStart - fromStop.kmFromStart);
      const segMatrixFare = lookupFareFromMatrix(route.fareMatrix, i, i + step);
      const segFare = segMatrixFare ?? Math.abs(toStop.fareFromStart - fromStop.fareFromStart);
      segments.push({
        fromStop,
        toStop,
        distanceKm: Number(segDist.toFixed(2)),
        segmentFare: Math.round(segFare),
      });
    }

    const matrixFare = lookupFareFromMatrix(route.fareMatrix, oHit.index, dHit.index);
    const rawChartFare = matrixFare ?? Math.abs(dHit.stop.fareFromStart - oHit.stop.fareFromStart);
    const stopDistanceKm = Math.abs(dHit.stop.kmFromStart - oHit.stop.kmFromStart);
    const totalPenalty = oHit.distanceKm + dHit.distanceKm;

    // Slight preference for exact serviceType match over fallback
    const servicePenalty = route.serviceType === serviceType ? 0 : 0.6;
    const weightedPenalty = totalPenalty + servicePenalty;

    if (!bestMatch || weightedPenalty < bestMatch.totalPenalty) {
      bestMatch = {
        totalPenalty: weightedPenalty,
        match: {
          route,
          originStop: oHit.stop,
          destStop: dHit.stop,
          reversed,
          stopDistanceKm: Number(stopDistanceKm.toFixed(2)),
          fare: Math.round(rawChartFare),
          matchMethod:
            oHit.method === 'name' || dHit.method === 'name' ? 'name' : 'proximity',
          segments,
        },
      };
    }
  }

  return bestMatch?.match ?? null;
}

function roundToStep(value: number, step: number): number {
  if (!step || step <= 1) return Math.round(value);
  return Math.round(value / step) * step;
}

export function buildStraightLineFallback(
  origin: LocationPoint,
  destination: LocationPoint,
  routingGroup: RoutingGroup
): RouteGeometryData {
  const crowKm = haversineKm(origin.lat, origin.lng, destination.lat, destination.lng);
  const multiplier = routingGroup === 'LOCAL' ? 1.24 : routingGroup === 'TWO_WHEELER' ? 1.32 : 1.38;
  const speedKmh = routingGroup === 'LOCAL' ? 10 : routingGroup === 'TWO_WHEELER' ? 21 : 17;
  const estKm = Math.max(0.2, crowKm * multiplier);
  const estMin = Math.max(2, (estKm / speedKmh) * 60);

  return {
    routingGroup,
    travelModeUsed: routingGroup === 'LOCAL' ? 'ESTIMATED_LOCAL' : 'ESTIMATED_ROAD',
    distanceMeters: Math.round(estKm * 1000),
    durationMillis: Math.round(estMin * 60 * 1000),
    path: [
      { lat: origin.lat, lng: origin.lng },
      { lat: destination.lat, lng: destination.lng },
    ],
    bounds: {
      north: Math.max(origin.lat, destination.lat),
      south: Math.min(origin.lat, destination.lat),
      east: Math.max(origin.lng, destination.lng),
      west: Math.min(origin.lng, destination.lng),
    },
    isEstimatedFallback: true,
    fallbackNote: 'Straight-line distance scaled for Dhaka road network.',
    isClosestSelected: true,
  };
}

/** Calculate fare from a raw distance/duration for any vehicle rule (used for live tracked & post-trip fares) */
export function calculateSimpleFareForRule(
  rule: VehicleRule,
  distanceKm: number,
  durationMin: number
): { fare: number; usedMinFareClamp: boolean } {
  const safeDist = Math.max(0, distanceKm);
  const safeMin = Math.max(0, durationMin);

  if (rule.pricingModel === 'per_km' || rule.pricingModel === 'bus_chart_or_per_km') {
    const raw = safeDist * rule.perKm;
    return {
      fare: Math.max(rule.minFare, roundToStep(raw, rule.roundingStep)),
      usedMinFareClamp: raw < rule.minFare,
    };
  }
  if (rule.pricingModel === 'slab' || rule.pricingModel === 'bus_chart_or_slab') {
    const extraKm = Math.max(0, safeDist - rule.baseDistanceKm);
    const raw = rule.baseFare + extraKm * rule.perKm;
    return {
      fare: Math.max(rule.minFare, roundToStep(raw, rule.roundingStep)),
      usedMinFareClamp: raw < rule.minFare,
    };
  }
  // slab_time
  const extraKm = Math.max(0, safeDist - rule.baseDistanceKm);
  const raw = rule.baseFare + extraKm * rule.perKm + safeMin * rule.perMin;
  return {
    fare: Math.max(rule.minFare, roundToStep(raw, rule.roundingStep)),
    usedMinFareClamp: raw < rule.minFare,
  };
}

export function calculateVehicleFare(
  rule: VehicleRule,
  route: RouteGeometryData,
  origin: LocationPoint,
  destination: LocationPoint,
  fares: FaresConfig
): CalculatedVehicleFare {
  const distanceKm = route.distanceMeters / 1000;
  const durationMin = Math.max(1, route.durationMillis / 60000);
  const sym = fares.currencySymbol || '৳';

  let matchedBus: MatchedBusFare | null = null;
  let usedChartFare = false;
  let usedMinFareClamp = false;
  let fare = 0;
  let formulaLabel = '';
  let formulaLabelBn = '';

  const isBusPricing =
    rule.pricingModel === 'bus_chart_or_per_km' || rule.pricingModel === 'bus_chart_or_slab';

  if (isBusPricing) {
    matchedBus = matchBusRouteForTrip(
      origin,
      destination,
      fares.busRoutes,
      rule.id,
      fares.maxStopMatchKm || 1.4
    );
  }

  if (matchedBus && matchedBus.fare > 0) {
    const raw = matchedBus.fare;
    fare = Math.max(rule.minFare, roundToStep(raw, rule.roundingStep));
    usedChartFare = true;
    usedMinFareClamp = raw < rule.minFare;
    formulaLabel = `${matchedBus.route.code}: ${matchedBus.originStop.name} → ${matchedBus.destStop.name}`;
    formulaLabelBn = `${matchedBus.route.code}: ${matchedBus.originStop.nameBn} → ${matchedBus.destStop.nameBn}`;
  } else if (rule.pricingModel === 'per_km' || rule.pricingModel === 'bus_chart_or_per_km') {
    const calc = calculateSimpleFareForRule(rule, distanceKm, durationMin);
    fare = calc.fare;
    usedMinFareClamp = calc.usedMinFareClamp;
    formulaLabel = `${formatNum(distanceKm, 'en', 1)} km × ${sym}${rule.perKm.toFixed(2)}/km (min ${sym}${rule.minFare})`;
    formulaLabelBn = `${formatNum(distanceKm, 'bn', 1)} কিমি × ${sym}${formatNum(rule.perKm, 'bn', 2)}/কিমি (সর্বনিম্ন ${sym}${formatNum(rule.minFare, 'bn')})`;
  } else if (rule.pricingModel === 'slab' || rule.pricingModel === 'bus_chart_or_slab') {
    const extraKm = Math.max(0, distanceKm - rule.baseDistanceKm);
    const calc = calculateSimpleFareForRule(rule, distanceKm, durationMin);
    fare = calc.fare;
    usedMinFareClamp = calc.usedMinFareClamp;
    formulaLabel = `${sym}${rule.baseFare} first ${rule.baseDistanceKm} km + ${formatNum(extraKm, 'en', 1)} km × ${sym}${rule.perKm}/km`;
    formulaLabelBn = `প্রথম ${formatNum(rule.baseDistanceKm, 'bn', 1)} কিমি ${sym}${formatNum(rule.baseFare, 'bn')} + ${formatNum(extraKm, 'bn', 1)} কিমি × ${sym}${formatNum(rule.perKm, 'bn')}`;
  } else {
    const extraKm = Math.max(0, distanceKm - rule.baseDistanceKm);
    const calc = calculateSimpleFareForRule(rule, distanceKm, durationMin);
    fare = calc.fare;
    usedMinFareClamp = calc.usedMinFareClamp;
    const timePartEn = rule.perMin > 0 ? ` + ${Math.round(durationMin)} min × ${sym}${rule.perMin}` : '';
    const timePartBn =
      rule.perMin > 0
        ? ` + ${formatNum(Math.round(durationMin), 'bn')} মি. × ${sym}${formatNum(rule.perMin, 'bn')}`
        : '';
    formulaLabel = `${sym}${rule.baseFare} (${rule.baseDistanceKm} km) + ${formatNum(extraKm, 'en', 1)} km × ${sym}${rule.perKm}${timePartEn}`;
    formulaLabelBn = `${sym}${formatNum(rule.baseFare, 'bn')} (${formatNum(rule.baseDistanceKm, 'bn', 1)} কিমি) + ${formatNum(extraKm, 'bn', 1)} কিমি × ${sym}${formatNum(rule.perKm, 'bn')}${timePartBn}`;
  }

  return {
    rule,
    fare,
    distanceKm,
    durationMin,
    travelModeUsed: route.travelModeUsed,
    isEstimatedFallback: route.isEstimatedFallback,
    formulaLabel,
    formulaLabelBn,
    matchedBus,
    usedChartFare,
    usedMinFareClamp,
  };
}

function buildFeederLeg(
  from: { lat: number; lng: number; name: string; nameBn: string },
  to: { lat: number; lng: number; name: string; nameBn: string },
  fares: FaresConfig,
  feederChoice: FeederChoice = 'auto'
): ConnectedLeg | null {
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  if (straightKm < 0.16) return null; // Right at the stop/station
  const roadKm = Number((straightKm * 1.22).toFixed(2));

  const pickWalk =
    feederChoice === 'walk' || (feederChoice === 'auto' && roadKm <= 1.1);

  if (pickWalk) {
    return {
      mode: 'walk',
      label: 'Walk',
      labelBn: 'হাঁটা',
      fromName: from.name,
      fromNameBn: from.nameBn,
      toName: to.name,
      toNameBn: to.nameBn,
      fromLatLng: { lat: from.lat, lng: from.lng },
      toLatLng: { lat: to.lat, lng: to.lng },
      distanceKm: roadKm,
      durationMin: Math.max(2, Math.round((roadKm / 4.5) * 60)),
      fare: 0,
      color: '#475569',
      isFeeder: true,
      path: [
        { lat: from.lat, lng: from.lng },
        { lat: to.lat, lng: to.lng },
      ],
    };
  }

  let selectedMode: 'rickshaw' | 'e_rickshaw' | 'cng' | 'bike' | 'taxi_car';
  if (feederChoice === 'auto') {
    selectedMode = roadKm <= 2.4 ? 'rickshaw' : roadKm <= 3.6 ? 'e_rickshaw' : 'cng';
  } else {
    selectedMode = feederChoice;
  }

  const rule =
    fares.vehicles.find((v) => v.id === selectedMode) ?? fares.vehicles[0];
  const speedKmh =
    selectedMode === 'bike'
      ? 24
      : selectedMode === 'cng'
        ? 20
        : selectedMode === 'taxi_car'
          ? 18
          : selectedMode === 'e_rickshaw'
            ? 12
            : 9;
  const durationMin = Math.max(4, Math.round((roadKm / speedKmh) * 60));
  const { fare } = calculateSimpleFareForRule(rule, roadKm, durationMin);

  const labels: Record<typeof selectedMode, { en: string; bn: string; color: string }> = {
    rickshaw: { en: 'Rickshaw', bn: 'রিকশা', color: '#D97706' },
    e_rickshaw: { en: 'Auto', bn: 'অটো', color: '#0891B2' },
    cng: { en: 'CNG', bn: 'সিএনজি', color: '#16A34A' },
    bike: { en: 'Bike', bn: 'বাইক', color: '#EA580C' },
    taxi_car: { en: 'Taxi / Car', bn: 'ট্যাক্সি / কার', color: '#2563EB' },
  };

  return {
    mode: selectedMode,
    label: labels[selectedMode].en,
    labelBn: labels[selectedMode].bn,
    fromName: from.name,
    fromNameBn: from.nameBn,
    toName: to.name,
    toNameBn: to.nameBn,
    fromLatLng: { lat: from.lat, lng: from.lng },
    toLatLng: { lat: to.lat, lng: to.lng },
    distanceKm: roadKm,
    durationMin,
    fare,
    color: labels[selectedMode].color,
    isFeeder: true,
    path: [
      { lat: from.lat, lng: from.lng },
      { lat: to.lat, lng: to.lng },
    ],
  };
}

/**
 * Instantly swaps the vehicle mode of any individual feeder leg (walk, rickshaw, auto/e-rickshaw,
 * cng, bike, taxi/car) inside a mixed route and recalculates total fare & duration.
 */
export function applyFeederOverridesToJourney(
  journey: ConnectedJourney,
  overrides: Record<string, Exclude<FeederChoice, 'auto'>>,
  fares: FaresConfig
): ConnectedJourney {
  let changed = false;
  const nextLegs = journey.legs.map((leg, idx) => {
    const key = `${journey.id}::${idx}`;
    const override = overrides[key];
    if (!override || !leg.isFeeder || override === leg.mode) return leg;
    changed = true;

    const roadKm = Math.max(0.1, leg.distanceKm);
    if (override === 'walk') {
      return {
        ...leg,
        mode: 'walk' as const,
        label: 'Walk',
        labelBn: 'হাঁটা',
        durationMin: Math.max(2, Math.round((roadKm / 4.5) * 60)),
        fare: 0,
        color: '#475569',
      };
    }
    const rule = fares.vehicles.find((v) => v.id === override) ?? fares.vehicles[0];
    const speedKmh =
      override === 'bike'
        ? 24
        : override === 'cng'
          ? 20
          : override === 'taxi_car'
            ? 18
            : override === 'e_rickshaw'
              ? 12
              : 9;
    const durationMin = Math.max(3, Math.round((roadKm / speedKmh) * 60));
    const { fare } = calculateSimpleFareForRule(rule, roadKm, durationMin);
    const labels: Record<Exclude<FeederChoice, 'auto' | 'walk'>, { en: string; bn: string; color: string }> = {
      rickshaw: { en: 'Rickshaw', bn: 'রিকশা', color: '#D97706' },
      e_rickshaw: { en: 'Auto', bn: 'অটো', color: '#0891B2' },
      cng: { en: 'CNG', bn: 'সিএনজি', color: '#16A34A' },
      bike: { en: 'Bike', bn: 'বাইক', color: '#EA580C' },
      taxi_car: { en: 'Taxi / Car', bn: 'ট্যাক্সি / কার', color: '#2563EB' },
    };
    return {
      ...leg,
      mode: override,
      label: labels[override].en,
      labelBn: labels[override].bn,
      durationMin,
      fare,
      color: labels[override].color,
    };
  });

  if (!changed) return journey;
  return {
    ...journey,
    legs: nextLegs,
    totalFare: Math.round(nextLegs.reduce((s, l) => s + l.fare, 0)),
    totalDurationMin: Math.round(nextLegs.reduce((s, l) => s + l.durationMin, 0)),
  };
}

function buildBusLegFromStops(route: BusRoute, startIdx: number, endIdx: number, fares: FaresConfig): ConnectedLeg {
  const fromStop = route.stops[startIdx];
  const toStop = route.stops[endIdx];
  const step = startIdx < endIdx ? 1 : -1;
  const path: Array<{ lat: number; lng: number }> = [];
  const stops: string[] = [];
  const stopsBn: string[] = [];
  let stopsCount = 0;

  for (let i = startIdx; i !== endIdx + step; i += step) {
    path.push({ lat: route.stops[i].lat, lng: route.stops[i].lng });
    stops.push(route.stops[i].name);
    stopsBn.push(route.stops[i].nameBn);
    stopsCount += 1;
  }

  const distKm = Math.max(0.5, Number(Math.abs(toStop.kmFromStart - fromStop.kmFromStart).toFixed(2)));
  const matrixFare = lookupFareFromMatrix(route.fareMatrix, startIdx, endIdx);
  const rawFare = matrixFare ?? Math.abs(toStop.fareFromStart - fromStop.fareFromStart);
  const serviceRule = fares.vehicles.find((v) => v.id === route.serviceType);
  const minFare = serviceRule?.minFare ?? 10;
  const fare = Math.max(minFare, Math.round(rawFare));
  const durationMin = Math.max(5, Math.round((distKm / 14) * 60));

  const mode =
    route.serviceType === 'bus_ac'
      ? 'bus_ac'
      : route.serviceType === 'minibus'
        ? 'minibus'
        : 'bus_non_ac';

  const hasNamedOperator =
    Boolean(route.operators) && !/^not\s+named/i.test(String(route.operators).trim());
  const shortOperator = hasNamedOperator
    ? String(route.operators)
        .replace(/\([^)]*\)/g, '')
        .split(/[,/·]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(', ')
    : route.code
      ? `${route.code} (${route.name})`
      : route.name;

  return {
    mode,
    label: route.serviceType === 'bus_ac' ? 'AC Bus' : route.serviceType === 'minibus' ? 'Minibus' : hasNamedOperator ? 'Bus' : shortOperator,
    labelBn: route.serviceType === 'bus_ac' ? 'এসি বাস' : route.serviceType === 'minibus' ? 'মিনিবাস' : hasNamedOperator ? 'বাস' : `রুট ${route.code || route.name}`,
    routeCode: shortOperator || (route.serviceType === 'bus_ac' ? 'AC Bus' : 'Local Bus'),
    fromName: fromStop.name,
    fromNameBn: fromStop.nameBn,
    toName: toStop.name,
    toNameBn: toStop.nameBn,
    fromLatLng: { lat: fromStop.lat, lng: fromStop.lng },
    toLatLng: { lat: toStop.lat, lng: toStop.lng },
    distanceKm: distKm,
    durationMin,
    fare,
    color: serviceRule?.color ?? '#0D6B53',
    path,
    stopsCount: Math.max(1, stopsCount - 1),
    stops,
    stopsBn,
  };
}

function finalizeBounds(points: Array<{ lat: number; lng: number }>) {
  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;
  for (const p of points) {
    if (p.lat > north) north = p.lat;
    if (p.lat < south) south = p.lat;
    if (p.lng > east) east = p.lng;
    if (p.lng < west) west = p.lng;
  }
  return { north, south, east, west };
}

/**
 * Matches Dhaka Metro Rail (MRT Line-6) stations for Origin and Destination.
 * Returns exact station-to-station fare, Rapid Pass 10% reference, rail distance, and path.
 */
export function matchMetroTrip(
  origin: LocationPoint,
  destination: LocationPoint,
  metroLines: MetroLine[] | undefined
): MetroTripMatch | null {
  if (!metroLines || metroLines.length === 0) return null;

  const crowKm = haversineKm(origin.lat, origin.lng, destination.lat, destination.lng);
  if (crowKm < 0.7) return null;

  let best: { match: MetroTripMatch; score: number } | null = null;

  for (const line of metroLines) {
    if (line.stations.length < 2) continue;
    const oNear = findNearestStop(origin, line.stations);
    const dNear = findNearestStop(destination, line.stations);
    if (oNear.index === dNear.index) continue;

    // Universal realistic Metro guards: avoid suggesting pure Metro when long feeders dominate the trip
    const maxGapKm = crowKm >= 12 ? 3.3 : 2.8;
    if (oNear.distanceKm > maxGapKm || dNear.distanceKm > maxGapKm) continue;

    const step = oNear.index < dNear.index ? 1 : -1;
    const stationsPassed: BusStop[] = [];
    for (let i = oNear.index; i !== dNear.index + step; i += step) {
      stationsPassed.push(line.stations[i]);
    }
    const path = sliceMrt6Track(oNear.stop, dNear.stop);

    const railDistanceKm = Number(
      Math.max(0.8, Math.abs(dNear.stop.kmFromStart - oNear.stop.kmFromStart)).toFixed(1)
    );
    const bothNearStation = oNear.distanceKm <= 0.65 && dNear.distanceKm <= 0.65;
    if (railDistanceKm < 0.8 || (!bothNearStation && railDistanceKm < 1.8)) continue;
    const totalFeederGap = oNear.distanceKm + dNear.distanceKm;
    if (!bothNearStation && totalFeederGap > railDistanceKm * 0.72) continue;
    if (bothNearStation && totalFeederGap > 1.1) continue;
    if (totalFeederGap * 1.22 + railDistanceKm > Math.max(crowKm * 1.42 + 0.8, 3.0)) continue;

    const matrixMetroFare = lookupFareFromMatrix(line.fareMatrix, oNear.index, dNear.index);
    const rawDiff = matrixMetroFare ?? Math.abs(dNear.stop.fareFromStart - oNear.stop.fareFromStart);
    const fare = Math.min(
      line.maxFare || 100,
      Math.max(line.minFare || 20, roundToStep(rawDiff, line.roundingStep || 10))
    );
    const discountPct = line.rapidPassDiscountPct ?? 10;
    const rapidPassFare = Math.round(fare * (1 - discountPct / 100));
    const durationMin = Math.max(4, Math.round((railDistanceKm / 30) * 60 + 2));

    const score = oNear.distanceKm + dNear.distanceKm;
    if (!best || score < best.score) {
      best = {
        score,
        match: {
          line,
          originStation: oNear.stop,
          destStation: dNear.stop,
          originGapKm: Number(oNear.distanceKm.toFixed(2)),
          destGapKm: Number(dNear.distanceKm.toFixed(2)),
          railDistanceKm,
          durationMin,
          fare,
          rapidPassFare,
          stopsCount: Math.max(1, stationsPassed.length - 1),
          path,
          stationsPassed,
        },
      };
    }
  }

  return best?.match ?? null;
}

/**
 * Computes fare and estimated minutes for a leg inside the custom Split Trip builder.
 */
export function calculateSplitLegFare(
  mode: SplitLegMode,
  distanceKm: number,
  fares: FaresConfig
): { fare: number; durationMin: number } {
  const safeDist = Math.max(0, distanceKm);
  if (safeDist === 0) return { fare: 0, durationMin: 0 };

  if (mode === 'walk') {
    return { fare: 0, durationMin: Math.max(1, (safeDist / 4.5) * 60) };
  }

  if (mode === 'metro') {
    const line = fares.metroRail?.[0];
    const perKm = line?.perKm ?? 5;
    const minFare = line?.minFare ?? 20;
    const maxFare = line?.maxFare ?? 100;
    const step = line?.roundingStep ?? 10;
    const raw = roundToStep(safeDist * perKm, step);
    return {
      fare: Math.min(maxFare, Math.max(minFare, raw)),
      durationMin: Math.max(4, (safeDist / 30) * 60 + 2),
    };
  }

  if (mode === 'laguna') {
    const estFare = safeDist <= 1.5 ? 10 : safeDist <= 3.0 ? 15 : safeDist <= 5.0 ? 20 : 25;
    return {
      fare: estFare,
      durationMin: Math.max(4, (safeDist / 16) * 60),
    };
  }

  if (mode === 'water_taxi') {
    const estFare = safeDist <= 2.2 ? 20 : safeDist <= 3.5 ? 25 : 30;
    return {
      fare: estFare,
      durationMin: Math.max(6, (safeDist / 15) * 60),
    };
  }

  const rule = fares.vehicles.find((v) => v.id === mode) ?? fares.vehicles[0];
  const speedKmh =
    mode === 'bike'
      ? 24
      : mode === 'cng'
        ? 20
        : mode === 'taxi_car'
          ? 18
          : mode === 'e_rickshaw'
            ? 12
            : mode === 'rickshaw'
              ? 9
              : 14;
  const durationMin = Math.max(2, (safeDist / speedKmh) * 60);
  const { fare } = calculateSimpleFareForRule(rule, safeDist, durationMin);
  return { fare, durationMin };
}

/**
 * Generates Google Maps Go-style multi-modal connected journeys (feeder + Metro/Bus + feeder,
 * and 2-bus transfer journeys across Dhaka hubs), respecting user's feeder choice.
 */
export function buildConnectedJourneys(
  origin: LocationPoint,
  destination: LocationPoint,
  fares: FaresConfig,
  feederChoice: FeederChoice = 'auto'
): ConnectedJourney[] {
  const crowKm = haversineKm(origin.lat, origin.lng, destination.lat, destination.lng);
  if (crowKm < 1.0) return [];

  const journeys: ConnectedJourney[] = [];
  const seenKeys: Record<string, boolean> = {};

  const originMeta = { lat: origin.lat, lng: origin.lng, name: origin.label, nameBn: origin.label };
  const destMeta = { lat: destination.lat, lng: destination.lng, name: destination.label, nameBn: destination.label };

  // 0. Metro Rail (MRT Line-6) + first/last-mile feeder journey
  const metroMatch = matchMetroTrip(origin, destination, fares.metroRail);
  if (metroMatch) {
    const firstLeg = buildFeederLeg(
      originMeta,
      {
        lat: metroMatch.originStation.lat,
        lng: metroMatch.originStation.lng,
        name: metroMatch.originStation.name,
        nameBn: metroMatch.originStation.nameBn,
      },
      fares,
      feederChoice
    );
    const lastLeg = buildFeederLeg(
      {
        lat: metroMatch.destStation.lat,
        lng: metroMatch.destStation.lng,
        name: metroMatch.destStation.name,
        nameBn: metroMatch.destStation.nameBn,
      },
      destMeta,
      fares,
      feederChoice
    );
    const metroLeg: ConnectedLeg = {
      mode: 'metro',
      label: 'Metro Rail',
      labelBn: 'মেট্রো রেল',
      routeCode: metroMatch.line.code,
      fromName: metroMatch.originStation.name,
      fromNameBn: metroMatch.originStation.nameBn,
      toName: metroMatch.destStation.name,
      toNameBn: metroMatch.destStation.nameBn,
      fromLatLng: { lat: metroMatch.originStation.lat, lng: metroMatch.originStation.lng },
      toLatLng: { lat: metroMatch.destStation.lat, lng: metroMatch.destStation.lng },
      distanceKm: metroMatch.railDistanceKm,
      durationMin: metroMatch.durationMin,
      fare: metroMatch.fare,
      color: '#7C3AED',
      path: metroMatch.path,
      stopsCount: metroMatch.stopsCount,
      stops: metroMatch.stationsPassed.map((s) => s.name),
      stopsBn: metroMatch.stationsPassed.map((s) => s.nameBn),
    };

    const legs = [firstLeg, metroLeg, lastLeg].filter((l): l is ConnectedLeg => l !== null);
    const totalDist = legs.reduce((s, l) => s + l.distanceKm, 0);
    const totalFare = legs.reduce((s, l) => s + l.fare, 0);
    const totalDur = legs.reduce((s, l) => s + l.durationMin, 0);
    const hasFeeder = Boolean(firstLeg || lastLeg);

    journeys.push({
      id: `metro-${metroMatch.originStation.id}-${metroMatch.destStation.id}`,
      kind: 'metro',
      title: hasFeeder ? `MRT-6 + Local Connect` : `Direct MRT-6 Metro`,
      titleBn: hasFeeder ? `মেট্রো (MRT-6) + সংযোগ` : `সরাসরি মেট্রো (MRT-6)`,
      badge: 'Metro Rail',
      badgeBn: 'মেট্রো রেল',
      legs,
      totalDistanceKm: Number(totalDist.toFixed(1)),
      totalDurationMin: Math.round(totalDur),
      totalFare: Math.round(totalFare),
      transfers: Math.max(0, legs.filter((l) => !l.isFeeder).length - 1 + (hasFeeder ? 1 : 0)),
      isDirectStationTrip: !hasFeeder,
      bounds: finalizeBounds([
        { lat: origin.lat, lng: origin.lng },
        { lat: destination.lat, lng: destination.lng },
        ...metroMatch.path,
      ]),
      highlightStops: [
        {
          id: metroMatch.originStation.id,
          name: metroMatch.originStation.name,
          nameBn: metroMatch.originStation.nameBn,
          lat: metroMatch.originStation.lat,
          lng: metroMatch.originStation.lng,
          isTransfer: Boolean(firstLeg),
        },
        {
          id: metroMatch.destStation.id,
          name: metroMatch.destStation.name,
          nameBn: metroMatch.destStation.nameBn,
          lat: metroMatch.destStation.lat,
          lng: metroMatch.destStation.lng,
          isTransfer: Boolean(lastLeg),
        },
      ],
    });
  }

  // 1. Direct single-bus + first/last-mile feeder journeys (strict 1.8km snap + short-route guard)
  for (const route of fares.busRoutes) {
    if (route.stops.length < 2) continue;
    const oNear = findNearestStop(origin, route.stops);
    const dNear = findNearestStop(destination, route.stops);
    if (oNear.index === dNear.index) continue;
    if (oNear.distanceKm > 1.8 || dNear.distanceKm > 1.8) continue;

    const busLeg = buildBusLegFromStops(route, oNear.index, dNear.index, fares);
    const stopCrowKm = haversineKm(oNear.stop.lat, oNear.stop.lng, dNear.stop.lat, dNear.stop.lng);
    if (stopCrowKm > Math.max(busLeg.distanceKm * 1.9, 6.0)) continue;
    const firstLeg = buildFeederLeg(
      originMeta,
      { lat: oNear.stop.lat, lng: oNear.stop.lng, name: oNear.stop.name, nameBn: oNear.stop.nameBn },
      fares,
      feederChoice
    );
    const lastLeg = buildFeederLeg(
      { lat: dNear.stop.lat, lng: dNear.stop.lng, name: dNear.stop.name, nameBn: dNear.stop.nameBn },
      destMeta,
      fares,
      feederChoice
    );
    const legs = [firstLeg, busLeg, lastLeg].filter((l): l is ConnectedLeg => l !== null);
    const totalDist = legs.reduce((s, l) => s + l.distanceKm, 0);
    // Strict detour guard: never suggest loops much longer than direct path
    if (totalDist > crowKm * 1.48 + 1.2) continue;

    const key = `single-${route.id}-${oNear.index}-${dNear.index}`;
    if (seenKeys[key]) continue;
    seenKeys[key] = true;

    const busLabel = busLeg.routeCode || route.name;
    const totalFare = legs.reduce((s, l) => s + l.fare, 0);
    const totalDur = legs.reduce((s, l) => s + l.durationMin, 0);
    const hasFeeder = Boolean(firstLeg || lastLeg);

    journeys.push({
      id: key,
      kind: 'bus',
      title: hasFeeder ? `${busLabel} + Local Connect` : busLabel,
      titleBn: hasFeeder ? `${busLabel} + সংযোগ` : `সরাসরি বাস: ${busLabel}`,
      badge: hasFeeder ? 'Mixed' : 'Direct Bus',
      badgeBn: hasFeeder ? 'মিক্স রুট' : 'সরাসরি বাস',
      legs,
      totalDistanceKm: Number(totalDist.toFixed(1)),
      totalDurationMin: Math.round(totalDur),
      totalFare: Math.round(totalFare),
      transfers: legs.length - 1,
      isDirectStationTrip: !hasFeeder,
      bounds: finalizeBounds([
        { lat: origin.lat, lng: origin.lng },
        { lat: destination.lat, lng: destination.lng },
        ...(busLeg.path ?? []),
      ]),
      highlightStops: [
        {
          id: oNear.stop.id,
          name: oNear.stop.name,
          nameBn: oNear.stop.nameBn,
          lat: oNear.stop.lat,
          lng: oNear.stop.lng,
          isTransfer: Boolean(firstLeg),
        },
        {
          id: dNear.stop.id,
          name: dNear.stop.name,
          nameBn: dNear.stop.nameBn,
          lat: dNear.stop.lat,
          lng: dNear.stop.lng,
          isTransfer: Boolean(lastLeg),
        },
      ],
    });
  }

  // 2. Two-bus transfer journeys (strict 1.8km snap + max 1.45x detour guard)
  if (crowKm >= 2.2) {
    for (let i = 0; i < fares.busRoutes.length; i++) {
      const rA = fares.busRoutes[i];
      const oNear = findNearestStop(origin, rA.stops);
      if (oNear.distanceKm > 1.8) continue;

      for (let j = 0; j < fares.busRoutes.length; j++) {
        if (i === j) continue;
        const rB = fares.busRoutes[j];
        const dNear = findNearestStop(destination, rB.stops);
        if (dNear.distanceKm > 1.8) continue;

        let bestTransfer: { idxA: number; idxB: number; gapKm: number } | null = null;
        for (let a = 0; a < rA.stops.length; a++) {
          if (a === oNear.index) continue;
          const nameA = normalizeText(rA.stops[a].name);
          for (let b = 0; b < rB.stops.length; b++) {
            if (b === dNear.index) continue;
            const nameB = normalizeText(rB.stops[b].name);
            const gap = haversineKm(
              rA.stops[a].lat,
              rA.stops[a].lng,
              rB.stops[b].lat,
              rB.stops[b].lng
            );
            const sameStop = (nameA.length >= 3 && nameA === nameB && gap <= 0.6) || gap <= 0.12;
            if (sameStop && (!bestTransfer || gap < bestTransfer.gapKm)) {
              bestTransfer = { idxA: a, idxB: b, gapKm: gap };
            }
          }
        }
        if (!bestTransfer) continue;

        const legA = buildBusLegFromStops(rA, oNear.index, bestTransfer.idxA, fares);
        const legB = buildBusLegFromStops(rB, bestTransfer.idxB, dNear.index, fares);
        const hubStop = rA.stops[bestTransfer.idxA];
        const firstLeg = buildFeederLeg(
          originMeta,
          { lat: oNear.stop.lat, lng: oNear.stop.lng, name: oNear.stop.name, nameBn: oNear.stop.nameBn },
          fares,
          feederChoice
        );
        const lastLeg = buildFeederLeg(
          { lat: dNear.stop.lat, lng: dNear.stop.lng, name: dNear.stop.name, nameBn: dNear.stop.nameBn },
          destMeta,
          fares,
          feederChoice
        );

        const legs = [firstLeg, legA, legB, lastLeg].filter((l): l is ConnectedLeg => l !== null);
        const totalDist = legs.reduce((s, l) => s + l.distanceKm, 0);
        if (totalDist > crowKm * 1.45 + 1.2) continue;

        const key = `transfer-${rA.id}-${rB.id}-${bestTransfer.idxA}`;
        if (seenKeys[key]) continue;
        seenKeys[key] = true;

        const opA = legA.routeCode || rA.name;
        const opB = legB.routeCode || rB.name;
        const totalFare = legs.reduce((s, l) => s + l.fare, 0);
        const totalDur = legs.reduce((s, l) => s + l.durationMin, 0) + 5;

        journeys.push({
          id: key,
          kind: 'bus_transfer',
          title: `${opA} → ${opB} via ${hubStop.name}`,
          titleBn: `${opA} → ${opB} (${hubStop.nameBn} হয়ে)`,
          badge: '1 Bus Transfer',
          badgeBn: '১ বার বাস বদল',
          legs,
          totalDistanceKm: Number(totalDist.toFixed(1)),
          totalDurationMin: Math.round(totalDur),
          totalFare: Math.round(totalFare),
          transfers: Math.max(1, legs.length - 1),
          bounds: finalizeBounds([
            { lat: origin.lat, lng: origin.lng },
            { lat: destination.lat, lng: destination.lng },
            ...(legA.path ?? []),
            ...(legB.path ?? []),
          ]),
          highlightStops: [
            {
              id: oNear.stop.id,
              name: oNear.stop.name,
              nameBn: oNear.stop.nameBn,
              lat: oNear.stop.lat,
              lng: oNear.stop.lng,
            },
            {
              id: hubStop.id,
              name: hubStop.name,
              nameBn: hubStop.nameBn,
              lat: hubStop.lat,
              lng: hubStop.lng,
              isTransfer: true,
            },
            {
              id: dNear.stop.id,
              name: dNear.stop.name,
              nameBn: dNear.stop.nameBn,
              lat: dNear.stop.lat,
              lng: dNear.stop.lng,
            },
          ],
        });
      }
    }
  }

  // Keep best metro option + top direct bus options + 2-bus transfer ONLY when genuinely helpful
  const metroOpts = journeys.filter((j) => j.id.startsWith('metro-'));
  const singleOpts = journeys
    .filter((j) => j.id.startsWith('single-'))
    .sort((a, b) => a.totalDistanceKm - b.totalDistanceKm || a.totalFare - b.totalFare);
  const transferOpts = journeys
    .filter((j) => j.id.startsWith('transfer-'))
    .sort((a, b) => a.totalDistanceKm - b.totalDistanceKm || a.totalFare - b.totalFare);

  const picked: ConnectedJourney[] = [];
  if (metroOpts.length > 0) picked.push(metroOpts[0]);
  if (singleOpts.length > 0) picked.push(...singleOpts.slice(0, 2));

  // Only add a 2-bus transfer if no single direct bus exists OR it's genuinely shorter by >= 1.2 km
  if (transferOpts.length > 0) {
    const bestSingle = singleOpts[0];
    const bestXfer = transferOpts[0];
    if (!bestSingle || bestXfer.totalDistanceKm + 1.2 <= bestSingle.totalDistanceKm) {
      picked.push(bestXfer);
    }
  }

  return picked.sort((a, b) => {
    const d = a.totalDistanceKm - b.totalDistanceKm;
    if (Math.abs(d) > 0.6) return d;
    return a.totalFare - b.totalFare;
  });
}
