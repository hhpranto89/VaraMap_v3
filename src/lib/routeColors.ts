export const METRO_COLOR = '#7C3AED'; // Vivid Royal Purple — unmistakably distinct from green buses
export const METRO_EXIT_COLOR = '#9333EA';

const MAIN_MODE_BASE_COLORS: Record<string, string> = {
  metro: METRO_COLOR,
  bus_non_ac: '#0D6B53', // Deep Emerald Green
  bus_ac: '#0284C7', // Bright Azure Blue
  minibus: '#0891B2', // Crisp Cyan
  laguna: '#CA8A04', // Warm Gold
  water_taxi: '#1E40AF', // Deep Ocean Indigo
};

const FEEDER_COLORS: Record<string, string> = {
  walk: '#475569',
  rickshaw: '#D97706',
  e_rickshaw: '#0891B2',
  cng: '#16A34A',
  bike: '#EA580C',
  taxi_car: '#2563EB',
};

// High-contrast fallback cycle used whenever a 2nd/3rd main transit leg would otherwise share a color
const DISTINCT_TRANSFER_PALETTE = [
  '#DB2777', // Vivid Magenta-Pink
  '#C2410C', // Bold Rust-Orange
  '#0284C7', // Bright Azure Blue
  '#0D6B53', // Deep Emerald Green
  '#CA8A04', // Warm Gold
  '#4F46E5', // Indigo
];

export function isMainTransitMode(mode: string): boolean {
  return (
    mode === 'metro' ||
    mode === 'bus_non_ac' ||
    mode === 'bus_ac' ||
    mode === 'minibus' ||
    mode === 'laguna' ||
    mode === 'water_taxi'
  );
}

export function getMainModeBaseColor(mode: string): string {
  return MAIN_MODE_BASE_COLORS[mode] ?? '#0D6B53';
}

export function getFeederColor(mode: string): string {
  return FEEDER_COLORS[mode] ?? '#64748B';
}

/**
 * Guarantees that EVERY main transit leg in a single journey (Metro + Bus,
 * 2+ Buses of any type, Bus + Laguna, etc.) receives a clearly distinct,
 * high-contrast color across the map lines, stop dots, legend, and flowchart.
 */
export function computeJourneyLegColors(
  legs: ReadonlyArray<{ mode: string; color?: string }>
): string[] {
  const usedMainColors = new Set<string>();
  return legs.map((leg) => {
    if (!isMainTransitMode(leg.mode)) {
      return getFeederColor(leg.mode);
    }

    const base = getMainModeBaseColor(leg.mode);
    if (!usedMainColors.has(base)) {
      usedMainColors.add(base);
      return base;
    }

    const nextFree = DISTINCT_TRANSFER_PALETTE.find((c) => !usedMainColors.has(c));
    const chosen =
      nextFree ??
      DISTINCT_TRANSFER_PALETTE[usedMainColors.size % DISTINCT_TRANSFER_PALETTE.length];
    usedMainColors.add(chosen);
    return chosen;
  });
}
