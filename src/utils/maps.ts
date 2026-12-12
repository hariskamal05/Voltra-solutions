import { ChargingStation } from '../types/voltpak';

export const GMP_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
export const GMP_MAP_ID = 'DEMO_MAP_ID';

export const PAKISTAN_CENTER: google.maps.LatLngLiteral = {
  lat: 30.85,
  lng: 71.2,
};

export const CITY_FALLBACK_COORDS: Record<ChargingStation['city'], google.maps.LatLngLiteral> = {
  Islamabad: { lat: 33.7077, lng: 73.0498 },
  Lahore: { lat: 31.4715, lng: 74.3547 },
  Karachi: { lat: 24.835, lng: 67.045 },
  'Motorway M-2': { lat: 32.4812, lng: 72.9125 },
};

export interface OriginHub {
  id: string;
  label: string;
  location: google.maps.LatLngLiteral;
}

export const HUB_ORIGINS: OriginHub[] = [
  { id: 'islamabad', label: 'Islamabad Zero Point', location: { lat: 33.6938, lng: 73.0652 } },
  { id: 'rawalpindi', label: 'Rawalpindi Saddar', location: { lat: 33.5973, lng: 73.0479 } },
  { id: 'lahore', label: 'Lahore Liberty Chowk', location: { lat: 31.5103, lng: 74.3441 } },
  { id: 'karachi', label: 'Karachi Clifton Teen Talwar', location: { lat: 24.8323, lng: 67.0338 } },
];

export function getDefaultOriginForStation(station: ChargingStation): OriginHub {
  if (station.city === 'Karachi') return HUB_ORIGINS[3];
  if (station.city === 'Lahore') return HUB_ORIGINS[2];
  return HUB_ORIGINS[0];
}

export function parseStationCoords(
  coords: string,
  city: ChargingStation['city'] = 'Motorway M-2'
): google.maps.LatLngLiteral {
  const dmsMatch = coords.match(
    /(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?\s*,\s*(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?/i
  );
  if (dmsMatch) {
    let lat = parseFloat(dmsMatch[1]);
    let lng = parseFloat(dmsMatch[3]);
    if (dmsMatch[2]?.toUpperCase() === 'S') lat = -Math.abs(lat);
    if (dmsMatch[4]?.toUpperCase() === 'W') lng = -Math.abs(lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
  }
  return CITY_FALLBACK_COORDS[city] ?? PAKISTAN_CENTER;
}

export function formatRouteDuration(durationMillis?: number | null): string {
  if (!durationMillis || durationMillis <= 0) return '—';
  const totalMins = Math.max(1, Math.round(durationMillis / 60000));
  if (totalMins < 60) return `${totalMins} min`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

export function formatRouteDistance(distanceMeters?: number | null): string {
  if (!distanceMeters || distanceMeters <= 0) return '—';
  const km = distanceMeters / 1000;
  return km >= 10 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}

/**
 * Tier 2 Demo Key quota checker for async Google Maps Platform SDK / REST calls.
 * Dispatches 'gmp-quota-exceeded' only on genuine quota/rate exhaustion errors,
 * avoiding false positives for normal empty search or routing results.
 */
export function notifyIfQuotaError(err: unknown): boolean {
  if (!err) return false;
  const text =
    typeof err === 'string'
      ? err
      : err instanceof Error
      ? `${err.name} ${err.message}`
      : JSON.stringify(err);

  const upper = text.toUpperCase();
  if (
    upper.includes('ZERO_RESULTS') ||
    upper.includes('NO_RESULTS') ||
    upper.includes('NOT_FOUND')
  ) {
    return false;
  }

  const isQuota =
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVERQUOTAMAPERROR') ||
    upper.includes('QUOTAEXCEEDEDERROR') ||
    /\b429\b/.test(upper);

  if (isQuota && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
  return isQuota;
}
