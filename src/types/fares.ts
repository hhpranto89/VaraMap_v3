export type Language = 'en' | 'bn';

export type RoutingGroup = 'DRIVING' | 'TWO_WHEELER' | 'LOCAL';

export type PricingModel =
  | 'bus_chart_or_per_km'
  | 'bus_chart_or_slab'
  | 'per_km'
  | 'slab'
  | 'slab_time';

export type VehicleCategory = 'bus' | 'local' | 'two_wheeler' | 'car';

export interface VehicleRule {
  id: string;
  category: VehicleCategory;
  name: string;
  nameBn: string;
  routingGroup: RoutingGroup;
  pricingModel: PricingModel;
  baseFare: number;
  baseDistanceKm: number;
  perKm: number;
  perMin: number;
  minFare: number;
  roundingStep: number;
  operatorSet: boolean;
  verifyGazette: boolean;
  isEstimate: boolean;
  color: string;
  note: string;
  noteBn: string;
  gazetteRef?: string;
  gazetteRefBn?: string;
  sourceAuthority?: string;
  sourceAuthorityBn?: string;
  chargeType?: 'per_person' | 'full_vehicle';
  bookingFee?: number;
  shortTripFare?: number;
}

export interface BusStop {
  id: string;
  name: string;
  nameBn: string;
  aliases?: string[];
  lat: number;
  lng: number;
  kmFromStart: number;
  fareFromStart: number;
}

export interface BusRoute {
  id: string;
  code: string;
  name: string;
  nameBn: string;
  operators: string;
  serviceType: string;
  note?: string;
  noteBn?: string;
  sourcePage?: number;
  fareMatrix?: number[][];
  stops: BusStop[];
}

export interface MetroLine {
  id: string;
  code: string;
  name: string;
  nameBn: string;
  operators: string;
  perKm: number;
  minFare: number;
  maxFare: number;
  roundingStep: number;
  rapidPassDiscountPct: number;
  color: string;
  note?: string;
  noteBn?: string;
  gazetteRef?: string;
  gazetteRefBn?: string;
  fareMatrix?: number[][];
  stations: BusStop[];
}

export interface MetroTripMatch {
  line: MetroLine;
  originStation: BusStop;
  destStation: BusStop;
  originGapKm: number;
  destGapKm: number;
  railDistanceKm: number;
  durationMin: number;
  fare: number;
  rapidPassFare: number;
  stopsCount: number;
  path: Array<{ lat: number; lng: number }>;
  stationsPassed: BusStop[];
}

export interface FaresConfig {
  schemaVersion: number;
  version: string;
  effectiveDate: string;
  currency: string;
  currencySymbol: string;
  timezone: string;
  sourceLabel: string;
  sourceLabelBn: string;
  disclaimer: string;
  disclaimerBn: string;
  maxStopMatchKm: number;
  vehicles: VehicleRule[];
  busRoutes: BusRoute[];
  metroRail?: MetroLine[];
  howToReadFareMatrix?: string;
  otherServices?: Array<Record<string, unknown>>;
}

export type TariffSourceType = 'remote' | 'seed' | 'local-override';

export interface CachedTariffRecord {
  data: FaresConfig;
  fetchedAt: string; // ISO UTC timestamp
  cycleKey: string; // YYYY-MM in Asia/Dhaka
  sourceUrl: string;
  sourceType: TariffSourceType;
  etag?: string;
}

export interface SyncResult {
  record: CachedTariffRecord;
  isOfflineFallback: boolean;
  servedFromCache: boolean;
  syncError: string | null;
}

export interface LocationPoint {
  lat: number;
  lng: number;
  label: string;
  placeId?: string;
  address?: string;
  source: 'place' | 'pin' | 'gps' | 'chart';
}

export interface RouteGeometryData {
  routingGroup: RoutingGroup;
  travelModeUsed: string;
  distanceMeters: number;
  durationMillis: number;
  /** Decoded path coordinates held strictly in session memory */
  path: Array<{ lat: number; lng: number }>;
  bounds: {
    north: number;
    south: number;
    east: number;
    west: number;
  } | null;
  isEstimatedFallback: boolean;
  fallbackNote?: string;
  /** Alternate longer paths returned by Routes API (for visual context) */
  alternatives?: Array<{
    distanceMeters: number;
    durationMillis: number;
    path: Array<{ lat: number; lng: number }>;
  }>;
  isClosestSelected?: boolean;
  roadNames?: string[];
}

export interface BusSegment {
  fromStop: BusStop;
  toStop: BusStop;
  distanceKm: number;
  segmentFare: number;
}

export interface MatchedBusFare {
  route: BusRoute;
  originStop: BusStop;
  destStop: BusStop;
  reversed: boolean;
  stopDistanceKm: number;
  fare: number;
  matchMethod: 'name' | 'proximity';
  segments: BusSegment[];
}

export interface CalculatedVehicleFare {
  rule: VehicleRule;
  fare: number;
  distanceKm: number;
  durationMin: number;
  travelModeUsed: string;
  isEstimatedFallback: boolean;
  formulaLabel: string;
  formulaLabelBn: string;
  matchedBus: MatchedBusFare | null;
  usedChartFare: boolean;
  usedMinFareClamp: boolean;
}

export type FeederChoice =
  | 'auto'
  | 'walk'
  | 'rickshaw'
  | 'e_rickshaw'
  | 'cng'
  | 'bike'
  | 'taxi_car';

export type ConnectedLegMode =
  | 'walk'
  | 'rickshaw'
  | 'e_rickshaw'
  | 'cng'
  | 'bike'
  | 'taxi_car'
  | 'bus_non_ac'
  | 'minibus'
  | 'bus_ac'
  | 'laguna'
  | 'water_taxi'
  | 'metro';

export interface ConnectedLeg {
  mode: ConnectedLegMode;
  label: string;
  labelBn: string;
  routeCode?: string;
  fromName: string;
  fromNameBn: string;
  toName: string;
  toNameBn: string;
  fromLatLng: { lat: number; lng: number };
  toLatLng: { lat: number; lng: number };
  distanceKm: number;
  durationMin: number;
  fare: number;
  color: string;
  path?: Array<{ lat: number; lng: number }>;
  stopsCount?: number;
  stops?: string[];
  stopsBn?: string[];
  isFeeder?: boolean;
  roadNames?: string[];
  operators?: string[];
  operatorsBn?: string[];
  womenOnlyOperators?: string[];
  womenOnlyOperatorsBn?: string[];
}

export interface ConnectedJourney {
  id: string;
  kind?: 'metro' | 'metro_bus' | 'bus' | 'bus_transfer' | 'laguna' | 'water_taxi';
  title: string;
  titleBn: string;
  badge: string;
  badgeBn: string;
  legs: ConnectedLeg[];
  totalDistanceKm: number;
  totalDurationMin: number;
  totalFare: number;
  transfers: number;
  isDirectStationTrip?: boolean;
  bounds: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
  highlightStops: Array<{
    id: string;
    name: string;
    nameBn: string;
    lat: number;
    lng: number;
    isTransfer?: boolean;
  }>;
}

export type SplitLegMode =
  | 'bus_non_ac'
  | 'minibus'
  | 'bus_ac'
  | 'laguna'
  | 'water_taxi'
  | 'metro'
  | 'rickshaw'
  | 'e_rickshaw'
  | 'cng'
  | 'bike'
  | 'taxi_car'
  | 'walk';

export interface CustomSplitLeg {
  id: string;
  mode: SplitLegMode;
  distanceKm: number;
  fromLabel?: string;
  toLabel?: string;
}

export interface TrackedPoint {
  lat: number;
  lng: number;
  timestamp: number;
  accuracy?: number;
  speedKmh?: number;
}

export interface CompletedTripSummary {
  vehicleId: string;
  vehicleName: string;
  vehicleNameBn: string;
  plannedDistanceKm: number;
  plannedDurationMin: number;
  plannedFare: number;
  actualDistanceKm: number;
  actualDurationMin: number;
  actualFare: number;
  usedChartFare: boolean;
  endedEarly: boolean;
  gpsPointsCount: number;
  startedAt: number;
  endedAt: number;
  trackedPath: TrackedPoint[];
  originLabel: string;
  destLabel: string;
  dropoffLabel: string;
}

export interface GoogleTransitStep {
  travelMode: 'TRANSIT' | 'WALKING';
  lineName?: string;
  lineShortName?: string;
  vehicleType?: string;
  vehicleLabel?: string;
  color: string;
  textColor: string;
  agencyName?: string;
  departureStop?: string;
  arrivalStop?: string;
  departureStopLocation?: { lat: number; lng: number } | null;
  arrivalStopLocation?: { lat: number; lng: number } | null;
  departureTimeIso?: string;
  arrivalTimeIso?: string;
  stopCount: number;
  headsign?: string;
  headwayMin?: number;
  distanceKm: number;
  durationMin: number;
  fare: number;
  isMetro: boolean;
  path: Array<{ lat: number; lng: number }>;
}

export interface GoogleTransitOption {
  id: string;
  summaryLabel: string;
  steps: GoogleTransitStep[];
  transitStepsCount: number;
  totalDistanceKm: number;
  totalDurationMin: number;
  totalFare: number;
  departureTimeIso?: string;
  arrivalTimeIso?: string;
  path: Array<{ lat: number; lng: number }>;
  bounds: {
    north: number;
    south: number;
    east: number;
    west: number;
  } | null;
  transfers: number;
}
