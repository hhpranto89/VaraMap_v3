import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Bus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CornerUpRight,
  FileText,
  Info,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Menu,
  Navigation,
  RefreshCw,
  X,
} from 'lucide-react';
import { AboutUsView } from './components/AboutUsView';
import { AdminStudioView } from './components/AdminStudioView';
import { BusRoutesView } from './components/BusRoutesView';
import { DeveloperBrandBlock } from './components/DeveloperBrandBlock';
import { DhakaMapPanel, type PinMode } from './components/DhakaMapPanel';
import { FareComparisonList } from './components/FareComparisonList';
import { GoogleMapsIcon } from './components/GoogleMapsIcon';
import { getBoardingText, LiveTrackerBar } from './components/LiveTrackerBar';
import { LocationPermissionModal } from './components/LocationPermissionModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OfficialFareGuideView } from './components/OfficialFareGuideView';
import { OsmNoteReportModal } from './components/OsmNoteReportModal';
import { PlaceInput } from './components/PlaceInput';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TripSummaryModal } from './components/TripSummaryModal';
import {
  applyFeederOverridesToJourney,
  calculateSimpleFareForRule,
  calculateVehicleFare,
  computeTrackedDistanceKm,
  DHAKA_CENTER,
  haversineKm,
  isInsideDhakaBounds,
} from './lib/fareEngine';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
} from './lib/googleMapsUrl';
import {
  findAccessBridgeBusesForTrip,
  getDirectoryItemMode,
  getStopCoords,
  matchDirectoryBusesForTrip,
  syncRemoteBusDirectory,
  useDhakaBusDirectory,
  type DhakaDirectoryBus,
  type MatchedDirectoryBus,
} from './lib/dhakaBusDirectory';
import { buildEfficientMixedJourneys, type MetroOperatingStatus } from './lib/mixedRouting';
import { prewarmJourneySnaps } from './lib/osmRouting';
import {
  reverseGeocodeOsm,
  type OsmReverseResult,
} from './lib/osmServices';
import { syncFaresTariff } from './lib/fareSync';
import {
  formatCurrency,
  formatDhakaDate,
  formatDuration,
  formatNum,
  UI_COPY,
} from './lib/i18n';
import { buildTripKey } from './lib/routeCache';
import type {
  CachedTariffRecord,
  CalculatedVehicleFare,
  CompletedTripSummary,
  ConnectedJourney,
  FeederChoice,
  Language,
  LocationPoint,
  RouteGeometryData,
  RoutingGroup,
  TrackedPoint,
} from './types/fares';

type AppRoute = 'calculator' | 'routes' | 'fares' | 'admin' | 'about';
type SheetSnap = 'peek' | 'half' | 'full';

function getInitialRoute(): AppRoute {
  const hash = window.location.hash.replace(/^#/, '').replace(/\/+$/, '');
  const candidate = hash || window.location.pathname.replace(/\/+$/, '');
  if (candidate === '/admin') return 'admin';
  if (candidate === '/routes') return 'routes';
  if (candidate === '/fares') return 'fares';
  if (candidate === '/about') return 'about';
  return 'calculator';
}

function getInitialLang(): Language {
  try {
    const saved = window.localStorage.getItem('dhaka_fare_tracker_lang');
    if (saved === 'bn' || saved === 'en') return saved;
  } catch {
    // ignore
  }
  return 'bn';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(getInitialRoute);
  const [lang, setLang] = useState<Language>(getInitialLang);
  const [menuOpen, setMenuOpen] = useState(false);

  // Tariff JSON sync state
  const [tariffRecord, setTariffRecord] = useState<CachedTariffRecord | null>(null);
  const [isOfflineFallback, setIsOfflineFallback] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  // True Google Maps flow: single search pill by default; directions panel only when opened or destination set
  const [directionsOpen, setDirectionsOpen] = useState(false);
  const [origin, setOrigin] = useState<LocationPoint | null>(null);
  const [destination, setDestination] = useState<LocationPoint | null>(null);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
  } | null>(null);
  const [droppedPin, setDroppedPin] = useState<{ lat: number; lng: number } | null>(null);
  const [droppedPinInfo, setDroppedPinInfo] = useState<{
    loading: boolean;
    result: OsmReverseResult | null;
  }>({ loading: false, result: null });
  const [previewBus, setPreviewBus] = useState<MatchedDirectoryBus | null>(null);
  const [previewRoadNames, setPreviewRoadNames] = useState<string[]>([]);
  const [pinMode, setPinMode] = useState<PinMode>('none');
  const [geoLoading, setGeoLoading] = useState(false);
  const [originGpsLoading, setOriginGpsLoading] = useState(false);
  const [tripNotice, setTripNotice] = useState<string | null>(null);
  const [locationModalAction, setLocationModalAction] = useState<'locate' | 'origin' | null>(null);
  const [showLocationAskBanner, setShowLocationAskBanner] = useState(false);

  // Bottom sheet state — starts collapsed at 'peek' so the map & road route always show first!
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('peek');
  const [desktopFaresOpen, setDesktopFaresOpen] = useState(false);
  const dragStartYRef = useRef<number | null>(null);
  const didDragRef = useRef(false);
  const listDragStartYRef = useRef<number | null>(null);
  const sheetScrollRef = useRef<HTMLDivElement | null>(null);

  // In-memory route geometry keyed strictly to the active trip
  const [activeTripKey, setActiveTripKey] = useState<string | null>(null);
  const [routesByGroup, setRoutesByGroup] = useState<
    Partial<Record<RoutingGroup, RouteGeometryData>>
  >({});
  const [isLoadingRoutes, setIsLoadingRoutes] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('bike');
  const [selectedConnectedId, setSelectedConnectedId] = useState<string | null>(null);
  const [feederOverrides, setFeederOverrides] = useState<
    Record<string, Exclude<FeederChoice, 'auto'>>
  >({});
  const [osmReport, setOsmReport] = useState<{
    initialName: string;
    initialCoords: { lat: number; lng: number; label?: string };
  } | null>(null);

  // Deferred background calculation state (never blocks UI thread on tap!)
  const { buses: activeBuses } = useDhakaBusDirectory();
  const [departureTime, setDepartureTime] = useState<Date>(() => new Date());
  const [isComputingFares, setIsComputingFares] = useState(false);
  const [deferredTripCalc, setDeferredTripCalc] = useState<{
    key: string;
    fares: CalculatedVehicleFare[];
    baseJourneys: ConnectedJourney[];
    isPureStationTrip: boolean;
    metroStatus: MetroOperatingStatus;
  } | null>(null);

  // Live ride tracking state (100% real GPS — no demo simulation)
  const [isTracking, setIsTracking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [trackingVehicleId, setTrackingVehicleId] = useState<string>('bus_non_ac');
  const [trackedPath, setTrackedPath] = useState<TrackedPoint[]>([]);
  const [boardingSpotLabel, setBoardingSpotLabel] = useState<string | null>(null);
  const [currentSpotLabel, setCurrentSpotLabel] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [startedAt, setStartedAt] = useState<number>(0);
  const [followUser, setFollowUser] = useState(true);
  const [liveLocateActive, setLiveLocateActive] = useState(false);
  const [gpsRestartNonce, setGpsRestartNonce] = useState(0);
  const [liveSpotLabel, setLiveSpotLabel] = useState<string | null>(null);
  const [liveTrail, setLiveTrail] = useState<Array<{ lat: number; lng: number }>>([]);
  const [gpsLost, setGpsLost] = useState(false);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [tripSummary, setTripSummary] = useState<CompletedTripSummary | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const liveWatchIdRef = useRef<number | null>(null);
  const liveLastGoodRef = useRef<{ lat: number; lng: number; timestamp: number; accuracy?: number } | null>(null);
  const liveLastGeocodedRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastGeocodedPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const boardingGeocodedRef = useRef<boolean>(false);
  const lastAutoAppliedTripRef = useRef<string | null>(null);

  const copy = UI_COPY[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem('dhaka_fare_tracker_lang', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    const onRouteChange = () => setRoute(getInitialRoute());
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  // Auto-dismiss transient toast notices after 5s
  useEffect(() => {
    if (!tripNotice) return;
    const t = window.setTimeout(() => setTripNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [tripNotice]);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    setMenuOpen(false);
    const nextHash =
      next === 'admin'
        ? '#/admin'
        : next === 'routes'
          ? '#/routes'
          : next === 'fares'
            ? '#/fares'
            : next === 'about'
              ? '#/about'
              : '';
    if (nextHash) {
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      }
    } else if (window.location.hash) {
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${window.location.search}`
      );
    }
  }, []);

  const runTariffSync = useCallback(async (forceRefresh = false, overrideUrl?: string) => {
    setIsSyncing(true);
    setBootError(null);
    try {
      const [result] = await Promise.all([
        syncFaresTariff({ forceRefresh, overrideUrl }),
        syncRemoteBusDirectory(forceRefresh),
      ]);
      setTariffRecord(result.record);
      setIsOfflineFallback(result.isOfflineFallback);
      setSyncError(result.syncError);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to load fare tariff.');
    } finally {
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    void runTariffSync(false);
  }, [runTariffSync]);

  // Auto-locate GPS helper with fresh hardware fix on manual tap (maximumAge: 0)
  // and automatic low-accuracy fallback for indoor/desktop reliability
  const locateUser = useCallback(
    (options?: {
      setAsOrigin?: boolean;
      recenter?: boolean;
      silent?: boolean;
      startLiveWatch?: boolean;
      forceFresh?: boolean;
    }) => {
      const {
        setAsOrigin = true,
        recenter = true,
        silent = false,
        startLiveWatch = false,
        forceFresh = false,
      } = options ?? {};
      if (!navigator.geolocation) {
        if (!silent) {
          setTripNotice(
            lang === 'bn'
              ? 'এই ব্রাউজারে লোকেশন সুবিধা চালু নেই। সার্চ করুন বা ম্যাপে ট্যাপ করুন।'
              : copy.geoDenied
          );
        }
        return;
      }

      if (!silent) {
        setTripNotice(null);
        setGeoLoading(true);
      }

      if (startLiveWatch && forceFresh && liveLocateActive) {
        setGpsLost(false);
        // Reset drift filter & restart watchPosition so re-tapping always re-verifies real GPS
        liveLastGoodRef.current = null;
        setGpsRestartNonce((n) => n + 1);
      }

      // Immediately recenter to cached dot while fetching fresh GPS fix
      if (recenter && userLocation) {
        setFollowUser(true);
        setRecenterNonce((n) => n + 1);
      }

      const handleSuccess = (pos: GeolocationPosition) => {
        setGeoLoading(false);
        setGpsLost(false);
        const { latitude, longitude, accuracy } = pos.coords;
        if (!isInsideDhakaBounds(latitude, longitude)) {
          if (!silent) setTripNotice(copy.outsideDhaka);
          return;
        }
        setUserLocation({ lat: latitude, lng: longitude, accuracy });
        setShowLocationAskBanner(false);
        setLocationModalAction(null);
        liveLastGoodRef.current = { lat: latitude, lng: longitude, timestamp: Date.now(), accuracy };
        if (startLiveWatch) {
          setLiveLocateActive(true);
          setLiveTrail((prev) => {
            if (prev.length === 0) return [{ lat: latitude, lng: longitude }];
            const last = prev[prev.length - 1];
            const stepM = haversineKm(last.lat, last.lng, latitude, longitude) * 1000;
            return stepM >= 8 ? [...prev, { lat: latitude, lng: longitude }] : prev;
          });
        }
        if (setAsOrigin) {
          setOrigin({
            lat: latitude,
            lng: longitude,
            label: copy.yourLocation,
            source: 'gps',
          });
        }
        if (recenter) {
          setFollowUser(true);
          setRecenterNonce((n) => n + 1);
        }

        // Resolve the real road/area name via OpenStreetMap so users who don't know where they are see their spot name
        if (!silent || setAsOrigin || startLiveWatch) {
          liveLastGeocodedRef.current = { lat: latitude, lng: longitude };
          void reverseGeocodeOsm(latitude, longitude, lang).then((res) => {
            if (!res?.name) return;
            const pretty =
              res.area && res.area !== res.name ? `${res.name}, ${res.area}` : res.name;
            setLiveSpotLabel(pretty);
            if (setAsOrigin) {
              setOrigin((prev) =>
                prev &&
                prev.source === 'gps' &&
                Math.abs(prev.lat - latitude) < 0.0005 &&
                Math.abs(prev.lng - longitude) < 0.0005
                  ? { ...prev, label: pretty, address: res.displayName }
                  : prev
              );
            }
            if (!silent) {
              setTripNotice(
                lang === 'bn' ? `আপনার অবস্থান: ${pretty}` : `You are near: ${pretty}`
              );
            }
          });
        }
      };

      const handleFinalError = (err: GeolocationPositionError) => {
        setGeoLoading(false);
        if (silent) return;
        if (err.code === 1) {
          setLiveLocateActive(false);
          setGpsLost(false);
          setShowLocationAskBanner(false);
          setLocationModalAction(setAsOrigin ? 'origin' : 'locate');
          setTripNotice(null);
        } else if (err.code === 3) {
          if (startLiveWatch) setGpsLost(true);
          setTripNotice(
            lang === 'bn'
              ? 'লোকেশন সিগন্যাল পেতে সময় বেশি লাগছে। আবার চেষ্টা করুন বা ম্যাপে পিন দিন।'
              : 'Location request timed out. Please retry or tap the map.'
          );
        } else {
          if (startLiveWatch) setGpsLost(true);
          setTripNotice(
            lang === 'bn'
              ? 'এই মুহূর্তে জিপিএস অবস্থান পাওয়া যাচ্ছে না। সার্চ করুন বা ম্যাপে পিন দিন।'
              : 'GPS position unavailable right now. Please search or tap the map.'
          );
        }
      };

      navigator.geolocation.getCurrentPosition(
        handleSuccess,
        (err) => {
          // If permission denied, don't retry
          if (err.code === 1) {
            handleFinalError(err);
            return;
          }
          // Fallback to network/Wi-Fi accuracy (much more reliable indoors & on desktop)
          navigator.geolocation.getCurrentPosition(
            handleSuccess,
            handleFinalError,
            { enableHighAccuracy: false, timeout: 12000, maximumAge: forceFresh ? 0 : 120000 }
          );
        },
        { enableHighAccuracy: true, timeout: 7000, maximumAge: forceFresh ? 0 : 60000 }
      );
    },
    [copy.geoDenied, copy.outsideDhaka, copy.yourLocation, lang, liveLocateActive, userLocation]
  );

  // Continuous Google Maps-style real-time GPS watch (when user taps My Location once, no need to keep tapping!)
  useEffect(() => {
    if (!liveLocateActive || isTracking) {
      if (liveWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(liveWatchIdRef.current);
        liveWatchIdRef.current = null;
      }
      return;
    }
    if (!navigator.geolocation) return;

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        if (!isInsideDhakaBounds(latitude, longitude)) return;
        const nowMs = Date.now();
        const prev = liveLastGoodRef.current;

        if (prev) {
          // Reject degraded/noisy readings once we already have a solid lock
          if (
            typeof accuracy === 'number' &&
            typeof prev.accuracy === 'number' &&
            prev.accuracy <= 60 &&
            accuracy > 150
          ) {
            return;
          }
          const stepM = haversineKm(prev.lat, prev.lng, latitude, longitude) * 1000;
          const dtSec = Math.max(0.5, (nowMs - prev.timestamp) / 1000);
          const impliedKmh = (stepM / 1000) / (dtSec / 3600);
          // Reject impossible GPS teleport spikes (>140 km/h)
          if (impliedKmh > 140 && stepM > 120) return;
          // Ignore tiny stationary GPS jitter (<4m) unless accuracy noticeably improved
          const accImproved =
            typeof accuracy === 'number' &&
            typeof prev.accuracy === 'number' &&
            accuracy + 10 < prev.accuracy;
          if (stepM < 4 && !accImproved) return;
        }

        setGpsLost(false);
        setGeoLoading(false);
        liveLastGoodRef.current = { lat: latitude, lng: longitude, timestamp: nowMs, accuracy };
        setUserLocation({ lat: latitude, lng: longitude, accuracy });
        setLiveTrail((prevTrail) => {
          if (prevTrail.length === 0) return [{ lat: latitude, lng: longitude }];
          const lastPt = prevTrail[prevTrail.length - 1];
          const movedM = haversineKm(lastPt.lat, lastPt.lng, latitude, longitude) * 1000;
          return movedM >= 8 ? [...prevTrail, { lat: latitude, lng: longitude }] : prevTrail;
        });

        const lastGeo = liveLastGeocodedRef.current;
        if (!lastGeo || haversineKm(lastGeo.lat, lastGeo.lng, latitude, longitude) * 1000 >= 120) {
          liveLastGeocodedRef.current = { lat: latitude, lng: longitude };
          void reverseGeocodeOsm(latitude, longitude, lang).then((res) => {
            if (!res?.name) return;
            const pretty =
              res.area && res.area !== res.name ? `${res.name}, ${res.area}` : res.name;
            setLiveSpotLabel(pretty);
          });
        }
      },
      (err) => {
        if (err.code === 1) {
          setLiveLocateActive(false);
          setGpsLost(false);
          setShowLocationAskBanner(false);
          setLocationModalAction('locate');
          setTripNotice(null);
        } else {
          setGpsLost(true);
        }
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 12000 }
    );
    liveWatchIdRef.current = id;

    return () => {
      if (navigator.geolocation) navigator.geolocation.clearWatch(id);
      liveWatchIdRef.current = null;
    };
  }, [liveLocateActive, isTracking, gpsRestartNonce, lang, copy.geoDenied]);

  // Auto-reconnect live GPS stream when user returns to the app/tab
  useEffect(() => {
    if (!liveLocateActive || isTracking) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setGpsRestartNonce((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [liveLocateActive, isTracking]);

  // On load: silently show blue dot if granted, or offer a clean one-tap prompt pill if undecided
  useEffect(() => {
    if (!navigator.geolocation || typeof navigator.permissions?.query !== 'function') return;
    let cancelled = false;
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((status) => {
        if (cancelled) return;
        if (status.state === 'granted') {
          locateUser({ setAsOrigin: false, recenter: false, silent: true });
        } else if (status.state === 'prompt') {
          try {
            const dismissed = window.localStorage.getItem('varamap_loc_ask_dismissed');
            if (dismissed !== '1') setShowLocationAskBanner(true);
          } catch {
            setShowLocationAskBanner(true);
          }
        }
        status.onchange = () => {
          if (status.state === 'granted') {
            setShowLocationAskBanner(false);
            setLocationModalAction(null);
          } else if (status.state === 'denied') {
            setShowLocationAskBanner(false);
          }
        };
      })
      .catch(() => {
        // Permissions API unsupported — skip silently
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-dismiss transient GPS/location notices after a few seconds
  useEffect(() => {
    if (!tripNotice) return;
    const t = window.setTimeout(() => setTripNotice(null), 5500);
    return () => window.clearTimeout(t);
  }, [tripNotice]);

  const handleRoutesLoaded = useCallback(
    (tripKey: string, routes: Record<RoutingGroup, RouteGeometryData>) => {
      setActiveTripKey(tripKey);
      setRoutesByGroup(routes);
      setRouteError(null);
      // Keep bottom sheet collapsed at 'peek' so the user sees the map route clearly first!
      setSheetSnap('peek');
    },
    []
  );

  useEffect(() => {
    if (!origin || !destination) {
      setRoutesByGroup({});
      setActiveTripKey(null);
      setRouteError(null);
      setIsLoadingRoutes(false);
      setSelectedConnectedId(null);
      setFeederOverrides({});
      setDeferredTripCalc(null);
      setIsComputingFares(false);
      setDesktopFaresOpen(false);
      setSheetSnap('peek');
      lastAutoAppliedTripRef.current = null;
      return;
    }
    const nextKey = buildTripKey(origin, destination);
    if (activeTripKey && activeTripKey !== nextKey) {
      setRoutesByGroup({});
      setSelectedConnectedId(null);
      setFeederOverrides({});
      setDeferredTripCalc(null);
      setSheetSnap('peek');
      setDesktopFaresOpen(false);
    }
  }, [origin, destination, activeTripKey]);

  const handleSelectDestinationFromSingleBar = (pt: LocationPoint | null) => {
    if (!pt) {
      setDestination(null);
      return;
    }
    setDestination(pt);
    setDroppedPin(null);
    setDirectionsOpen(true);
    setTripNotice(null);

    if (!origin) {
      if (userLocation) {
        setOrigin({
          lat: userLocation.lat,
          lng: userLocation.lng,
          label: copy.yourLocation,
          source: 'gps',
        });
      } else {
        // Attempt GPS silently; if unavailable, user can easily tap pin or search origin
        locateUser({ setAsOrigin: true, recenter: false, silent: true });
      }
    }
  };

  // Reverse geocode tapped map pin using OpenStreetMap Nominatim so users see real street/area names
  useEffect(() => {
    if (!droppedPin) {
      setDroppedPinInfo({ loading: false, result: null });
      return;
    }
    const controller = new AbortController();
    setDroppedPinInfo({ loading: true, result: null });
    void reverseGeocodeOsm(droppedPin.lat, droppedPin.lng, lang, controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      setDroppedPinInfo({ loading: false, result: res });
    });
    return () => controller.abort();
  }, [droppedPin, lang]);

  const handlePinDrop = useCallback(
    (lat: number, lng: number, target: 'origin' | 'destination', customLabel?: string) => {
      const resolvedLabel =
        customLabel ||
        (droppedPin &&
        Math.abs(droppedPin.lat - lat) < 0.0001 &&
        Math.abs(droppedPin.lng - lng) < 0.0001 &&
        droppedPinInfo.result?.name
          ? droppedPinInfo.result.area &&
            droppedPinInfo.result.area !== droppedPinInfo.result.name
            ? `${droppedPinInfo.result.name}, ${droppedPinInfo.result.area}`
            : droppedPinInfo.result.name
          : '');
      const label = resolvedLabel || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      const point: LocationPoint = {
        lat,
        lng,
        label,
        address: droppedPinInfo.result?.displayName,
        source: 'pin',
      };
      setPreviewBus(null);
      setPreviewRoadNames([]);
      if (target === 'origin') {
        setOrigin(point);
        setDirectionsOpen(true);
      } else {
        setDestination(point);
        setDirectionsOpen(true);
        if (!origin && userLocation) {
          setOrigin({
            lat: userLocation.lat,
            lng: userLocation.lng,
            label: copy.yourLocation,
            source: 'gps',
          });
        } else if (!origin) {
          locateUser({ setAsOrigin: true, recenter: false, silent: true });
        }
      }
      setDroppedPin(null);
      setPinMode('none');
      setTripNotice(null);
    },
    [origin, userLocation, copy.yourLocation, locateUser, droppedPin, droppedPinInfo]
  );

  const handleMapTapDrop = useCallback((lat: number, lng: number) => {
    setDroppedPin({ lat, lng });
    setTripNotice(null);
  }, []);

  const handleOutOfBounds = useCallback(() => {
    setTripNotice(copy.outsideDhaka);
  }, [copy.outsideDhaka]);

  const handleSwap = () => {
    const prevO = origin;
    setOrigin(destination);
    setDestination(prevO);
  };

  const handleExitDirections = () => {
    setDirectionsOpen(false);
    setDestination(null);
    setOrigin(null);
    setDroppedPin(null);
    setPreviewBus(null);
    setPreviewRoadNames([]);
    setPinMode('none');
    setSelectedConnectedId(null);
    setFeederOverrides({});
    setDeferredTripCalc(null);
    setDesktopFaresOpen(false);
    setSheetSnap('peek');
    setRoutesByGroup({});
  };

  const handleLoadRouteOnMap = (o: LocationPoint, d: LocationPoint) => {
    setPreviewBus(null);
    setPreviewRoadNames([]);
    setOrigin(o);
    setDestination(d);
    setDirectionsOpen(true);
    setDroppedPin(null);
    setPinMode('none');
    setFeederOverrides({});
    setTripNotice(null);
    setSheetSnap('peek');
    setDesktopFaresOpen(false);
    navigate('calculator');
  };

  const handlePreviewBusOnMap = useCallback((bus: DhakaDirectoryBus) => {
    const mode = getDirectoryItemMode(bus);
    const isAc = mode === 'bus' && /\bac\b|air[- ]?con/i.test(`${bus.en} ${bus.svc ?? ''}`);
    const stopsBn =
      Array.isArray(bus.stops_bn) && bus.stops_bn.length === bus.stops.length
        ? bus.stops_bn
        : bus.stops;
    const matched: MatchedDirectoryBus = {
      bus,
      mode,
      fromStop: bus.stops[0],
      toStop: bus.stops[bus.stops.length - 1],
      fromStopBn: stopsBn[0] || bus.stops[0],
      toStopBn: stopsBn[stopsBn.length - 1] || bus.stops[bus.stops.length - 1],
      stopsBetween: bus.stops,
      stopsBetweenBn: stopsBn,
      stopCount: Math.max(1, bus.stops.length - 1),
      estimatedFare: 0,
      totalFare: 0,
      isAc,
      isTerminalEnd: true,
      busTerminalName: bus.stops[bus.stops.length - 1],
    };
    setOrigin(null);
    setDestination(null);
    setDirectionsOpen(false);
    setDroppedPin(null);
    setPinMode('none');
    setPreviewRoadNames([]);
    setPreviewBus(matched);
    setTripNotice(null);
    navigate('calculator');
  }, []);

  const handleSetPointFromOsm = useCallback(
    (pt: LocationPoint, target: 'origin' | 'destination') => {
      setPreviewBus(null);
      setPreviewRoadNames([]);
      if (target === 'origin') {
        setOrigin(pt);
        setDirectionsOpen(true);
      } else {
        setDestination(pt);
        setDirectionsOpen(true);
        if (!origin && userLocation) {
          setOrigin({
            lat: userLocation.lat,
            lng: userLocation.lng,
            label: copy.yourLocation,
            source: 'gps',
          });
        }
      }
      setDroppedPin(null);
      setPinMode('none');
      setTripNotice(null);
    },
    [origin, userLocation, copy.yourLocation]
  );

  const openOsmReport = useCallback(
    (initialName = '', coords?: { lat: number; lng: number; label?: string }) => {
      const targetCoords =
        coords ??
        (droppedPin
          ? { lat: droppedPin.lat, lng: droppedPin.lng }
          : destination
            ? { lat: destination.lat, lng: destination.lng, label: destination.label }
            : userLocation
              ? { lat: userLocation.lat, lng: userLocation.lng }
              : { lat: DHAKA_CENTER.lat, lng: DHAKA_CENTER.lng, label: 'Dhaka' });
      setOsmReport({ initialName, initialCoords: targetCoords });
    },
    [droppedPin, destination, userLocation]
  );

  const currentTripKey = origin && destination ? buildTripKey(origin, destination) : null;

  // Use road (DRIVING) distance as the canonical actual distance immediately from OSRM
  const drivingRoute = routesByGroup.DRIVING;
  const primaryDistanceKm = drivingRoute
    ? Number((drivingRoute.distanceMeters / 1000).toFixed(1))
    : 0;
  const primaryDurationMin = drivingRoute
    ? Math.max(1, Math.round(drivingRoute.durationMillis / 60000))
    : 0;

  // Background calculation: ALWAYS runs asynchronously AFTER map route paints so tapping a name NEVER freezes!
  useEffect(() => {
    if (!tariffRecord || !origin || !destination || !currentTripKey) {
      setDeferredTripCalc(null);
      setIsComputingFares(false);
      return;
    }
    if (!drivingRoute && isLoadingRoutes) {
      setIsComputingFares(true);
      return;
    }

    let cancelled = false;
    setIsComputingFares(true);

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const fares: CalculatedVehicleFare[] = [];
      for (const rule of tariffRecord.data.vehicles) {
        const geo = routesByGroup[rule.routingGroup];
        if (!geo) continue;
        fares.push(calculateVehicleFare(rule, geo, origin, destination, tariffRecord.data));
      }

      const roadKm = drivingRoute ? drivingRoute.distanceMeters / 1000 : 0;
      const directBuses = matchDirectoryBusesForTrip(
        origin,
        destination,
        tariffRecord.data,
        roadKm,
        activeBuses
      );
      const bridgeBuses =
        directBuses.length >= 4
          ? []
          : findAccessBridgeBusesForTrip(
              origin,
              destination,
              tariffRecord.data,
              roadKm,
              new Set(directBuses.map((b) => b.bus.en)),
              activeBuses
            );

      const { journeys, isPureStationTrip, metroStatus } = buildEfficientMixedJourneys(
        origin,
        destination,
        tariffRecord.data,
        roadKm,
        directBuses,
        bridgeBuses,
        activeBuses,
        departureTime
      );

      if (!cancelled) {
        setDeferredTripCalc({
          key: currentTripKey,
          fares,
          baseJourneys: journeys,
          isPureStationTrip,
          metroStatus,
        });
        setIsComputingFares(false);
        prewarmJourneySnaps(journeys);

        const isNewTrip = currentTripKey !== lastAutoAppliedTripRef.current;
        if (isNewTrip) {
          lastAutoAppliedTripRef.current = currentTripKey;
          setFeederOverrides({});
          if (journeys.length > 0) {
            setSelectedConnectedId(journeys[0].id);
          } else {
            setSelectedConnectedId(null);
            const fallbackVehicle = fares.find((f) => f.rule.id === 'bike') ?? fares[0];
            if (fallbackVehicle) setSelectedVehicleId(fallbackVehicle.rule.id);
          }
        } else {
          setSelectedConnectedId((prev) => {
            if (prev === null) return null;
            if (journeys.some((j) => j.id === prev)) return prev;
            return journeys.length > 0 ? journeys[0].id : null;
          });
        }
      }
    }, 35);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    tariffRecord,
    origin,
    destination,
    currentTripKey,
    routesByGroup,
    drivingRoute,
    isLoadingRoutes,
    activeBuses,
    departureTime,
  ]);

  const activeCalc =
    deferredTripCalc && currentTripKey && deferredTripCalc.key === currentTripKey
      ? deferredTripCalc
      : null;
  const calculatedFares = activeCalc?.fares ?? [];
  const isPureStationTrip = activeCalc?.isPureStationTrip ?? false;

  const connectedJourneys = useMemo(() => {
    if (!activeCalc || !tariffRecord) return [];
    return activeCalc.baseJourneys.map((j) =>
      applyFeederOverridesToJourney(j, feederOverrides, tariffRecord.data)
    );
  }, [activeCalc, feederOverrides, tariffRecord]);

  const activeConnectedJourney = useMemo(
    () => connectedJourneys.find((j) => j.id === selectedConnectedId) ?? null,
    [connectedJourneys, selectedConnectedId]
  );

  const selectedFare =
    calculatedFares.find((f) => f.rule.id === selectedVehicleId) ?? calculatedFares[0] ?? null;

  const handleOverrideFeederLeg = useCallback(
    (journeyId: string, legIndex: number, mode: Exclude<FeederChoice, 'auto'>) => {
      setFeederOverrides((prev) => ({
        ...prev,
        [`${journeyId}::${legIndex}`]: mode,
      }));
      setSelectedConnectedId(journeyId);
    },
    []
  );

  const handleSelectVehicleFromList = useCallback((id: string) => {
    setSelectedVehicleId(id);
    setSelectedConnectedId(null);
  }, []);

  const handleSelectConnectedFromList = useCallback((id: string) => {
    setSelectedConnectedId(id);
  }, []);

  const activeRoutingGroup: RoutingGroup = selectedFare?.rule.routingGroup ?? 'DRIVING';
  const matchedBusRoute = selectedFare?.matchedBus?.route ?? null;
  const isFixedRouteMode =
    selectedFare?.rule.category === 'bus' ||
    selectedFare?.rule.id === 'laguna' ||
    selectedFare?.rule.id === 'mrt_6' ||
    selectedFare?.rule.id === 'metro';
  const altRoutesCount = isFixedRouteMode
    ? 0
    : routesByGroup[activeRoutingGroup]?.alternatives?.length ?? 0;
  const hasTrip = Boolean(origin && destination);

  const googleMapsUrl = useMemo(() => {
    if (!origin || !destination) return null;
    const isTransitMode =
      Boolean(activeConnectedJourney) ||
      selectedFare?.rule.category === 'bus' ||
      selectedFare?.rule.id === 'laguna' ||
      selectedFare?.rule.id === 'mrt_6' ||
      selectedFare?.rule.id === 'metro';
    const travelMode =
      selectedFare?.rule.id === 'walk'
        ? 'walking'
        : isTransitMode
          ? 'transit'
          : 'driving';
    return buildGoogleMapsDirectionsUrl(origin, destination, travelMode);
  }, [origin, destination, activeConnectedJourney, selectedFare]);

  // Compute exact real-time position relative to the active mixed/regular route
  const liveRouteProgress = useMemo(() => {
    if (!liveLocateActive || !userLocation || !destination || isTracking) return null;
    const remainKm = haversineKm(
      userLocation.lat,
      userLocation.lng,
      destination.lat,
      destination.lng
    );

    let traveledKm = 0;
    for (let i = 1; i < liveTrail.length; i++) {
      traveledKm += haversineKm(
        liveTrail[i - 1].lat,
        liveTrail[i - 1].lng,
        liveTrail[i].lat,
        liveTrail[i].lng
      );
    }

    let activeLegLabel: string | null = null;
    if (activeConnectedJourney && activeConnectedJourney.legs.length > 0) {
      let bestDistKm = Infinity;
      let bestLeg = activeConnectedJourney.legs[0];
      for (const leg of activeConnectedJourney.legs) {
        const pts =
          leg.path && leg.path.length > 0 ? leg.path : [leg.fromLatLng, leg.toLatLng];
        for (const p of pts) {
          const d = haversineKm(userLocation.lat, userLocation.lng, p.lat, p.lng);
          if (d < bestDistKm) {
            bestDistKm = d;
            bestLeg = leg;
          }
        }
      }
      if (bestDistKm <= 0.8) {
        activeLegLabel = (lang === 'bn' ? bestLeg.labelBn : bestLeg.label)
          .split(' / ')[0]
          .trim();
      }
    }

    return {
      remainKm,
      traveledKm,
      nearDest: remainKm < 0.12,
      activeLegLabel,
      accuracyM:
        typeof userLocation.accuracy === 'number'
          ? Math.round(userLocation.accuracy)
          : null,
    };
  }, [liveLocateActive, userLocation, destination, isTracking, activeConnectedJourney, lang, liveTrail]);

  // Dedicated GPS button beside the Origin input: fetches fresh real GPS and sets it directly as trip origin
  const handleSetOriginFromGps = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    setPinMode('none');
    setDroppedPin(null);
    setTripNotice(null);

    if (!navigator.geolocation) {
      setTripNotice(
        lang === 'bn'
          ? 'এই ব্রাউজারে লোকেশন সুবিধা চালু নেই। সার্চ করুন বা ম্যাপে পিন দিন।'
          : copy.geoDenied
      );
      return;
    }

    setOriginGpsLoading(true);

    const applyOriginPos = (pos: GeolocationPosition) => {
      setOriginGpsLoading(false);
      const { latitude, longitude, accuracy } = pos.coords;
      if (!isInsideDhakaBounds(latitude, longitude)) {
        setTripNotice(copy.outsideDhaka);
        return;
      }
      setUserLocation({ lat: latitude, lng: longitude, accuracy });
      setShowLocationAskBanner(false);
      setLocationModalAction(null);
      liveLastGoodRef.current = { lat: latitude, lng: longitude, timestamp: Date.now(), accuracy };
      setOrigin({
        lat: latitude,
        lng: longitude,
        label: copy.yourLocation,
        source: 'gps',
      });
      setLiveTrail([{ lat: latitude, lng: longitude }]);
      setTripNotice(
        lang === 'bn'
          ? 'বর্তমান অবস্থান শুরুর স্থান হিসেবে যোগ করা হয়েছে'
          : 'Current GPS location set as starting point'
      );

      void reverseGeocodeOsm(latitude, longitude, lang).then((res) => {
        if (!res?.name) return;
        const pretty =
          res.area && res.area !== res.name ? `${res.name}, ${res.area}` : res.name;
        setLiveSpotLabel(pretty);
        setOrigin((prev) =>
          prev &&
          prev.source === 'gps' &&
          Math.abs(prev.lat - latitude) < 0.0005 &&
          Math.abs(prev.lng - longitude) < 0.0005
            ? { ...prev, label: pretty, address: res.displayName }
            : prev
        );
      });
    };

    const handleOriginErr = (err: GeolocationPositionError) => {
      setOriginGpsLoading(false);
      if (err.code === 1) {
        setShowLocationAskBanner(false);
        setLocationModalAction('origin');
        setTripNotice(null);
      } else if (err.code === 3) {
        setTripNotice(
          lang === 'bn'
            ? 'লোকেশন সিগন্যাল পেতে সময় বেশি লাগছে। আবার চেষ্টা করুন বা ম্যাপে পিন দিন।'
            : 'Location request timed out. Please retry or tap the map.'
        );
      } else {
        setTripNotice(
          lang === 'bn'
            ? 'এই মুহূর্তে জিপিএস অবস্থান পাওয়া যাচ্ছে না। সার্চ করুন বা ম্যাপে পিন দিন।'
            : 'GPS position unavailable right now. Please search or tap the map.'
        );
      }
    };

    navigator.geolocation.getCurrentPosition(
      applyOriginPos,
      (err) => {
        if (err.code === 1) {
          handleOriginErr(err);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          applyOriginPos,
          handleOriginErr,
          { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 }
        );
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 0 }
    );
  }, [lang, copy.geoDenied, copy.outsideDhaka, copy.yourLocation]);

  // Elapsed clock timer while tracking
  useEffect(() => {
    if (!isTracking || isPaused) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isTracking, isPaused]);

  // Live GPS watch during active ride (100% real GPS)
  useEffect(() => {
    if (!isTracking || isPaused) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!navigator.geolocation) {
      setTripNotice(copy.geoDenied);
      return;
    }

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed } = pos.coords;
        if (!isInsideDhakaBounds(latitude, longitude)) return;
        setUserLocation({ lat: latitude, lng: longitude, accuracy });

        const nowMs = Date.now();
        setTrackedPath((prev) => {
          if (prev.length > 0) {
            // Reject wildly inaccurate readings once locked
            if (typeof accuracy === 'number' && accuracy > 120) return prev;
            const last = prev[prev.length - 1];
            const stepM = haversineKm(last.lat, last.lng, latitude, longitude) * 1000;
            // Ignore <5m stationary jitter
            if (stepM < 5) return prev;
            // Reject impossible GPS teleport spikes (>130 km/h)
            const dtSec = Math.max(0.5, (nowMs - last.timestamp) / 1000);
            const impliedKmh = (stepM / 1000) / (dtSec / 3600);
            if (impliedKmh > 130 && stepM > 80) return prev;
          }
          return [
            ...prev,
            {
              lat: latitude,
              lng: longitude,
              timestamp: nowMs,
              accuracy,
              speedKmh: speed && speed > 0 ? speed * 3.6 : undefined,
            },
          ];
        });

        // Capture exact boarding spot once and gently update current spot whenever moving >=150m
        if (!boardingGeocodedRef.current) {
          boardingGeocodedRef.current = true;
          lastGeocodedPosRef.current = { lat: latitude, lng: longitude };
          void reverseGeocodeOsm(latitude, longitude, lang).then((res) => {
            if (!res?.name) return;
            const pretty =
              res.area && res.area !== res.name ? `${res.name}, ${res.area}` : res.name;
            setBoardingSpotLabel((prev) => prev ?? pretty);
            setCurrentSpotLabel(pretty);
          });
        } else {
          const lastGeo = lastGeocodedPosRef.current;
          if (!lastGeo || haversineKm(lastGeo.lat, lastGeo.lng, latitude, longitude) * 1000 >= 150) {
            lastGeocodedPosRef.current = { lat: latitude, lng: longitude };
            void reverseGeocodeOsm(latitude, longitude, lang).then((res) => {
              if (!res?.name) return;
              const pretty =
                res.area && res.area !== res.name ? `${res.name}, ${res.area}` : res.name;
              setCurrentSpotLabel(pretty);
            });
          }
        }
      },
      (err) => {
        if (err.code === 1) {
          setShowLocationAskBanner(false);
          setLocationModalAction('locate');
          setTripNotice(null);
        } else if (err.code === 2) {
          setTripNotice(
            lang === 'bn'
              ? 'জিপিএস সিগন্যাল পাওয়া যাচ্ছে না — খোলা জায়গায় যান এবং লোকেশন চালু রাখুন।'
              : 'GPS signal unavailable — move outdoors and keep location enabled.'
          );
        }
      },
      { enableHighAccuracy: true, maximumAge: 2500, timeout: 12000 }
    );
    watchIdRef.current = id;

    return () => {
      if (navigator.geolocation) navigator.geolocation.clearWatch(id);
      watchIdRef.current = null;
    };
  }, [isTracking, isPaused, copy.geoDenied, lang]);

  const handleStartTracking = (vehicleId: string) => {
    const vehicleRule = tariffRecord?.data.vehicles.find((v) => v.id === vehicleId);
    setTrackingVehicleId(vehicleId);
    setSelectedVehicleId(vehicleId);
    setSelectedConnectedId(null);
    setDroppedPin(null);
    setPinMode('none');
    setIsTracking(true);
    setIsPaused(false);
    setElapsedSec(0);
    setStartedAt(Date.now());
    setFollowUser(true);
    setBoardingSpotLabel(null);
    setCurrentSpotLabel(null);
    lastGeocodedPosRef.current = null;
    boardingGeocodedRef.current = false;

    if (userLocation) {
      setTrackedPath([
        {
          lat: userLocation.lat,
          lng: userLocation.lng,
          timestamp: Date.now(),
          accuracy: userLocation.accuracy,
        },
      ]);
      setRecenterNonce((n) => n + 1);
      boardingGeocodedRef.current = true;
      lastGeocodedPosRef.current = { lat: userLocation.lat, lng: userLocation.lng };
      void reverseGeocodeOsm(userLocation.lat, userLocation.lng, lang).then((res) => {
        if (!res?.name) return;
        const pretty =
          res.area && res.area !== res.name ? `${res.name}, ${res.area}` : res.name;
        setBoardingSpotLabel(pretty);
        setCurrentSpotLabel(pretty);
      });
    } else {
      setTrackedPath([]);
    }

    if (vehicleRule) {
      setTripNotice(
        lang === 'bn'
          ? `${getBoardingText(vehicleRule, 'bn')} — লাইভ লোকেশন থেকে ভাড়া হিসাব হচ্ছে`
          : `${getBoardingText(vehicleRule, 'en')} — live GPS fare tracking active`
      );
    }

    // Immediately lock onto the user's real live GPS position when boarding
    locateUser({ setAsOrigin: false, recenter: true, silent: true });
  };

  const trackedDistanceKm = useMemo(() => computeTrackedDistanceKm(trackedPath), [trackedPath]);

  const trackingVehicleRule =
    tariffRecord?.data.vehicles.find((v) => v.id === trackingVehicleId) ??
    tariffRecord?.data.vehicles[0] ??
    null;

  const plannedForTracking =
    calculatedFares.find((f) => f.rule.id === trackingVehicleId) ?? selectedFare;

  const liveFareValue = useMemo(() => {
    if (!trackingVehicleRule) return 0;
    return calculateSimpleFareForRule(
      trackingVehicleRule,
      trackedDistanceKm,
      Math.max(1, elapsedSec / 60)
    ).fare;
  }, [trackingVehicleRule, trackedDistanceKm, elapsedSec]);

  const handleEndTrip = () => {
    if (!trackingVehicleRule || !plannedForTracking) {
      setIsTracking(false);
      return;
    }

    const lastPt =
      trackedPath.length > 0 ? trackedPath[trackedPath.length - 1] : userLocation;
    const hasRealMovement = trackedPath.length >= 2 && trackedDistanceKm >= 0.03;
    const distToDestKm =
      lastPt && destination
        ? haversineKm(lastPt.lat, lastPt.lng, destination.lat, destination.lng)
        : 0;
    const endedEarly = Boolean(
      hasRealMovement &&
        destination &&
        lastPt &&
        distToDestKm > 0.3 &&
        trackedDistanceKm < plannedForTracking.distanceKm * 0.9
    );

    const actualDist = hasRealMovement ? trackedDistanceKm : plannedForTracking.distanceKm;
    const actualDurMin = Math.max(1, elapsedSec / 60);
    const { fare: actualFare } = calculateSimpleFareForRule(
      trackingVehicleRule,
      actualDist,
      actualDurMin
    );

    const initialDropoffLabel =
      !endedEarly && destination?.label
        ? destination.label
        : currentSpotLabel ||
          (lastPt
            ? `${lastPt.lat.toFixed(4)}, ${lastPt.lng.toFixed(4)}`
            : destination?.label ?? 'Drop-off');

    const endedAt = Date.now();
    setTripSummary({
      vehicleId: trackingVehicleRule.id,
      vehicleName: trackingVehicleRule.name,
      vehicleNameBn: trackingVehicleRule.nameBn,
      plannedDistanceKm: plannedForTracking.distanceKm,
      plannedDurationMin: plannedForTracking.durationMin,
      plannedFare: plannedForTracking.fare,
      actualDistanceKm: actualDist,
      actualDurationMin: actualDurMin,
      actualFare,
      usedChartFare: !endedEarly && plannedForTracking.usedChartFare,
      endedEarly,
      gpsPointsCount: trackedPath.length,
      startedAt,
      endedAt,
      trackedPath,
      originLabel: origin?.label ?? (lang === 'bn' ? 'শুরু' : 'Start'),
      destLabel: destination?.label ?? (lang === 'bn' ? 'গন্তব্য' : 'Destination'),
      dropoffLabel: initialDropoffLabel,
    });

    // Reverse-geocode the exact final drop-off spot if passenger got off before destination
    if (endedEarly && lastPt) {
      void reverseGeocodeOsm(lastPt.lat, lastPt.lng, lang).then((res) => {
        if (!res?.name) return;
        const pretty =
          res.area && res.area !== res.name ? `${res.name}, ${res.area}` : res.name;
        setTripSummary((prev) =>
          prev && prev.endedAt === endedAt ? { ...prev, dropoffLabel: pretty } : prev
        );
      });
    }

    setIsTracking(false);
    setIsPaused(false);
    setBoardingSpotLabel(null);
    boardingGeocodedRef.current = false;
  };

  const handleResetNewTrip = () => {
    setTripSummary(null);
    setTrackedPath([]);
    setBoardingSpotLabel(null);
    boardingGeocodedRef.current = false;
    handleExitDirections();
  };

  const onSheetTouchStart = (e: React.TouchEvent) => {
    dragStartYRef.current = e.touches[0].clientY;
    didDragRef.current = false;
  };
  const onSheetTouchMove = (e: React.TouchEvent) => {
    if (dragStartYRef.current === null) return;
    if (Math.abs(e.touches[0].clientY - dragStartYRef.current) > 10) {
      didDragRef.current = true;
    }
  };
  const onSheetTouchEnd = (e: React.TouchEvent) => {
    if (dragStartYRef.current === null) return;
    const deltaY = e.changedTouches[0].clientY - dragStartYRef.current;
    dragStartYRef.current = null;
    if (deltaY < -28) {
      // Pull up: 1st pull -> half screen, 2nd pull -> full screen
      setSheetSnap((s) => (s === 'peek' ? 'half' : 'full'));
    } else if (deltaY > 28) {
      // Pull down: single pull goes straight to bottom (peek)
      setSheetSnap('peek');
    }
  };

  // Also let users collapse straight to peek by pulling down when list is scrolled to top
  const onListTouchStart = (e: React.TouchEvent) => {
    if (sheetSnap !== 'peek' && (sheetScrollRef.current?.scrollTop ?? 0) <= 0) {
      listDragStartYRef.current = e.touches[0].clientY;
    } else {
      listDragStartYRef.current = null;
    }
  };
  const onListTouchEnd = (e: React.TouchEvent) => {
    if (listDragStartYRef.current === null) return;
    const deltaY = e.changedTouches[0].clientY - listDragStartYRef.current;
    listDragStartYRef.current = null;
    if (deltaY > 60 && (sheetScrollRef.current?.scrollTop ?? 0) <= 0) {
      setSheetSnap('peek');
    }
  };

  const cycleSheetSnap = () => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    setSheetSnap((s) => (s === 'peek' ? 'half' : s === 'half' ? 'full' : 'peek'));
  };

  const toggleLanguage = () => setLang((prev) => (prev === 'en' ? 'bn' : 'en'));
  const sym = tariffRecord?.data.currencySymbol ?? '৳';

  // Compact snap heights: peek shows strictly Distance + Fare headline, half = 50%, full = 100%
  const sheetHeightClass =
    sheetSnap === 'full'
      ? 'h-dvh rounded-t-none border-t-0 z-40'
      : sheetSnap === 'half'
        ? 'h-[50dvh] rounded-t-3xl border-t z-30'
        : 'h-[78px] rounded-t-3xl border-t z-30';

  // Bottom position of the floating GPS & Directions buttons
  const fabBottomClass = isTracking
    ? 'bottom-[242px]'
    : droppedPin
      ? 'bottom-[172px]'
      : previewBus
        ? 'bottom-[160px]'
        : hasTrip
          ? sheetSnap === 'peek'
            ? 'bottom-[90px]'
            : sheetSnap === 'half'
              ? 'bottom-[calc(50dvh+12px)]'
              : 'hidden lg:flex'
          : 'bottom-5';

  // Top headline shows strictly the selected route or vehicle's Distance & Fare!
  const headlineInfo = useMemo(() => {
    if (activeConnectedJourney) {
      return {
        distanceKm: activeConnectedJourney.totalDistanceKm,
        durationMin: activeConnectedJourney.totalDurationMin,
        fare: activeConnectedJourney.totalFare,
        labelBn: activeConnectedJourney.titleBn,
        labelEn: activeConnectedJourney.title,
      };
    }
    if (selectedFare) {
      return {
        distanceKm: selectedFare.distanceKm,
        durationMin: selectedFare.durationMin,
        fare: selectedFare.fare,
        labelBn: selectedFare.rule.nameBn,
        labelEn: selectedFare.rule.name,
      };
    }
    return {
      distanceKm: primaryDistanceKm,
      durationMin: primaryDurationMin,
      fare: null as number | null,
      labelBn: '',
      labelEn: '',
    };
  }, [activeConnectedJourney, selectedFare, primaryDistanceKm, primaryDurationMin]);

  const activeModeColor = activeConnectedJourney
    ? '#0D6B53'
    : selectedFare?.rule.color;

  const showDirectionsHeader = directionsOpen || Boolean(destination);

  return (
    <div className="min-h-dvh bg-[#F6F8F9] text-[#111827]">

        {/* Google Maps style Navigation Drawer */}
        {menuOpen && (
          <div className="fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-black/40"
              onClick={() => setMenuOpen(false)}
            />
            <aside className="relative z-10 flex h-full w-72 max-w-[84vw] flex-col bg-white shadow-2xl">
              {/* ONLY place in the entire app displaying the VaraMap logo and name */}
              <div className="flex shrink-0 items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src="./varamap-logo.png"
                    alt="VaraMap logo"
                    className="h-8 w-8 rounded-lg object-cover shadow-sm"
                  />
                  <span className="text-base font-extrabold tracking-tight text-[#066F4E]">
                    {copy.brand}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close menu"
                  className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#F1F3F4]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto clean-scroll flex flex-col">
                <nav className="flex-1 space-y-1 p-2.5 text-sm font-medium">
                  <button
                    type="button"
                    onClick={() => navigate('calculator')}
                    className={`flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 text-left ${
                      route === 'calculator'
                        ? 'bg-[#E8F0FE] text-[#174EA6]'
                        : 'text-[#3C4043] hover:bg-[#F1F3F4]'
                    }`}
                  >
                    <MapIcon className="h-4 w-4" />
                    <span>{copy.navCalculator}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('routes')}
                    className={`flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 text-left ${
                      route === 'routes'
                        ? 'bg-[#E8F0FE] text-[#174EA6]'
                        : 'text-[#3C4043] hover:bg-[#F1F3F4]'
                    }`}
                  >
                    <Bus className="h-4 w-4" />
                    <span>{copy.navRoutes}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('fares')}
                    className={`flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 text-left ${
                      route === 'fares'
                        ? 'bg-[#E8F0FE] text-[#174EA6]'
                        : 'text-[#3C4043] hover:bg-[#F1F3F4]'
                    }`}
                  >
                    <FileText className="h-4 w-4" />
                    <span>{copy.navFaresGuide}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('about')}
                    className={`flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 text-left ${
                      route === 'about'
                        ? 'bg-[#E8F0FE] text-[#174EA6]'
                        : 'text-[#3C4043] hover:bg-[#F1F3F4]'
                    }`}
                  >
                    <Info className="h-4 w-4" />
                    <span>{copy.navAbout}</span>
                  </button>
                </nav>

                <div className="space-y-2.5 border-t border-[#E5E7EB] p-3 text-xs text-[#5F6368]">
                  {tariffRecord && (
                    <>
                      {isOfflineFallback && (
                        <div className="flex items-center gap-1.5 rounded-lg bg-[#FFFBEB] px-2 py-1 text-[11px] font-medium text-[#92400E]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>{copy.cachedBadge}</span>
                        </div>
                      )}

                      {/* Clickable Tariff Details Button -> Opens Official Fare Rules & Gazette Chart */}
                      <button
                        type="button"
                        onClick={() => navigate('fares')}
                        className="group flex w-full items-center justify-between gap-2 rounded-xl border border-[#C6DCD4] bg-[#F2F8F6] px-2.5 py-2 text-left transition-colors hover:border-[#0D6B53] hover:bg-[#E4F2EC]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-[11px] font-bold text-[#0D6B53]">
                            <FileText className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{copy.fareGuideBtnTitle}</span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#3C4043]">
                            {copy.fareGuideBtnSub}
                          </div>
                          <div className="mt-1 font-mono text-[9px] text-[#5F6368]">
                            {copy.tariffMetaVersion}: {tariffRecord.data.version} ·{' '}
                            {formatDhakaDate(tariffRecord.data.effectiveDate, lang)}
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#0D6B53] transition-transform group-hover:translate-x-0.5" />
                      </button>

                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void runTariffSync(true)}
                        className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#DADCE0] bg-white px-3 text-xs font-medium text-[#111827] hover:bg-[#F1F3F4]"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                        {isSyncing ? copy.refreshing : copy.forceRefresh}
                      </button>
                    </>
                  )}

                  {/* PWA Browser Install Button */}
                  <PWAInstallButton lang={lang} />

                  {/* Developer Attribution */}
                  <div className="border-t border-[#ECEFF1] pt-3">
                    <DeveloperBrandBlock compact />
                  </div>
                </div>
              </div>
            </aside>
          </div>
        )}

        {bootError && (
          <div className="flex min-h-dvh items-center justify-center p-4">
            <div className="max-w-md rounded-2xl border border-[#EF4444]/40 bg-[#FEF2F2] p-5 text-sm text-[#991B1B]">
              <p className="font-semibold">Unable to initialize fare tariff</p>
              <p className="mt-1 text-xs">{bootError}</p>
              <button
                type="button"
                onClick={() => void runTariffSync(true)}
                className="mt-3 rounded-lg bg-[#991B1B] px-3.5 py-2 text-xs font-medium text-white"
              >
                {copy.retryBtn}
              </button>
            </div>
          </div>
        )}

        {/* MAIN ROUTE: Authentic Google Maps Full-Screen Canvas */}
        {!bootError && route === 'calculator' && (
          <div className="relative h-dvh w-full overflow-hidden">
            <DhakaMapPanel
              origin={origin}
              destination={destination}
              userLocation={userLocation}
              droppedPin={droppedPin}
              pinMode={pinMode}
              activeRoutingGroup={activeRoutingGroup}
              activeVehicleColor={activeModeColor}
              matchedBusRoute={matchedBusRoute}
              isFixedRouteMode={isFixedRouteMode}
              activeConnectedJourney={activeConnectedJourney}
              previewBus={previewBus}
              isSheetPeek={sheetSnap === 'peek'}
              routesByGroup={routesByGroup}
              trackedPath={trackedPath}
              liveTrail={liveTrail}
              boardingSpotLabel={boardingSpotLabel}
              isTracking={isTracking}
              liveLocateActive={liveLocateActive}
              followUser={followUser}
              recenterNonce={recenterNonce}
              lang={lang}
              isLoadingRoutes={isLoadingRoutes}
              onPinDrop={handlePinDrop}
              onCancelPinMode={() => setPinMode('none')}
              onMapTapDrop={handleMapTapDrop}
              onOutOfBounds={handleOutOfBounds}
              onRoutesLoaded={handleRoutesLoaded}
              onRoutesLoadingChange={setIsLoadingRoutes}
              onRouteError={setRouteError}
              onUserDragMap={() => setFollowUser(false)}
              retryNonce={retryNonce}
              onRoadNamesResolved={(names) => setPreviewRoadNames(names)}
              onSetPointFromOsm={handleSetPointFromOsm}
              onReportStop={(name, lat, lng) => openOsmReport(name, { lat, lng, label: name })}
            />

            {/* Floating Top Search Pill OR Compact Directions Header */}
            {!isTracking && !showDirectionsHeader && (
              <div className="fixed left-2.5 right-2.5 top-2.5 z-30 lg:left-3.5 lg:right-auto lg:w-[376px]">
                <div className="flex h-11 items-center gap-1 rounded-full border border-[#DADCE0] bg-white pl-1 pr-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.14)]">
                  <button
                    type="button"
                    onClick={() => setMenuOpen(true)}
                    aria-label={copy.menuLabel}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#3C4043] hover:bg-[#F1F3F4]"
                  >
                    <Menu className="h-5 w-5" />
                  </button>

                  <PlaceInput
                    id="single-search"
                    placeholder={copy.searchSinglePlaceholder}
                    value={destination}
                    lang={lang}
                    fares={tariffRecord?.data ?? null}
                    bare
                    onSelect={handleSelectDestinationFromSingleBar}
                    onOutOfBounds={handleOutOfBounds}
                    onReportMissing={(q) => openOsmReport(q)}
                  />

                  <button
                    type="button"
                    onClick={toggleLanguage}
                    className="flex h-7 shrink-0 items-center rounded-full bg-[#E8F0FE] px-2.5 text-[11px] font-semibold text-[#174EA6] hover:bg-[#D2E3FC]"
                  >
                    {copy.langToggle}
                  </button>
                </div>
              </div>
            )}

            {/* Compact Directions Strip (ONLY shown after selecting destination or tapping Directions FAB) */}
            {!isTracking && showDirectionsHeader && (
              <div className="fixed left-2 right-2 top-2 z-30 overflow-visible rounded-2xl border border-[#DADCE0] bg-white shadow-[0_3px_14px_rgba(0,0,0,0.14)] lg:left-3.5 lg:right-auto lg:w-[388px]">
                <div className="flex items-start gap-1 p-2">
                  <button
                    type="button"
                    onClick={handleExitDirections}
                    aria-label="Back"
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#3C4043] hover:bg-[#F1F3F4]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>

                  <div className="flex-1 space-y-1.5 min-w-0">
                    <div className="flex items-center gap-1">
                      <PlaceInput
                        id="origin-input"
                        label={copy.originLabel}
                        placeholder={copy.originPlaceholder}
                        markerBadge="A"
                        markerColor="#0D6B53"
                        value={origin}
                        lang={lang}
                        fares={tariffRecord?.data ?? null}
                        compact
                        onSelect={(pt) => {
                          setOrigin(pt);
                          setTripNotice(null);
                        }}
                        onOutOfBounds={handleOutOfBounds}
                        onReportMissing={(q) => openOsmReport(q)}
                      />
                      <button
                        type="button"
                        onClick={handleSetOriginFromGps}
                        disabled={originGpsLoading}
                        aria-label={
                          lang === 'bn'
                            ? 'বর্তমান GPS অবস্থান শুরু হিসেবে সেট করুন'
                            : 'Use current GPS location as start'
                        }
                        title={
                          lang === 'bn'
                            ? 'বর্তমান GPS অবস্থান শুরু হিসেবে সেট করুন'
                            : 'Use current GPS location as start'
                        }
                        className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DADCE0] bg-white text-[#1A73E8] transition-colors hover:bg-[#EFF6FF] active:scale-95 disabled:opacity-60"
                      >
                        {originGpsLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <LocateFixed className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <PlaceInput
                        id="dest-input"
                        label={copy.destLabel}
                        placeholder={copy.destPlaceholder}
                        markerBadge="B"
                        markerColor="#EA4335"
                        value={destination}
                        lang={lang}
                        fares={tariffRecord?.data ?? null}
                        compact
                        autoFocus={!destination}
                        onSelect={(pt) => {
                          setDestination(pt);
                          setDroppedPin(null);
                          setTripNotice(null);
                        }}
                        onOutOfBounds={handleOutOfBounds}
                        onReportMissing={(q) => openOsmReport(q)}
                      />
                      <button
                        type="button"
                        onClick={handleSwap}
                        aria-label={copy.swapLocations}
                        title={copy.swapLocations}
                        className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DADCE0] bg-white text-[#5F6368] hover:bg-[#F1F3F4]"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {routeError && (
                  <div
                    className="mx-2 mb-2 flex items-center justify-between gap-2 rounded-lg bg-[#FFFBEB] px-2.5 py-1 text-[11px] text-[#92400E]"
                    role="alert"
                  >
                    <span>{copy.fareErrorPrefix}</span>
                    <button
                      type="button"
                      onClick={() => setRetryNonce((n) => n + 1)}
                      className="rounded bg-[#92400E] px-2 py-0.5 font-medium text-white"
                    >
                      {copy.retryBtn}
                    </button>
                  </div>
                )}

                {/* Desktop headline bar — strictly selected Distance + Fare, no extra pills/buttons */}
                {hasTrip && tariffRecord && (
                  <div className="hidden border-t border-[#E6EAF0] lg:block">
                    <button
                      type="button"
                      onClick={() => setDesktopFaresOpen((o) => !o)}
                      className="flex w-full items-center justify-between gap-2 bg-[#F8FAFC] px-3.5 py-2.5 text-left transition-colors hover:bg-[#F1F5F9]"
                    >
                      <div className="min-w-0">
                        {headlineInfo.distanceKm > 0 ? (
                          <div className="truncate text-[14px] font-bold text-[#111827] tabular-nums">
                            {formatNum(headlineInfo.distanceKm, lang, 1)} {copy.distanceUnit}
                            {headlineInfo.durationMin > 0 && (
                              <span className="ml-1.5 text-[12px] font-medium text-[#5F6368]">
                                · {formatDuration(headlineInfo.durationMin, lang)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-[12px] font-medium text-[#5F6368]">
                            {lang === 'bn' ? 'ম্যাপে রাস্তা খোঁজা হচ্ছে...' : 'Finding roads on map...'}
                          </div>
                        )}
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#5F6368]">
                          {isComputingFares || !activeCalc ? (
                            <>
                              <Loader2 className="h-3 w-3 animate-spin text-[#1A73E8]" />
                              <span>
                                {lang === 'bn' ? 'সেরা রুট ও ভাড়া হিসাব হচ্ছে...' : 'Calculating routes & fares...'}
                              </span>
                            </>
                          ) : (
                            <span className="truncate font-medium text-[#0D6B53]">
                              {lang === 'bn'
                                ? headlineInfo.labelBn || 'সব রুট ও ভাড়া দেখুন'
                                : headlineInfo.labelEn || 'View all routes & fares'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {headlineInfo.fare !== null && (
                          <div className="text-lg font-extrabold leading-tight text-[#0D6B53]">
                            {formatCurrency(headlineInfo.fare, sym, lang)}
                          </div>
                        )}
                        {desktopFaresOpen ? (
                          <ChevronUp className="h-4 w-4 text-[#5F6368]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[#5F6368]" />
                        )}
                      </div>
                    </button>

                    {desktopFaresOpen && (
                      <div className="max-h-[calc(100dvh-160px)] overflow-y-auto border-t border-[#E6EAF0] clean-scroll">
                        <FareComparisonList
                          items={calculatedFares}
                          connectedJourneys={connectedJourneys}
                          isPureStationTrip={isPureStationTrip}
                          departureTime={departureTime}
                          onChangeDepartureTime={setDepartureTime}
                          metroStatus={activeCalc?.metroStatus ?? null}
                          onOverrideFeederLeg={handleOverrideFeederLeg}
                          selectedVehicleId={selectedVehicleId}
                          selectedConnectedId={selectedConnectedId}
                          onSelectVehicle={handleSelectVehicleFromList}
                          onSelectConnected={handleSelectConnectedFromList}
                          onStartTracking={handleStartTracking}
                          tariffRecord={tariffRecord}
                          isOfflineFallback={isOfflineFallback}
                          lang={lang}
                          currencySymbol={sym}
                          isLoading={(isLoadingRoutes || isComputingFares) && calculatedFares.length === 0}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Live GPS position pill when tracking along an active/mixed route */}
            {liveLocateActive && !isTracking && hasTrip && (
              <div className="fixed left-2.5 right-2.5 top-[120px] z-30 flex flex-wrap items-center justify-center gap-1.5 lg:left-[404px] lg:right-4 lg:top-3">
                <div
                  className={`flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold shadow-md backdrop-blur-sm ${
                    gpsLost
                      ? 'border-amber-300 bg-amber-50/95 text-amber-900'
                      : 'border-[#BFDBFE] bg-white/95 text-[#111827]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      gpsLost ? 'bg-amber-500 animate-pulse' : 'bg-[#1A73E8] animate-pulse'
                    }`}
                  />
                  <span className="truncate">
                    {gpsLost
                      ? lang === 'bn'
                        ? 'সিগন্যাল দুর্বল — লোকেশন বাটনে চাপুন'
                        : 'Weak GPS — tap locate to re-lock'
                      : !liveRouteProgress
                        ? lang === 'bn'
                          ? 'জিপিএস অবস্থান খোঁজা হচ্ছে...'
                          : 'Acquiring live GPS...'
                        : liveRouteProgress.nearDest
                          ? lang === 'bn'
                            ? 'আপনি গন্তব্যের একদম কাছে!'
                            : 'Very close to destination!'
                          : [
                              liveSpotLabel
                                ? liveSpotLabel
                                : lang === 'bn'
                                  ? 'লাইভ ট্র্যাকিং চালু'
                                  : 'Live GPS on',
                              liveRouteProgress.activeLegLabel,
                              liveRouteProgress.traveledKm >= 0.05
                                ? liveRouteProgress.traveledKm < 1
                                  ? lang === 'bn'
                                    ? `অতিক্রম ${formatNum(Math.round(liveRouteProgress.traveledKm * 1000), lang)} মি.`
                                    : `${Math.round(liveRouteProgress.traveledKm * 1000)}m passed`
                                  : lang === 'bn'
                                    ? `অতিক্রম ${formatNum(liveRouteProgress.traveledKm, lang, 1)} কিমি`
                                    : `${formatNum(liveRouteProgress.traveledKm, lang, 1)} km passed`
                                : null,
                              liveRouteProgress.remainKm < 1
                                ? lang === 'bn'
                                  ? `বাকি ${formatNum(Math.round(liveRouteProgress.remainKm * 1000), lang)} মি.`
                                  : `${Math.round(liveRouteProgress.remainKm * 1000)}m left`
                                : lang === 'bn'
                                  ? `বাকি ${formatNum(liveRouteProgress.remainKm, lang, 1)} কিমি`
                                  : `${formatNum(liveRouteProgress.remainKm, lang, 1)} km left`,
                              liveRouteProgress.accuracyM !== null
                                ? `±${formatNum(liveRouteProgress.accuracyM, lang)}m`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLiveLocateActive(false);
                      setLiveTrail([]);
                      setGpsLost(false);
                    }}
                    aria-label={lang === 'bn' ? 'লাইভ লোকেশন বন্ধ করুন' : 'Stop live location'}
                    className="ml-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[#5F6368] hover:bg-[#E5E7EB] hover:text-[#111827]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            )}

            {/* Transient floating toast for GPS/location notices */}
            {tripNotice && (
              <button
                type="button"
                onClick={() => setTripNotice(null)}
                className="fixed left-1/2 top-16 z-40 max-w-[92vw] -translate-x-1/2 rounded-2xl bg-[#202124]/92 px-3.5 py-2 text-center text-[11px] font-medium leading-snug text-white shadow-lg"
              >
                {tripNotice}
              </button>
            )}

            {/* Always-Visible Google Maps Floating Buttons (Bottom Right): Auto-Locate GPS + Directions */}
            <div
              className={`fixed right-3 z-[25] flex flex-col items-center gap-2.5 transition-all duration-200 lg:bottom-6 lg:right-4 ${fabBottomClass}`}
            >
              {/* Open selected route directly in Google Maps with place/institution names */}
              {hasTrip && googleMapsUrl && !isTracking && (
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={lang === 'bn' ? 'Google Maps-এ খুলুন' : 'Open in Google Maps'}
                  title={lang === 'bn' ? 'Google Maps-এ খুলুন' : 'Open in Google Maps'}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[#DADCE0] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.2)] transition-transform active:scale-95 hover:bg-[#F8FAFC]"
                >
                  <GoogleMapsIcon className="h-6 w-6" />
                </a>
              )}

              {/* Continuous Google Maps-style Live Location / Re-lock button — ONLY shows/tracks your position, never overwrites trip origin */}
              <button
                type="button"
                onClick={() =>
                  locateUser({
                    setAsOrigin: false,
                    recenter: true,
                    silent: false,
                    startLiveWatch: true,
                    forceFresh: true,
                  })
                }
                aria-label={copy.useMyLocation}
                title={
                  liveLocateActive
                    ? lang === 'bn'
                      ? 'লাইভ ট্র্যাকিং চালু (রি-লক করতে চাপুন)'
                      : 'Live tracking on (tap to re-lock GPS)'
                    : copy.useMyLocation
                }
                className={`relative flex h-11 w-11 items-center justify-center rounded-full border shadow-[0_2px_8px_rgba(0,0,0,0.2)] transition-colors active:scale-95 ${
                  liveLocateActive && followUser && !gpsLost
                    ? 'border-[#1A73E8] bg-[#1A73E8] text-white hover:bg-[#1557B0]'
                    : liveLocateActive && gpsLost
                      ? 'border-amber-400 bg-amber-50 text-amber-600 hover:bg-amber-100'
                      : liveLocateActive && !followUser
                        ? 'border-[#1A73E8] bg-white text-[#1A73E8] ring-2 ring-[#1A73E8]/30 hover:bg-[#F0F7FF]'
                        : 'border-[#DADCE0] bg-white text-[#1A73E8] hover:bg-[#F8FAFC]'
                }`}
              >
                {geoLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <LocateFixed className="h-5 w-5" />
                )}
              </button>

              {/* Signature Google Maps blue Directions button (visible in Explore mode) */}
              {!isTracking && !showDirectionsHeader && !droppedPin && (
                <button
                  type="button"
                  onClick={() => {
                    setDirectionsOpen(true);
                    if (!origin) {
                      locateUser({ setAsOrigin: true, recenter: false, silent: true });
                    }
                  }}
                  aria-label={copy.directionsBtn}
                  title={copy.directionsBtn}
                  className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1A73E8] text-white shadow-[0_3px_12px_rgba(26,115,232,0.45)] active:scale-95 hover:bg-[#1557B0]"
                >
                  <CornerUpRight className="h-6 w-6" />
                </button>
              )}
            </div>

            {/* Floating Bus Route Preview Banner (when launched from 202-route directory) */}
            {!isTracking && previewBus && !droppedPin && (
              <div className="fixed bottom-3 left-2.5 right-2.5 z-40 rounded-2xl border border-[#B7D3C9] bg-white/98 p-3 shadow-2xl backdrop-blur-sm lg:bottom-5 lg:left-[414px] lg:right-auto lg:w-[360px]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#0D6B53] text-white">
                        <Bus className="h-3 w-3" />
                      </span>
                      <span className="truncate text-[13.5px] font-bold text-[#111827]">
                        {lang === 'bn' ? previewBus.bus.bn : previewBus.bus.en}
                      </span>
                      <span className="rounded bg-[#DCFCE7] px-1.5 py-0.5 text-[9.5px] font-bold text-[#166534]">
                        OSM
                      </span>
                    </div>
                    <div className="mt-1 truncate text-[11px] text-[#374151]">
                      {lang === 'bn' ? previewBus.fromStopBn : previewBus.fromStop} →{' '}
                      {lang === 'bn' ? previewBus.toStopBn : previewBus.toStop} ·{' '}
                      {formatNum(previewBus.stopsBetween.length, lang)} {copy.stopsCount}
                    </div>
                    {previewRoadNames.length > 0 && (
                      <div className="mt-1 truncate text-[10.5px] font-medium text-[#0D6B53]">
                        {lang === 'bn' ? 'রাস্তা: ' : 'Via: '}
                        {previewRoadNames.slice(0, 4).join(' → ')}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewBus(null);
                      setPreviewRoadNames([]);
                    }}
                    aria-label="Close"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F3F4] text-[#3C4043]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const cStart = getStopCoords(previewBus.fromStop);
                      const cEnd = getStopCoords(previewBus.toStop);
                      if (!cStart || !cEnd) return;
                      handleLoadRouteOnMap(
                        {
                          lat: cStart[0],
                          lng: cStart[1],
                          label: lang === 'bn' ? previewBus.fromStopBn : previewBus.fromStop,
                          source: 'place',
                        },
                        {
                          lat: cEnd[0],
                          lng: cEnd[1],
                          label: lang === 'bn' ? previewBus.toStopBn : previewBus.toStop,
                          source: 'place',
                        }
                      );
                    }}
                    className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0D6B53] px-3 text-xs font-semibold text-white hover:bg-[#095340]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>{lang === 'bn' ? 'এই রুটের ভাড়া দেখুন' : 'Check fares for route'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('routes')}
                    className="inline-flex min-h-[36px] items-center justify-center rounded-xl border border-[#DADCE0] bg-white px-3 text-xs font-semibold text-[#374151] hover:bg-[#F8FAFC]"
                  >
                    {lang === 'bn' ? 'তালিকা' : 'List'}
                  </button>
                </div>
              </div>
            )}

            {/* Dropped Pin Card (tap anywhere on map — reverse-geocoded live via OpenStreetMap!) */}
            {!isTracking && droppedPin && (
              <div className="fixed bottom-3 left-2.5 right-2.5 z-40 rounded-2xl border border-[#DADCE0] bg-white p-3 shadow-2xl lg:left-auto lg:right-4 lg:w-76">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#111827]">
                      <span className="truncate">
                        {droppedPinInfo.loading
                          ? copy.droppedPinTitle
                          : droppedPinInfo.result?.name || copy.droppedPinTitle}
                      </span>
                      {droppedPinInfo.result && (
                        <span className="shrink-0 rounded bg-[#DCFCE7] px-1.5 py-0.5 text-[9.5px] font-bold text-[#166534]">
                          OSM
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#5F6368]">
                      {droppedPinInfo.loading ? (
                        <span className="inline-flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          {lang === 'bn' ? 'OpenStreetMap থেকে নাম আনা হচ্ছে…' : 'Looking up on OpenStreetMap…'}
                        </span>
                      ) : droppedPinInfo.result ? (
                        [droppedPinInfo.result.road, droppedPinInfo.result.area]
                          .filter(Boolean)
                          .filter((v, i, arr) => v !== droppedPinInfo.result?.name && arr.indexOf(v) === i)
                          .join(' · ') || `${droppedPin.lat.toFixed(5)}, ${droppedPin.lng.toFixed(5)}`
                      ) : (
                        <span className="font-mono tabular-nums">
                          {droppedPin.lat.toFixed(5)}, {droppedPin.lng.toFixed(5)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDroppedPin(null)}
                    aria-label="Close"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F3F4] text-[#3C4043]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handlePinDrop(droppedPin.lat, droppedPin.lng, 'origin')}
                    className="min-h-[38px] rounded-xl border border-[#DADCE0] bg-white text-xs font-semibold text-[#0D6B53]"
                  >
                    {copy.setAsOrigin}
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePinDrop(droppedPin.lat, droppedPin.lng, 'destination')}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-[#1A73E8] text-xs font-semibold text-white"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    {copy.setAsDest}
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      openOsmReport(droppedPinInfo.result?.name || '', {
                        lat: droppedPin.lat,
                        lng: droppedPin.lng,
                        label: droppedPinInfo.result?.name,
                      })
                    }
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] py-1.5 text-[10.5px] font-medium text-[#475569] hover:border-[#0D6B53] hover:text-[#0D6B53]"
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span>{lang === 'bn' ? 'ওপেনম্যাপে রিপোর্ট' : 'Report fix'}</span>
                  </button>
                  <a
                    href={buildGoogleMapsPlaceUrl(
                      droppedPin.lat,
                      droppedPin.lng,
                      droppedPinInfo.result?.name,
                      droppedPinInfo.result?.displayName
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DADCE0] bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-[#111827] hover:bg-[#F8FAFC]"
                  >
                    <GoogleMapsIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>Google Maps</span>
                  </a>
                </div>
              </div>
            )}

            {/* Mobile Draggable Bottom Sheet — starts at 'peek' so map & roads always show first! */}
            {!isTracking && !droppedPin && hasTrip && tariffRecord && (
              <div
                className={`fixed bottom-0 left-0 right-0 flex flex-col border-[#DADCE0] bg-white shadow-[0_-6px_24px_rgba(0,0,0,0.14)] transition-[height,border-radius] duration-200 ease-out lg:hidden ${sheetHeightClass}`}
              >
                <button
                  type="button"
                  onClick={cycleSheetSnap}
                  onTouchStart={onSheetTouchStart}
                  onTouchMove={onSheetTouchMove}
                  onTouchEnd={onSheetTouchEnd}
                  onTouchCancel={() => {
                    dragStartYRef.current = null;
                  }}
                  className="flex w-full shrink-0 touch-none flex-col items-center px-3.5 pb-2 pt-2 text-left"
                >
                  <span className="mb-1.5 h-1 w-9 rounded-full bg-[#CBD5E1]" aria-hidden="true" />
                  <div className="flex w-full items-center justify-between gap-2">
                    <div className="min-w-0">
                      {headlineInfo.distanceKm > 0 ? (
                        <div className="truncate text-[14px] font-bold text-[#111827] tabular-nums">
                          {formatNum(headlineInfo.distanceKm, lang, 1)} {copy.distanceUnit}
                          {headlineInfo.durationMin > 0 && (
                            <span className="ml-1.5 text-[12px] font-medium text-[#5F6368]">
                              · {formatDuration(headlineInfo.durationMin, lang)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="truncate text-[13px] font-semibold text-[#111827]">
                          {lang === 'bn' ? 'ম্যাপে রাস্তা খোঁজা হচ্ছে...' : 'Finding roads on map...'}
                        </div>
                      )}

                      <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-[#5F6368]">
                        {isComputingFares || !activeCalc ? (
                          <>
                            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#1A73E8]" />
                            <span className="truncate">
                              {lang === 'bn' ? 'সেরা রুট ও ভাড়া হিসাব হচ্ছে...' : 'Calculating routes & fares...'}
                            </span>
                          </>
                        ) : (
                          <span className="truncate font-medium text-[#0D6B53]">
                            {lang === 'bn'
                              ? headlineInfo.labelBn || 'সব রুট ও ভাড়া দেখুন'
                              : headlineInfo.labelEn || 'View all routes & fares'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {headlineInfo.fare !== null && (
                        <div className="text-xl font-extrabold leading-tight text-[#0D6B53]">
                          {formatCurrency(headlineInfo.fare, sym, lang)}
                        </div>
                      )}
                      {sheetSnap === 'full' ? (
                        <ChevronDown className="h-4 w-4 text-[#5F6368]" />
                      ) : (
                        <ChevronUp className="h-4 w-4 text-[#5F6368]" />
                      )}
                    </div>
                  </div>
                </button>

                {sheetSnap !== 'peek' && (
                  <div
                    ref={sheetScrollRef}
                    onTouchStart={onListTouchStart}
                    onTouchEnd={onListTouchEnd}
                    className="flex-1 overflow-y-auto overscroll-contain border-t border-[#F1F3F4] clean-scroll"
                  >
                    <FareComparisonList
                      items={calculatedFares}
                      connectedJourneys={connectedJourneys}
                      isPureStationTrip={isPureStationTrip}
                      departureTime={departureTime}
                      onChangeDepartureTime={setDepartureTime}
                      metroStatus={activeCalc?.metroStatus ?? null}
                      onOverrideFeederLeg={handleOverrideFeederLeg}
                      selectedVehicleId={selectedVehicleId}
                      selectedConnectedId={selectedConnectedId}
                      onSelectVehicle={handleSelectVehicleFromList}
                      onSelectConnected={handleSelectConnectedFromList}
                      onStartTracking={handleStartTracking}
                      tariffRecord={tariffRecord}
                      isOfflineFallback={isOfflineFallback}
                      lang={lang}
                      currencySymbol={sym}
                      isLoading={(isLoadingRoutes || isComputingFares) && calculatedFares.length === 0}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Live Ride Tracking HUD */}
            {isTracking && trackingVehicleRule && plannedForTracking && (
              <>
                <div className="pointer-events-none fixed left-2.5 right-2.5 top-2.5 z-30 flex justify-center lg:left-3.5 lg:right-auto lg:w-[388px]">
                  <div className="flex items-center gap-2 rounded-full bg-[#111827]/92 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-sm">
                    <Navigation className="h-3.5 w-3.5 text-[#60A5FA]" />
                    <span className="truncate">
                      {origin?.label ?? 'Start'} → {destination?.label ?? 'Destination'}
                    </span>
                  </div>
                </div>

                <LiveTrackerBar
                  vehicle={trackingVehicleRule}
                  plannedFare={plannedForTracking.fare}
                  plannedDistanceKm={plannedForTracking.distanceKm}
                  liveFare={liveFareValue}
                  liveDistanceKm={trackedDistanceKm}
                  elapsedSec={elapsedSec}
                  isPaused={isPaused}
                  gpsPointsCount={trackedPath.length}
                  gpsAccuracyM={
                    trackedPath[trackedPath.length - 1]?.accuracy ??
                    userLocation?.accuracy ??
                    null
                  }
                  boardingSpotLabel={boardingSpotLabel}
                  currentSpotLabel={currentSpotLabel}
                  currencySymbol={sym}
                  lang={lang}
                  onTogglePause={() => setIsPaused((p) => !p)}
                  onEndTrip={handleEndTrip}
                />
              </>
            )}

            {/* Post-Trip Arrival Fare Comparison Summary */}
            {tripSummary && tariffRecord && (
              <TripSummaryModal
                summary={tripSummary}
                fares={tariffRecord.data}
                lang={lang}
                onClose={() => setTripSummary(null)}
                onNewTrip={handleResetNewTrip}
              />
            )}

            {/* Direct In-App OpenStreetMap Note Reporting (nothing stored locally) */}
            {osmReport && (
              <OsmNoteReportModal
                lang={lang}
                initialName={osmReport.initialName}
                initialCoords={osmReport.initialCoords}
                onClose={() => setOsmReport(null)}
              />
            )}
          </div>
        )}

        {/* Secondary Views: Bus Routes, Official Fare Chart, Admin JSON Studio & About Us */}
        {!bootError &&
          (route === 'about' ||
            (tariffRecord &&
              (route === 'routes' || route === 'fares' || route === 'admin'))) && (
            <div className="min-h-dvh bg-[#F6F8F9]">
              <header className="sticky top-0 z-30 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-md">
                <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-4 px-3 sm:px-6">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMenuOpen(true)}
                      aria-label={copy.menuLabel}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-[#3C4043] hover:bg-[#F1F3F4]"
                    >
                      <Menu className="h-5 w-5" />
                    </button>
                    <span className="truncate whitespace-nowrap text-sm font-bold tracking-tight text-[#111827]">
                      {route === 'routes'
                        ? copy.navRoutes
                        : route === 'fares'
                          ? copy.navFaresGuide
                          : route === 'admin'
                            ? copy.navAdmin
                            : copy.navAbout}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={toggleLanguage}
                    className="min-h-[30px] whitespace-nowrap rounded-full bg-[#E8F0FE] px-3 text-[11px] font-semibold text-[#174EA6]"
                  >
                    {copy.langToggle}
                  </button>
                </div>
              </header>

              {route === 'about' ? (
                <AboutUsView lang={lang} onBack={() => navigate('calculator')} />
              ) : route === 'routes' && tariffRecord ? (
                <BusRoutesView
                  fares={tariffRecord.data}
                  lang={lang}
                  onLoadRouteOnMap={handleLoadRouteOnMap}
                  onPreviewBusOnMap={handlePreviewBusOnMap}
                />
              ) : route === 'fares' && tariffRecord ? (
                <OfficialFareGuideView
                  tariffRecord={tariffRecord}
                  isOfflineFallback={isOfflineFallback}
                  isSyncing={isSyncing}
                  lang={lang}
                  onForceRefresh={() => runTariffSync(true)}
                  onOpenRoutes={() => navigate('routes')}
                  onBack={() => navigate('calculator')}
                />
              ) : tariffRecord ? (
                <AdminStudioView
                  tariffRecord={tariffRecord}
                  isOfflineFallback={isOfflineFallback}
                  syncError={syncError}
                  isSyncing={isSyncing}
                  lang={lang}
                  onForceRefresh={(url) => runTariffSync(true, url)}
                  onTariffUpdated={(record) => {
                    setTariffRecord(record);
                    setIsOfflineFallback(false);
                  }}
                  onBack={() => navigate('calculator')}
                />
              ) : null}
            </div>
          )}

        <OfflineIndicator lang={lang} />

        {/* Unobtrusive one-tap permission prompt pill when browser hasn't asked yet */}
        {showLocationAskBanner &&
          route === 'calculator' &&
          !isTracking &&
          !hasTrip &&
          !droppedPin &&
          !locationModalAction && (
            <div className="fixed bottom-4 left-3 right-20 z-[26] flex items-center gap-2 rounded-2xl border border-[#DBEAFE] bg-white px-3 py-2 shadow-[0_4px_16px_rgba(0,0,0,0.14)] lg:bottom-6 lg:left-4 lg:right-auto lg:max-w-xs">
              <button
                type="button"
                onClick={() => {
                  setShowLocationAskBanner(false);
                  locateUser({
                    setAsOrigin: false,
                    recenter: true,
                    silent: false,
                    startLiveWatch: true,
                    forceFresh: true,
                  });
                }}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E8F0FE] text-[#1A73E8]">
                  <LocateFixed className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-bold text-[#111827]">
                    {lang === 'bn' ? 'লোকেশন চালু করুন' : 'Enable location'}
                  </span>
                  <span className="block truncate text-[10px] text-[#5F6368]">
                    {lang === 'bn'
                      ? 'আপনার অবস্থান ও সঠিক রুট দেখতে ট্যাপ করুন'
                      : 'Tap to allow live position & routes'}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Dismiss'}
                onClick={() => {
                  setShowLocationAskBanner(false);
                  try {
                    window.localStorage.setItem('varamap_loc_ask_dismissed', '1');
                  } catch {
                    // ignore
                  }
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#5F6368] hover:bg-[#F1F3F4]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

        {locationModalAction && (
          <LocationPermissionModal
            lang={lang}
            onClose={() => setLocationModalAction(null)}
            onRetry={() => {
              const action = locationModalAction;
              setLocationModalAction(null);
              if (action === 'origin') {
                handleSetOriginFromGps();
              } else {
                locateUser({
                  setAsOrigin: false,
                  recenter: true,
                  silent: false,
                  startLiveWatch: true,
                  forceFresh: true,
                });
              }
            }}
          />
        )}
    </div>
  );
}
