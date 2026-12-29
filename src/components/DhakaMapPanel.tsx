import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { X } from 'lucide-react';
import {
  DHAKA_BOUNDS,
  DHAKA_CENTER,
  isInsideDhakaBounds,
} from '../lib/fareEngine';
import { UI_COPY } from '../lib/i18n';
import {
  computeAllOsmRoutes,
  distanceMeters,
  getCachedRoadSnap,
  nearestPointOnPolyline,
  snapWaypointsToRoad,
  type RoadSnapProfile,
} from '../lib/osmRouting';
import {
  resolveBusStopsOnOsm,
  type OsmResolvedStop,
} from '../lib/osmServices';
import {
  buildTripKey,
  getCachedRouteGeometry,
  setCachedRouteGeometry,
} from '../lib/routeCache';
import { getStopCoords, type MatchedDirectoryBus } from '../lib/dhakaBusDirectory';
import { getVerifiedMrt6StationCoord } from '../lib/mrt6Track';
import {
  computeJourneyLegColors,
  getFeederColor,
  getMainModeBaseColor,
  isMainTransitMode,
} from '../lib/routeColors';
import type {
  BusRoute,
  ConnectedJourney,
  Language,
  LocationPoint,
  RouteGeometryData,
  RoutingGroup,
  TrackedPoint,
} from '../types/fares';

export type PinMode = 'none' | 'origin' | 'destination';

interface DhakaMapPanelProps {
  origin: LocationPoint | null;
  destination: LocationPoint | null;
  userLocation: { lat: number; lng: number; accuracy?: number } | null;
  droppedPin: { lat: number; lng: number } | null;
  pinMode: PinMode;
  activeRoutingGroup: RoutingGroup;
  activeVehicleColor?: string;
  matchedBusRoute: BusRoute | null;
  isFixedRouteMode?: boolean;
  activeConnectedJourney: ConnectedJourney | null;
  previewBus?: MatchedDirectoryBus | null;
  isSheetPeek?: boolean;
  routesByGroup: Partial<Record<RoutingGroup, RouteGeometryData>>;
  trackedPath: TrackedPoint[];
  liveTrail?: Array<{ lat: number; lng: number }>;
  boardingSpotLabel?: string | null;
  isTracking: boolean;
  liveLocateActive?: boolean;
  followUser: boolean;
  recenterNonce: number;
  lang: Language;
  isLoadingRoutes: boolean;
  onPinDrop: (lat: number, lng: number, target: 'origin' | 'destination') => void;
  onCancelPinMode?: () => void;
  onMapTapDrop: (lat: number, lng: number) => void;
  onOutOfBounds: () => void;
  onRoutesLoaded: (tripKey: string, routes: Record<RoutingGroup, RouteGeometryData>) => void;
  onRoutesLoadingChange: (loading: boolean) => void;
  onRouteError: (msg: string | null) => void;
  onUserDragMap: () => void;
  retryNonce: number;
  onRoadNamesResolved?: (names: string[], hadMedianFix?: boolean) => void;
  onSetPointFromOsm?: (pt: LocationPoint, target: 'origin' | 'destination') => void;
  onReportStop?: (name: string, lat: number, lng: number) => void;
}

const ROUTE_COLORS: Record<RoutingGroup, string> = {
  DRIVING: '#1A73E8',
  TWO_WHEELER: '#EA580C',
  LOCAL: '#0D6B53',
};

function getFeederStyle(mode: string): { color: string; dashArray: string; weight: number } {
  const color = getFeederColor(mode);
  switch (mode) {
    case 'walk':
      return { color, dashArray: '1.5, 7', weight: 4.5 };
    case 'rickshaw':
      return { color, dashArray: '2.5, 9', weight: 5.5 };
    case 'e_rickshaw':
      return { color, dashArray: '2.5, 9', weight: 5.5 };
    case 'cng':
      return { color, dashArray: '9, 7', weight: 5 };
    case 'bike':
      return { color, dashArray: '8, 6', weight: 5 };
    case 'taxi_car':
      return { color, dashArray: '10, 6', weight: 5 };
    default:
      return { color, dashArray: '3, 8', weight: 4.5 };
  }
}

function getRoadSnapProfile(mode: string): RoadSnapProfile | null {
  // Metro Rail runs on its elevated straight viaduct and Water Taxi crosses Hatirjheel lake
  if (mode === 'metro' || mode === 'water_taxi') return null;
  if (mode === 'walk') return 'walk';
  if (mode === 'rickshaw' || mode === 'e_rickshaw') return 'local';
  if (mode === 'bus_non_ac' || mode === 'bus_ac' || mode === 'minibus' || mode === 'laguna') {
    return 'bus';
  }
  return 'driving';
}

function makeBadgeIcon(bg: string, text: string, size = 28): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:700;font-size:12px;font-family:inherit;">${text}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function makePinIcon(bg: string): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div style="width:22px;height:22px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:${bg};border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.3);"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 22],
  });
}

function makeDotIcon(bg: string, size = 11): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:#ffffff;border:2.5px solid ${bg};box-shadow:0 1px 4px rgba(0,0,0,0.25);"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeTransferIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:#B45309;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:700;font-size:11px;">⇄</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function bindStopBadgeTooltip(marker: L.Marker, bg: string, tag: string, name: string) {
  const safeTag = escapeHtml(tag);
  const safeName = escapeHtml(name.length > 18 ? `${name.slice(0, 17)}…` : name);
  marker.bindTooltip(
    `<span style="display:inline-flex;align-items:center;gap:4px;white-space:nowrap;font-size:10.5px;font-weight:700;line-height:1.1;color:#111827;"><span style="background:${bg};color:#fff;padding:1.5px 4.5px;border-radius:4px;font-size:9.5px;">${safeTag}</span><span>${safeName}</span></span>`,
    {
      permanent: true,
      direction: 'top',
      offset: [0, -10],
      opacity: 0.96,
      className: '!bg-white !border !border-[#D1D5DB] !rounded-lg !px-1.5 !py-0.5 !shadow-md',
    }
  );
}

function makeTransitMidBadge(bg: string, label: string): L.DivIcon {
  const short = label.split(' / ')[0].trim();
  const display = escapeHtml(short.length > 16 ? `${short.slice(0, 15)}…` : short);
  return L.divIcon({
    className: '',
    html: `<div style="display:inline-flex;align-items:center;white-space:nowrap;background:${bg};color:#ffffff;font-size:10px;font-weight:700;line-height:1;padding:3px 6.5px;border-radius:6px;border:1.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.28);transform:translate(-50%,-50%);">${display}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function makeLiveUserIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <span class="animate-ping" style="position:absolute;inset:0;border-radius:9999px;background:rgba(26,115,232,0.32);"></span>
      <span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#1A73E8;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></span>
    </div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function makeBoardingIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div style="width:16px;height:16px;border-radius:9999px;background:#0D6B53;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(13,107,83,0.5);"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

function buildStopPopupHtml(opts: {
  displayName: string;
  subtitle: string;
  lang: Language;
  lat: number;
  lng: number;
  osm?: OsmResolvedStop | null;
}): string {
  const { displayName, subtitle, lang, lat, lng, osm } = opts;
  const isOsm = osm?.source === 'osm';
  const badgeText = isOsm
    ? 'OSM'
    : lang === 'bn'
      ? 'রেফারেন্স'
      : 'Ref';
  const badgeBg = isOsm ? '#DCFCE7' : '#FEF3C7';
  const badgeColor = isOsm ? '#166534' : '#92400E';
  const osmUrl =
    osm?.osmUrl ||
    `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=17/${lat.toFixed(6)}/${lng.toFixed(6)}`;
  const osmSub =
    isOsm && osm?.osmName && osm.osmName.toLowerCase() !== displayName.toLowerCase()
      ? `<div style="color:#0D6B53;font-size:10.5px;margin-top:2px;">OSM: ${escapeHtml(osm.osmName)}</div>`
      : '';
  const safeNameAttr = escapeHtml(displayName);
  return `<div style="font-size:12px;line-height:1.35;min-width:170px;">
    <div style="display:flex;align-items:center;gap:5px;justify-content:space-between;">
      <strong>${escapeHtml(displayName)}</strong>
      <span style="background:${badgeBg};color:${badgeColor};padding:1px 5px;border-radius:4px;font-size:9.5px;font-weight:700;flex-shrink:0;">${badgeText}</span>
    </div>
    <div style="color:#4B5563;font-size:11px;margin-top:1px;">${escapeHtml(subtitle)}</div>
    ${osmSub}
    <div style="display:flex;align-items:center;gap:8px;margin-top:6px;padding-top:5px;border-top:1px solid #E5E7EB;font-size:10.5px;">
      <a href="${escapeHtml(osmUrl)}" target="_blank" rel="noopener noreferrer" style="color:#1A73E8;font-weight:600;text-decoration:none;">OpenStreetMap ↗</a>
      <button type="button" data-varamap-report-name="${safeNameAttr}" data-varamap-report-lat="${lat.toFixed(6)}" data-varamap-report-lng="${lng.toFixed(6)}" style="background:none;border:none;padding:0;color:#B45309;font-weight:600;cursor:pointer;font-size:10.5px;">${lang === 'bn' ? 'ভুল হলে রিপোর্ট' : 'Report fix'}</button>
    </div>
  </div>`;
}

function snapIfClose(
  rawPt: { lat: number; lng: number },
  path: Array<{ lat: number; lng: number }>,
  maxDistM = 160
): { lat: number; lng: number } {
  if (path.length < 2) return rawPt;
  const proj = nearestPointOnPolyline(rawPt, path);
  return distanceMeters(rawPt, proj) <= maxDistM ? proj : rawPt;
}

export function DhakaMapPanel({
  origin,
  destination,
  userLocation,
  droppedPin,
  pinMode,
  activeRoutingGroup,
  activeVehicleColor,
  matchedBusRoute,
  isFixedRouteMode = false,
  activeConnectedJourney,
  previewBus = null,
  isSheetPeek = true,
  routesByGroup,
  trackedPath,
  liveTrail = [],
  boardingSpotLabel = null,
  isTracking,
  liveLocateActive = false,
  followUser,
  recenterNonce,
  lang,
  isLoadingRoutes,
  onPinDrop,
  onCancelPinMode,
  onMapTapDrop,
  onOutOfBounds,
  onRoutesLoaded,
  onRoutesLoadingChange,
  onRouteError,
  onUserDragMap,
  retryNonce,
  onRoadNamesResolved,
  onSetPointFromOsm,
  onReportStop,
}: DhakaMapPanelProps) {
  const copy = UI_COPY[lang];

  const [osmStopRevision, setOsmStopRevision] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseTileLayerRef = useRef<L.TileLayer | null>(null);
  const fallbackTileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const droppedPinLayerRef = useRef<L.LayerGroup | null>(null);
  const trackedLayerRef = useRef<L.LayerGroup | null>(null);
  const osmResolvedMapRef = useRef<Map<string, OsmResolvedStop>>(new Map());

  const pinModeRef = useRef<PinMode>(pinMode);
  const isTrackingRef = useRef<boolean>(isTracking);
  const onPinDropRef = useRef(onPinDrop);
  const onMapTapDropRef = useRef(onMapTapDrop);
  const onOutOfBoundsRef = useRef(onOutOfBounds);
  const onRoutesLoadedRef = useRef(onRoutesLoaded);
  const onRoutesLoadingChangeRef = useRef(onRoutesLoadingChange);
  const onRouteErrorRef = useRef(onRouteError);
  const onUserDragMapRef = useRef(onUserDragMap);
  const onRoadNamesResolvedRef = useRef(onRoadNamesResolved);
  const onSetPointFromOsmRef = useRef(onSetPointFromOsm);
  const onReportStopRef = useRef(onReportStop);
  const trackedPathRef = useRef(trackedPath);
  const userLocationRef = useRef(userLocation);
  const originRef = useRef(origin);

  trackedPathRef.current = trackedPath;
  userLocationRef.current = userLocation;
  originRef.current = origin;

  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightKeyRef = useRef<string | null>(null);

  useEffect(() => {
    pinModeRef.current = pinMode;
    isTrackingRef.current = isTracking;
    onPinDropRef.current = onPinDrop;
    onMapTapDropRef.current = onMapTapDrop;
    onOutOfBoundsRef.current = onOutOfBounds;
    onRoutesLoadedRef.current = onRoutesLoaded;
    onRoutesLoadingChangeRef.current = onRoutesLoadingChange;
    onRouteErrorRef.current = onRouteError;
    onUserDragMapRef.current = onUserDragMap;
    onRoadNamesResolvedRef.current = onRoadNamesResolved;
    onSetPointFromOsmRef.current = onSetPointFromOsm;
    onReportStopRef.current = onReportStop;
  });

  // Mount free OpenStreetMap Leaflet map (zero API key, zero billing, zero watermark!)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const bounds = L.latLngBounds(
      [DHAKA_BOUNDS.south, DHAKA_BOUNDS.west],
      [DHAKA_BOUNDS.north, DHAKA_BOUNDS.east]
    );

    const map = L.map(containerRef.current, {
      center: [DHAKA_CENTER.lat, DHAKA_CENTER.lng],
      zoom: 12,
      minZoom: 11,
      maxZoom: 19,
      zoomControl: false,
      maxBounds: bounds.pad(0.18),
      maxBoundsViscosity: 0.6,
    });

    // Single primary OpenStreetMap tile layer: 100% free, zero API key, zero watermark,
    // works without Referer (Netlify / WebView safe), renders Bangla + English cleanly.
    // Falls back automatically to OSM Standard and then Esri World Street Map if throttled.
    const tileLayer = L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      maxZoom: 19,
      maxNativeZoom: 19,
    });
    let tileErrors = 0;
    let osmFallbackAdded = false;
    let esriFallbackAdded = false;
    tileLayer.on('tileerror', () => {
      tileErrors += 1;
      if (tileErrors >= 3 && !osmFallbackAdded && mapRef.current) {
        osmFallbackAdded = true;
        const fbOsm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
          maxZoom: 19,
          maxNativeZoom: 19,
        });
        let fbErrors = 0;
        fbOsm.on('tileerror', () => {
          fbErrors += 1;
          if (fbErrors >= 3 && !esriFallbackAdded && mapRef.current) {
            esriFallbackAdded = true;
            const fbEsri = L.tileLayer(
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
              {
                attribution:
                  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> &copy; Esri',
                maxZoom: 19,
                maxNativeZoom: 18,
              }
            ).addTo(mapRef.current);
            fbEsri.bringToBack();
            fallbackTileLayerRef.current = fbEsri;
          }
        });
        fbOsm.addTo(mapRef.current);
        fbOsm.bringToBack();
        fallbackTileLayerRef.current = fbOsm;
      }
    });
    tileLayer.addTo(map);
    baseTileLayerRef.current = tileLayer;

    // Subtle bottom-left attribution so it doesn't collide with mobile FABs or bottom sheet
    map.attributionControl.setPosition('bottomleft');
    map.attributionControl.setPrefix(false);

    routeLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    droppedPinLayerRef.current = L.layerGroup().addTo(map);
    trackedLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      if (!isInsideDhakaBounds(lat, lng)) {
        onOutOfBoundsRef.current();
        return;
      }
      if (pinModeRef.current !== 'none') {
        onPinDropRef.current(lat, lng, pinModeRef.current);
      } else if (!isTrackingRef.current) {
        onMapTapDropRef.current(lat, lng);
      }
    });

    map.on('dragstart', () => {
      onUserDragMapRef.current();
    });

    // Delegate popup action clicks ("Report fix" / "Set Origin" / "Set Dest" from OSM popups)
    const onPopupOpen = (ev: L.PopupEvent) => {
      const el = ev.popup.getElement();
      if (!el) return;
      el.querySelectorAll<HTMLButtonElement>('[data-varamap-report-name]').forEach((btn) => {
        btn.onclick = () => {
          const name = btn.dataset.varamapReportName ?? '';
          const lat = Number(btn.dataset.varamapReportLat);
          const lng = Number(btn.dataset.varamapReportLng);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            onReportStopRef.current?.(name, lat, lng);
          }
          map.closePopup();
        };
      });
      el.querySelectorAll<HTMLButtonElement>('[data-varamap-osm-target]').forEach((btn) => {
        btn.onclick = () => {
          const target = btn.dataset.varamapOsmTarget === 'origin' ? 'origin' : 'destination';
          const label = btn.dataset.varamapOsmLabel ?? '';
          const lat = Number(btn.dataset.varamapOsmLat);
          const lng = Number(btn.dataset.varamapOsmLng);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            onSetPointFromOsmRef.current?.(
              { lat, lng, label: label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`, source: 'place' },
              target
            );
          }
          map.closePopup();
        };
      });
    };
    map.on('popupopen', onPopupOpen);

    // Keep Leaflet tiles synced whenever mobile keyboard opens/closes or viewport resizes
    let resizeRaf = 0;
    const ro =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => {
            if (resizeRaf) cancelAnimationFrame(resizeRaf);
            resizeRaf = requestAnimationFrame(() => {
              mapRef.current?.invalidateSize({ animate: false });
            });
          })
        : null;
    if (ro && containerRef.current) {
      ro.observe(containerRef.current);
    }

    mapRef.current = map;

    return () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      ro?.disconnect();
      map.off('popupopen', onPopupOpen);
      map.remove();
      mapRef.current = null;
      baseTileLayerRef.current = null;
      fallbackTileLayerRef.current = null;
      routeLayerRef.current = null;
      markerLayerRef.current = null;
      droppedPinLayerRef.current = null;
      trackedLayerRef.current = null;
    };
  }, []);

  // Toggle Leaflet crosshair cursor via classList (NEVER mutate containerRef's React className,
  // or React overwrites Leaflet's injected .leaflet-container/.leaflet-tile classes and blanks the map!)
  useEffect(() => {
    const el = containerRef.current;
    if (el) {
      el.classList.toggle('leaflet-crosshair', pinMode !== 'none');
    }
    const id = window.setTimeout(() => {
      mapRef.current?.invalidateSize({ animate: false });
    }, 120);
    return () => window.clearTimeout(id);
  }, [pinMode]);

  // Verify bus stops directly against OpenStreetMap (Photon + Nominatim) when viewing a bus or connected journey
  useEffect(() => {
    const namesToResolve: Array<{ en: string; bn?: string }> = [];
    const seen = new Set<string>();
    const pushName = (en: string, bn?: string) => {
      const k = en.trim().toLowerCase();
      if (!k || seen.has(k)) return;
      seen.add(k);
      namesToResolve.push({ en: en.trim(), bn });
    };

    if (previewBus) {
      previewBus.stopsBetween.forEach((s, idx) => {
        pushName(s, previewBus.stopsBetweenBn?.[idx]);
      });
    } else if (activeConnectedJourney) {
      for (const leg of activeConnectedJourney.legs) {
        if (leg.mode === 'metro' || leg.mode === 'water_taxi') continue;
        if (leg.stops && leg.stops.length > 0) {
          leg.stops.forEach((s, idx) => {
            pushName(s, leg.stopsBn?.[idx]);
          });
        }
      }
    }

    if (namesToResolve.length === 0) return;

    const controller = new AbortController();
    void resolveBusStopsOnOsm(
      namesToResolve.map((x) => x.en),
      namesToResolve.map((x) => x.bn ?? ''),
      (name) => getStopCoords(name),
      controller.signal
    ).then((results) => {
      if (controller.signal.aborted) return;
      let updated = false;
      results.forEach((res, idx) => {
        if (!res) return;
        const key = namesToResolve[idx].en.toLowerCase();
        const prev = osmResolvedMapRef.current.get(key);
        if (
          !prev ||
          Math.abs(prev.lat - res.lat) > 0.0001 ||
          Math.abs(prev.lng - res.lng) > 0.0001 ||
          prev.source !== res.source
        ) {
          osmResolvedMapRef.current.set(key, res);
          updated = true;
        }
      });
      if (updated) {
        setOsmStopRevision((r) => r + 1);
      }
    });

    return () => controller.abort();
  }, [previewBus, activeConnectedJourney]);

  const oLat = origin?.lat ?? null;
  const oLng = origin?.lng ?? null;
  const dLat = destination?.lat ?? null;
  const dLng = destination?.lng ?? null;

  // Fetch free road-snapped routes via OSRM once per unique origin-destination pair
  useEffect(() => {
    if (oLat === null || oLng === null || dLat === null || dLng === null) {
      lastFetchedKeyRef.current = null;
      inFlightKeyRef.current = null;
      onRoutesLoadingChangeRef.current(false);
      onRouteErrorRef.current(null);
      return;
    }

    const originPt: LocationPoint = { lat: oLat, lng: oLng, label: '', source: 'pin' };
    const destPt: LocationPoint = { lat: dLat, lng: dLng, label: '', source: 'pin' };
    const tripKey = buildTripKey(originPt, destPt);
    const requestKey = `${tripKey}::r${retryNonce}`;

    const cachedDrive = getCachedRouteGeometry(tripKey, 'DRIVING');
    const cachedTwo = getCachedRouteGeometry(tripKey, 'TWO_WHEELER');
    const cachedLocal = getCachedRouteGeometry(tripKey, 'LOCAL');

    if (cachedDrive && cachedTwo && cachedLocal && retryNonce === 0) {
      lastFetchedKeyRef.current = requestKey;
      onRoutesLoadingChangeRef.current(false);
      onRouteErrorRef.current(null);
      onRoutesLoadedRef.current(tripKey, {
        DRIVING: cachedDrive,
        TWO_WHEELER: cachedTwo,
        LOCAL: cachedLocal,
      });
      return;
    }

    if (lastFetchedKeyRef.current === requestKey || inFlightKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;
    inFlightKeyRef.current = requestKey;
    onRoutesLoadingChangeRef.current(true);
    onRouteErrorRef.current(null);

    computeAllOsmRoutes(originPt, destPt)
      .then((results) => {
        if (inFlightKeyRef.current === requestKey) {
          inFlightKeyRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        setCachedRouteGeometry(tripKey, 'DRIVING', results.DRIVING);
        setCachedRouteGeometry(tripKey, 'TWO_WHEELER', results.TWO_WHEELER);
        setCachedRouteGeometry(tripKey, 'LOCAL', results.LOCAL);
        if (cancelled) return;
        onRoutesLoadingChangeRef.current(false);
        onRoutesLoadedRef.current(tripKey, results);
      })
      .catch((err: unknown) => {
        if (inFlightKeyRef.current === requestKey) {
          inFlightKeyRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (cancelled) return;
        onRoutesLoadingChangeRef.current(false);
        onRouteErrorRef.current(err instanceof Error ? err.message : 'Unable to compute route.');
      });

    return () => {
      cancelled = true;
    };
  }, [oLat, oLng, dLat, dLng, retryNonce]);

  // Draw active route / connected journey polylines
  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    let cancelled = false;
    const renderRoadSnappedLeg = (
      rawPoints: Array<{ lat: number; lng: number }>,
      mode: string,
      haloStyle: L.PolylineOptions,
      lineStyle: L.PolylineOptions,
      badgeOpts?: { color: string; text: string },
      anchorOverride?: { start?: { lat: number; lng: number }; end?: { lat: number; lng: number } }
    ) => {
      if (rawPoints.length < 2) return;
      const profile = getRoadSnapProfile(mode);
      const effectivePts = rawPoints.map((p, idx) =>
        idx === 0 && anchorOverride?.start
          ? anchorOverride.start
          : idx === rawPoints.length - 1 && anchorOverride?.end
            ? anchorOverride.end
            : p
      );

      if (!profile) {
        const coords = effectivePts.map((p) => [p.lat, p.lng] as [number, number]);
        L.polyline(coords, haloStyle).addTo(layer);
        L.polyline(coords, lineStyle).addTo(layer);
        if (badgeOpts) {
          const mid = coords[Math.floor(coords.length / 2)];
          if (mid) {
            L.marker(mid, {
              icon: makeTransitMidBadge(badgeOpts.color, badgeOpts.text),
              interactive: false,
              zIndexOffset: 300,
            }).addTo(layer);
          }
        }
        return;
      }

      const cached = getCachedRoadSnap(effectivePts, profile);
      if (cached && cached.path.length >= 2) {
        const coords = cached.path.map((p) => [p.lat, p.lng] as [number, number]);
        L.polyline(coords, haloStyle).addTo(layer);
        L.polyline(coords, lineStyle).addTo(layer);
        if (badgeOpts) {
          const mid = coords[Math.floor(coords.length / 2)];
          if (mid) {
            L.marker(mid, {
              icon: makeTransitMidBadge(badgeOpts.color, badgeOpts.text),
              interactive: false,
              zIndexOffset: 300,
            }).addTo(layer);
          }
        }
        return;
      }

      // While snapping, show only a subtle faint thin guide — never a bold line cutting through houses
      const rawCoords = effectivePts.map((p) => [p.lat, p.lng] as [number, number]);
      const halo = L.polyline(rawCoords, { ...haloStyle, opacity: 0.12 }).addTo(layer);
      const line = L.polyline(rawCoords, {
        ...lineStyle,
        opacity: 0.22,
        weight: 2.5,
        dashArray: '4, 7',
      }).addTo(layer);

      void snapWaypointsToRoad(effectivePts, profile).then((snapped) => {
        if (cancelled || snapped.path.length < 2) return;
        const latLngs = snapped.path.map((p) => [p.lat, p.lng] as [number, number]);
        halo.setStyle({
          opacity: haloStyle.opacity ?? 0.94,
          weight: haloStyle.weight,
          dashArray: haloStyle.dashArray ?? '',
        });
        halo.setLatLngs(latLngs);
        line.setStyle({
          opacity: lineStyle.opacity ?? 0.99,
          weight: lineStyle.weight,
          dashArray: lineStyle.dashArray ?? '',
        });
        line.setLatLngs(latLngs);
        if (badgeOpts) {
          const mid = latLngs[Math.floor(latLngs.length / 2)];
          if (mid) {
            L.marker(mid, {
              icon: makeTransitMidBadge(badgeOpts.color, badgeOpts.text),
              interactive: false,
              zIndexOffset: 300,
            }).addTo(layer);
          }
        }
        if (snapped.roadNames && snapped.roadNames.length > 0 && previewBus) {
          onRoadNamesResolvedRef.current?.(snapped.roadNames, snapped.hadMedianFix);
        }
      });
    };

    const bottomPad = isSheetPeek ? 132 : 280;

    if (previewBus) {
      const stopCoords: Array<{ lat: number; lng: number; name: string }> = [];
      for (const stop of previewBus.stopsBetween) {
        const osmHit = osmResolvedMapRef.current.get(stop.trim().toLowerCase());
        const c = osmHit ? ([osmHit.lat, osmHit.lng] as [number, number]) : getStopCoords(stop);
        if (c) stopCoords.push({ lat: c[0], lng: c[1], name: stop });
      }

      const busColor = previewBus.isAc ? '#1D4ED8' : previewBus.mode === 'laguna' ? '#CA8A04' : previewBus.mode === 'water_taxi' ? '#0369A1' : '#0D6B53';
      const firstStop = stopCoords[0];
      const lastStop = stopCoords[stopCoords.length - 1];
      const busModeKey =
        previewBus.mode === 'laguna'
          ? 'laguna'
          : previewBus.mode === 'water_taxi'
            ? 'water_taxi'
            : previewBus.isAc
              ? 'bus_ac'
              : 'bus_non_ac';
      const busSnapProfile = getRoadSnapProfile(busModeKey);
      const cachedBusSnap =
        busSnapProfile && stopCoords.length >= 2
          ? getCachedRoadSnap(stopCoords.map((s) => ({ lat: s.lat, lng: s.lng })), busSnapProfile)
          : null;

      if (cachedBusSnap?.roadNames && cachedBusSnap.roadNames.length > 0) {
        onRoadNamesResolvedRef.current?.(cachedBusSnap.roadNames, cachedBusSnap.hadMedianFix);
      }

      if (origin && previewBus.originAccess && firstStop) {
        const s = getFeederStyle(previewBus.originAccess.mode);
        renderRoadSnappedLeg(
          [
            { lat: origin.lat, lng: origin.lng },
            { lat: firstStop.lat, lng: firstStop.lng },
          ],
          previewBus.originAccess.mode,
          { color: '#FFFFFF', opacity: 0.78, weight: s.weight + 3, dashArray: s.dashArray, lineCap: 'round' },
          { color: s.color, opacity: 0.98, weight: s.weight, dashArray: s.dashArray, lineCap: 'round' },
          undefined,
          cachedBusSnap ? { end: cachedBusSnap.snappedStart } : undefined
        );
      }

      if (stopCoords.length >= 2) {
        renderRoadSnappedLeg(
          stopCoords.map((s) => ({ lat: s.lat, lng: s.lng })),
          busModeKey,
          { color: '#FFFFFF', opacity: 0.96, weight: 11.5, lineCap: 'round', lineJoin: 'round' },
          { color: busColor, opacity: 0.99, weight: 6.5, lineCap: 'round', lineJoin: 'round' },
          { color: busColor, text: lang === 'bn' ? previewBus.bus.bn : previewBus.bus.en }
        );
      }

      if (destination && previewBus.destAccess && lastStop) {
        const s = getFeederStyle(previewBus.destAccess.mode);
        renderRoadSnappedLeg(
          [
            { lat: lastStop.lat, lng: lastStop.lng },
            { lat: destination.lat, lng: destination.lng },
          ],
          previewBus.destAccess.mode,
          { color: '#FFFFFF', opacity: 0.78, weight: s.weight + 3, dashArray: s.dashArray, lineCap: 'round' },
          { color: s.color, opacity: 0.98, weight: s.weight, dashArray: s.dashArray, lineCap: 'round' },
          undefined,
          cachedBusSnap ? { start: cachedBusSnap.snappedEnd } : undefined
        );
      }

      if (!isTracking && stopCoords.length > 0) {
        const pts: Array<[number, number]> = [
          ...(origin ? ([[origin.lat, origin.lng]] as Array<[number, number]>) : []),
          ...(destination ? ([[destination.lat, destination.lng]] as Array<[number, number]>) : []),
          ...stopCoords.map((s) => [s.lat, s.lng] as [number, number]),
        ];
        map.fitBounds(L.latLngBounds(pts), {
          paddingTopLeft: [40, 140],
          paddingBottomRight: [40, bottomPad],
          maxZoom: 16,
          animate: true,
          duration: 0.35,
        });
      }
    } else if (activeConnectedJourney) {
      const legs = activeConnectedJourney.legs;
      const legColors = computeJourneyLegColors(legs);

      const mainSnapAnchors = legs.map((leg) => {
        if (!isMainTransitMode(leg.mode) || !leg.path || leg.path.length < 2) return null;
        const prof = getRoadSnapProfile(leg.mode);
        return prof ? getCachedRoadSnap(leg.path, prof) : null;
      });

      for (let li = 0; li < legs.length; li++) {
        const leg = legs[li];
        if (!leg.path || leg.path.length < 2) continue;

        if (isMainTransitMode(leg.mode)) {
          const mainColor = legColors[li];
          const badgeText =
            leg.mode === 'metro'
              ? (lang === 'bn' ? 'মেট্রো' : 'MRT-6')
              : leg.mode === 'water_taxi'
                ? (lang === 'bn' ? 'ওয়াটার ট্যাক্সি' : 'Water Taxi')
                : leg.mode === 'laguna'
                  ? (lang === 'bn' ? 'লেগুনা' : 'Laguna')
                  : (lang === 'bn' ? leg.labelBn : leg.label);
          renderRoadSnappedLeg(
            leg.path,
            leg.mode,
            { color: '#FFFFFF', opacity: 0.96, weight: 11.5, lineCap: 'round', lineJoin: 'round' },
            { color: mainColor, opacity: 0.99, weight: 6.5, lineCap: 'round', lineJoin: 'round' },
            { color: mainColor, text: badgeText }
          );
        } else {
          const prevSnap = li > 0 ? mainSnapAnchors[li - 1] : null;
          const nextSnap = li + 1 < legs.length ? mainSnapAnchors[li + 1] : null;
          const s = getFeederStyle(leg.mode);
          renderRoadSnappedLeg(
            leg.path,
            leg.mode,
            { color: '#FFFFFF', opacity: 0.78, weight: s.weight + 3, dashArray: s.dashArray, lineCap: 'round' },
            { color: s.color, opacity: 0.98, weight: s.weight, dashArray: s.dashArray, lineCap: 'round' },
            undefined,
            {
              start: prevSnap?.snappedEnd,
              end: nextSnap?.snappedStart,
            }
          );
        }
      }

      if (!isTracking) {
        const b = activeConnectedJourney.bounds;
        map.fitBounds(
          [
            [b.south, b.west],
            [b.north, b.east],
          ],
          {
            paddingTopLeft: [40, 130],
            paddingBottomRight: [40, bottomPad],
            maxZoom: 16,
            animate: true,
            duration: 0.35,
          }
        );
      }
    } else if (isFixedRouteMode && matchedBusRoute && matchedBusRoute.stops.length >= 2) {
      // Fixed-route bus: ALWAYS follow its exact stop corridor — never swap to alternate/traffic-detour routes!
      const stopPts = matchedBusRoute.stops.map((s) => ({ lat: s.lat, lng: s.lng }));
      const lineColor = activeVehicleColor || '#0D6B53';
      renderRoadSnappedLeg(
        stopPts,
        'bus_non_ac',
        { color: '#FFFFFF', opacity: 0.96, weight: 11, lineCap: 'round', lineJoin: 'round' },
        { color: lineColor, opacity: 0.99, weight: 6, lineCap: 'round', lineJoin: 'round' },
        { color: lineColor, text: matchedBusRoute.code || matchedBusRoute.name }
      );
      if (!isTracking) {
        map.fitBounds(
          L.latLngBounds(stopPts.map((p) => [p.lat, p.lng] as [number, number])),
          { paddingTopLeft: [40, 130], paddingBottomRight: [40, bottomPad], maxZoom: 16 }
        );
      }
    } else {
      // Single mode selected: render ONLY that clean route + subtle same-group alternatives
      // (Buses and Metro run on fixed routes and NEVER show traffic-detour alternatives!)
      const activeRoute = routesByGroup[activeRoutingGroup] ?? routesByGroup.DRIVING;
      if (!isFixedRouteMode && activeRoute?.alternatives) {
        for (const alt of activeRoute.alternatives) {
          if (alt.path.length < 2) continue;
          L.polyline(
            alt.path.map((p) => [p.lat, p.lng] as [number, number]),
            {
              color: '#94A3B8',
              opacity: 0.5,
              weight: 4,
              lineCap: 'round',
            }
          ).addTo(layer);
        }
      }

      if (activeRoute && activeRoute.path.length >= 2) {
        const coords = activeRoute.path.map((p) => [p.lat, p.lng] as [number, number]);
        const lineColor = activeVehicleColor || ROUTE_COLORS[activeRoutingGroup];
        L.polyline(coords, {
          color: '#FFFFFF',
          opacity: 0.94,
          weight: 10,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(layer);
        L.polyline(coords, {
          color: lineColor,
          opacity: 0.98,
          weight: 5.5,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(layer);
      }

      if (activeRoute?.bounds && !isTracking) {
        const b = activeRoute.bounds;
        map.fitBounds(
          [
            [b.south, b.west],
            [b.north, b.east],
          ],
          { paddingTopLeft: [40, 130], paddingBottomRight: [40, bottomPad] }
        );
      }
    }
    return () => {
      cancelled = true;
    };
  }, [routesByGroup, activeRoutingGroup, activeVehicleColor, matchedBusRoute, isFixedRouteMode, activeConnectedJourney, previewBus, origin, destination, isSheetPeek, isTracking, lang, osmStopRevision]);

  // Draw markers (origin A, dest B, dropped pin, stops, transfer badges, live GPS dot)
  useEffect(() => {
    const layer = markerLayerRef.current;
    if (!layer) return;

    layer.clearLayers();
    let cancelledMarkers = false;

    if (previewBus) {
      const busColor = previewBus.isAc
        ? getMainModeBaseColor('bus_ac')
        : previewBus.mode === 'laguna'
          ? getMainModeBaseColor('laguna')
          : previewBus.mode === 'water_taxi'
            ? getMainModeBaseColor('water_taxi')
            : getMainModeBaseColor('bus_non_ac');
      const total = previewBus.stopsBetween.length;
      const stopsBn = previewBus.stopsBetweenBn ?? previewBus.stopsBetween;
      const busModeKey =
        previewBus.mode === 'laguna'
          ? 'laguna'
          : previewBus.mode === 'water_taxi'
            ? 'water_taxi'
            : previewBus.isAc
              ? 'bus_ac'
              : 'bus_non_ac';
      const snapProf = getRoadSnapProfile(busModeKey);
      const stopPts: Array<{ lat: number; lng: number }> = [];
      const stopMarkers: L.Marker[] = [];
      previewBus.stopsBetween.forEach((stop, idx) => {
        const osmHit = osmResolvedMapRef.current.get(stop.trim().toLowerCase());
        const c = osmHit ? ([osmHit.lat, osmHit.lng] as [number, number]) : getStopCoords(stop);
        if (!c) return;
        const isFirst = idx === 0;
        const isLast = idx === total - 1;
        const isEnd = isFirst || isLast;
        const displayName = lang === 'bn' ? (stopsBn[idx] || stop) : stop;
        const stopLabel = lang === 'bn'
          ? (previewBus.mode === 'water_taxi' ? 'ঘাট' : 'স্টপ')
          : (previewBus.mode === 'water_taxi' ? 'Ghat' : 'Stop');
        const marker = L.marker([c[0], c[1]], {
          icon: makeDotIcon(isLast ? '#EA4335' : busColor, isEnd ? 14 : 9),
          title: displayName,
          zIndexOffset: isEnd ? 380 : 220,
        }).addTo(layer);
        marker.bindPopup(
          buildStopPopupHtml({
            displayName,
            subtitle: `${lang === 'bn' ? previewBus.bus.bn : previewBus.bus.en} · ${stopLabel} ${idx + 1}/${total}`,
            lang,
            lat: c[0],
            lng: c[1],
            osm: osmHit,
          })
        );
        if (isFirst) {
          bindStopBadgeTooltip(marker, busColor, lang === 'bn' ? 'উঠুন' : 'Board', displayName);
        } else if (isLast) {
          bindStopBadgeTooltip(marker, '#DC2626', lang === 'bn' ? 'নামুন' : 'Alight', displayName);
        }
        stopPts.push({ lat: c[0], lng: c[1] });
        stopMarkers.push(marker);
      });
      if (stopPts.length >= 2 && snapProf) {
        void snapWaypointsToRoad(stopPts, snapProf).then((snapped) => {
          if (cancelledMarkers) return;
          const maxSnapM = snapProf === 'bus' ? 900 : 260;
          stopMarkers.forEach((m, i) => {
            const target = snapIfClose(stopPts[i], snapped.path, maxSnapM);
            m.setLatLng([target.lat, target.lng]);
          });
        });
      }
    } else if (!activeConnectedJourney && matchedBusRoute) {
      matchedBusRoute.stops.forEach((stop, idx) => {
        const displayName = lang === 'bn' ? stop.nameBn : stop.name;
        const marker = L.marker([stop.lat, stop.lng], {
          icon: makeDotIcon('#0D6B53', 10),
          title: `${stop.name} (${stop.nameBn})`,
        }).addTo(layer);
        marker.bindPopup(
          buildStopPopupHtml({
            displayName,
            subtitle: `${matchedBusRoute.code || matchedBusRoute.name} · ${idx + 1}/${matchedBusRoute.stops.length}`,
            lang,
            lat: stop.lat,
            lng: stop.lng,
            osm: null,
          })
        );
      });
    }

    if (!previewBus && activeConnectedJourney) {
      const legColors = computeJourneyLegColors(activeConnectedJourney.legs);
      const mainLegsWithIdx = activeConnectedJourney.legs
        .map((l, idx) => ({ leg: l, idx }))
        .filter(({ leg: l }) => isMainTransitMode(l.mode));

      mainLegsWithIdx.forEach(({ leg, idx: legIdxInJourney }, mIdx) => {
        const legColor = legColors[legIdxInJourney];
        const mainLegs = mainLegsWithIdx;
        const legLabel = lang === 'bn' ? leg.labelBn : leg.label;
        const stopNamesEn = leg.stops ?? [];
        const stopNames = (lang === 'bn' ? leg.stopsBn : leg.stops) ?? leg.stops ?? leg.stopsBn ?? [];
        const pts = leg.path ?? [];
        const exactAligned = pts.length === stopNames.length;
        const totalStops = stopNames.length;
        const unitLabel = lang === 'bn'
          ? (leg.mode === 'metro' ? 'স্টেশন' : leg.mode === 'water_taxi' ? 'ঘাট' : 'স্টপ')
          : (leg.mode === 'metro' ? 'Station' : leg.mode === 'water_taxi' ? 'Ghat' : 'Stop');

        // Draw EVERY intermediate stop/station dot along this transit leg with verified OSM popup
        const intermediateDots: Array<{ marker: L.Marker; rawPt: { lat: number; lng: number }; stopIdx: number }> = [];
        if (totalStops >= 2) {
          for (let i = 1; i < totalStops - 1; i++) {
            const rawEn = stopNamesEn[i] ?? '';
            const osmHit = rawEn ? osmResolvedMapRef.current.get(rawEn.trim().toLowerCase()) : undefined;
            let lat: number | undefined;
            let lng: number | undefined;
            if (leg.mode === 'metro') {
              const verified =
                getVerifiedMrt6StationCoord(rawEn) ??
                getVerifiedMrt6StationCoord(stopNames[i]);
              if (verified) {
                const snapped =
                  pts.length >= 2 ? nearestPointOnPolyline(verified, pts) : verified;
                lat = snapped.lat;
                lng = snapped.lng;
              }
            } else if (osmHit && osmHit.source === 'osm') {
              lat = osmHit.lat;
              lng = osmHit.lng;
            } else if (exactAligned && pts[i]) {
              lat = pts[i].lat;
              lng = pts[i].lng;
            } else if (rawEn) {
              const c = getStopCoords(rawEn);
              if (c) {
                lat = c[0];
                lng = c[1];
              }
            }
            if (lat === undefined || lng === undefined) continue;
            const sName = stopNames[i];
            const dot = L.marker([lat, lng], {
              icon: makeDotIcon(legColor, 9),
              title: sName,
              zIndexOffset: 240,
            }).addTo(layer);
            dot.bindPopup(
              buildStopPopupHtml({
                displayName: sName,
                subtitle: `${legLabel} · ${unitLabel} ${i + 1}/${totalStops}`,
                lang,
                lat,
                lng,
                osm: osmHit,
              })
            );
            intermediateDots.push({ marker: dot, rawPt: { lat, lng }, stopIdx: i });
          }
        }

        const fromName = lang === 'bn' ? leg.fromNameBn : leg.fromName;
        const toName = lang === 'bn' ? leg.toNameBn : leg.toName;
        const isFirstMain = mIdx === 0;
        const isLastMain = mIdx === mainLegs.length - 1;
        const startOsm = stopNamesEn[0] ? osmResolvedMapRef.current.get(stopNamesEn[0].trim().toLowerCase()) : undefined;
        const endOsm = stopNamesEn[totalStops - 1]
          ? osmResolvedMapRef.current.get(stopNamesEn[totalStops - 1].trim().toLowerCase())
          : undefined;

        const metroStartVerified =
          leg.mode === 'metro'
            ? getVerifiedMrt6StationCoord(leg.fromName) ??
              getVerifiedMrt6StationCoord(leg.fromNameBn)
            : null;
        const metroEndVerified =
          leg.mode === 'metro'
            ? getVerifiedMrt6StationCoord(leg.toName) ??
              getVerifiedMrt6StationCoord(leg.toNameBn)
            : null;

        const startPt =
          leg.mode === 'metro' && metroStartVerified
            ? pts.length >= 2
              ? nearestPointOnPolyline(metroStartVerified, pts)
              : metroStartVerified
            : startOsm && startOsm.source === 'osm' && leg.mode !== 'metro'
              ? { lat: startOsm.lat, lng: startOsm.lng }
              : leg.fromLatLng;
        const endPt =
          leg.mode === 'metro' && metroEndVerified
            ? pts.length >= 2
              ? nearestPointOnPolyline(metroEndVerified, pts)
              : metroEndVerified
            : endOsm && endOsm.source === 'osm' && leg.mode !== 'metro'
              ? { lat: endOsm.lat, lng: endOsm.lng }
              : leg.toLatLng;

        // Boarding / Transfer marker at start of this leg
        const startMarker = L.marker([startPt.lat, startPt.lng], {
          icon: isFirstMain ? makeDotIcon(legColor, 14) : makeTransferIcon(),
          title: fromName,
          zIndexOffset: isFirstMain ? 380 : 420,
        }).addTo(layer);
        startMarker.bindPopup(
          buildStopPopupHtml({
            displayName: fromName,
            subtitle: `${isFirstMain ? (lang === 'bn' ? 'এখানে উঠুন' : 'Board here') : (lang === 'bn' ? 'এখানে বদলান' : 'Transfer here')} · ${legLabel}`,
            lang,
            lat: startPt.lat,
            lng: startPt.lng,
            osm: startOsm,
          })
        );
        bindStopBadgeTooltip(
          startMarker,
          isFirstMain ? legColor : '#B45309',
          lang === 'bn' ? (isFirstMain ? 'উঠুন' : 'বদলান') : (isFirstMain ? 'Board' : 'Transfer'),
          fromName
        );

        // Alighting marker at end of the last transit leg, OR when a mid-journey transfer walk follows this leg
        const nextJourneyLeg =
          legIdxInJourney + 1 < activeConnectedJourney.legs.length
            ? activeConnectedJourney.legs[legIdxInJourney + 1]
            : null;
        const hasTransferWalkAfter = Boolean(
          !isLastMain && nextJourneyLeg && nextJourneyLeg.isFeeder
        );
        let endMarker: L.Marker | null = null;
        if (isLastMain || hasTransferWalkAfter) {
          endMarker = L.marker([endPt.lat, endPt.lng], {
            icon: makeDotIcon(isLastMain ? '#DC2626' : legColor, isLastMain ? 14 : 12),
            title: toName,
            zIndexOffset: isLastMain ? 380 : 390,
          }).addTo(layer);
          endMarker.bindPopup(
            buildStopPopupHtml({
              displayName: toName,
              subtitle: `${
                hasTransferWalkAfter
                  ? lang === 'bn'
                    ? 'নেমে হেঁটে বদলান'
                    : 'Alight & walk to transfer'
                  : lang === 'bn'
                    ? 'এখানে নামুন'
                    : 'Alight here'
              } · ${legLabel}`,
              lang,
              lat: endPt.lat,
              lng: endPt.lng,
              osm: endOsm,
            })
          );
          bindStopBadgeTooltip(
            endMarker,
            isLastMain ? '#DC2626' : legColor,
            lang === 'bn' ? 'নামুন' : 'Alight',
            toName
          );
        }

        // Align bus stop markers onto the closest point of the main-road corridor (up to 900m for neighborhood midpoints like Paltan)
        const snapProf = getRoadSnapProfile(leg.mode);
        if (snapProf && pts.length >= 2) {
          const maxSnapM = snapProf === 'bus' ? 900 : 260;
          void snapWaypointsToRoad(pts, snapProf).then((snapped) => {
            if (cancelledMarkers) return;
            const sTarget = snapIfClose(startPt, snapped.path, maxSnapM);
            startMarker.setLatLng([sTarget.lat, sTarget.lng]);
            if (endMarker) {
              const eTarget = snapIfClose(endPt, snapped.path, maxSnapM);
              endMarker.setLatLng([eTarget.lat, eTarget.lng]);
            }
            for (const item of intermediateDots) {
              const target = snapIfClose(item.rawPt, snapped.path, maxSnapM);
              item.marker.setLatLng([target.lat, target.lng]);
            }
          });
        }
      });
    }

    if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
      L.marker([origin.lat, origin.lng], {
        icon: makeBadgeIcon('#0D6B53', 'A', 28),
        title: origin.label,
        zIndexOffset: 400,
      }).addTo(layer);
    }

    if (destination && Number.isFinite(destination.lat) && Number.isFinite(destination.lng)) {
      L.marker([destination.lat, destination.lng], {
        icon: makeBadgeIcon('#EA4335', 'B', 28),
        title: destination.label,
        zIndexOffset: 400,
      }).addTo(layer);
    }

    const liveUserPoint =
      trackedPath.length > 0 ? trackedPath[trackedPath.length - 1] : userLocation;

    if (liveUserPoint && Number.isFinite(liveUserPoint.lat) && Number.isFinite(liveUserPoint.lng)) {
      const accM = liveUserPoint.accuracy;
      if (typeof accM === 'number' && Number.isFinite(accM) && accM > 0) {
        L.circle([liveUserPoint.lat, liveUserPoint.lng], {
          radius: Math.min(Math.max(accM, 12), 600),
          color: '#1A73E8',
          weight: 1,
          opacity: 0.45,
          fillColor: '#4285F4',
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(layer);
      }
      L.marker([liveUserPoint.lat, liveUserPoint.lng], {
        icon: makeLiveUserIcon(),
        title: copy.yourLocation,
        zIndexOffset: 600,
        interactive: false,
      }).addTo(layer);
    }
    return () => {
      cancelledMarkers = true;
    };
  }, [
    origin,
    destination,
    matchedBusRoute,
    activeConnectedJourney,
    previewBus,
    trackedPath,
    userLocation,
    copy.yourLocation,
    lang,
    osmStopRevision,
  ]);

  // Isolated dropped pin layer so toggling pin mode never tears down route/stop markers
  useEffect(() => {
    const layer = droppedPinLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (
      droppedPin &&
      pinMode === 'none' &&
      Number.isFinite(droppedPin.lat) &&
      Number.isFinite(droppedPin.lng)
    ) {
      L.marker([droppedPin.lat, droppedPin.lng], {
        icon: makePinIcon('#1A73E8'),
        title: copy.droppedPinTitle,
        zIndexOffset: 500,
      }).addTo(layer);
    }
  }, [droppedPin, pinMode, copy.droppedPinTitle]);

  // Draw live GPS tracked breadcrumb polyline + exact Boarding marker during active fare-meter ride;
  // muted slate-gray dashed trail behind the blue dot during passive live location follow
  useEffect(() => {
    const layer = trackedLayerRef.current;
    if (!layer) return;

    layer.clearLayers();
    if (trackedPath.length >= 2) {
      L.polyline(
        trackedPath.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: '#FFFFFF',
          opacity: 0.9,
          weight: 9,
          lineCap: 'round',
          lineJoin: 'round',
        }
      ).addTo(layer);
      L.polyline(
        trackedPath.map((p) => [p.lat, p.lng] as [number, number]),
        {
          color: '#0D6B53',
          opacity: 1,
          weight: 5.5,
          lineCap: 'round',
          lineJoin: 'round',
        }
      ).addTo(layer);
    }

    // Distinct emerald Boarding pin so the passenger always sees exactly where "Start Ride & Track" began
    if (isTracking && trackedPath.length >= 1) {
      const startPt = trackedPath[0];
      if (Number.isFinite(startPt.lat) && Number.isFinite(startPt.lng)) {
        const boardMarker = L.marker([startPt.lat, startPt.lng], {
          icon: makeBoardingIcon(),
          title: lang === 'bn' ? 'যাত্রা শুরু' : 'Boarded here',
          zIndexOffset: 560,
        }).addTo(layer);
        const startTimeStr = new Date(startPt.timestamp).toLocaleTimeString(
          lang === 'bn' ? 'bn-BD' : 'en-US',
          { hour: 'numeric', minute: '2-digit' }
        );
        const spotText = boardingSpotLabel ? escapeHtml(boardingSpotLabel) : '';
        boardMarker.bindPopup(
          `<div style="font-size:12px;line-height:1.35;">
            <strong style="color:#0D6B53;">${lang === 'bn' ? 'এখান থেকে উঠেছেন' : 'Boarded here'}</strong>
            ${spotText ? `<div style="color:#111827;margin-top:2px;">${spotText}</div>` : ''}
            <div style="color:#6B7280;font-size:10.5px;margin-top:2px;">${startTimeStr}</div>
          </div>`
        );
        boardMarker.bindTooltip(
          `<span style="font-size:10px;font-weight:700;color:#ffffff;">${lang === 'bn' ? 'উঠেছেন' : 'Boarded'}</span>`,
          {
            permanent: true,
            direction: 'top',
            offset: [0, -10],
            opacity: 0.96,
            className: '!bg-[#0D6B53] !border !border-white !rounded-md !px-1.5 !py-0.5 !shadow-md',
          }
        );
      }
      return;
    }

    if (trackedPath.length >= 2) return;

    if (liveTrail.length >= 2) {
      const latlngs = liveTrail.map((p) => [p.lat, p.lng] as [number, number]);
      L.polyline(latlngs, {
        color: '#FFFFFF',
        opacity: 0.85,
        weight: 8.5,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(layer);
      L.polyline(latlngs, {
        color: '#64748B',
        opacity: 0.95,
        weight: 5,
        dashArray: '8, 7',
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(layer);
    }
  }, [trackedPath, liveTrail, isTracking, boardingSpotLabel, lang]);

  // Auto-follow user dot during live ride tracking OR continuous Google Maps-style live locate
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !followUser) return;
    if (isTracking && trackedPath.length > 0) {
      const last = trackedPath[trackedPath.length - 1];
      map.panTo([last.lat, last.lng], { animate: true });
      return;
    }
    if (liveLocateActive && userLocation) {
      map.panTo([userLocation.lat, userLocation.lng], { animate: true });
    }
  }, [isTracking, liveLocateActive, followUser, trackedPath, userLocation]);

  // Manual recenter trigger (My Location button always focuses the user's live dot, never hijacked by route changes)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || recenterNonce === 0) return;
    const latestTracked = trackedPathRef.current;
    const latestUser = userLocationRef.current;
    const latestOrigin = originRef.current;

    if (latestTracked.length > 0) {
      const last = latestTracked[latestTracked.length - 1];
      map.setView([last.lat, last.lng], Math.max(map.getZoom(), 16), { animate: true });
    } else if (latestUser) {
      map.setView([latestUser.lat, latestUser.lng], Math.max(map.getZoom(), 16), { animate: true });
    } else if (latestOrigin) {
      map.setView([latestOrigin.lat, latestOrigin.lng], 15, { animate: true });
    } else {
      map.setView([DHAKA_CENTER.lat, DHAKA_CENTER.lng], 12, { animate: true });
    }
  }, [recenterNonce]);

  return (
    <div className="relative h-full w-full bg-[#E8EEF0]">
      <div
        ref={containerRef}
        className="h-full w-full z-0"
      />

      {/* Pin mode pill (solid background avoids Android Chrome backdrop-blur GPU artifact) */}
      {pinMode !== 'none' && (
        <div className="pointer-events-none fixed left-3 right-3 top-[116px] z-20 flex justify-center lg:left-[400px] lg:top-4">
          <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-[#111827] px-3.5 py-1.5 text-[11px] font-medium text-white shadow-lg">
            <span>{pinMode === 'origin' ? copy.pinActiveOrigin : copy.pinActiveDest}</span>
            {onCancelPinMode && (
              <button
                type="button"
                onClick={onCancelPinMode}
                aria-label={lang === 'bn' ? 'বাতিল করুন' : 'Cancel'}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {isLoadingRoutes && (
        <div className="pointer-events-none fixed left-3 right-3 top-[116px] z-20 flex justify-center lg:left-[400px] lg:top-4">
          <div className="rounded-full border border-[#DADCE0] bg-white px-3.5 py-1.5 text-[11px] font-medium text-[#111827] shadow-md">
            {copy.calculatingRoutes}
          </div>
        </div>
      )}

      {/* Clean color-coded map legend ONLY when a mixed route is active — matches actual rendered leg colors */}
      {(previewBus || activeConnectedJourney) && !isTracking && (() => {
        const activeLegs = activeConnectedJourney?.legs ?? [];
        const activeLegColors = computeJourneyLegColors(activeLegs);
        const mainLegendItems: Array<{ key: string; color: string; label: string }> = [];

        if (previewBus) {
          const pColor = previewBus.isAc
            ? getMainModeBaseColor('bus_ac')
            : previewBus.mode === 'laguna'
              ? getMainModeBaseColor('laguna')
              : previewBus.mode === 'water_taxi'
                ? getMainModeBaseColor('water_taxi')
                : getMainModeBaseColor('bus_non_ac');
          const pLabel =
            previewBus.mode === 'laguna'
              ? (lang === 'bn' ? 'লেগুনা' : 'Laguna')
              : previewBus.mode === 'water_taxi'
                ? (lang === 'bn' ? 'ওয়াটার ট্যাক্সি' : 'Water Taxi')
                : previewBus.isAc
                  ? (lang === 'bn' ? 'এসি বাস' : 'AC Bus')
                  : (lang === 'bn' ? 'বাস' : 'Bus');
          mainLegendItems.push({ key: 'preview-main', color: pColor, label: pLabel });
        } else {
          let busCount = 0;
          activeLegs.forEach((l, idx) => {
            if (!isMainTransitMode(l.mode)) return;
            const color = activeLegColors[idx];
            let label: string;
            if (l.mode === 'metro') {
              label = lang === 'bn' ? 'মেট্রো' : 'Metro';
            } else if (l.mode === 'water_taxi') {
              label = lang === 'bn' ? 'ওয়াটার ট্যাক্সি' : 'Water Taxi';
            } else if (l.mode === 'laguna') {
              label = lang === 'bn' ? 'লেগুনা' : 'Laguna';
            } else {
              busCount += 1;
              const rawName = (lang === 'bn' ? l.labelBn : l.label).split(' / ')[0].trim();
              const shortName = rawName
                .replace(/^এসি বাস\s*\((.+)\)$/i, '$1')
                .replace(/^AC Bus\s*\((.+)\)$/i, '$1')
                .trim();
              label =
                shortName.length > 0 && shortName.length <= 16
                  ? shortName
                  : lang === 'bn'
                    ? `${busCount === 1 ? '১ম' : busCount === 2 ? '২য়' : `${busCount}য়`} বাস`
                    : `Bus ${busCount}`;
            }
            mainLegendItems.push({ key: `main-${idx}`, color, label });
          });
        }

        const hasWalk = previewBus
          ? previewBus.originAccess?.mode === 'walk' || previewBus.destAccess?.mode === 'walk'
          : activeLegs.some((l) => l.mode === 'walk');
        const hasRickshaw = previewBus
          ? previewBus.originAccess?.mode === 'rickshaw' || previewBus.destAccess?.mode === 'rickshaw'
          : activeLegs.some((l) => l.mode === 'rickshaw');
        const hasERickshaw = activeLegs.some((l) => l.mode === 'e_rickshaw');
        const hasCng = activeLegs.some((l) => l.mode === 'cng');
        const hasBike = activeLegs.some((l) => l.mode === 'bike');
        const hasTaxiCar = activeLegs.some((l) => l.mode === 'taxi_car');

        if (
          mainLegendItems.length === 0 &&
          !hasWalk &&
          !hasRickshaw &&
          !hasERickshaw &&
          !hasCng &&
          !hasBike &&
          !hasTaxiCar
        ) {
          return null;
        }

        return (
          <div
            className={`pointer-events-none fixed left-2.5 z-20 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl border border-[#DADCE0] bg-white/95 px-2.5 py-1.5 text-[10px] font-semibold text-[#374151] shadow-md backdrop-blur-sm lg:bottom-5 lg:left-[414px] ${
              previewBus
                ? 'bottom-[154px] lg:bottom-[156px]'
                : isSheetPeek
                  ? 'bottom-[134px]'
                  : 'bottom-[calc(50dvh+10px)]'
            }`}
          >
            {mainLegendItems.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1">
                <span
                  className="h-[5px] w-4 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </span>
            ))}
            {hasRickshaw && (
              <span className="inline-flex items-center gap-1">
                <span className="w-4 border-t-[3.5px] border-dotted border-[#D97706]" />
                {lang === 'bn' ? 'রিকশা' : 'Rickshaw'}
              </span>
            )}
            {hasERickshaw && (
              <span className="inline-flex items-center gap-1">
                <span className="w-4 border-t-[3.5px] border-dotted border-[#0891B2]" />
                {lang === 'bn' ? 'অটো' : 'Auto'}
              </span>
            )}
            {hasCng && (
              <span className="inline-flex items-center gap-1">
                <span className="w-4 border-t-[3.5px] border-dashed border-[#16A34A]" />
                {lang === 'bn' ? 'সিএনজি' : 'CNG'}
              </span>
            )}
            {hasBike && (
              <span className="inline-flex items-center gap-1">
                <span className="w-4 border-t-[3.5px] border-dashed border-[#EA580C]" />
                {lang === 'bn' ? 'বাইক' : 'Bike'}
              </span>
            )}
            {hasTaxiCar && (
              <span className="inline-flex items-center gap-1">
                <span className="w-4 border-t-[3.5px] border-dashed border-[#2563EB]" />
                {lang === 'bn' ? 'ট্যাক্সি/কার' : 'Taxi/Car'}
              </span>
            )}
            {hasWalk && (
              <span className="inline-flex items-center gap-1">
                <span className="w-4 border-t-[3.5px] border-dotted border-[#475569]" />
                {lang === 'bn' ? 'হাঁটা' : 'Walk'}
              </span>
            )}
          </div>
        );
      })()}
    </div>
  );
}
