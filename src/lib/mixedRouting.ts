import {
  buildConnectedJourneys,
  calculateSimpleFareForRule,
  haversineKm,
  lookupFareFromMatrix,
  matchMetroTrip,
} from './fareEngine';
import {
  findAccessBridgeBusesForTrip,
  findTransferBusesForTrip,
  getStopCoords,
  matchDirectoryBusesForTrip,
  resolveLagunaFare,
  type DhakaDirectoryBus,
  type MatchedDirectoryBus,
} from './dhakaBusDirectory';
import { sliceMrt6Track } from './mrt6Track';
import { getMainModeBaseColor, METRO_COLOR } from './routeColors';
import type {
  ConnectedJourney,
  ConnectedLeg,
  FaresConfig,
  LocationPoint,
} from '../types/fares';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function toBnDigits(value: number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

function isWomenOnlyBus(bus: DhakaDirectoryBus): boolean {
  return /women|ladies|female|নারী|মহিলা/i.test(`${bus.en} ${bus.bn} ${bus.svc ?? ''}`);
}

/**
 * Strips trailing directional route parentheses like "(Mirpur 12–Jatrabari)"
 * so opposite-direction entries of the same operator deduplicate cleanly.
 */
function stripRouteParens(raw: string): string {
  const cleaned = raw.replace(/\s*\([^)]*[–—-][^)]*\)\s*$/u, '').trim();
  return cleaned || raw.trim();
}

function compareBusPriority(a: MatchedDirectoryBus, b: MatchedDirectoryBus): number {
  const womenDiff = Number(isWomenOnlyBus(a.bus)) - Number(isWomenOnlyBus(b.bus));
  if (womenDiff !== 0) return womenDiff;
  return a.totalFare - b.totalFare || a.stopCount - b.stopCount;
}

function pushUniqueStrings(target: string[], items: string[]): string[] {
  const seen = new Set(target.map((s) => s.trim().toLowerCase()));
  for (const raw of items) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    target.push(clean);
  }
  return target;
}

function formatOperatorPreview(
  regularOps: string[],
  womenOnlyOps: string[],
  maxShown: number,
  isBn: boolean,
  isAc: boolean
): string {
  const pool = regularOps.length > 0 ? regularOps : womenOnlyOps;
  if (pool.length === 0) return isBn ? 'বাস' : 'Bus';
  const shown = pool.slice(0, maxShown).join(' / ');
  const extraCount = pool.length - Math.min(pool.length, maxShown) + (regularOps.length > 0 ? womenOnlyOps.length : 0);
  const base =
    extraCount > 0
      ? isBn
        ? `${shown} +${toBnDigits(extraCount)}টি`
        : `${shown} +${extraCount}`
      : shown;
  if (isAc && !/^(AC Bus|এসি বাস)/i.test(base)) {
    return isBn ? `এসি বাস (${base})` : `AC Bus (${base})`;
  }
  return base;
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

function makeDefaultFeeder(
  from: { lat: number; lng: number; name: string; nameBn: string },
  to: { lat: number; lng: number; name: string; nameBn: string },
  fares: FaresConfig
): ConnectedLeg | null {
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  if (straightKm < 0.12) return null;
  const roadKm = Number((straightKm * 1.22).toFixed(2));
  if (roadKm <= 1.1) {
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
  const mode: 'rickshaw' | 'e_rickshaw' | 'cng' =
    roadKm <= 2.4 ? 'rickshaw' : roadKm <= 3.6 ? 'e_rickshaw' : 'cng';
  const meta: Record<typeof mode, { en: string; bn: string; speed: number; color: string }> = {
    rickshaw: { en: 'Rickshaw', bn: 'রিকশা', speed: 9, color: '#D97706' },
    e_rickshaw: { en: 'Auto', bn: 'অটো', speed: 12, color: '#0891B2' },
    cng: { en: 'CNG', bn: 'সিএনজি', speed: 20, color: '#16A34A' },
  };
  const cfg = meta[mode];
  const rule =
    fares.vehicles.find((v) => v.id === mode) ??
    fares.vehicles.find((v) => v.id === 'rickshaw') ??
    fares.vehicles[0];
  const durationMin = Math.max(4, Math.round((roadKm / cfg.speed) * 60));
  const { fare } = calculateSimpleFareForRule(rule, roadKm, durationMin);
  return {
    mode,
    label: cfg.en,
    labelBn: cfg.bn,
    fromName: from.name,
    fromNameBn: from.nameBn,
    toName: to.name,
    toNameBn: to.nameBn,
    fromLatLng: { lat: from.lat, lng: from.lng },
    toLatLng: { lat: to.lat, lng: to.lng },
    distanceKm: roadKm,
    durationMin,
    fare,
    color: cfg.color,
    isFeeder: true,
    path: [
      { lat: from.lat, lng: from.lng },
      { lat: to.lat, lng: to.lng },
    ],
  };
}

/**
 * Creates a dotted walking transfer leg between two transit stops/stations
 * whenever they are >= 70 m (0.07 km) apart.
 * If the bus stop is right under/beside the Metro station (< 70 m), returns null.
 */
function makeTransferWalkLeg(
  from: { lat: number; lng: number; name: string; nameBn: string },
  to: { lat: number; lng: number; name: string; nameBn: string }
): ConnectedLeg | null {
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  if (straightKm < 0.07) return null;
  const roadKm = Number(Math.max(0.07, straightKm * 1.18).toFixed(2));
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
    durationMin: Math.max(1, Math.round((roadKm / 4.5) * 60)),
    fare: 0,
    color: '#475569',
    isFeeder: true,
    path: [
      { lat: from.lat, lng: from.lng },
      { lat: to.lat, lng: to.lng },
    ],
  };
}

function buildDirectoryBusLeg(
  match: MatchedDirectoryBus,
  origin: LocationPoint,
  destination: LocationPoint,
  fares: FaresConfig
): ConnectedLeg | null {
  const path: Array<{ lat: number; lng: number }> = [];
  for (const s of match.stopsBetween) {
    const c = getStopCoords(s);
    if (c) path.push({ lat: c[0], lng: c[1] });
  }
  const fromC = getStopCoords(match.fromStop) ?? [origin.lat, origin.lng];
  const toC = getStopCoords(match.toStop) ?? [destination.lat, destination.lng];
  if (path.length < 2) {
    path.length = 0;
    path.push({ lat: fromC[0], lng: fromC[1] }, { lat: toC[0], lng: toC[1] });
  }
  let distKm = 0;
  if (match.mode === 'water_taxi') {
    // Hatirjheel boat travels direct across the lake between ghats rather than zigzagging all 5 ghats
    distKm = haversineKm(fromC[0], fromC[1], toC[0], toC[1]) * 1.12;
  } else {
    for (let i = 1; i < path.length; i++) {
      distKm += haversineKm(path[i - 1].lat, path[i - 1].lng, path[i].lat, path[i].lng) * 1.08;
    }
  }
  distKm = Math.max(0.6, Number(distKm.toFixed(1)));

  if (match.mode === 'water_taxi') {
    return {
      mode: 'water_taxi',
      label: 'Water Taxi',
      labelBn: 'ওয়াটার ট্যাক্সি',
      routeCode: 'Hatirjheel',
      fromName: match.fromStop,
      fromNameBn: match.fromStopBn || match.fromStop,
      toName: match.toStop,
      toNameBn: match.toStopBn || match.toStop,
      fromLatLng: { lat: fromC[0], lng: fromC[1] },
      toLatLng: { lat: toC[0], lng: toC[1] },
      distanceKm: distKm,
      durationMin: Math.max(8, Math.round((distKm / 15) * 60)),
      fare: match.estimatedFare,
      color: '#0369A1',
      path,
      stopsCount: match.stopCount,
      stops: match.stopsBetween,
      stopsBn: match.stopsBetweenBn,
      isFeeder: false,
    };
  }

  if (match.mode === 'laguna') {
    const lagunaFare = resolveLagunaFare(distKm);
    return {
      mode: 'laguna',
      label: `Laguna (${match.fromStop}–${match.toStop})`,
      labelBn: `লেগুনা (${match.fromStopBn || match.fromStop}–${match.toStopBn || match.toStop})`,
      routeCode: 'Laguna',
      fromName: match.fromStop,
      fromNameBn: match.fromStopBn || match.fromStop,
      toName: match.toStop,
      toNameBn: match.toStopBn || match.toStop,
      fromLatLng: { lat: fromC[0], lng: fromC[1] },
      toLatLng: { lat: toC[0], lng: toC[1] },
      distanceKm: distKm,
      durationMin: Math.max(5, Math.round((distKm / 16) * 60)),
      fare: lagunaFare,
      color: '#CA8A04',
      path,
      stopsCount: match.stopCount,
      stops: match.stopsBetween,
      stopsBn: match.stopsBetweenBn,
      isFeeder: false,
    };
  }

  // Compute canonical bus fare directly from THIS leg's distanceKm so fare & distance ALWAYS match 100%
  const isAc = match.isAc;
  const nonAcRule =
    fares.vehicles.find((v) => v.id === 'bus_non_ac') ??
    fares.vehicles.find((v) => v.category === 'bus') ??
    fares.vehicles[0];
  const acRule = fares.vehicles.find((v) => v.id === 'bus_ac') ?? nonAcRule;
  const busRule = isAc ? acRule : nonAcRule;
  const durationMin = Math.max(6, Math.round((distKm / 14) * 60));
  const canonicalFare = busRule
    ? calculateSimpleFareForRule(busRule, distKm, durationMin).fare
    : match.estimatedFare;
  const womenOnly = isWomenOnlyBus(match.bus);
  const cleanEn = stripRouteParens(match.bus.en);
  const cleanBn = stripRouteParens(match.bus.bn);
  return {
    mode: isAc ? 'bus_ac' : 'bus_non_ac',
    label: isAc ? `AC Bus (${cleanEn})` : cleanEn,
    labelBn: isAc ? `এসি বাস (${cleanBn})` : cleanBn,
    routeCode: cleanBn,
    fromName: match.fromStop,
    fromNameBn: match.fromStopBn || match.fromStop,
    toName: match.toStop,
    toNameBn: match.toStopBn || match.toStop,
    fromLatLng: { lat: fromC[0], lng: fromC[1] },
    toLatLng: { lat: toC[0], lng: toC[1] },
    distanceKm: distKm,
    durationMin,
    fare: canonicalFare,
    color: isAc ? getMainModeBaseColor('bus_ac') : getMainModeBaseColor('bus_non_ac'),
    path,
    stopsCount: match.stopCount,
    stops: match.stopsBetween,
    stopsBn: match.stopsBetweenBn,
    isFeeder: false,
    operators: womenOnly ? [] : [cleanEn],
    operatorsBn: womenOnly ? [] : [cleanBn],
    womenOnlyOperators: womenOnly ? [cleanEn] : [],
    womenOnlyOperatorsBn: womenOnly ? [cleanBn] : [],
  };
}

function buildDirectoryBusJourney(
  match: MatchedDirectoryBus,
  origin: LocationPoint,
  destination: LocationPoint,
  fares: FaresConfig,
  idPrefix: string
): ConnectedJourney | null {
  const busLeg = buildDirectoryBusLeg(match, origin, destination, fares);
  if (!busLeg) return null;

  const firstLeg = makeDefaultFeeder(
    { lat: origin.lat, lng: origin.lng, name: origin.label, nameBn: origin.label },
    { lat: busLeg.fromLatLng.lat, lng: busLeg.fromLatLng.lng, name: busLeg.fromName, nameBn: busLeg.fromNameBn },
    fares
  );
  const lastLeg = makeDefaultFeeder(
    { lat: busLeg.toLatLng.lat, lng: busLeg.toLatLng.lng, name: busLeg.toName, nameBn: busLeg.toNameBn },
    { lat: destination.lat, lng: destination.lng, name: destination.label, nameBn: destination.label },
    fares
  );

  const legs = [firstLeg, busLeg, lastLeg].filter((l): l is ConnectedLeg => l !== null);
  const hasFeeder = Boolean(firstLeg || lastLeg);
  const totalDist = Number(legs.reduce((s, l) => s + l.distanceKm, 0).toFixed(1));
  const totalFare = Math.round(legs.reduce((s, l) => s + l.fare, 0));
  const totalDur = Math.round(legs.reduce((s, l) => s + l.durationMin, 0));

  const kind: ConnectedJourney['kind'] =
    match.mode === 'water_taxi' ? 'water_taxi' : match.mode === 'laguna' ? 'laguna' : 'bus';
  const badge =
    match.mode === 'water_taxi'
      ? 'Water Taxi'
      : match.mode === 'laguna'
        ? 'Laguna'
        : hasFeeder
          ? 'Mixed'
          : 'Direct Bus';
  const badgeBn =
    match.mode === 'water_taxi'
      ? 'ওয়াটার ট্যাক্সি'
      : match.mode === 'laguna'
        ? 'লেগুনা'
        : hasFeeder
          ? 'মিক্স রুট'
          : 'সরাসরি বাস';

  return {
    id: `${idPrefix}-${match.mode}-${match.bus.en.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    kind,
    title: hasFeeder ? `${match.bus.en} + Local Connect` : match.bus.en,
    titleBn: hasFeeder ? `${match.bus.bn} + সংযোগ` : match.bus.bn,
    badge,
    badgeBn,
    legs,
    totalDistanceKm: totalDist,
    totalDurationMin: totalDur,
    totalFare,
    transfers: hasFeeder ? 1 : 0,
    isDirectStationTrip: !hasFeeder,
    bounds: finalizeBounds([
      { lat: origin.lat, lng: origin.lng },
      { lat: destination.lat, lng: destination.lng },
      ...(busLeg.path ?? []),
    ]),
    highlightStops: [
      {
        id: `dir-from-${match.fromStop}`,
        name: match.fromStop,
        nameBn: match.fromStopBn || match.fromStop,
        lat: busLeg.fromLatLng.lat,
        lng: busLeg.fromLatLng.lng,
        isTransfer: Boolean(firstLeg),
      },
      {
        id: `dir-to-${match.toStop}`,
        name: match.toStop,
        nameBn: match.toStopBn || match.toStop,
        lat: busLeg.toLatLng.lat,
        lng: busLeg.toLatLng.lng,
        isTransfer: Boolean(lastLeg),
      },
    ],
  };
}

/**
 * Builds Metro + Bus (+ feeder) hybrid routes using MRT-6 stations and the active 2026 Dhaka bus directory.
 * Always surfaces a natural Metro + Bus combo when one end is close to MRT-6 and the other is off-corridor,
 * even if a direct bus exists.
 */
function buildMetroPlusBusJourneys(
  origin: LocationPoint,
  destination: LocationPoint,
  fares: FaresConfig,
  roadDistanceKm: number,
  busList: DhakaDirectoryBus[]
): ConnectedJourney[] {
  const metroLine = fares.metroRail?.[0];
  if (!metroLine || metroLine.stations.length < 2) return [];
  const crowKm = haversineKm(origin.lat, origin.lng, destination.lat, destination.lng);
  if (crowKm < 4.0) return [];

  const maxAllowedKm = Math.max(roadDistanceKm * 1.35 + 1.2, crowKm * 1.58 + 1.2);
  const maxHubBacktrackKm = Math.max(roadDistanceKm * 1.28 + 1.0, crowKm * 1.5 + 1.0);
  const baseRoadKm = roadDistanceKm > 0 ? roadDistanceKm : crowKm * 1.22;

  const findNearestStation = (pt: { lat: number; lng: number }) => {
    let best = { idx: 0, dist: Infinity };
    for (let i = 0; i < metroLine.stations.length; i++) {
      const st = metroLine.stations[i];
      const d = haversineKm(pt.lat, pt.lng, st.lat, st.lng);
      if (d < best.dist) best = { idx: i, dist: d };
    }
    return { station: metroLine.stations[best.idx], index: best.idx, distKm: best.dist };
  };

  const oNearSt = findNearestStation(origin);
  const dNearSt = findNearestStation(destination);

  const scoredResults: Array<{ journey: ConnectedJourney; hubId: string; hubScore: number; railKm: number }> = [];

  const makeMetroLeg = (fromIdx: number, toIdx: number): ConnectedLeg => {
    const step = fromIdx < toIdx ? 1 : -1;
    const metroStops: string[] = [];
    const metroStopsBn: string[] = [];
    for (let i = fromIdx; i !== toIdx + step; i += step) {
      metroStops.push(metroLine.stations[i].name);
      metroStopsBn.push(metroLine.stations[i].nameBn);
    }
    const fromSt = metroLine.stations[fromIdx];
    const toSt = metroLine.stations[toIdx];
    const metroPath = sliceMrt6Track(fromSt, toSt);
    const railKm = Number(Math.abs(toSt.kmFromStart - fromSt.kmFromStart).toFixed(1));
    const matrixMetroFare = lookupFareFromMatrix(metroLine.fareMatrix, fromIdx, toIdx);
    const rawFare = matrixMetroFare ?? Math.abs(toSt.fareFromStart - fromSt.fareFromStart);
    const metroFare = Math.min(
      metroLine.maxFare || 100,
      Math.max(metroLine.minFare || 20, Math.round(rawFare / 10) * 10)
    );
    return {
      mode: 'metro',
      label: 'Metro Rail',
      labelBn: 'মেট্রো রেল',
      routeCode: metroLine.code,
      fromName: fromSt.name,
      fromNameBn: fromSt.nameBn,
      toName: toSt.name,
      toNameBn: toSt.nameBn,
      fromLatLng: { lat: fromSt.lat, lng: fromSt.lng },
      toLatLng: { lat: toSt.lat, lng: toSt.lng },
      distanceKm: railKm,
      durationMin: Math.max(4, Math.round((railKm / 30) * 60 + 2)),
      fare: metroFare,
      color: METRO_COLOR,
      path: metroPath,
      stopsCount: Math.abs(toIdx - fromIdx),
      stops: metroStops,
      stopsBn: metroStopsBn,
      isFeeder: false,
    };
  };

  // Case 1: Origin off-corridor (>= 1.3km) & Destination near Metro (<= 2.4km) -> Bus -> Metro
  const collectBusThenMetro = () => {
    if (oNearSt.distKm < 1.3 || dNearSt.distKm > 2.4) return;
    const hubCandidates = metroLine.stations
      .map((st, idx) => {
        const dFromO = haversineKm(origin.lat, origin.lng, st.lat, st.lng);
        const railKm = Math.abs(st.kmFromStart - dNearSt.station.kmFromStart);
        return { st, idx, dFromO, railKm };
      })
      .filter(
        (h) =>
          h.idx !== dNearSt.index &&
          h.railKm >= Math.max(2.8, crowKm * 0.25) &&
          h.dFromO + h.railKm <= maxHubBacktrackKm
      )
      .sort((a, b) => a.dFromO - b.dFromO)
      .slice(0, 6);

    for (const hub of hubCandidates) {
      const hubPoint: LocationPoint = {
        lat: hub.st.lat,
        lng: hub.st.lng,
        label: hub.st.name,
        source: 'chart',
      };
      const busMatches = matchDirectoryBusesForTrip(origin, hubPoint, fares, Math.max(1.5, hub.dFromO * 1.25), busList);
      const validBuses = busMatches
        .filter((m) => (m.originWalkKm ?? 0) + (m.destWalkKm ?? 0) <= 1.2)
        .sort(compareBusPriority);
      const bestBus = validBuses[0];
      if (!bestBus) continue;

      const busLeg = buildDirectoryBusLeg(bestBus, origin, hubPoint, fares);
      if (!busLeg || busLeg.distanceKm < 1.0) continue;
      const sameCorridor = validBuses.filter(
        (m) => m.isAc === bestBus.isAc && m.fromStop === bestBus.fromStop && m.toStop === bestBus.toStop
      );
      const regEn: string[] = [...(busLeg.operators ?? [])];
      const regBn: string[] = [...(busLeg.operatorsBn ?? [])];
      const wEn: string[] = [...(busLeg.womenOnlyOperators ?? [])];
      const wBn: string[] = [...(busLeg.womenOnlyOperatorsBn ?? [])];
      for (const m of sameCorridor) {
        if (isWomenOnlyBus(m.bus)) {
          pushUniqueStrings(wEn, [stripRouteParens(m.bus.en)]);
          pushUniqueStrings(wBn, [stripRouteParens(m.bus.bn)]);
        } else {
          pushUniqueStrings(regEn, [stripRouteParens(m.bus.en)]);
          pushUniqueStrings(regBn, [stripRouteParens(m.bus.bn)]);
        }
      }
      busLeg.operators = regEn;
      busLeg.operatorsBn = regBn;
      busLeg.womenOnlyOperators = wEn;
      busLeg.womenOnlyOperatorsBn = wBn;
      busLeg.label = formatOperatorPreview(regEn, wEn, 2, false, bestBus.isAc);
      busLeg.labelBn = formatOperatorPreview(regBn, wBn, 2, true, bestBus.isAc);
      busLeg.routeCode = busLeg.labelBn;

      const metroLeg = makeMetroLeg(hub.idx, dNearSt.index);
      const firstFeeder = makeDefaultFeeder(
        { lat: origin.lat, lng: origin.lng, name: origin.label, nameBn: origin.label },
        { lat: busLeg.fromLatLng.lat, lng: busLeg.fromLatLng.lng, name: busLeg.fromName, nameBn: busLeg.fromNameBn },
        fares
      );
      const transferWalk = makeTransferWalkLeg(
        { lat: busLeg.toLatLng.lat, lng: busLeg.toLatLng.lng, name: busLeg.toName, nameBn: busLeg.toNameBn },
        { lat: hub.st.lat, lng: hub.st.lng, name: hub.st.name, nameBn: hub.st.nameBn }
      );
      const lastFeeder = makeDefaultFeeder(
        { lat: dNearSt.station.lat, lng: dNearSt.station.lng, name: dNearSt.station.name, nameBn: dNearSt.station.nameBn },
        { lat: destination.lat, lng: destination.lng, name: destination.label, nameBn: destination.label },
        fares
      );

      const legs = [firstFeeder, busLeg, transferWalk, metroLeg, lastFeeder].filter((l): l is ConnectedLeg => l !== null);
      const totalDist = Number(legs.reduce((s, l) => s + l.distanceKm, 0).toFixed(1));
      if (totalDist > maxAllowedKm) continue;
      const totalFare = Math.round(legs.reduce((s, l) => s + l.fare, 0));
      const detour = Math.max(0, totalDist - baseRoadKm);
      const hubScore = totalFare * 0.75 + detour * 5.5 + busLeg.distanceKm * 0.25;

      scoredResults.push({
        hubId: hub.st.id,
        hubScore,
        railKm: metroLeg.distanceKm,
        journey: {
          id: `mb-bus-metro-${hub.st.id}`,
          kind: 'metro_bus',
          title: `${bestBus.bus.en} → MRT-6 (${hub.st.name})`,
          titleBn: `${bestBus.bus.bn} → মেট্রো (${hub.st.nameBn})`,
          badge: 'Bus + Metro',
          badgeBn: 'বাস + মেট্রো',
          legs,
          totalDistanceKm: totalDist,
          totalDurationMin: Math.round(legs.reduce((s, l) => s + l.durationMin, 0) + 4),
          totalFare,
          transfers: legs.filter((l) => !l.isFeeder).length - 1 + (firstFeeder ? 1 : 0) + (lastFeeder ? 1 : 0),
          bounds: finalizeBounds([
            { lat: origin.lat, lng: origin.lng },
            { lat: destination.lat, lng: destination.lng },
            ...(busLeg.path ?? []),
            ...(metroLeg.path ?? []),
          ]),
          highlightStops: [
            {
              id: `mb-o-${hub.st.id}`,
              name: hub.st.name,
              nameBn: hub.st.nameBn,
              lat: hub.st.lat,
              lng: hub.st.lng,
              isTransfer: true,
            },
            {
              id: `mb-d-${dNearSt.station.id}`,
              name: dNearSt.station.name,
              nameBn: dNearSt.station.nameBn,
              lat: dNearSt.station.lat,
              lng: dNearSt.station.lng,
              isTransfer: Boolean(lastFeeder),
            },
          ],
        },
      });
    }
  };

  // Case 2: Origin near Metro (<= 2.4km) & Destination off-corridor (>= 1.3km) -> Metro -> Bus
  const collectMetroThenBus = () => {
    if (oNearSt.distKm > 2.4 || dNearSt.distKm < 1.3) return;
    const hubCandidates = metroLine.stations
      .map((st, idx) => {
        const dToD = haversineKm(destination.lat, destination.lng, st.lat, st.lng);
        const railKm = Math.abs(st.kmFromStart - oNearSt.station.kmFromStart);
        return { st, idx, dToD, railKm };
      })
      .filter(
        (h) =>
          h.idx !== oNearSt.index &&
          h.railKm >= Math.max(2.8, crowKm * 0.25) &&
          h.railKm + h.dToD <= maxHubBacktrackKm
      )
      .sort((a, b) => a.dToD - b.dToD)
      .slice(0, 6);

    for (const hub of hubCandidates) {
      const hubPoint: LocationPoint = {
        lat: hub.st.lat,
        lng: hub.st.lng,
        label: hub.st.name,
        source: 'chart',
      };
      const busMatches = matchDirectoryBusesForTrip(hubPoint, destination, fares, Math.max(1.5, hub.dToD * 1.25), busList);
      const validBuses = busMatches
        .filter((m) => (m.originWalkKm ?? 0) + (m.destWalkKm ?? 0) <= 1.2)
        .sort(compareBusPriority);
      const bestBus = validBuses[0];
      if (!bestBus) continue;

      const busLeg = buildDirectoryBusLeg(bestBus, hubPoint, destination, fares);
      if (!busLeg || busLeg.distanceKm < 1.0) continue;
      const sameCorridor = validBuses.filter(
        (m) => m.isAc === bestBus.isAc && m.fromStop === bestBus.fromStop && m.toStop === bestBus.toStop
      );
      const regEn: string[] = [...(busLeg.operators ?? [])];
      const regBn: string[] = [...(busLeg.operatorsBn ?? [])];
      const wEn: string[] = [...(busLeg.womenOnlyOperators ?? [])];
      const wBn: string[] = [...(busLeg.womenOnlyOperatorsBn ?? [])];
      for (const m of sameCorridor) {
        if (isWomenOnlyBus(m.bus)) {
          pushUniqueStrings(wEn, [stripRouteParens(m.bus.en)]);
          pushUniqueStrings(wBn, [stripRouteParens(m.bus.bn)]);
        } else {
          pushUniqueStrings(regEn, [stripRouteParens(m.bus.en)]);
          pushUniqueStrings(regBn, [stripRouteParens(m.bus.bn)]);
        }
      }
      busLeg.operators = regEn;
      busLeg.operatorsBn = regBn;
      busLeg.womenOnlyOperators = wEn;
      busLeg.womenOnlyOperatorsBn = wBn;
      busLeg.label = formatOperatorPreview(regEn, wEn, 2, false, bestBus.isAc);
      busLeg.labelBn = formatOperatorPreview(regBn, wBn, 2, true, bestBus.isAc);
      busLeg.routeCode = busLeg.labelBn;

      const metroLeg = makeMetroLeg(oNearSt.index, hub.idx);
      const firstFeeder = makeDefaultFeeder(
        { lat: origin.lat, lng: origin.lng, name: origin.label, nameBn: origin.label },
        { lat: oNearSt.station.lat, lng: oNearSt.station.lng, name: oNearSt.station.name, nameBn: oNearSt.station.nameBn },
        fares
      );
      const transferWalk = makeTransferWalkLeg(
        { lat: hub.st.lat, lng: hub.st.lng, name: hub.st.name, nameBn: hub.st.nameBn },
        { lat: busLeg.fromLatLng.lat, lng: busLeg.fromLatLng.lng, name: busLeg.fromName, nameBn: busLeg.fromNameBn }
      );
      const lastFeeder = makeDefaultFeeder(
        { lat: busLeg.toLatLng.lat, lng: busLeg.toLatLng.lng, name: busLeg.toName, nameBn: busLeg.toNameBn },
        { lat: destination.lat, lng: destination.lng, name: destination.label, nameBn: destination.label },
        fares
      );

      const legs = [firstFeeder, metroLeg, transferWalk, busLeg, lastFeeder].filter((l): l is ConnectedLeg => l !== null);
      const totalDist = Number(legs.reduce((s, l) => s + l.distanceKm, 0).toFixed(1));
      if (totalDist > maxAllowedKm) continue;
      const totalFare = Math.round(legs.reduce((s, l) => s + l.fare, 0));
      const detour = Math.max(0, totalDist - baseRoadKm);
      const hubScore = totalFare * 0.75 + detour * 5.5 + busLeg.distanceKm * 0.25;

      scoredResults.push({
        hubId: hub.st.id,
        hubScore,
        railKm: metroLeg.distanceKm,
        journey: {
          id: `mb-metro-bus-${hub.st.id}`,
          kind: 'metro_bus',
          title: `MRT-6 (${hub.st.name}) → ${bestBus.bus.en}`,
          titleBn: `মেট্রো (${hub.st.nameBn}) → ${bestBus.bus.bn}`,
          badge: 'Metro + Bus',
          badgeBn: 'মেট্রো + বাস',
          legs,
          totalDistanceKm: totalDist,
          totalDurationMin: Math.round(legs.reduce((s, l) => s + l.durationMin, 0) + 4),
          totalFare,
          transfers: legs.filter((l) => !l.isFeeder).length - 1 + (firstFeeder ? 1 : 0) + (lastFeeder ? 1 : 0),
          bounds: finalizeBounds([
            { lat: origin.lat, lng: origin.lng },
            { lat: destination.lat, lng: destination.lng },
            ...(metroLeg.path ?? []),
            ...(busLeg.path ?? []),
          ]),
          highlightStops: [
            {
              id: `mb-o-${oNearSt.station.id}`,
              name: oNearSt.station.name,
              nameBn: oNearSt.station.nameBn,
              lat: oNearSt.station.lat,
              lng: oNearSt.station.lng,
              isTransfer: Boolean(firstFeeder),
            },
            {
              id: `mb-d-${hub.st.id}`,
              name: hub.st.name,
              nameBn: hub.st.nameBn,
              lat: hub.st.lat,
              lng: hub.st.lng,
              isTransfer: true,
            },
          ],
        },
      });
    }
  };

  collectBusThenMetro();
  collectMetroThenBus();

  if (scoredResults.length === 0) return [];
  scoredResults.sort((a, b) => a.hubScore - b.hubScore || a.journey.totalFare - b.journey.totalFare);

  // Pick best overall hub (often cheapest earlier exit like Farmgate/Shahbagh)
  // + optionally a 2nd DISTINCT hub with the longest Metro ride (least road traffic, e.g. Secretariat/Motijheel)
  const picked: ConnectedJourney[] = [scoredResults[0].journey];
  const firstRail = scoredResults[0].railKm;
  const deeperCandidates = scoredResults
    .filter((r) => r.hubId !== scoredResults[0].hubId && r.railKm >= firstRail + 1.8)
    .sort((a, b) => b.railKm - a.railKm || a.hubScore - b.hubScore);
  if (deeperCandidates.length > 0) {
    // Among hubs close to the deepest rail option (within 1.5 km), prefer cheaper total fare
    const maxRail = deeperCandidates[0].railKm;
    const bestDeep = deeperCandidates
      .filter((r) => r.railKm >= maxRail - 1.5)
      .sort((a, b) => a.hubScore - b.hubScore)[0];
    if (bestDeep) picked.push(bestDeep.journey);
  } else {
    const otherHub = scoredResults.find((r) => r.hubId !== scoredResults[0].hubId);
    if (otherHub && Math.abs(otherHub.journey.totalFare - scoredResults[0].journey.totalFare) <= 15) {
      picked.push(otherHub.journey);
    }
  }
  return picked;
}

export interface MetroOperatingStatus {
  isOpen: boolean;
  reasonBn: string;
  reasonEn: string;
}

/**
 * Dhaka Metro Rail (MRT-6) reference operating schedule:
 * - Friday: 3:00 PM – 9:40 PM
 * - Saturday–Thursday: 7:10 AM – 9:40 PM
 */
export function getMetroOperatingStatus(departureTime: Date = new Date()): MetroOperatingStatus {
  // Always evaluate Dhaka Metro Rail operating hours in Asia/Dhaka timezone (never device local TZ!)
  let isFriday = departureTime.getDay() === 5;
  let mins = departureTime.getHours() * 60 + departureTime.getMinutes();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(departureTime);
    const wd = parts.find((p) => p.type === 'weekday')?.value ?? '';
    const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    if (wd) isFriday = wd === 'Fri';
    if (!Number.isNaN(hh) && !Number.isNaN(mm)) mins = hh * 60 + mm;
  } catch {
    // fallback to device local time if Intl timezone unavailable
  }
  const startMin = isFriday ? 15 * 60 : 7 * 60 + 10;
  const endMin = 21 * 60 + 40;

  if (mins >= startMin && mins <= endMin) {
    return {
      isOpen: true,
      reasonBn: isFriday ? 'শুক্রবার ৩:০০ PM – ৯:৪০ PM চালু' : 'সকাল ৭:১০ – রাত ৯:৪০ চালু',
      reasonEn: isFriday ? 'Open Fri 3:00 PM – 9:40 PM' : 'Open 7:10 AM – 9:40 PM',
    };
  }
  if (mins < startMin) {
    return {
      isOpen: false,
      reasonBn: isFriday
        ? 'এই সময়ে মেট্রো বন্ধ (শুক্রবার বিকাল ৩:০০ থেকে চালু)'
        : 'এই সময়ে মেট্রো বন্ধ (সকাল ৭:১০ থেকে চালু)',
      reasonEn: isFriday
        ? 'Metro closed now (Friday opens 3:00 PM)'
        : 'Metro closed now (opens 7:10 AM)',
    };
  }
  return {
    isOpen: false,
    reasonBn: 'এই সময়ে মেট্রো বন্ধ (রাত ৯:৪০ পর্যন্ত চলে)',
    reasonEn: 'Metro closed for the night (runs until 9:40 PM)',
  };
}

/**
 * Builds the complete, Google Maps-style efficient Mixed Route list:
 * - Natural Metro (MRT-6) + feeders (when open at departureTime, even if a direct bus exists)
 * - Natural Metro + Bus (+ feeders) combos from the 2026 Dhaka bus directory
 * - Top Direct Bus (+ walk/rickshaw feeders only if needed) from 2026 directory & fare chart
 * - Conditional 2-Bus Transfer (ONLY when no direct bus covers the trip cleanly)
 */
export function buildEfficientMixedJourneys(
  origin: LocationPoint,
  destination: LocationPoint,
  fares: FaresConfig,
  roadDistanceKm: number,
  directBuses: MatchedDirectoryBus[],
  bridgeBuses: MatchedDirectoryBus[],
  allBuses: DhakaDirectoryBus[],
  departureTime: Date = new Date()
): { journeys: ConnectedJourney[]; isPureStationTrip: boolean; metroStatus: MetroOperatingStatus } {
  const crowKm = haversineKm(origin.lat, origin.lng, destination.lat, destination.lng);
  if (crowKm < 0.7) {
    return {
      journeys: [],
      isPureStationTrip: false,
      metroStatus: getMetroOperatingStatus(departureTime),
    };
  }

  const metroMatch = matchMetroTrip(origin, destination, fares.metroRail);
  const isPureMetroStationTrip = Boolean(
    metroMatch && metroMatch.originGapKm <= 0.4 && metroMatch.destGapKm <= 0.4
  );

  // 1) Base chart journeys (Metro + chart buses + conditional chart 2-bus transfers)
  const baseJourneys = buildConnectedJourneys(origin, destination, fares, 'auto');

  // 2) Best 2026 Directory Direct & Access-Bridge Buses (keep ALL matching corridor buses, regular ahead of women-only!)
  const dirJourneysRaw: ConnectedJourney[] = [];
  const sortedDirect = [...directBuses].sort(compareBusPriority);
  for (const m of sortedDirect) {
    const j = buildDirectoryBusJourney(m, origin, destination, fares, 'dirbus');
    if (j) dirJourneysRaw.push(j);
  }
  const maxDirectOkDist = Math.max(roadDistanceKm * 1.45 + 1.5, crowKm * 1.85 + 1.5);
  const cleanDirectJourneys = dirJourneysRaw.filter((j) => j.totalDistanceKm <= maxDirectOkDist);
  const dirJourneys: ConnectedJourney[] =
    cleanDirectJourneys.length > 0 ? cleanDirectJourneys : dirJourneysRaw;

  const sortedBridge = [...bridgeBuses].sort(compareBusPriority);
  if (dirJourneys.length === 0 && sortedBridge.length > 0) {
    const brRaw: ConnectedJourney[] = [];
    for (const m of sortedBridge.slice(0, 20)) {
      const j = buildDirectoryBusJourney(m, origin, destination, fares, 'bridge');
      if (j) brRaw.push(j);
    }
    const cleanBr = brRaw.filter((j) => j.totalDistanceKm <= maxDirectOkDist);
    dirJourneys.push(...(cleanBr.length > 0 ? cleanBr : brRaw));
  }

  // 3) True Metro + Bus hybrids (using 2026 Dhaka bus directory!)
  const metroBusJourneys = buildMetroPlusBusJourneys(origin, destination, fares, roadDistanceKm, allBuses);

  // 4) Directory 2-bus transfer ONLY when no single direct/bridge/chart bus covers the trip cleanly!
  const xferDirJourneys: ConnectedJourney[] = [];
  const hasGoodDirectDirBus =
    sortedDirect.length > 0 &&
    ((sortedDirect[0].originWalkKm ?? 0) + (sortedDirect[0].destWalkKm ?? 0) <= 2.4);
  const hasGoodBridgeBus =
    sortedDirect.length === 0 &&
    sortedBridge.length > 0 &&
    ((sortedBridge[0].originWalkKm ?? 0) + (sortedBridge[0].destWalkKm ?? 0) <= 2.0);
  const hasGoodChartBus = baseJourneys.some(
    (x) =>
      x.kind === 'bus' &&
      x.totalDistanceKm <= Math.max(roadDistanceKm * 1.35 + 1.5, crowKm * 1.65 + 1.5)
  );
  const hasGoodDirectBus = hasGoodDirectDirBus || hasGoodBridgeBus || hasGoodChartBus;
  if (!hasGoodDirectBus && crowKm >= 2.2) {
    const transfers = findTransferBusesForTrip(origin, destination, fares, roadDistanceKm, allBuses);
    const bestXfer = transfers[0];
    if (bestXfer) {
      const leg1 = buildDirectoryBusLeg(bestXfer.leg1, origin, {
        lat: getStopCoords(bestXfer.transferStop)?.[0] ?? destination.lat,
        lng: getStopCoords(bestXfer.transferStop)?.[1] ?? destination.lng,
        label: bestXfer.transferStop,
        source: 'chart',
      }, fares);
      const leg2 = buildDirectoryBusLeg(
        bestXfer.leg2,
        {
          lat: getStopCoords(bestXfer.transferStop)?.[0] ?? origin.lat,
          lng: getStopCoords(bestXfer.transferStop)?.[1] ?? origin.lng,
          label: bestXfer.transferStop,
          source: 'chart',
        },
        destination,
        fares
      );
      if (leg1 && leg2) {
        const firstF = makeDefaultFeeder(
          { lat: origin.lat, lng: origin.lng, name: origin.label, nameBn: origin.label },
          { lat: leg1.fromLatLng.lat, lng: leg1.fromLatLng.lng, name: leg1.fromName, nameBn: leg1.fromNameBn },
          fares
        );
        const transferWalk = makeTransferWalkLeg(
          { lat: leg1.toLatLng.lat, lng: leg1.toLatLng.lng, name: leg1.toName, nameBn: leg1.toNameBn },
          { lat: leg2.fromLatLng.lat, lng: leg2.fromLatLng.lng, name: leg2.fromName, nameBn: leg2.fromNameBn }
        );
        const lastF = makeDefaultFeeder(
          { lat: leg2.toLatLng.lat, lng: leg2.toLatLng.lng, name: leg2.toName, nameBn: leg2.toNameBn },
          { lat: destination.lat, lng: destination.lng, name: destination.label, nameBn: destination.label },
          fares
        );
        const legs = [firstF, leg1, transferWalk, leg2, lastF].filter((l): l is ConnectedLeg => l !== null);
        const totalDist = Number(legs.reduce((s, l) => s + l.distanceKm, 0).toFixed(1));
        if (totalDist <= Math.max(roadDistanceKm * 1.4 + 1.4, crowKm * 1.65 + 1.4)) {
          xferDirJourneys.push({
            id: `dirxfer-${bestXfer.id}`,
            kind: 'bus_transfer',
            title: `${bestXfer.leg1.bus.en} → ${bestXfer.leg2.bus.en} (${bestXfer.transferStop})`,
            titleBn: `${bestXfer.leg1.bus.bn} → ${bestXfer.leg2.bus.bn} (${bestXfer.transferStop})`,
            badge: '2-Bus Transfer',
            badgeBn: '২ বাসে বদল',
            legs,
            totalDistanceKm: totalDist,
            totalDurationMin: Math.round(legs.reduce((s, l) => s + l.durationMin, 0) + 5),
            totalFare: Math.round(legs.reduce((s, l) => s + l.fare, 0)),
            transfers: legs.filter((l) => !l.isFeeder).length - 1 + (firstF ? 1 : 0) + (lastF ? 1 : 0),
            bounds: finalizeBounds([
              { lat: origin.lat, lng: origin.lng },
              { lat: destination.lat, lng: destination.lng },
              ...(leg1.path ?? []),
              ...(leg2.path ?? []),
            ]),
            highlightStops: [
              {
                id: `dx-hub-${bestXfer.transferStop}`,
                name: bestXfer.transferStop,
                nameBn: bestXfer.transferStop,
                lat: leg1.toLatLng.lat,
                lng: leg1.toLatLng.lng,
                isTransfer: true,
              },
            ],
          });
        }
      }
    }
  }

  // 3b) Fixed-route Laguna & Hatirjheel Water Taxi matches (strict radius so they never hijack regular Bus/Metro routes!)
  const lagunaDirect = matchDirectoryBusesForTrip(origin, destination, fares, roadDistanceKm, allBuses, ['laguna']);
  const lagunaBridge =
    lagunaDirect.length > 0
      ? []
      : findAccessBridgeBusesForTrip(origin, destination, fares, roadDistanceKm, new Set(), allBuses, ['laguna'], 0.95);
  const lagunaJourneys: ConnectedJourney[] = [];
  for (const m of (lagunaDirect.length > 0 ? lagunaDirect : lagunaBridge).slice(0, 1)) {
    const j = buildDirectoryBusJourney(m, origin, destination, fares, 'laguna');
    if (j) lagunaJourneys.push(j);
  }

  const depMins = departureTime.getHours() * 60 + departureTime.getMinutes();
  const isWaterTaxiOpen = depMins >= 7 * 60 && depMins <= 22 * 60;
  const waterTaxiJourneys: ConnectedJourney[] = [];
  if (isWaterTaxiOpen) {
    const wtDirect = matchDirectoryBusesForTrip(origin, destination, fares, roadDistanceKm, allBuses, ['water_taxi']);
    const wtBridge =
      wtDirect.length > 0
        ? []
        : findAccessBridgeBusesForTrip(origin, destination, fares, roadDistanceKm, new Set(), allBuses, ['water_taxi'], 1.3);
    for (const m of (wtDirect.length > 0 ? wtDirect : wtBridge).slice(0, 1)) {
      const j = buildDirectoryBusJourney(m, origin, destination, fares, 'watertaxi');
      if (j) waterTaxiJourneys.push(j);
    }
  }

  // Merge equivalent corridor buses with '/' and build clean concise titles (e.g. "মেট্রো + বিহঙ্গ", "হিমাচল + আলিফ")
  const allCandidates: ConnectedJourney[] = [];
  const sigMap = new Map<string, ConnectedJourney>();

  const shortMainName = (leg: ConnectedLeg, isBn: boolean): string => {
    if (leg.mode === 'metro') return isBn ? 'মেট্রো' : 'Metro';
    if (leg.mode === 'water_taxi') return isBn ? 'ওয়াটার ট্যাক্সি' : 'Water Taxi';
    if (leg.mode === 'laguna') return isBn ? 'লেগুনা' : 'Laguna';
    const raw = isBn ? leg.labelBn : leg.label;
    return raw
      .replace(/^এসি বাস\s*\((.+)\)$/i, '$1')
      .replace(/^AC Bus\s*\((.+)\)$/i, '$1')
      .trim();
  };

  const buildCleanTitle = (legs: ConnectedLeg[], isBn: boolean, kind?: ConnectedJourney['kind']): string => {
    const mains = legs.filter(
      (l) =>
        l.mode === 'metro' ||
        l.mode === 'bus_non_ac' ||
        l.mode === 'bus_ac' ||
        l.mode === 'minibus' ||
        l.mode === 'laguna' ||
        l.mode === 'water_taxi'
    );
    if (mains.length === 0) return isBn ? 'মিক্স রুট' : 'Mixed Route';
    if (kind === 'metro_bus' && mains.length === 2) {
      const metroIdx = mains.findIndex((m) => m.mode === 'metro');
      const busIdx = mains.findIndex((m) => m.mode !== 'metro');
      if (metroIdx !== -1 && busIdx !== -1) {
        const metroLeg = mains[metroIdx];
        const busLeg = mains[busIdx];
        const rawHub = metroIdx < busIdx
          ? (isBn ? metroLeg.toNameBn : metroLeg.toName)
          : (isBn ? metroLeg.fromNameBn : metroLeg.fromName);
        const hubShort = rawHub.replace(/^বাংলাদেশ\s+/, '').replace(/^Bangladesh\s+/i, '');
        const busShort = shortMainName(busLeg, isBn);
        return metroIdx < busIdx
          ? (isBn ? `মেট্রো (${hubShort}) + ${busShort}` : `Metro (${hubShort}) + ${busShort}`)
          : (isBn ? `${busShort} + মেট্রো (${hubShort})` : `${busShort} + Metro (${hubShort})`);
      }
    }
    return mains.map((m) => shortMainName(m, isBn)).join(' + ');
  };

  const addUnique = (j: ConnectedJourney) => {
    const sig = `${j.kind ?? ''}|${j.legs.map((l) => `${l.mode}:${l.fromName}:${l.toName}`).join('>')}`;
    const existing = sigMap.get(sig);
    if (existing) {
      // If another bus runs the exact same corridor stops, append its name with " / " (max 3 names)
      const existingBusIdx = existing.legs.findIndex(
        (l) => l.mode === 'bus_non_ac' || l.mode === 'bus_ac' || l.mode === 'minibus'
      );
      const nextBusIdx = j.legs.findIndex(
        (l) => l.mode === 'bus_non_ac' || l.mode === 'bus_ac' || l.mode === 'minibus'
      );
      if (
        existing.kind === 'bus' &&
        j.kind === 'bus' &&
        existingBusIdx !== -1 &&
        nextBusIdx !== -1
      ) {
        const exLeg = existing.legs[existingBusIdx];
        const nxLeg = j.legs[nextBusIdx];

        const regEn = pushUniqueStrings(
          [...(exLeg.operators ?? [])],
          nxLeg.operators ?? []
        );
        const regBn = pushUniqueStrings(
          [...(exLeg.operatorsBn ?? [])],
          nxLeg.operatorsBn ?? []
        );
        const womenEn = pushUniqueStrings(
          [...(exLeg.womenOnlyOperators ?? [])],
          nxLeg.womenOnlyOperators ?? []
        );
        const womenBn = pushUniqueStrings(
          [...(exLeg.womenOnlyOperatorsBn ?? [])],
          nxLeg.womenOnlyOperatorsBn ?? []
        );

        const isAc = exLeg.mode === 'bus_ac' || nxLeg.mode === 'bus_ac';
        const mergedLabelEn =
          regEn.length > 0 || womenEn.length > 0
            ? formatOperatorPreview(regEn, womenEn, 3, false, isAc)
            : exLeg.label;
        const mergedLabelBn =
          regBn.length > 0 || womenBn.length > 0
            ? formatOperatorPreview(regBn, womenBn, 3, true, isAc)
            : exLeg.labelBn;

        // If the new bus runs the same corridor stops in a SHORTER distance/fare, adopt its geometry & fare!
        const nextIsBetter =
          nxLeg.distanceKm + 0.4 < exLeg.distanceKm ||
          (Math.abs(nxLeg.distanceKm - exLeg.distanceKm) <= 0.4 && nxLeg.fare < exLeg.fare);

        if (nextIsBetter) {
          existing.legs[existingBusIdx] = {
            ...nxLeg,
            labelBn: mergedLabelBn,
            label: mergedLabelEn,
            routeCode: mergedLabelBn,
            operators: regEn,
            operatorsBn: regBn,
            womenOnlyOperators: womenEn,
            womenOnlyOperatorsBn: womenBn,
          };
          existing.totalDistanceKm = Number(existing.legs.reduce((s, l) => s + l.distanceKm, 0).toFixed(1));
          existing.totalDurationMin = Math.round(existing.legs.reduce((s, l) => s + l.durationMin, 0));
          existing.totalFare = Math.round(existing.legs.reduce((s, l) => s + l.fare, 0));
        } else {
          exLeg.labelBn = mergedLabelBn;
          exLeg.label = mergedLabelEn;
          exLeg.routeCode = mergedLabelBn;
          exLeg.operators = regEn;
          exLeg.operatorsBn = regBn;
          exLeg.womenOnlyOperators = womenEn;
          exLeg.womenOnlyOperatorsBn = womenBn;
        }
        existing.title = buildCleanTitle(existing.legs, false, existing.kind);
        existing.titleBn = buildCleanTitle(existing.legs, true, existing.kind);
      }
      return;
    }

    const cleaned: ConnectedJourney = {
      ...j,
      legs: j.legs.map((l) => ({
        ...l,
        operators: l.operators ? [...l.operators] : undefined,
        operatorsBn: l.operatorsBn ? [...l.operatorsBn] : undefined,
        womenOnlyOperators: l.womenOnlyOperators ? [...l.womenOnlyOperators] : undefined,
        womenOnlyOperatorsBn: l.womenOnlyOperatorsBn ? [...l.womenOnlyOperatorsBn] : undefined,
      })),
    };
    cleaned.title = buildCleanTitle(cleaned.legs, false, cleaned.kind);
    cleaned.titleBn = buildCleanTitle(cleaned.legs, true, cleaned.kind);
    sigMap.set(sig, cleaned);
    allCandidates.push(cleaned);
  };

  // Enforce Dhaka Metro Rail (MRT-6) operating schedule for the chosen day/time!
  // Never suppress Metro or Metro+Bus solely because Metro costs ৳20 vs a ৳10 bus;
  // only drop genuinely absurd detouring rail paths.
  const metroStatus = getMetroOperatingStatus(departureTime);
  const cheapestDirect = dirJourneys.length > 0
    ? [...dirJourneys].sort((a, b) => a.totalFare - b.totalFare)[0]
    : null;
  const baseDistRef = roadDistanceKm > 0 ? roadDistanceKm : crowKm * 1.22;
  const directIsShortClean = Boolean(
    cheapestDirect &&
      crowKm <= 6.5 &&
      cheapestDirect.totalDistanceKm <= Math.max(roadDistanceKm * 1.25 + 1.0, crowKm * 1.55 + 1.0)
  );
  if (metroStatus.isOpen) {
    for (const j of baseJourneys.filter((x) => x.kind === 'metro')) {
      if (
        directIsShortClean &&
        cheapestDirect &&
        j.totalDistanceKm > Math.max(cheapestDirect.totalDistanceKm + 1.8, baseDistRef * 1.4 + 1.0)
      ) {
        continue;
      }
      addUnique(j);
    }
    for (const j of metroBusJourneys) {
      if (
        directIsShortClean &&
        cheapestDirect &&
        j.totalDistanceKm > Math.max(cheapestDirect.totalDistanceKm + 1.8, baseDistRef * 1.4 + 1.2)
      ) {
        continue;
      }
      addUnique(j);
    }
  }

  for (const j of dirJourneys) addUnique(j);
  // Add chart single bus only if directory didn't already give us direct bus options
  if (dirJourneys.length === 0) {
    for (const j of baseJourneys.filter((x) => x.kind === 'bus')) addUnique(j);
  }
  for (const j of xferDirJourneys) addUnique(j);
  if (xferDirJourneys.length === 0 && !hasGoodDirectBus) {
    for (const j of baseJourneys.filter((x) => x.kind === 'bus_transfer')) addUnique(j);
  }

  for (const j of waterTaxiJourneys) addUnique(j);
  for (const j of lagunaJourneys) addUnique(j);

  // Google-style efficiency sort: fare + distance detour + transfer penalty (NO jam bias!)
  const score = (j: ConnectedJourney) => {
    const detour = Math.max(0, j.totalDistanceKm - (roadDistanceKm > 0 ? roadDistanceKm : crowKm * 1.22));
    const metroBonus = j.kind === 'metro' ? -6 : j.kind === 'metro_bus' ? -2 : 0;
    const busCount = j.legs.filter(
      (l) =>
        l.mode === 'bus_non_ac' ||
        l.mode === 'bus_ac' ||
        l.mode === 'minibus' ||
        l.mode === 'laguna' ||
        l.mode === 'water_taxi'
    ).length;
    return j.totalFare * 0.75 + detour * 5.5 + Math.max(0, busCount - 1) * 14 + metroBonus;
  };

  const coreTransit = allCandidates
    .filter((j) => j.kind !== 'laguna' && j.kind !== 'water_taxi')
    .sort((a, b) => score(a) - score(b) || a.totalFare - b.totalFare);
  const specialFixed = allCandidates
    .filter((j) => j.kind === 'laguna' || j.kind === 'water_taxi')
    .sort((a, b) => score(a) - score(b) || a.totalFare - b.totalFare);

  // Guarantee top Metro & Bus options are never pushed out by Laguna/Water Taxi
  const picked: ConnectedJourney[] = [
    ...coreTransit.slice(0, 4),
    ...specialFixed.slice(0, 2),
  ];
  if (picked.length < 6) {
    for (const extra of coreTransit.slice(4)) {
      if (picked.length >= 6) break;
      picked.push(extra);
    }
  }
  picked.sort((a, b) => score(a) - score(b) || a.totalFare - b.totalFare);

  const isPureDirectBus = Boolean(
    dirJourneys.length > 0 && dirJourneys[0].isDirectStationTrip && sortedDirect.length > 0
  );

  return {
    journeys: picked,
    isPureStationTrip: isPureMetroStationTrip || isPureDirectBus,
    metroStatus,
  };
}
