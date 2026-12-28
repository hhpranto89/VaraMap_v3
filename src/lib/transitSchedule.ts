import { formatNum } from './i18n';
import type {
  ConnectedJourney,
  FaresConfig,
  Language,
  LocationPoint,
  MetroTripMatch,
} from '../types/fares';
import { haversineKm } from './fareEngine';

export interface DepartureScheduleItem {
  id: string;
  mode: 'metro' | 'bus_non_ac' | 'minibus' | 'bus_ac';
  code: string;
  name: string;
  nameBn: string;
  fromStopName: string;
  fromStopNameBn: string;
  toStopName: string;
  toStopNameBn: string;
  status: 'running' | 'limited' | 'closed';
  statusLabelEn: string;
  statusLabelBn: string;
  headwayMin: number;
  nextDepartures: string[]; // formatted HH:MM AM/PM
  estimatedDurationMin: number;
  estimatedArrival: string;
  fare: number;
  operatingWindowEn: string;
  operatingWindowBn: string;
  trafficNoteEn: string;
  trafficNoteBn: string;
  connectedJourneyId?: string;
}

function formatClockTime(date: Date, lang: Language): string {
  try {
    return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    const h = date.getHours();
    const m = String(date.getMinutes()).padStart(2, '0');
    const str = `${h % 12 || 12}:${m} ${h >= 12 ? 'PM' : 'AM'}`;
    return lang === 'bn' ? formatNum(Number(m), 'bn') : str;
  }
}

export function getTrafficLevelForTime(date: Date): {
  multiplier: number;
  labelEn: string;
  labelBn: string;
  isPeak: boolean;
} {
  const day = date.getDay(); // 5 = Friday, 6 = Saturday
  const minutes = date.getHours() * 60 + date.getMinutes();

  // Friday has lighter traffic in morning, moderate afternoon/evening
  if (day === 5) {
    if (minutes >= 16 * 60 && minutes <= 21 * 60) {
      return {
        multiplier: 1.15,
        labelEn: 'Moderate Friday traffic',
        labelBn: 'শুক্রবারের মাঝারি ভিড়',
        isPeak: false,
      };
    }
    return {
      multiplier: 0.9,
      labelEn: 'Light Friday traffic',
      labelBn: 'শুক্রবারের হালকা ট্রাফিক',
      isPeak: false,
    };
  }

  // Morning office peak (07:45 - 10:30) or evening rush (17:00 - 20:30)
  if ((minutes >= 465 && minutes <= 630) || (minutes >= 1020 && minutes <= 1230)) {
    return {
      multiplier: 1.38,
      labelEn: 'Heavy peak traffic',
      labelBn: 'পিক আওয়ারের যানজট',
      isPeak: true,
    };
  }
  // Daytime normal (10:30 - 17:00)
  if (minutes > 630 && minutes < 1020) {
    return {
      multiplier: 1.12,
      labelEn: 'Moderate traffic',
      labelBn: 'মাঝারি ট্রাফিক',
      isPeak: false,
    };
  }
  // Late evening / night (21:00 - 06:30)
  if (minutes >= 1260 || minutes < 390) {
    return {
      multiplier: 0.85,
      labelEn: 'Clear roads',
      labelBn: 'ফাঁকা রাস্তা',
      isPeak: false,
    };
  }

  return {
    multiplier: 1.0,
    labelEn: 'Normal traffic',
    labelBn: 'স্বাভাবিক ট্রাফিক',
    isPeak: false,
  };
}

function buildNextDepartures(
  baseDate: Date,
  startMin: number,
  endMin: number,
  headwayMin: number,
  lang: Language
): string[] {
  const results: string[] = [];
  const baseMinutes = baseDate.getHours() * 60 + baseDate.getMinutes();

  let firstMin = baseMinutes;
  if (firstMin < startMin) {
    firstMin = startMin;
  } else {
    // Round up to next realistic headway interval (offset slightly so it doesn't look frozen)
    const remainder = firstMin % headwayMin;
    firstMin = remainder === 0 ? firstMin + Math.min(3, headwayMin) : firstMin + (headwayMin - remainder);
  }

  for (let i = 0; i < 3; i++) {
    const tMin = firstMin + i * headwayMin;
    if (tMin > endMin) break;
    const d = new Date(baseDate.getTime());
    d.setHours(Math.floor(tMin / 60), tMin % 60, 0, 0);
    results.push(formatClockTime(d, lang));
  }

  return results;
}

/**
 * Generates Google Maps-style scheduled bus & MRT-6 departure options for the chosen day/time.
 * Uses reference Dhaka transit operating windows (clearly labeled as estimated schedule).
 */
export function buildScheduledDepartures(
  origin: LocationPoint,
  destination: LocationPoint,
  fares: FaresConfig,
  metroMatch: MetroTripMatch | null,
  connectedJourneys: ConnectedJourney[],
  departureTime: Date,
  lang: Language
): DepartureScheduleItem[] {
  const items: DepartureScheduleItem[] = [];
  const day = departureTime.getDay(); // 5 = Friday
  const minutes = departureTime.getHours() * 60 + departureTime.getMinutes();
  const traffic = getTrafficLevelForTime(departureTime);

  // 1. Metro Rail (MRT-6) schedule
  if (metroMatch) {
    const isFriday = day === 5;
    const startMin = isFriday ? 15 * 60 : 7 * 60 + 10; // ~3:00 PM Friday, ~7:10 AM Sat-Thu
    const endMin = 21 * 60 + 40; // ~9:40 PM
    const isOpen = minutes >= startMin && minutes <= endMin;
    const beforeOpen = minutes < startMin;
    const headway = traffic.isPeak ? 8 : 10;

    const nextDeps = isOpen
      ? buildNextDepartures(departureTime, startMin, endMin, headway, lang)
      : beforeOpen
        ? buildNextDepartures(departureTime, startMin, endMin, headway, lang)
        : [];

    const firstDepDate = new Date(departureTime.getTime());
    if (beforeOpen) {
      firstDepDate.setHours(Math.floor(startMin / 60), startMin % 60, 0, 0);
    } else if (isOpen) {
      firstDepDate.setMinutes(firstDepDate.getMinutes() + Math.min(headway, 6));
    }
    const arrivalDate = new Date(firstDepDate.getTime() + metroMatch.durationMin * 60000);
    const matchingConnected = connectedJourneys.find((j) => j.id.startsWith('metro-'));

    items.push({
      id: `sched-metro-${metroMatch.line.id}`,
      mode: 'metro',
      code: metroMatch.line.code,
      name: metroMatch.line.name,
      nameBn: metroMatch.line.nameBn,
      fromStopName: metroMatch.originStation.name,
      fromStopNameBn: metroMatch.originStation.nameBn,
      toStopName: metroMatch.destStation.name,
      toStopNameBn: metroMatch.destStation.nameBn,
      status: isOpen ? 'running' : beforeOpen ? 'limited' : 'closed',
      statusLabelEn: isOpen
        ? `Every ${headway} min`
        : beforeOpen
          ? isFriday
            ? 'Starts 3:00 PM (Fri)'
            : 'Starts 7:10 AM'
          : 'Closed for today',
      statusLabelBn: isOpen
        ? `প্রতি ${formatNum(headway, 'bn')} মিনিট পরপর`
        : beforeOpen
          ? isFriday
            ? 'শুক্রবার বিকাল ৩:০০ থেকে চালু'
            : 'সকাল ৭:১০ থেকে চালু'
          : 'আজকের জন্য বন্ধ',
      headwayMin: headway,
      nextDepartures: nextDeps,
      estimatedDurationMin: metroMatch.durationMin,
      estimatedArrival: isOpen || beforeOpen ? formatClockTime(arrivalDate, lang) : '—',
      fare: metroMatch.fare,
      operatingWindowEn: isFriday ? 'Fri: 3:00 PM – 9:40 PM (ref)' : 'Sat–Thu: 7:10 AM – 9:40 PM (ref)',
      operatingWindowBn: isFriday ? 'শুক্রবার: ৩:০০ PM – ৯:৪০ PM (আনু.)' : 'শনি–বৃহঃ: ৭:১০ AM – ৯:৪০ PM (আনু.)',
      trafficNoteEn: 'Traffic-free rail',
      trafficNoteBn: 'যানজটমুক্ত রেল',
      connectedJourneyId: matchingConnected?.id,
    });
  }

  // 2. Matching bus routes from fares.json
  const matchingRoutes = fares.busRoutes
    .map((route) => {
      if (route.stops.length < 2) return null;
      let oIdx = 0;
      let oDist = Infinity;
      let dIdx = 0;
      let dDist = Infinity;
      for (let i = 0; i < route.stops.length; i++) {
        const od = haversineKm(origin.lat, origin.lng, route.stops[i].lat, route.stops[i].lng);
        const dd = haversineKm(destination.lat, destination.lng, route.stops[i].lat, route.stops[i].lng);
        if (od < oDist) {
          oDist = od;
          oIdx = i;
        }
        if (dd < dDist) {
          dDist = dd;
          dIdx = i;
        }
      }
      if (oIdx === dIdx || oDist > 2.0 || dDist > 2.0) return null;
      return { route, oIdx, dIdx, penalty: oDist + dDist };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.penalty - b.penalty)
    .slice(0, 4);

  for (const hit of matchingRoutes) {
    const { route, oIdx, dIdx } = hit;
    const fromStop = route.stops[oIdx];
    const toStop = route.stops[dIdx];
    const distKm = Math.max(0.5, Math.abs(toStop.kmFromStart - fromStop.kmFromStart));
    const baseFare = Math.abs(toStop.fareFromStart - fromStop.fareFromStart);
    const serviceRule = fares.vehicles.find((v) => v.id === route.serviceType);
    const fare = Math.max(serviceRule?.minFare ?? 10, Math.round(baseFare));

    const startMin = route.serviceType === 'bus_ac' ? 7 * 60 : 6 * 60;
    const endMin = route.serviceType === 'bus_ac' ? 21 * 60 + 30 : 22 * 60 + 30;
    const isOpen = minutes >= startMin && minutes <= endMin;
    const beforeOpen = minutes < startMin;
    const headway =
      route.serviceType === 'bus_ac'
        ? traffic.isPeak
          ? 12
          : 18
        : traffic.isPeak
          ? 8
          : 15;

    const estMin = Math.max(6, Math.round((distKm / 14) * 60 * traffic.multiplier));
    const nextDeps = isOpen || beforeOpen ? buildNextDepartures(departureTime, startMin, endMin, headway, lang) : [];
    const firstDep = new Date(departureTime.getTime());
    if (beforeOpen) {
      firstDep.setHours(Math.floor(startMin / 60), startMin % 60, 0, 0);
    } else if (isOpen) {
      firstDep.setMinutes(firstDep.getMinutes() + Math.min(headway, 8));
    }
    const arrival = new Date(firstDep.getTime() + estMin * 60000);
    const matchingConnected = connectedJourneys.find((j) =>
      j.id.includes(`single-${route.id}-`)
    );

    const mode: DepartureScheduleItem['mode'] =
      route.serviceType === 'bus_ac'
        ? 'bus_ac'
        : route.serviceType === 'minibus'
          ? 'minibus'
          : 'bus_non_ac';

    const realBusLabel = route.operators
      ? route.operators
          .replace(/\([^)]*\)/g, '')
          .split(/[,/·]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 2)
          .join(', ')
      : lang === 'bn'
        ? route.nameBn
        : route.name;

    items.push({
      id: `sched-bus-${route.id}`,
      mode,
      code: realBusLabel || (lang === 'bn' ? 'লোকাল বাস' : 'Local Bus'),
      name: route.name,
      nameBn: route.nameBn,
      fromStopName: fromStop.name,
      fromStopNameBn: fromStop.nameBn,
      toStopName: toStop.name,
      toStopNameBn: toStop.nameBn,
      status: isOpen ? 'running' : beforeOpen ? 'limited' : 'closed',
      statusLabelEn: isOpen
        ? `Every ~${headway} min`
        : beforeOpen
          ? `Starts ${route.serviceType === 'bus_ac' ? '7:00 AM' : '6:00 AM'}`
          : 'Limited / closed night hours',
      statusLabelBn: isOpen
        ? `প্রতি ~${formatNum(headway, 'bn')} মিনিট পরপর`
        : beforeOpen
          ? `সকাল ${route.serviceType === 'bus_ac' ? '৭:০০' : '৬:০০'} থেকে চালু`
          : 'রাতের সময় সীমিত / বন্ধ',
      headwayMin: headway,
      nextDepartures: nextDeps,
      estimatedDurationMin: estMin,
      estimatedArrival: isOpen || beforeOpen ? formatClockTime(arrival, lang) : '—',
      fare,
      operatingWindowEn:
        route.serviceType === 'bus_ac'
          ? 'Daily: 7:00 AM – 9:30 PM (ref)'
          : 'Daily: 6:00 AM – 10:30 PM (ref)',
      operatingWindowBn:
        route.serviceType === 'bus_ac'
          ? 'প্রতিদিন: ৭:০০ AM – ৯:৩০ PM (আনু.)'
          : 'প্রতিদিন: ৬:০০ AM – ১০:৩০ PM (আনু.)',
      trafficNoteEn: traffic.labelEn,
      trafficNoteBn: traffic.labelBn,
      connectedJourneyId: matchingConnected?.id,
    });
  }

  return items;
}
