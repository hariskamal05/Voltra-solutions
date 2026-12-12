import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { EvTypeModelSelector } from '../components/EvTypeModelSelector';
import { RouteCorridorMap } from '../components/RouteCorridorMap';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import {
  getDiscountedRatePkr,
  getEvConnectorType,
  getHoldFeePkr,
  getMembershipDiscountPct,
  getMembershipPlan,
  getStationPayoutLabel,
  useVoltPak,
} from '../context/VoltPakContext';
import { findPakistanEvModel } from '../data/pakistanEvCatalog';
import {
  formatRouteDistance,
  formatRouteDuration,
  getDefaultOriginForStation,
  HUB_ORIGINS,
  parseStationCoords,
} from '../utils/maps';

export function StationDetailsScreen() {
  const {
    allStations,
    stations,
    selectedStationId,
    navigate,
    reserveBay,
    activeHold,
    driver,
    isAdmin,
    signInWithGoogle,
  } = useVoltPak();

  const station = useMemo(() => {
    const ownedOrAdmin = allStations.find(
      (s) => s.id === selectedStationId && (s.hostUid === driver.uid || isAdmin)
    );
    return (
      ownedOrAdmin ??
      stations.find((s) => s.id === selectedStationId) ??
      stations[0] ??
      allStations[0]
    );
  }, [allStations, stations, selectedStationId, driver.uid, isAdmin]);

  const stationListingStatus =
    station.listingStatus ??
    (station.pendingReview ? 'pending' : station.verified ? 'approved' : 'pending');
  const isStationLive = stationListingStatus === 'approved';

  const defaultEvModel = useMemo(
    () => findPakistanEvModel(driver.primaryVehicle).storedValue,
    [driver.primaryVehicle]
  );

  const [selectedEvModel, setSelectedEvModel] = useState<string>(defaultEvModel);
  useEffect(() => {
    setSelectedEvModel(defaultEvModel);
  }, [defaultEvModel]);

  const evObj = useMemo(() => findPakistanEvModel(selectedEvModel), [selectedEvModel]);

  const firstCompatiblePort = useMemo(
    () =>
      station.ports.find((p) => p.status === 'available' && p.connector === evObj.connector) ??
      station.ports.find((p) => p.status === 'available') ??
      null,
    [station.ports, evObj.connector]
  );

  const [selectedPortId, setSelectedPortId] = useState<string>(firstCompatiblePort?.id ?? '');
  const [selectedHold, setSelectedHold] = useState<10 | 20 | 30 | 60>(10);
  const [confirmedCode, setConfirmedCode] = useState<string | null>(
    activeHold?.stationId === station.id ? activeHold.code : null
  );
  const [reserveError, setReserveError] = useState<string | null>(null);
  const [isReserving, setIsReserving] = useState(false);
  const [showDirections, setShowDirections] = useState(false);
  const [userGps, setUserGps] = useState<google.maps.LatLngLiteral | null>(null);
  const [originId, setOriginId] = useState<string>('auto');
  const [routeSummary, setRouteSummary] = useState<{
    distanceMeters: number;
    durationMillis: number;
  } | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const handleRouteComputed = useCallback(
    (summary: { distanceMeters: number; durationMillis: number } | null, error: string | null) => {
      setRouteSummary(summary);
      setRouteError(error);
    },
    []
  );

  const stationGeo = useMemo(
    () => parseStationCoords(station.coords, station.city),
    [station.coords, station.city]
  );

  const activeOrigin = useMemo(() => {
    if (originId === 'gps' && userGps) return userGps;
    if (originId === 'auto') {
      return userGps ?? getDefaultOriginForStation(station).location;
    }
    return HUB_ORIGINS.find((h) => h.id === originId)?.location ?? getDefaultOriginForStation(station).location;
  }, [originId, userGps, station]);

  const handleUseMyGps = () => {
    setRouteError(null);
    if (!navigator.geolocation) {
      setRouteError('Browser geolocation is unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserGps({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setOriginId('gps');
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setRouteError(
            'Location access blocked or denied in browser/preview settings. Showing route from nearest city hub.'
          );
        } else if (err.code === err.TIMEOUT) {
          setRouteError('GPS lookup timed out. Showing route from nearest city hub.');
        } else {
          setRouteError('Location unavailable right now. Showing route from nearest city hub.');
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  };

  // Sync selected port when station changes or selected port becomes unavailable
  useEffect(() => {
    const current = station.ports.find((p) => p.id === selectedPortId);
    if (!current || current.status !== 'available') {
      const nextAvail =
        station.ports.find((p) => p.status === 'available' && p.connector === evObj.connector) ??
        station.ports.find((p) => p.status === 'available');
      setSelectedPortId(nextAvail?.id ?? '');
    }
    setReserveError(null);
    setConfirmedCode(activeHold?.stationId === station.id ? activeHold.code : null);
  }, [station.id, station.ports, activeHold, evObj.connector, selectedPortId]);

  const activePort =
    station.ports.find((p) => p.id === selectedPortId && p.status === 'available') ??
    firstCompatiblePort;

  const matchingAvailablePort = useMemo(
    () => station.ports.find((p) => p.status === 'available' && p.connector === evObj.connector) ?? null,
    [station.ports, evObj.connector]
  );

  const totalFree = station.ports.filter((p) => p.status === 'available').length;
  const totalPorts = station.ports.length;

  const membershipTier = driver.membershipTier ?? 'free';
  const membershipPlan = getMembershipPlan(membershipTier);
  const memberDiscountPct = getMembershipDiscountPct(membershipTier);
  const effectiveRatePkr = getDiscountedRatePkr(station.ratePkr, membershipTier);

  const chargeKwh =
    evObj.kwh < 10 ? Number((evObj.kwh * 0.6).toFixed(1)) : Math.round(evObj.kwh * 0.6);
  const effectiveKw = Math.min(activePort?.kw ?? station.maxKw, evObj.maxChargeKw);
  const estMinutes = Math.max(8, Math.round((chargeKwh / effectiveKw) * 60));
  const estCostPkr = Math.round(chargeKwh * effectiveRatePkr);

  const holdFee = getHoldFeePkr(selectedHold, membershipTier);
  const refundablePriorFee = activeHold?.status === 'held' ? activeHold.holdFeePkr : 0;
  const effectiveWallet = driver.walletBalancePkr + refundablePriorFee;
  const hasSufficientBalance = effectiveWallet >= holdFee;
  const isConnectorMismatch = Boolean(activePort && activePort.connector !== getEvConnectorType(selectedEvModel));
  const isChargingActive = activeHold?.status === 'charging';

  const handleEvModelChange = (nextModel: string) => {
    setSelectedEvModel(nextModel);
    setReserveError(null);
    setConfirmedCode(null);
    const neededConnector = getEvConnectorType(nextModel);
    const matched = station.ports.find((p) => p.status === 'available' && p.connector === neededConnector);
    if (matched) {
      setSelectedPortId(matched.id);
    }
  };

  const handleConfirmHold = async () => {
    setReserveError(null);
    if (!activePort) {
      setReserveError('All bays at this station are currently occupied or reserved.');
      return;
    }
    setIsReserving(true);
    const result = await reserveBay({
      stationId: station.id,
      portId: activePort.id,
      holdMinutes: selectedHold,
      evModel: selectedEvModel,
    });
    setIsReserving(false);
    if (result.error) {
      setReserveError(result.error);
      return;
    }
    if (result.hold) {
      setConfirmedCode(result.hold.code);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-slate-950">
      {/* Contextual Header */}
      <header className="sticky top-0 z-30 bg-light-surface dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-page-margin h-16 flex items-center justify-between gap-gutter-lg">
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              onClick={() => navigate('locator')}
              className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="arrow_back" className="text-[18px]" />
              <span className="font-label text-label-md">Back to Locator</span>
            </button>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" aria-hidden="true" />

            <div className="hidden sm:block">
              <VoltPakLogo size="sm" />
            </div>
          </div>

          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => setShowDirections((v) => !v)}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-dark-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="directions" className="text-[18px]" />
              <span className="font-label text-label-lg">Get Directions</span>
            </button>
            <ThemeToggleButton />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
        {showDirections && (
          <section
            aria-label="Station Driving Directions"
            className="rounded-md border border-emerald-border dark:border-emerald-800 bg-light-surface dark:bg-slate-900 p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md">
                <MaterialIcon name="navigation" className="text-[22px] text-emerald-brand dark:text-dark-primary shrink-0" />
                <div className="flex flex-col">
                  <span className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    GPS Coordinates: <span className="font-mono text-light-primary dark:text-dark-primary">{station.coords}</span>
                  </span>
                  <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">{station.address}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Route starting point"
                  value={originId}
                  onChange={(e) => setOriginId(e.target.value)}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-body-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="auto">
                    {userGps ? 'Your GPS Location' : `From ${getDefaultOriginForStation(station).label}`}
                  </option>
                  {userGps && <option value="gps">Your GPS Location</option>}
                  {HUB_ORIGINS.map((h) => (
                    <option key={h.id} value={h.id}>
                      From {h.label}
                    </option>
                  ))}
                </select>
                {!userGps && (
                  <button
                    type="button"
                    onClick={handleUseMyGps}
                    className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-label text-label-sm text-light-primary dark:text-dark-primary cursor-pointer"
                  >
                    Use My GPS
                  </button>
                )}
                {routeSummary && (
                  <span className="font-mono text-mono-md px-2.5 py-1 rounded bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary tabular-nums">
                    {formatRouteDistance(routeSummary.distanceMeters)} ·{' '}
                    {formatRouteDuration(routeSummary.durationMillis)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowDirections(false)}
                  className="font-label text-label-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 px-2 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>

            {routeError && (
              <p className="font-body text-body-sm text-amber-warning dark:text-amber-300">{routeError}</p>
            )}

            <RouteCorridorMap
              markers={[{ station, badgeText: `${station.maxKw} kW`, highlighted: true }]}
              routeOrigin={activeOrigin}
              routeDestination={stationGeo}
              defaultCenter={stationGeo}
              defaultZoom={12}
              heightClass="h-[280px]"
              onRouteComputed={handleRouteComputed}
            />
          </section>
        )}

        {/* Station Hero Summary */}
        <section
          aria-label="Station Overview"
          className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-lg"
        >
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-sm">
              <div className="flex flex-wrap items-center gap-2 text-label-sm font-label">
                <span className="text-slate-600 dark:text-slate-400">{station.city}</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span
                  className={`inline-flex items-center gap-1 ${
                    isStationLive
                      ? 'text-light-primary dark:text-dark-primary'
                      : stationListingStatus === 'delisted'
                      ? 'text-light-error dark:text-red-400'
                      : 'text-amber-warning dark:text-amber-300'
                  }`}
                >
                  <MaterialIcon
                    name={
                      isStationLive
                        ? 'verified'
                        : stationListingStatus === 'delisted'
                        ? 'block'
                        : 'pending_actions'
                    }
                    filled={isStationLive}
                    className="text-[15px]"
                  />
                  <span>
                    {isStationLive
                      ? station.verified
                        ? 'Verified Hub'
                        : 'Live Station'
                      : stationListingStatus === 'delisted'
                      ? 'Delisted by Admin'
                      : 'Pending Master Admin Approval'}
                  </span>
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span
                  className={`inline-flex items-center gap-1 ${
                    station.backup ? 'text-light-primary dark:text-dark-primary' : 'text-amber-warning dark:text-amber-300'
                  }`}
                >
                  <MaterialIcon
                    name={station.backup ? 'solar_power' : 'power_off'}
                    className="text-[15px]"
                  />
                  <span>{station.backupLabel}</span>
                </span>
              </div>

              <h1 className="font-headline text-display-md-mobile sm:text-display-md text-slate-900 dark:text-slate-100 text-balance">
                {station.name}
              </h1>
              <p className="font-body text-body-md text-slate-600 dark:text-slate-400">
                {station.address} · Open 24/7 · {station.coords}
              </p>
            </div>

            {/* Key Station Telemetry Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md shrink-0">
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-gutter-lg py-gutter-md flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">Max Output</span>
                <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                  {station.maxKw} kW
                </span>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-gutter-lg py-gutter-md flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">
                  {memberDiscountPct > 0 ? `Tariff (-${memberDiscountPct}%)` : 'Tariff'}
                </span>
                <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                  PKR {effectiveRatePkr}
                </span>
              </div>
              <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 px-gutter-lg py-gutter-md flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">Live Bays</span>
                <span className="font-mono text-headline-md text-light-primary dark:text-dark-primary tabular-nums">
                  {totalFree} / {totalPorts} Free
                </span>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-gutter-lg py-gutter-md flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">30d Uptime</span>
                <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                  {station.uptimePct}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Two-Column Workspace: Left Live Ports + Telemetry / Right Sticky Reservation */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-gutter-xl items-start">
          {/* Left Column */}
          <div className="flex flex-col gap-gutter-xl">
            {/* Live Port Status Section */}
            <section
              aria-label="Live Charging Ports"
              className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-lg"
            >
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex flex-col gap-0.5">
                  <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">Live Port Status</h2>
                  <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                    Select an available bay to pre-fill your 10-minute free reservation hold.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-light-primary dark:text-dark-primary font-label text-label-md">
                  <MaterialIcon name="sensors" className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                  <span>Live Bay Lock Enabled</span>
                </span>
              </div>

              {/* Port Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                {station.ports.map((p) => {
                  const isAvail = p.status === 'available';
                  const isHeld = p.status === 'held';
                  const isSelected = isAvail && p.id === activePort?.id;
                  const statusLabel = isAvail ? 'Available' : isHeld ? 'Reserved' : 'Charging';
                  const statusClasses = isAvail
                    ? 'bg-emerald-soft dark:bg-emerald-950/70 text-light-primary dark:text-dark-primary'
                    : isHeld
                    ? 'bg-slate-900 dark:bg-slate-700 text-light-on-primary'
                    : 'bg-amber-soft dark:bg-amber-950/70 text-slate-900 dark:text-amber-300';

                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={!isAvail}
                      onClick={() => {
                        if (!isAvail) return;
                        setSelectedPortId(p.id);
                        setReserveError(null);
                        setConfirmedCode(null);
                      }}
                      className={`text-left rounded-md border p-gutter-lg transition-colors duration-state-change flex flex-col gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                        isSelected
                          ? 'border-emerald-brand dark:border-emerald-500 ring-1 ring-emerald-brand dark:ring-emerald-500 bg-emerald-soft/40 dark:bg-emerald-950/40 cursor-pointer'
                          : isAvail
                          ? 'border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 hover:border-emerald-brand dark:hover:border-emerald-500 cursor-pointer'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 opacity-75 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <div className="flex items-center gap-gutter-sm">
                          <span className="font-title text-title-md text-slate-900 dark:text-slate-100">Bay {p.id}</span>
                          <span className="font-mono text-mono-md px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-200">
                            {p.connector}
                          </span>
                        </div>
                        <span className={`font-label text-label-sm px-2 py-0.5 rounded ${statusClasses}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">{p.note}</span>
                        <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                          {p.kw} kW
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Solar & Load-Shedding Protection + Amenities */}
            <section
              aria-label="Power Telemetry and Amenities"
              className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg"
            >
              {/* Power Backup Card */}
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-md">
                <div className="flex items-center gap-gutter-sm">
                  <MaterialIcon
                    name={station.backup ? 'solar_power' : 'bolt'}
                    className={`text-[20px] ${station.backup ? 'text-emerald-brand dark:text-dark-primary' : 'text-amber-warning dark:text-amber-300'}`}
                  />
                  <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">Load-Shedding Protection</h3>
                </div>
                <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">{station.backupDetail}</p>
                <div className="flex flex-col gap-1.5 pt-1">
                  <div className="flex items-center justify-between text-label-md">
                    <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                      Solar PV Generation
                    </span>
                    <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums">
                      {station.solarPct}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-light-primary dark:bg-emerald-500 rounded-full transition-all duration-300"
                      style={{ width: `${station.solarPct}%` }}
                    />
                  </div>
                  <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">
                    {station.solarPct > 0
                      ? `Remaining ${100 - station.solarPct}% supplied by WAPDA + Battery Buffer`
                      : '100% utility grid feeder (no solar buffer)'}
                  </span>
                </div>
              </div>

              {/* Station Amenities Card */}
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-md">
                <div className="flex items-center gap-gutter-sm">
                  <MaterialIcon name="local_cafe" className="text-[20px] text-slate-900 dark:text-slate-100" />
                  <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">On-Site Amenities</h3>
                </div>
                <div className="flex flex-wrap gap-gutter-sm">
                  {station.amenities.map((a) => (
                    <span
                      key={a.label}
                      className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-200"
                    >
                      <MaterialIcon name={a.icon} className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                      <span className="font-label text-label-md">{a.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Sticky Reservation Panel */}
          <aside
            aria-label="Reserve Charging Bay"
            className="lg:sticky lg:top-24 rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-lg"
          >
            <div className="flex items-start justify-between gap-2 pb-gutter-md border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">Instant Bay Hold</span>
                <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">Reserve / Charge</h2>
              </div>
              <span className="font-mono text-mono-md px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums flex items-center gap-1.5">
                {memberDiscountPct > 0 && (
                  <span className="line-through text-slate-400 dark:text-slate-500 text-[12px]">
                    {station.ratePkr}
                  </span>
                )}
                <span>PKR {effectiveRatePkr}/kWh</span>
              </span>
            </div>

            {/* Selected Port Box */}
            {activePort ? (
              <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-md flex items-center justify-between gap-gutter-sm">
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">Selected Port</span>
                  <span className="font-title text-title-md text-slate-900 dark:text-slate-100">
                    Bay {activePort.id} · {activePort.connector}
                  </span>
                </div>
                <span className="font-mono text-mono-md px-2.5 py-1 rounded-full bg-slate-900 dark:bg-emerald-600 text-light-on-primary tabular-nums">
                  {activePort.kw} kW
                </span>
              </div>
            ) : (
              <div className="rounded border border-amber-warning/40 dark:border-amber-700/60 bg-amber-soft dark:bg-amber-950/60 p-gutter-md flex items-center gap-gutter-sm">
                <MaterialIcon name="warning" className="text-[20px] text-amber-warning dark:text-amber-300 shrink-0" />
                <span className="font-body text-body-sm text-slate-900 dark:text-amber-200">
                  All {totalPorts} bays at {station.name} are currently occupied or reserved.
                </span>
              </div>
            )}

            {/* Vehicle Selection (Car / Bike + Pakistan Model) */}
            <EvTypeModelSelector
              value={selectedEvModel}
              onChange={handleEvModelChange}
              idPrefix="station-ev"
              showSpecsSummary
            />

            {/* Connector Compatibility Check */}
            {isConnectorMismatch && activePort && (
              <div className="rounded border border-amber-warning/40 dark:border-amber-700/60 bg-amber-soft dark:bg-amber-950/60 p-gutter-md flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <MaterialIcon name="electrical_services" className="text-[18px] text-amber-warning dark:text-amber-300 shrink-0 mt-0.5" />
                  <p className="font-body text-body-sm text-slate-900 dark:text-amber-200">
                    Connector mismatch: Your EV uses <strong>{evObj.connector}</strong>, while Bay{' '}
                    {activePort.id} is <strong>{activePort.connector}</strong>. A DC adapter is required.
                  </p>
                </div>
                {matchingAvailablePort ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPortId(matchingAvailablePort.id);
                      setReserveError(null);
                    }}
                    className="self-start px-3 py-1 rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary font-label text-label-sm hover:bg-slate-800 dark:hover:bg-emerald-500 cursor-pointer"
                  >
                    Switch to Bay {matchingAvailablePort.id} ({evObj.connector})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('marketplace')}
                    className="self-start font-label text-label-sm text-amber-warning dark:text-amber-300 hover:underline cursor-pointer"
                  >
                    Need a {evObj.connector} ↔ {activePort.connector} Adapter? Browse Marketplace →
                  </button>
                )}
              </div>
            )}

            {/* Hold Duration Pills */}
            <div className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-slate-900 dark:text-slate-100">Arrival Hold Window</span>
                {membershipTier !== 'free' && (
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                    {membershipPlan.name} Active
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                {([
                  { mins: 10, label: '10 min' },
                  { mins: 20, label: '20 min' },
                  { mins: 30, label: '30 min' },
                  { mins: 60, label: '1 hour' },
                ] as const).map((opt) => {
                  const active = selectedHold === opt.mins;
                  const feePkr = getHoldFeePkr(opt.mins, membershipTier);
                  const baseFeePkr = getHoldFeePkr(opt.mins, 'free');
                  const feeText = feePkr === 0 ? 'Free' : `PKR ${feePkr}`;
                  return (
                    <button
                      key={opt.mins}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedHold(opt.mins);
                        setReserveError(null);
                        setConfirmedCode(null);
                      }}
                      className={`px-2 py-2 rounded border text-center transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-brand bg-slate-900 dark:bg-emerald-600 text-light-on-primary'
                          : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span className="font-label text-label-md block whitespace-nowrap">{opt.label}</span>
                      <span
                        className={`font-label text-label-sm block whitespace-nowrap ${
                          active
                            ? 'opacity-95'
                            : feePkr < baseFeePkr
                            ? 'text-light-primary dark:text-dark-primary'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {feePkr < baseFeePkr && baseFeePkr > 0 ? (
                          <>
                            <span className="line-through opacity-60 mr-1">{baseFeePkr}</span>
                            {feeText}
                          </>
                        ) : (
                          feeText
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
              {membershipTier === 'free' && (
                <button
                  type="button"
                  onClick={() => navigate('premium')}
                  className="self-start font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                >
                  Get free 30-min holds &amp; 6% off kWh with Voltra Plus →
                </button>
              )}
            </div>

            {/* Session & Wallet Estimate */}
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">Est. 20% → 80% Charge</span>
                <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums">
                  ~{estMinutes} min
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                  Est. Energy Cost (~{chargeKwh} kWh)
                </span>
                <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums">
                  PKR {estCostPkr.toLocaleString('en-US')}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
                <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">Direct Station Payout</span>
                <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary">
                  {getStationPayoutLabel(station)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-800">
                <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">Voltra Wallet Balance</span>
                <span
                  className={`font-mono text-mono-md tabular-nums ${
                    hasSufficientBalance ? 'text-light-primary dark:text-dark-primary' : 'text-light-error dark:text-red-400'
                  }`}
                >
                  PKR {driver.walletBalancePkr.toLocaleString('en-US')}
                </span>
              </div>
            </div>

            {/* Existing Hold Replacement Notice */}
            {activeHold && activeHold.status === 'held' && activeHold.stationId !== station.id && (
              <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                Confirming will release your current hold ({activeHold.code} at {activeHold.stationName})
                {activeHold.holdFeePkr > 0 ? ` and refund PKR ${activeHold.holdFeePkr}` : ''}.
              </p>
            )}

            {!driver.signedIn && (
              <div className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-gutter-md flex flex-wrap items-center justify-between gap-2">
                <span className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                  Sign in or register in Account to reserve a bay and sync your Raast wallet.
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => navigate('account')}
                    className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm whitespace-nowrap cursor-pointer"
                  >
                    Account
                  </button>
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="px-2.5 py-1.5 rounded bg-slate-900 dark:bg-slate-700 text-light-on-primary hover:bg-slate-800 dark:hover:bg-slate-600 font-label text-label-sm whitespace-nowrap cursor-pointer"
                  >
                    Google
                  </button>
                </div>
              </div>
            )}

            {/* Insufficient Balance Warning */}
            {driver.signedIn && !hasSufficientBalance && (
              <div className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-gutter-md flex flex-col gap-2">
                <p className="font-body text-body-sm text-light-on-error-container dark:text-red-200">
                  Insufficient wallet balance for a PKR {holdFee.toLocaleString('en-US')} hold. Top up via
                  Raast or choose the 10-min Free hold.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('account')}
                  className="self-start font-label text-label-md text-light-on-error-container dark:text-red-200 underline cursor-pointer"
                >
                  Top Up Wallet in Driver Account →
                </button>
              </div>
            )}

            {reserveError && (
              <div className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-gutter-md font-body text-body-sm text-light-on-error-container dark:text-red-200">
                {reserveError}
              </div>
            )}

            {!isStationLive && (
              <div className="rounded border border-amber-warning/40 dark:border-amber-700/60 bg-amber-soft dark:bg-amber-950/60 p-gutter-md flex flex-col gap-2">
                <p className="font-body text-body-sm text-slate-900 dark:text-amber-200">
                  {stationListingStatus === 'delisted'
                    ? 'This charging station has been delisted by Master Administration and is paused from accepting reservations.'
                    : 'This charger listing is awaiting Master Administrator approval before going live for driver bookings.'}
                </p>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => navigate('admin')}
                    className="self-start font-label text-label-sm text-light-primary dark:text-dark-primary underline cursor-pointer"
                  >
                    Manage Listing in Master Admin Console →
                  </button>
                )}
              </div>
            )}

            {/* Confirm Button & Confirmation Banner */}
            <button
              type="button"
              disabled={
                !driver.signedIn ||
                !isStationLive ||
                !activePort ||
                !hasSufficientBalance ||
                isChargingActive ||
                isReserving
              }
              onClick={() => void handleConfirmHold()}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 cursor-pointer"
            >
              <MaterialIcon name="bolt" className="text-[18px]" />
              <span className="font-label text-label-lg">
                {!isStationLive
                  ? stationListingStatus === 'delisted'
                    ? 'Station Delisted'
                    : 'Pending Master Admin Approval'
                  : isReserving
                  ? 'Locking Bay...'
                  : isChargingActive
                  ? 'Charging Session In Progress'
                  : !activePort
                  ? 'No Available Bays'
                  : `Confirm ${selectedHold === 60 ? '1-Hour' : `${selectedHold}-Min`} Bay Hold`}
              </span>
            </button>

            {confirmedCode && activeHold && (
              <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-md flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-light-primary dark:text-dark-primary">Bay Hold Confirmed</span>
                  <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums">
                    Code: {confirmedCode}
                  </span>
                </div>
                <p className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                  Bay {activeHold.portId} ({activeHold.connector} · {activeHold.kw} kW) is locked for{' '}
                  {activeHold.holdMinutes === 60 ? '1 hour' : `${activeHold.holdMinutes} minutes`}. Scan QR
                  or start your session from Driver Account.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('account')}
                  className="self-start font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                >
                  Open Driver Account (Timer &amp; Start Charging) →
                </button>
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
