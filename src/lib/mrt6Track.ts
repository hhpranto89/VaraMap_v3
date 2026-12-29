import type { FaresConfig } from '../types/fares';

/**
 * Exact Dhaka Metro Rail (MRT Line-6) viaduct track geometry extracted from
 * OpenStreetMap relation 15060935 (Uttara North -> Motijheel, 18.994 km).
 * Simplified with 3.5m RDP tolerance (max deviation 3.38m from raw OSM track).
 */
export const MRT6_TRACK_COORDS: ReadonlyArray<readonly [number, number]> = [
  [23.869085, 90.367682],
  [23.867524, 90.3673],
  [23.867196, 90.367123],
  [23.866422, 90.36647],
  [23.866101, 90.366259],
  [23.865694, 90.366064],
  [23.865221, 90.365952],
  [23.846462, 90.363071],
  [23.843264, 90.363192],
  [23.842764, 90.363261],
  [23.842231, 90.363405],
  [23.840826, 90.363934],
  [23.839937, 90.364091],
  [23.839347, 90.364054],
  [23.837675, 90.363602],
  [23.837041, 90.363549],
  [23.834315, 90.363715],
  [23.832285, 90.36372],
  [23.829257, 90.363841],
  [23.827657, 90.364157],
  [23.8226, 90.364368],
  [23.822106, 90.364452],
  [23.816676, 90.365999],
  [23.806664, 90.368738],
  [23.802019, 90.370847],
  [23.787275, 90.377136],
  [23.784271, 90.378363],
  [23.780314, 90.379628],
  [23.770774, 90.382389],
  [23.769504, 90.382659],
  [23.765662, 90.383225],
  [23.763231, 90.383398],
  [23.762355, 90.38331],
  [23.761023, 90.382974],
  [23.760615, 90.382962],
  [23.760196, 90.383027],
  [23.759765, 90.383256],
  [23.759525, 90.383462],
  [23.759265, 90.38381],
  [23.759049, 90.384315],
  [23.758991, 90.384639],
  [23.758984, 90.385133],
  [23.759117, 90.388466],
  [23.759018, 90.38892],
  [23.758846, 90.389307],
  [23.758627, 90.389624],
  [23.758213, 90.389974],
  [23.753166, 90.391971],
  [23.751304, 90.392815],
  [23.748884, 90.39373],
  [23.746198, 90.394631],
  [23.744347, 90.395326],
  [23.742584, 90.395885],
  [23.741071, 90.396165],
  [23.740406, 90.396175],
  [23.738629, 90.396032],
  [23.736744, 90.395725],
  [23.735162, 90.395589],
  [23.734227, 90.395562],
  [23.733428, 90.395636],
  [23.732956, 90.395766],
  [23.732736, 90.395881],
  [23.732131, 90.396426],
  [23.728851, 90.399636],
  [23.72844, 90.400159],
  [23.72827, 90.40053],
  [23.728166, 90.400933],
  [23.728159, 90.401697],
  [23.728268, 90.40339],
  [23.728504, 90.404016],
  [23.729752, 90.405372],
  [23.729909, 90.405689],
  [23.73, 90.406027],
  [23.73006, 90.406706],
  [23.730068, 90.408489],
  [23.7302, 90.410279],
  [23.730178, 90.41209],
  [23.73033, 90.41472],
  [23.730167, 90.415404],
  [23.728084, 90.419071],
];

/** Exact OSM-verified MRT Line-6 station node coordinates (1.2m–15.6m from viaduct). */
export const MRT6_VERIFIED_STATIONS: Record<string, { lat: number; lng: number }> = {
  'uttara-north': { lat: 23.869107, lng: 90.36753 }, // Uttara North
  'uttara-center': { lat: 23.859721, lng: 90.365183 }, // Uttara Center
  'uttara-south': { lat: 23.845904, lng: 90.363153 }, // Uttara South
  'pallabi': { lat: 23.826157, lng: 90.364186 }, // Pallabi
  'mirpur-11': { lat: 23.819096, lng: 90.365281 }, // Mirpur 11
  'mirpur-10': { lat: 23.808365, lng: 90.368261 }, // Mirpur 10
  'kazipara': { lat: 23.799241, lng: 90.371988 }, // Kazipara
  'shewrapara': { lat: 23.790963, lng: 90.375509 }, // Shewrapara
  'agargaon': { lat: 23.778427, lng: 90.38005 }, // Agargaon
  'bijoy-sarani': { lat: 23.766394, lng: 90.383097 }, // Bijoy Sarani
  'farmgate': { lat: 23.759039, lng: 90.387111 }, // Farmgate
  'karwan-bazar': { lat: 23.751266, lng: 90.392776 }, // Karwan Bazar
  'shahbagh': { lat: 23.739465, lng: 90.395985 }, // Shahbagh
  'dhaka-university': { lat: 23.731683, lng: 90.396823 }, // Dhaka University
  'bangladesh-secretariat': { lat: 23.730013, lng: 90.407484 }, // Bangladesh Secretariat
  'motijheel': { lat: 23.728059, lng: 90.419055 }, // Motijheel
};

const MRT6_ALIAS_TO_ID: Record<string, string> = {
  'uttara north': 'uttara-north',
  'uttara north metro station': 'uttara-north',
  'উত্তরা উত্তর': 'uttara-north',
  'উত্তরা উত্তর মেট্রো স্টেশন': 'uttara-north',
  'uttara center': 'uttara-center',
  'uttara center metro station': 'uttara-center',
  'uttara centre': 'uttara-center',
  'uttara middle': 'uttara-center',
  'উত্তরা সেন্টার': 'uttara-center',
  'উত্তরা মধ্য': 'uttara-center',
  'উত্তরা সেন্টার মেট্রো স্টেশন': 'uttara-center',
  'uttara south': 'uttara-south',
  'uttara south metro station': 'uttara-south',
  'উত্তরা দক্ষিণ': 'uttara-south',
  'উত্তরা দক্ষিণ মেট্রো স্টেশন': 'uttara-south',
  'pallabi': 'pallabi',
  'pallabi metro station': 'pallabi',
  'পল্লবী': 'pallabi',
  'পল্লবী মেট্রো স্টেশন': 'pallabi',
  'mirpur 11': 'mirpur-11',
  'mirpur 11 metro station': 'mirpur-11',
  'মিরপুর ১১': 'mirpur-11',
  'মিরপুর ১১ মেট্রো স্টেশন': 'mirpur-11',
  'mirpur 10': 'mirpur-10',
  'mirpur 10 metro station': 'mirpur-10',
  'মিরপুর ১০': 'mirpur-10',
  'মিরপুর ১০ মেট্রো স্টেশন': 'mirpur-10',
  'kazipara': 'kazipara',
  'kazipara metro station': 'kazipara',
  'কাজীপাড়া': 'kazipara',
  'কাজীপাড়া মেট্রো স্টেশন': 'kazipara',
  'shewrapara': 'shewrapara',
  'shewrapara metro station': 'shewrapara',
  'শেওড়াপাড়া': 'shewrapara',
  'শেওড়াপাড়া মেট্রো স্টেশন': 'shewrapara',
  'agargaon': 'agargaon',
  'agargaon metro station': 'agargaon',
  'আগারগাঁও': 'agargaon',
  'আগারগাঁও মেট্রো স্টেশন': 'agargaon',
  'bijoy sarani': 'bijoy-sarani',
  'bijoy sarani metro station': 'bijoy-sarani',
  'বিজয় সরণি': 'bijoy-sarani',
  'বিজয় সরণি মেট্রো স্টেশন': 'bijoy-sarani',
  'farmgate': 'farmgate',
  'farmgate metro station': 'farmgate',
  'ফার্মগেট': 'farmgate',
  'ফার্মগেট মেট্রো স্টেশন': 'farmgate',
  'karwan bazar': 'karwan-bazar',
  'karwan bazar metro': 'karwan-bazar',
  'karwan bazar metro station': 'karwan-bazar',
  'kawran bazar': 'karwan-bazar',
  'কারওয়ান বাজার': 'karwan-bazar',
  'কারওয়ান বাজার মেট্রো স্টেশন': 'karwan-bazar',
  'shahbagh': 'shahbagh',
  'shahbag': 'shahbagh',
  'shahbag metro': 'shahbagh',
  'shahbagh metro station': 'shahbagh',
  'শাহবাগ': 'shahbagh',
  'শাহবাগ মেট্রো স্টেশন': 'shahbagh',
  'dhaka university': 'dhaka-university',
  'dhaka university metro': 'dhaka-university',
  'dhaka university metro station': 'dhaka-university',
  'tsc': 'dhaka-university',
  'ঢাকা বিশ্ববিদ্যালয়': 'dhaka-university',
  'ঢাকা বিশ্ববিদ্যালয় মেট্রো স্টেশন': 'dhaka-university',
  'bangladesh secretariat': 'bangladesh-secretariat',
  'secretariat': 'bangladesh-secretariat',
  'sochibaloy': 'bangladesh-secretariat',
  'বাংলাদেশ সচিবালয়': 'bangladesh-secretariat',
  'সচিবালয়': 'bangladesh-secretariat',
  'motijheel': 'motijheel',
  'motijheel metro': 'motijheel',
  'motijheel metro station': 'motijheel',
  'মতিঝিল': 'motijheel',
  'মতিঝিল মেট্রো স্টেশন': 'motijheel',
};

function normalizeKey(raw: string): string {
  return raw.toLowerCase().replace(/[().,_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function getVerifiedMrt6StationCoord(
  idOrName?: string | null
): { lat: number; lng: number } | null {
  if (!idOrName) return null;
  const direct = MRT6_VERIFIED_STATIONS[idOrName];
  if (direct) return direct;
  const norm = normalizeKey(idOrName);
  const id = MRT6_ALIAS_TO_ID[norm] ?? MRT6_ALIAS_TO_ID[norm.replace(/\s*metro\s*station$/i, '').trim()];
  return id ? MRT6_VERIFIED_STATIONS[id] ?? null : null;
}

interface TrackProjection {
  segIdx: number;
  t: number;
  lat: number;
  lng: number;
}

function projectOntoMrt6Track(pt: { lat: number; lng: number }): TrackProjection {
  const cosLat = Math.cos((pt.lat * Math.PI) / 180);
  const px = pt.lng * cosLat * 111320;
  const py = pt.lat * 111320;
  let best: TrackProjection = {
    segIdx: 0,
    t: 0,
    lat: MRT6_TRACK_COORDS[0][0],
    lng: MRT6_TRACK_COORDS[0][1],
  };
  let bestDistSq = Infinity;
  for (let i = 0; i < MRT6_TRACK_COORDS.length - 1; i++) {
    const a = MRT6_TRACK_COORDS[i];
    const b = MRT6_TRACK_COORDS[i + 1];
    const ax = a[1] * cosLat * 111320;
    const ay = a[0] * 111320;
    const bx = b[1] * cosLat * 111320;
    const by = b[0] * 111320;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
    const qx = ax + t * dx;
    const qy = ay + t * dy;
    const dSq = (px - qx) * (px - qx) + (py - qy) * (py - qy);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = {
        segIdx: i,
        t,
        lat: a[0] + t * (b[0] - a[0]),
        lng: a[1] + t * (b[1] - a[1]),
      };
    }
  }
  return best;
}

/**
 * Slices the real OpenStreetMap MRT-6 viaduct polyline cleanly between any two stations
 * (northbound or southbound) so the rendered Metro line ALWAYS follows the actual track
 * and never cuts straight across houses or blocks.
 */
export function sliceMrt6Track(
  fromPt: { lat: number; lng: number },
  toPt: { lat: number; lng: number }
): Array<{ lat: number; lng: number }> {
  const pA = projectOntoMrt6Track(fromPt);
  const pB = projectOntoMrt6Track(toPt);
  const posA = pA.segIdx + pA.t;
  const posB = pB.segIdx + pB.t;
  const forward = posA <= posB;
  const startP = forward ? pA : pB;
  const endP = forward ? pB : pA;

  const out: Array<{ lat: number; lng: number }> = [{ lat: startP.lat, lng: startP.lng }];
  for (let i = startP.segIdx + 1; i <= endP.segIdx; i++) {
    const pt = MRT6_TRACK_COORDS[i];
    out.push({ lat: pt[0], lng: pt[1] });
  }
  out.push({ lat: endP.lat, lng: endP.lng });
  return forward ? out : out.reverse();
}

/**
 * Overrides approximate station coordinates inside any loaded VMdata.json (cached or remote)
 * with exact OSM-verified MRT-6 station node coordinates.
 */
export function applyVerifiedMrt6Coords(fares: FaresConfig): FaresConfig {
  if (!fares.metroRail || fares.metroRail.length === 0) return fares;
  let changed = false;
  const nextLines = fares.metroRail.map((line) => {
    if (line.id !== 'mrt-line-6' && !/mrt[-\s]*6/i.test(line.code || '')) {
      return line;
    }
    const nextStations = line.stations.map((st) => {
      const verified =
        getVerifiedMrt6StationCoord(st.id) ??
        getVerifiedMrt6StationCoord(st.name) ??
        getVerifiedMrt6StationCoord(st.nameBn);
      if (!verified) return st;
      if (Math.abs(st.lat - verified.lat) < 1e-6 && Math.abs(st.lng - verified.lng) < 1e-6) {
        return st;
      }
      changed = true;
      return { ...st, lat: verified.lat, lng: verified.lng };
    });
    return changed ? { ...line, stations: nextStations } : line;
  });
  return changed ? { ...fares, metroRail: nextLines } : fares;
}
