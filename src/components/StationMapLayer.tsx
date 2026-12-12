import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  AdvancedMarkerAnchorPoint,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ChargingStation } from '../types/voltpak';
import {
  formatRouteDistance,
  formatRouteDuration,
  getDefaultOriginForStation,
  GMP_ATTRIBUTION_ID,
  GMP_MAP_ID,
  HUB_ORIGINS,
  notifyIfQuotaError,
  PAKISTAN_CENTER,
  parseStationCoords,
} from '../utils/maps';
import { MaterialIcon } from './VoltPakBrand';
import { useVoltPak } from '../context/VoltPakContext';

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

interface StationWithGeo {
  station: ChargingStation;
  position: google.maps.LatLngLiteral;
  zIndex: number;
}

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
  originLabel: string;
}

interface StationMapLayerProps {
  stations: ChargingStation[];
  activeStation: ChargingStation | null;
  directionsTarget: ChargingStation | null;
  onRequestDirections: (station: ChargingStation) => void;
  onClearDirections: () => void;
  onSelectStation: (stationId: string) => void;
  onOpenDetails: (stationId: string) => void;
  onOpenReserve: (stationId: string) => void;
}

const Z_INDEX_HOVER = 999;
const Z_INDEX_SELECTED = 1000;

interface CameraControllerProps {
  stationsWithGeo: StationWithGeo[];
  activeStation: ChargingStation | null;
  hasActiveRoute: boolean;
  fitTrigger: number;
  userLocation: google.maps.LatLngLiteral | null;
  locateTrigger: number;
}

function MapCameraController({
  stationsWithGeo,
  activeStation,
  hasActiveRoute,
  fitTrigger,
  userLocation,
  locateTrigger,
}: CameraControllerProps) {
  const map = useMap();
  const prevFilterKeyRef = useRef<string>('');
  const prevSelectedIdRef = useRef<string | null>(null);
  const prevFitTriggerRef = useRef<number>(fitTrigger);
  const prevLocateTriggerRef = useRef<number>(locateTrigger);

  const filterKey = useMemo(
    () => stationsWithGeo.map((item) => item.station.id).join('|'),
    [stationsWithGeo]
  );

  const fitStationsBounds = useCallback(() => {
    if (!map || stationsWithGeo.length === 0) return;
    if (stationsWithGeo.length === 1) {
      map.panTo(stationsWithGeo[0].position);
      map.setZoom(13);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    stationsWithGeo.forEach((item) => bounds.extend(item.position));
    map.fitBounds(bounds, { top: 76, right: 56, bottom: 160, left: 40 });
  }, [map, stationsWithGeo]);

  // Fit bounds when station filter results change or user triggers Recenter / Fit All
  useEffect(() => {
    if (!map) return;
    const filterChanged = prevFilterKeyRef.current !== filterKey;
    const triggerChanged = prevFitTriggerRef.current !== fitTrigger;

    if ((filterChanged || triggerChanged) && !hasActiveRoute) {
      prevFilterKeyRef.current = filterKey;
      prevFitTriggerRef.current = fitTrigger;
      fitStationsBounds();
    }
  }, [map, filterKey, fitTrigger, hasActiveRoute, fitStationsBounds]);

  // Smoothly pan to newly selected station when not viewing a full route
  useEffect(() => {
    if (!map || !activeStation || hasActiveRoute) return;
    if (prevSelectedIdRef.current === activeStation.id) return;
    const isInitialMount = prevSelectedIdRef.current === null;
    prevSelectedIdRef.current = activeStation.id;
    if (isInitialMount) return;

    const pos = parseStationCoords(activeStation.coords, activeStation.city);
    map.panTo(pos);
    const currentZoom = map.getZoom() ?? 6;
    if (currentZoom < 10) {
      map.setZoom(11);
    }
  }, [map, activeStation, hasActiveRoute]);

  // Center and zoom map onto user's GPS location when requested
  useEffect(() => {
    if (!map || !userLocation || locateTrigger === prevLocateTriggerRef.current) return;
    prevLocateTriggerRef.current = locateTrigger;
    if (!hasActiveRoute) {
      map.panTo(userLocation);
      const currentZoom = map.getZoom() ?? 6;
      if (currentZoom < 12) {
        map.setZoom(13);
      }
    }
  }, [map, userLocation, locateTrigger, hasActiveRoute]);

  return null;
}

interface RouteOverlayProps {
  origin: google.maps.LatLngLiteral;
  originLabel: string;
  destinationStation: ChargingStation;
  isDark: boolean;
  onRouteComputed: (summary: RouteSummary | null, error: string | null, loading: boolean) => void;
}

function RouteOverlay({
  origin,
  originLabel,
  destinationStation,
  isDark,
  onRouteComputed,
}: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  const destination = useMemo(
    () => parseStationCoords(destinationStation.coords, destinationStation.city),
    [destinationStation.coords, destinationStation.city]
  );

  useEffect(() => {
    if (!routesLib || !map) return;

    let cancelled = false;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    onRouteComputed(null, null, true);

    const request: google.maps.routes.ComputeRoutesRequest = {
      origin,
      destination,
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      internalUsageAttributionIds: [GMP_ATTRIBUTION_ID],
    };

    routesLib.Route.computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        if (!routes || routes.length === 0) {
          onRouteComputed(null, 'No driving route found between these coordinates.', false);
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines({
          polylineOptions: {
            strokeColor: isDark ? '#34D399' : '#006948',
            strokeWeight: 6,
            strokeOpacity: 0.92,
          },
        });
        newPolylines.forEach((polyline) => polyline.setMap(map));
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, { top: 88, right: 56, bottom: 168, left: 48 });
        }

        onRouteComputed(
          {
            distanceMeters: primaryRoute.distanceMeters ?? 0,
            durationMillis: primaryRoute.durationMillis ?? 0,
            originLabel,
          },
          null,
          false
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        notifyIfQuotaError(err);
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to calculate driving route right now.';
        onRouteComputed(null, msg, false);
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [routesLib, map, origin, originLabel, destination, isDark, onRouteComputed]);

  return null;
}

function ZoomControls({
  onFitAll,
  onLocateMe,
  locating,
  mapTypeId,
  onToggleMapType,
}: {
  onFitAll: () => void;
  onLocateMe: () => void;
  locating: boolean;
  mapTypeId: 'roadmap' | 'hybrid';
  onToggleMapType: () => void;
}) {
  const map = useMap();

  const handleZoomIn = () => {
    if (!map) return;
    const current = map.getZoom() ?? 6;
    map.setZoom(Math.min(19, current + 1));
  };

  const handleZoomOut = () => {
    if (!map) return;
    const current = map.getZoom() ?? 6;
    map.setZoom(Math.max(4, current - 1));
  };

  return (
    <div className="absolute top-4 right-4 z-20 flex flex-col gap-1.5">
      <button
        type="button"
        aria-label="Zoom in map"
        title="Zoom in"
        onClick={handleZoomIn}
        className="inline-flex items-center justify-center w-9 h-9 rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-sm transition-colors duration-state-change cursor-pointer"
      >
        <MaterialIcon name="add" className="text-[20px]" />
      </button>
      <button
        type="button"
        aria-label="Zoom out map"
        title="Zoom out"
        onClick={handleZoomOut}
        className="inline-flex items-center justify-center w-9 h-9 rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-sm transition-colors duration-state-change cursor-pointer"
      >
        <MaterialIcon name="remove" className="text-[20px]" />
      </button>
      <button
        type="button"
        aria-label="Use my GPS location"
        title="Center on my GPS location"
        onClick={onLocateMe}
        disabled={locating}
        className="inline-flex items-center justify-center w-9 h-9 rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-sm transition-colors duration-state-change disabled:opacity-60 cursor-pointer"
      >
        <MaterialIcon
          name="my_location"
          className={`text-[20px] ${locating ? 'animate-pulse text-light-primary dark:text-dark-primary' : ''}`}
        />
      </button>
      <button
        type="button"
        aria-label="Fit all filtered stations on map"
        title="Fit all stations"
        onClick={onFitAll}
        className="inline-flex items-center justify-center w-9 h-9 rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-sm transition-colors duration-state-change cursor-pointer"
      >
        <MaterialIcon name="fit_screen" className="text-[20px]" />
      </button>
      <button
        type="button"
        aria-label={mapTypeId === 'hybrid' ? 'Switch to street map' : 'Switch to satellite view'}
        title={mapTypeId === 'hybrid' ? 'Street view' : 'Satellite view'}
        onClick={onToggleMapType}
        className={`inline-flex items-center justify-center w-9 h-9 rounded border shadow-sm transition-colors duration-state-change cursor-pointer ${
          mapTypeId === 'hybrid'
            ? 'border-emerald-brand bg-light-primary text-light-on-primary'
            : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <MaterialIcon name="satellite_alt" className="text-[19px]" />
      </button>
    </div>
  );
}

export function StationMapLayer({
  stations,
  activeStation,
  directionsTarget,
  onRequestDirections,
  onClearDirections,
  onSelectStation,
  onOpenDetails,
  onOpenReserve,
}: StationMapLayerProps) {
  const { theme } = useVoltPak();
  const isDark = theme === 'dark';
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [locateTrigger, setLocateTrigger] = useState(0);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [userLocation, setUserLocation] = useState<google.maps.LatLngLiteral | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [selectedOriginHubId, setSelectedOriginHubId] = useState<string>('auto');

  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  const stationsWithGeo = useMemo<StationWithGeo[]>(() => {
    const mapped = stations.map((station) => ({
      station,
      position: parseStationCoords(station.coords, station.city),
    }));
    // Sort north-to-south so southern markers layer visually in front
    mapped.sort((a, b) => b.position.lat - a.position.lat);
    return mapped.map((item, idx) => ({
      ...item,
      zIndex: idx + 1,
    }));
  }, [stations]);

  const activeRouteOrigin = useMemo<{
    location: google.maps.LatLngLiteral;
    label: string;
  } | null>(() => {
    if (!directionsTarget) return null;
    if (selectedOriginHubId === 'gps' && userLocation) {
      return { location: userLocation, label: 'Your GPS Location' };
    }
    if (selectedOriginHubId === 'auto') {
      if (userLocation) {
        return { location: userLocation, label: 'Your GPS Location' };
      }
      const fallbackHub = getDefaultOriginForStation(directionsTarget);
      return { location: fallbackHub.location, label: fallbackHub.label };
    }
    const chosen = HUB_ORIGINS.find((h) => h.id === selectedOriginHubId);
    if (chosen) return { location: chosen.location, label: chosen.label };
    const fallbackHub = getDefaultOriginForStation(directionsTarget);
    return { location: fallbackHub.location, label: fallbackHub.label };
  }, [directionsTarget, selectedOriginHubId, userLocation]);

  const handleRouteComputed = useCallback(
    (summary: RouteSummary | null, err: string | null, loading: boolean) => {
      setRouteSummary(summary);
      setRouteError(err);
      setRouteLoading(loading);
    },
    []
  );

  const handleLocateMe = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable on this device.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setSelectedOriginHubId('gps');
        setLocateTrigger((c) => c + 1);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError(
            'Location access blocked or denied by your browser. Allow location in browser site settings (or select a Pakistan city hub below).'
          );
        } else if (err.code === err.TIMEOUT) {
          setGeoError('GPS lookup timed out. Using Pakistan city hub origin for routing.');
        } else {
          setGeoError('Location unavailable right now. Using Pakistan city hub origin for routing.');
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  };

  const getFreeBays = (st: ChargingStation) => {
    const free = st.ports.filter((p) => p.status === 'available').length;
    return { free, total: st.ports.length };
  };

  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <section
        aria-label="Interactive Charging Map"
        className="relative h-[540px] lg:h-[calc(100vh-41px)] lg:sticky lg:top-[41px] xl:h-[calc(100vh-65px)] xl:sticky xl:top-[65px] bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-6"
      >
        <div className="max-w-md rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl text-center flex flex-col items-center gap-gutter-md shadow-sm">
          <MaterialIcon name="map" className="text-[36px] text-light-primary dark:text-dark-primary" />
          <h2 className="font-title text-title-md text-slate-900 dark:text-slate-100">Google Maps Key Required</h2>
          <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
            Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to load interactive maps
            and driving directions across Pakistan.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Interactive Charging Map"
      className="relative h-[540px] lg:h-[calc(100vh-41px)] lg:sticky lg:top-[41px] xl:h-[calc(100vh-65px)] xl:sticky xl:top-[65px] bg-slate-100 dark:bg-slate-950 overflow-hidden"
    >
      <GoogleMap
        mapId={GMP_MAP_ID}
        colorScheme={isDark ? 'DARK' : 'LIGHT'}
        internalUsageAttributionIds={[GMP_ATTRIBUTION_ID]}
        defaultCenter={PAKISTAN_CENTER}
        defaultZoom={6}
        mapTypeId={mapTypeId}
        gestureHandling="greedy"
        zoomControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        streetViewControl={true}
        className="w-full h-full"
        style={{ width: '100%', height: '100%' }}
      >
        <MapCameraController
          stationsWithGeo={stationsWithGeo}
          activeStation={activeStation}
          hasActiveRoute={Boolean(directionsTarget)}
          fitTrigger={fitTrigger}
          userLocation={userLocation}
          locateTrigger={locateTrigger}
        />

        {directionsTarget && activeRouteOrigin && (
          <RouteOverlay
            origin={activeRouteOrigin.location}
            originLabel={activeRouteOrigin.label}
            destinationStation={directionsTarget}
            isDark={isDark}
            onRouteComputed={handleRouteComputed}
          />
        )}

        {/* User GPS Location Pin */}
        {userLocation && (
          <AdvancedMarker
            position={userLocation}
            title="Your current location"
            zIndex={1050}
            anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
          >
            <div className="relative flex items-center justify-center">
              <span className="w-5 h-5 rounded-full bg-blue-600/25 animate-ping absolute" />
              <span className="w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white shadow-md relative" />
            </div>
          </AdvancedMarker>
        )}

        {/* Charging Station Advanced Markers */}
        {stationsWithGeo.map(({ station: st, position, zIndex }) => {
          const isSelected = activeStation?.id === st.id;
          const isHovered = hoveredId === st.id;
          const isFast = st.maxKw >= 60;
          const { free, total } = getFreeBays(st);

          let markerZIndex = zIndex;
          if (isHovered) markerZIndex = Z_INDEX_HOVER;
          if (isSelected) markerZIndex = Z_INDEX_SELECTED;

          const markerClasses = isSelected
            ? 'bg-light-primary text-light-on-primary ring-4 ring-emerald-border dark:ring-emerald-500/40 scale-110'
            : isFast
            ? 'bg-light-primary text-light-on-primary hover:bg-slate-900 dark:hover:bg-emerald-500'
            : 'bg-slate-900 dark:bg-slate-800 text-light-on-primary border border-transparent dark:border-slate-600 hover:bg-light-primary dark:hover:bg-emerald-600';

          return (
            <AdvancedMarker
              key={st.id}
              position={position}
              zIndex={markerZIndex}
              anchorPoint={AdvancedMarkerAnchorPoint.CENTER}
              title={`${st.name} (${st.maxKw} kW)`}
              onClick={() => onSelectStation(st.id)}
            >
              <div
                className="relative flex flex-col items-center"
                onMouseEnter={() => setHoveredId(st.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                {isHovered && !isSelected && (
                  <div className="pointer-events-none absolute bottom-full mb-2 px-2.5 py-1.5 rounded bg-slate-900 text-light-on-primary shadow-md whitespace-nowrap flex flex-col gap-0.5 z-40">
                    <span className="font-label text-label-sm">{st.name}</span>
                    <span className="font-mono text-[11px] text-dark-primary tabular-nums">
                      {free}/{total} bays free · PKR {st.ratePkr}/kWh
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectStation(st.id);
                  }}
                  aria-label={`${st.name}, ${st.maxKw} kW, ${free} of ${total} bays free`}
                  aria-pressed={isSelected}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full shadow-md transition-transform duration-state-change cursor-pointer ${markerClasses}`}
                >
                  <MaterialIcon
                    name={st.backup ? 'bolt' : 'ev_station'}
                    className="text-[14px] shrink-0"
                  />
                  <span className="font-mono text-mono-md tabular-nums whitespace-nowrap">
                    {st.maxKw} kW
                  </span>
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-full bg-black/20 tabular-nums whitespace-nowrap">
                    {free}/{total}
                  </span>
                </button>
              </div>
            </AdvancedMarker>
          );
        })}

        {/* Custom VoltPak Zoom, GPS, Fit & Satellite Controls */}
        <ZoomControls
          onFitAll={() => setFitTrigger((t) => t + 1)}
          onLocateMe={handleLocateMe}
          locating={locating}
          mapTypeId={mapTypeId}
          onToggleMapType={() => setMapTypeId((t) => (t === 'roadmap' ? 'hybrid' : 'roadmap'))}
        />
      </GoogleMap>

      {/* Top-Left Map Legend */}
      <div className="absolute top-4 left-4 z-20 flex flex-wrap items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-light-surface/95 dark:bg-slate-900/95 backdrop-blur-xs border border-slate-200 dark:border-slate-700 shadow-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-light-primary inline-block" aria-hidden="true" />
          <span className="font-label text-label-md text-slate-900 dark:text-slate-100">60kW+ DC Fast</span>
        </span>
        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
          |
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-slate-900 dark:bg-slate-400 inline-block" aria-hidden="true" />
          <span className="font-label text-label-md text-slate-900 dark:text-slate-100">AC / Standard</span>
        </span>
      </div>

      {/* Geolocation Notice if Denied */}
      {geoError && (
        <div className="absolute top-16 left-4 right-16 sm:right-auto sm:max-w-sm z-20 rounded border border-amber-warning/40 dark:border-amber-700/70 bg-amber-soft dark:bg-amber-950/90 px-3 py-2 shadow-sm flex items-center justify-between gap-2">
          <span className="font-body text-body-sm text-slate-900 dark:text-amber-200">{geoError}</span>
          <button
            type="button"
            aria-label="Dismiss location notice"
            onClick={() => setGeoError(null)}
            className="text-slate-600 dark:text-amber-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <MaterialIcon name="close" className="text-[16px]" />
          </button>
        </div>
      )}

      {/* Active Driving Route Floating Panel (Bottom-Left) */}
      {directionsTarget && (
        <div className="absolute bottom-5 left-4 right-4 sm:right-auto sm:w-88 z-20 rounded-md border border-emerald-border dark:border-emerald-800/80 bg-light-surface/95 dark:bg-slate-900/95 backdrop-blur-xs p-gutter-md shadow-lg flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col">
              <span className="font-label text-label-sm text-light-primary dark:text-dark-primary flex items-center gap-1">
                <MaterialIcon name="directions" className="text-[14px]" />
                <span>Live Driving Route</span>
              </span>
              <span className="font-title text-title-md text-slate-900 dark:text-slate-100 leading-tight">
                To {directionsTarget.name}
              </span>
            </div>
            <button
              type="button"
              aria-label="Clear active route"
              onClick={onClearDirections}
              className="inline-flex items-center justify-center w-7 h-7 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 cursor-pointer shrink-0"
            >
              <MaterialIcon name="close" className="text-[18px]" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="route-origin-select" className="font-label text-label-sm text-slate-600 dark:text-slate-400 shrink-0">
              From:
            </label>
            <select
              id="route-origin-select"
              value={selectedOriginHubId}
              onChange={(e) => setSelectedOriginHubId(e.target.value)}
              className="flex-1 min-w-0 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-body-sm text-slate-900 dark:text-slate-100"
            >
              <option value="auto">
                {userLocation
                  ? 'Your GPS Location'
                  : `Nearest Hub (${getDefaultOriginForStation(directionsTarget).label})`}
              </option>
              {userLocation && <option value="gps">Your GPS Location</option>}
              {HUB_ORIGINS.map((hub) => (
                <option key={hub.id} value={hub.id}>
                  {hub.label}
                </option>
              ))}
            </select>
            {!userLocation && (
              <button
                type="button"
                onClick={handleLocateMe}
                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-label text-label-sm text-light-primary dark:text-dark-primary whitespace-nowrap cursor-pointer"
              >
                Use GPS
              </button>
            )}
          </div>

          {routeLoading ? (
            <div className="py-1 flex items-center gap-2 text-slate-600 dark:text-slate-400 font-body text-body-sm">
              <MaterialIcon name="route" className="text-[16px] animate-pulse text-light-primary dark:text-dark-primary" />
              <span>Calculating driving route via Routes API...</span>
            </div>
          ) : routeError ? (
            <div className="rounded bg-light-error-container dark:bg-red-950/70 px-2.5 py-1.5 font-body text-body-sm text-light-on-error-container dark:text-red-200">
              {routeError}
            </div>
          ) : routeSummary ? (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                  {formatRouteDistance(routeSummary.distanceMeters)}
                </span>
                <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatRouteDuration(routeSummary.durationMillis)}
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate">
                {directionsTarget.coords}
              </span>
            </div>
          ) : null}
        </div>
      )}

      {/* Bottom-Right Floating Selected Station Card Popover */}
      {activeStation && (
        <div
          className={`absolute right-4 left-4 sm:left-auto sm:w-96 z-20 ${
            directionsTarget ? 'bottom-5 hidden md:block' : 'bottom-5'
          }`}
        >
          <article className="rounded-md border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 p-gutter-lg shadow-lg flex flex-col gap-gutter-sm">
            <header className="flex items-start justify-between gap-2">
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                  {activeStation.city} · {activeStation.verified ? 'Verified Hub' : 'Community'}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenDetails(activeStation.id)}
                  className="text-left font-title text-title-md text-slate-900 dark:text-slate-100 hover:text-light-primary dark:hover:text-dark-primary transition-colors cursor-pointer"
                >
                  {activeStation.name}
                </button>
              </div>
              <span className="font-mono text-mono-md px-2 py-0.5 rounded-full bg-slate-900 dark:bg-slate-800 border border-transparent dark:border-slate-700 text-light-on-primary tabular-nums shrink-0">
                {activeStation.maxKw} kW
              </span>
            </header>
            <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
              {activeStation.backupLabel} · PKR {activeStation.ratePkr}/kWh
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="font-label text-label-md text-slate-900 dark:text-slate-200 tabular-nums">
                {activeStation.connectors.map((c) => `${c.type} (${c.free}/${c.total})`).join(' · ')}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onRequestDirections(activeStation)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-label-md font-label transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MaterialIcon name="directions" className="text-[15px]" />
                  <span>Route</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDetails(activeStation.id)}
                  className="px-gutter-md py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-label-md font-label transition-colors cursor-pointer whitespace-nowrap"
                >
                  Details
                </button>
                <button
                  type="button"
                  onClick={() => onOpenReserve(activeStation.id)}
                  className="px-gutter-md py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container text-label-md font-label transition-colors cursor-pointer whitespace-nowrap"
                >
                  Reserve Bay
                </button>
              </div>
            </div>
          </article>
        </div>
      )}
    </section>
  );
}
