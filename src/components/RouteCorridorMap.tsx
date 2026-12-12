import React, { useEffect, useMemo, useRef } from 'react';
import {
  AdvancedMarker,
  AdvancedMarkerAnchorPoint,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ChargingStation } from '../types/voltpak';
import {
  GMP_ATTRIBUTION_ID,
  GMP_MAP_ID,
  notifyIfQuotaError,
  PAKISTAN_CENTER,
  parseStationCoords,
} from '../utils/maps';
import { MaterialIcon } from './VoltPakBrand';
import { useVoltPak } from '../context/VoltPakContext';

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

export interface CorridorMarker {
  station: ChargingStation;
  badgeText?: string;
  highlighted?: boolean;
}

interface RouteCorridorMapProps {
  markers: CorridorMarker[];
  routeOrigin?: google.maps.LatLngLiteral | null;
  routeDestination?: google.maps.LatLngLiteral | null;
  routeIntermediates?: google.maps.LatLngLiteral[];
  defaultCenter?: google.maps.LatLngLiteral;
  defaultZoom?: number;
  heightClass?: string;
  onSelectStation?: (stationId: string) => void;
  onRouteComputed?: (summary: { distanceMeters: number; durationMillis: number } | null, error: string | null) => void;
}

function CorridorRouteLine({
  origin,
  destination,
  intermediates,
  isDark,
  onRouteComputed,
}: {
  origin: google.maps.LatLngLiteral;
  destination: google.maps.LatLngLiteral;
  intermediates?: google.maps.LatLngLiteral[];
  isDark: boolean;
  onRouteComputed?: (summary: { distanceMeters: number; durationMillis: number } | null, error: string | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  const intermediatesKey = useMemo(
    () => (intermediates ?? []).map((p) => `${p.lat},${p.lng}`).join('|'),
    [intermediates]
  );

  useEffect(() => {
    if (!routesLib || !map) return;
    let cancelled = false;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    const request: google.maps.routes.ComputeRoutesRequest = {
      origin,
      destination,
      intermediates: intermediates?.map((location) => ({ location })),
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      internalUsageAttributionIds: [GMP_ATTRIBUTION_ID],
    };

    routesLib.Route.computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        if (!routes || routes.length === 0) {
          onRouteComputed?.(null, 'No driving route found.');
          return;
        }
        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines({
          polylineOptions: {
            strokeColor: isDark ? '#34D399' : '#006948',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          },
        });
        newPolylines.forEach((p) => p.setMap(map));
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, { top: 48, right: 36, bottom: 48, left: 36 });
        }

        onRouteComputed?.(
          {
            distanceMeters: primaryRoute.distanceMeters ?? 0,
            durationMillis: primaryRoute.durationMillis ?? 0,
          },
          null
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        notifyIfQuotaError(err);
        onRouteComputed?.(
          null,
          err instanceof Error && err.message ? err.message : 'Unable to compute route.'
        );
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [routesLib, map, origin, destination, intermediatesKey, intermediates, isDark, onRouteComputed]);

  return null;
}

export function RouteCorridorMap({
  markers,
  routeOrigin,
  routeDestination,
  routeIntermediates,
  defaultCenter = PAKISTAN_CENTER,
  defaultZoom = 7,
  heightClass = 'h-[320px]',
  onSelectStation,
  onRouteComputed,
}: RouteCorridorMapProps) {
  const { theme } = useVoltPak();
  const isDark = theme === 'dark';

  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div
        className={`w-full ${heightClass} rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-center p-4 text-center`}
      >
        <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
          Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to view interactive Google Maps
          corridor telemetry.
        </span>
      </div>
    );
  }

  return (
    <div className={`w-full ${heightClass} rounded overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950`}>
      <GoogleMap
        mapId={GMP_MAP_ID}
        colorScheme={isDark ? 'DARK' : 'LIGHT'}
        internalUsageAttributionIds={[GMP_ATTRIBUTION_ID]}
        defaultCenter={defaultCenter}
        defaultZoom={defaultZoom}
        gestureHandling="cooperative"
        mapTypeControl={false}
        fullscreenControl={false}
        streetViewControl={false}
        className="w-full h-full"
        style={{ width: '100%', height: '100%' }}
      >
        {routeOrigin && routeDestination && (
          <CorridorRouteLine
            origin={routeOrigin}
            destination={routeDestination}
            intermediates={routeIntermediates}
            isDark={isDark}
            onRouteComputed={onRouteComputed}
          />
        )}

        {markers.map(({ station, badgeText, highlighted }, idx) => {
          const pos = parseStationCoords(station.coords, station.city);
          return (
            <AdvancedMarker
              key={station.id}
              position={pos}
              zIndex={highlighted ? 900 : idx + 1}
              anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
              title={station.name}
              onClick={() => onSelectStation?.(station.id)}
            >
              <button
                type="button"
                onClick={() => onSelectStation?.(station.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full shadow-md transition-transform cursor-pointer ${
                  highlighted
                    ? 'bg-light-primary text-light-on-primary ring-4 ring-emerald-border dark:ring-emerald-500/40 scale-105'
                    : 'bg-slate-900 dark:bg-slate-800 text-light-on-primary border border-transparent dark:border-slate-600 hover:bg-light-primary dark:hover:bg-emerald-600'
                }`}
              >
                <MaterialIcon name="ev_station" className="text-[13px] shrink-0" />
                <span className="font-mono text-[11px] font-semibold whitespace-nowrap">
                  {badgeText ?? `${station.maxKw} kW`}
                </span>
              </button>
            </AdvancedMarker>
          );
        })}
      </GoogleMap>
    </div>
  );
}
