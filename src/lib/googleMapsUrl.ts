import type { LocationPoint } from '../types/fares';

const RAW_COORD_RE = /^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/;
const GENERIC_GPS_LABELS = new Set([
  'your location',
  'my location',
  'current location',
  'আপনার অবস্থান',
  'আমার অবস্থান',
  'বর্তমান অবস্থান',
  'start',
  'destination',
  'dropped pin',
  'পিন করা স্থান',
]);

function isGenericOrCoordLabel(label?: string): boolean {
  if (!label) return true;
  const trimmed = label.trim();
  if (!trimmed) return true;
  if (RAW_COORD_RE.test(trimmed)) return true;
  if (GENERIC_GPS_LABELS.has(trimmed.toLowerCase())) return true;
  return false;
}

/**
 * Extracts a concise Dhaka area hint from a full address/secondaryText so
 * Google Maps selects the exact branch/institution inside Dhaka.
 */
function buildDisambiguatedPlaceQuery(label: string, address?: string): string {
  const cleanLabel = label.trim();
  const parts: string[] = [cleanLabel];

  if (address && address.trim()) {
    const segs = address
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((s) => !/^\d{4,5}$/.test(s)) // strip postal codes
      .filter((s) => s.toLowerCase() !== 'bangladesh' && s !== 'বাংলাদেশ');

    const lowerLabel = cleanLabel.toLowerCase();
    for (const seg of segs) {
      const lowerSeg = seg.toLowerCase();
      if (lowerLabel.includes(lowerSeg) || lowerSeg.includes(lowerLabel)) continue;
      if (lowerSeg === 'dhaka division' || lowerSeg === 'ঢাকা বিভাগ') continue;
      parts.push(seg);
      if (parts.length >= 3) break;
    }
  }

  const joined = parts.join(', ');
  if (!/dhaka|ঢাকা|gazipur|গাজীপুর|savar|সাভার|narayanganj|নারায়ণগঞ্জ|keraniganj|কেরানীগঞ্জ/i.test(joined)) {
    return `${joined}, Dhaka`;
  }
  return joined;
}

/**
 * Returns the best Google Maps endpoint string for a LocationPoint:
 * - Named place/institution/resolved street -> place query so Google Maps selects the real POI card
 * - Raw pin / unresolved GPS point -> accurate lat,lng coordinates
 */
export function formatGoogleMapsEndpoint(point: LocationPoint): string {
  if (point.source !== 'gps' && !isGenericOrCoordLabel(point.label)) {
    return buildDisambiguatedPlaceQuery(point.label, point.address);
  }
  if (point.source === 'gps' && !isGenericOrCoordLabel(point.label)) {
    // Still use precise coordinates for origin GPS so directions start exactly where you stand
    return `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
  }
  return `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

export function buildGoogleMapsDirectionsUrl(
  origin: LocationPoint,
  destination: LocationPoint,
  travelMode: 'transit' | 'driving' | 'walking' = 'driving'
): string {
  const o = formatGoogleMapsEndpoint(origin);
  const d = formatGoogleMapsEndpoint(destination);
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(o)}&destination=${encodeURIComponent(d)}&travelmode=${travelMode}`;
}

export function buildGoogleMapsPlaceUrl(
  lat: number,
  lng: number,
  label?: string,
  address?: string
): string {
  if (!isGenericOrCoordLabel(label)) {
    const query = buildDisambiguatedPlaceQuery(label!.trim(), address);
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
