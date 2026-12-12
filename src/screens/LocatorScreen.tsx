import React, { useMemo, useRef, useState } from 'react';
import { StationMapLayer } from '../components/StationMapLayer';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import {
  getDiscountedRatePkr,
  getEvConnectorType,
  getHoldFeePkr,
  getMembershipDiscountPct,
  useVoltPak,
} from '../context/VoltPakContext';
import { MotorwayId, PAKISTAN_MOTORWAYS } from '../data/pakistanMotorways';
import { ChargingStation, ConnectorType } from '../types/voltpak';

export function LocatorScreen() {
  const {
    stations,
    selectedStationId,
    selectStation,
    navigate,
    reserveBay,
    driver,
    isAdmin,
    activeHold,
    signInWithGoogle,
  } = useVoltPak();

  const [search, setSearch] = useState('');
  const [city, setCity] = useState<'all' | ChargingStation['city']>('all');
  const [connector, setConnector] = useState<ConnectorType | null>(null);
  const [dcFast, setDcFast] = useState(false);
  const [backupOnly, setBackupOnly] = useState(false);

  const [showM2Modal, setShowM2Modal] = useState(false);
  const [reserveModalStationId, setReserveModalStationId] = useState<string | null>(null);
  const [quickHoldMinutes, setQuickHoldMinutes] = useState<10 | 20 | 30 | 60>(10);
  const [quickPortId, setQuickPortId] = useState<string>('');
  const [reserveConfirmedCode, setReserveConfirmedCode] = useState<string | null>(null);
  const [reserveError, setReserveError] = useState<string | null>(null);
  const [isReserving, setIsReserving] = useState(false);
  const [directionsTarget, setDirectionsTarget] = useState<ChargingStation | null>(null);

  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const mapContainerRef = useRef<HTMLDivElement | null>(null);

  const filteredStations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stations.filter((st) => {
      if (city !== 'all' && st.city !== city) return false;
      if (connector && !st.connectors.some((c) => c.type === connector)) return false;
      if (dcFast && st.maxKw < 60) return false;
      if (backupOnly && !st.backup) return false;
      if (q) {
        const hay = `${st.name} ${st.address} ${st.city}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [stations, search, city, connector, dcFast, backupOnly]);

  const activeStation = useMemo(() => {
    if (filteredStations.length === 0) return null;
    return filteredStations.find((s) => s.id === selectedStationId) ?? filteredStations[0];
  }, [filteredStations, selectedStationId]);

  const modalReserveStation = useMemo(() => {
    if (!reserveModalStationId) return null;
    return stations.find((s) => s.id === reserveModalStationId) ?? null;
  }, [stations, reserveModalStationId]);

  const driverEvConnector = getEvConnectorType(driver.primaryVehicle);

  const openQuickReserve = (stationId: string) => {
    const st = stations.find((s) => s.id === stationId);
    const matchingAvail =
      st?.ports.find((p) => p.status === 'available' && p.connector === driverEvConnector) ??
      st?.ports.find((p) => p.status === 'available');
    setQuickPortId(matchingAvail?.id ?? '');
    setQuickHoldMinutes(10);
    setReserveConfirmedCode(null);
    setReserveError(null);
    setReserveModalStationId(stationId);
  };

  const resetFilters = () => {
    setSearch('');
    setCity('all');
    setConnector(null);
    setDcFast(false);
    setBackupOnly(false);
  };

  const handlePinClick = (id: string) => {
    selectStation(id);
    const el = cardRefs.current[id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleRequestDirections = (st: ChargingStation) => {
    selectStation(st.id);
    setDirectionsTarget(st);
    if (window.innerWidth < 1024 && mapContainerRef.current) {
      mapContainerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const selectedQuickPort = useMemo(() => {
    if (!modalReserveStation) return null;
    return (
      modalReserveStation.ports.find((p) => p.id === quickPortId && p.status === 'available') ??
      modalReserveStation.ports.find((p) => p.status === 'available') ??
      null
    );
  }, [modalReserveStation, quickPortId]);

  const membershipTier = driver.membershipTier ?? 'free';
  const memberDiscountPct = getMembershipDiscountPct(membershipTier);
  const quickHoldFee = getHoldFeePkr(quickHoldMinutes, membershipTier);
  const refundablePriorFee = activeHold?.status === 'held' ? activeHold.holdFeePkr : 0;
  const quickHasBalance = driver.walletBalancePkr + refundablePriorFee >= quickHoldFee;
  const quickConnectorMismatch = Boolean(
    selectedQuickPort && selectedQuickPort.connector !== driverEvConnector
  );

  const handleConfirmQuickReserve = async () => {
    if (!modalReserveStation) return;
    setReserveError(null);
    if (!selectedQuickPort) {
      setReserveError('All bays at this station are currently occupied or reserved.');
      return;
    }
    setIsReserving(true);
    const result = await reserveBay({
      stationId: modalReserveStation.id,
      portId: selectedQuickPort.id,
      holdMinutes: quickHoldMinutes,
      evModel: driver.primaryVehicle,
    });
    setIsReserving(false);
    if (result.error) {
      setReserveError(result.error);
      return;
    }
    if (result.hold) {
      setReserveConfirmedCode(result.hold.code);
    }
  };

  const cities: Array<{ value: 'all' | ChargingStation['city']; label: string }> = [
    { value: 'all', label: 'All Cities' },
    { value: 'Motorway M-2', label: 'Motorway M-2' },
    { value: 'Lahore', label: 'Lahore' },
    { value: 'Islamabad', label: 'Islamabad' },
    { value: 'Karachi', label: 'Karachi' },
  ];

  // All Pakistan motorways with active EV charging corridors for quick planner modal
  const openMotorwayCorridor = (corridorId: MotorwayId) => {
    try {
      window.sessionStorage.setItem('voltra_planner_corridor', corridorId);
    } catch {
      // ignore storage errors
    }
    setShowM2Modal(false);
    navigate('planner');
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-slate-950">
      {/* Top Header */}
      <header className="xl:sticky xl:top-0 xl:z-30 bg-light-surface dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="px-page-margin h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand */}
          <VoltPakLogo showPkBadge />

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden xl:flex items-center gap-6 text-label-md font-label text-slate-600 dark:text-slate-400"
          >
            <button
              type="button"
              onClick={() => navigate('locator')}
              className="text-slate-900 dark:text-slate-100 underline underline-offset-4 decoration-2 decoration-emerald-brand whitespace-nowrap shrink-0 cursor-pointer"
            >
              Locator
            </button>
            <button
              type="button"
              onClick={() => navigate('planner')}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Motorway Planner
            </button>
            <button
              type="button"
              onClick={() => navigate('marketplace')}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Marketplace
            </button>
            <button
              type="button"
              onClick={() => navigate('partner')}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {driver.accountType === 'vendor' ? 'Vendor Portal' : 'Partner Portal'}
            </button>
            <button
              type="button"
              onClick={() => navigate('premium')}
              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="workspace_premium" className="text-[16px] text-emerald-brand dark:text-dark-primary" />
              <span>Voltra Plus</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('account')}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Account
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MaterialIcon name="admin_panel_settings" className="text-[16px]" />
                <span>Master Admin</span>
              </button>
            )}
          </nav>

          {/* Zone 3: Header Actions */}
          <div className="flex items-center gap-gutter-sm sm:gap-gutter-md shrink-0">
            <button
              type="button"
              onClick={() => setShowM2Modal(true)}
              className="hidden sm:inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="route" className="text-[18px] text-emerald-brand dark:text-dark-primary" />
              <span className="font-label text-label-lg">Motorway Planner</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('host')}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="add_circle" className="text-[18px]" />
              <span className="font-label text-label-lg">List Your Charger</span>
            </button>

            <ThemeToggleButton />
          </div>
        </div>
      </header>

      {/* Mobile/Tablet Nav Tab Strip — locked at top on scroll */}
      <nav
        aria-label="Primary sections"
        className="xl:hidden sticky top-0 z-30 h-10 bg-light-surface dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-page-margin flex items-center gap-4 overflow-x-auto text-label-md font-label text-slate-600 dark:text-slate-400"
      >
        <button
          type="button"
          onClick={() => navigate('planner')}
          className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Motorway Planner
        </button>
        <button
          type="button"
          onClick={() => navigate('marketplace')}
          className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Marketplace
        </button>
        <button
          type="button"
          onClick={() => navigate('partner')}
          className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {driver.accountType === 'vendor' ? 'Vendor Portal' : 'Partner Portal'}
        </button>
        <button
          type="button"
          onClick={() => navigate('premium')}
          className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          <MaterialIcon name="workspace_premium" className="text-[15px]" />
          <span>Voltra Plus</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('account')}
          className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Account
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => navigate('admin')}
            className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MaterialIcon name="admin_panel_settings" className="text-[15px]" />
            <span>Master Admin</span>
          </button>
        )}
      </nav>

      {/* Search & Filter Toolbar */}
      <section
        aria-label="Search and filter charging stations"
        className="bg-light-surface dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-page-margin py-gutter-md"
      >
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            {/* Search Input + City Pills */}
            <div className="flex flex-wrap items-center gap-gutter-sm flex-1 min-w-[280px]">
              <form
                role="search"
                className="relative flex items-center w-full sm:w-64 shrink-0"
                onSubmit={(e) => e.preventDefault()}
              >
                <MaterialIcon
                  name="search"
                  className="text-[18px] text-slate-500 dark:text-slate-400 absolute left-3 pointer-events-none"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search stations, cities, or motorway stops"
                  placeholder="Search city, mall, or motorway stop..."
                  className="w-full pl-9 pr-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand dark:focus:border-emerald-500 focus:ring-1 focus:ring-emerald-brand dark:focus:ring-emerald-500 focus:outline-none transition-colors duration-state-change"
                />
              </form>

              {/* City Filter Buttons */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by city or corridor">
                {cities.map((c) => {
                  const active = city === c.value;
                  return (
                    <button
                      key={c.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setCity(c.value)}
                      className={`inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-emerald-600 text-light-on-primary'
                          : 'border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <span className="font-label text-label-md">{c.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Connector Chips + Toggles */}
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                aria-pressed={connector === 'GB/T'}
                onClick={() => setConnector((prev) => (prev === 'GB/T' ? null : 'GB/T'))}
                className={`inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full border transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                  connector === 'GB/T'
                    ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/70 text-light-primary dark:text-dark-primary'
                    : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-200 hover:border-emerald-brand hover:bg-emerald-soft dark:hover:bg-emerald-950/50'
                }`}
              >
                <MaterialIcon name="ev_station" className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                <span className="font-label text-label-md">GB/T (BYD / Deepal)</span>
              </button>

              <button
                type="button"
                aria-pressed={connector === 'CCS2'}
                onClick={() => setConnector((prev) => (prev === 'CCS2' ? null : 'CCS2'))}
                className={`inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full border transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                  connector === 'CCS2'
                    ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/70 text-light-primary dark:text-dark-primary'
                    : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-200 hover:border-emerald-brand hover:bg-emerald-soft dark:hover:bg-emerald-950/50'
                }`}
              >
                <MaterialIcon name="electrical_services" className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                <span className="font-label text-label-md">CCS2 (MG / Audi)</span>
              </button>

              <button
                type="button"
                aria-pressed={connector === 'Type 2'}
                onClick={() => setConnector((prev) => (prev === 'Type 2' ? null : 'Type 2'))}
                className={`inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full border transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                  connector === 'Type 2'
                    ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/70 text-light-primary dark:text-dark-primary'
                    : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-200 hover:border-emerald-brand hover:bg-emerald-soft dark:hover:bg-emerald-950/50'
                }`}
              >
                <MaterialIcon name="power" className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                <span className="font-label text-label-md">Type 2 AC</span>
              </button>

              <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden xl:block" aria-hidden="true" />

              <label className="inline-flex items-center gap-gutter-sm px-gutter-md py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors duration-state-change whitespace-nowrap shrink-0">
                <span className="font-label text-label-md text-slate-900 dark:text-slate-200">DC Fast 60kW+</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={dcFast}
                  aria-label="DC Fast 60kW+"
                  onClick={() => setDcFast((v) => !v)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-state-change ease-state-change cursor-pointer ${
                    dcFast ? 'bg-light-primary' : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-light-surface shadow-sm transition-transform duration-state-change ${
                      dcFast ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </label>

              <label className="inline-flex items-center gap-gutter-sm px-gutter-md py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors duration-state-change whitespace-nowrap shrink-0">
                <span className="font-label text-label-md text-slate-900 dark:text-slate-200">Solar / Gen Backup</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={backupOnly}
                  aria-label="Solar / Gen Backup"
                  onClick={() => setBackupOnly((v) => !v)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-state-change ease-state-change cursor-pointer ${
                    backupOnly ? 'bg-light-primary' : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-light-surface shadow-sm transition-transform duration-state-change ${
                      backupOnly ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </label>
            </div>
          </div>
      </section>

      {/* Main Split Screen: Left 40% List / Right 60% Map */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-[40%_60%] items-stretch">
        {/* Left 40%: EV Station List */}
        <section
          aria-label="EV Charging Stations"
          className="flex flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
        >
          {/* List Summary Bar */}
          <div className="px-page-margin py-gutter-md bg-light-surface dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-gutter-sm shrink-0">
            <div className="flex items-center gap-gutter-sm">
              <span className="font-label text-label-lg text-slate-900 dark:text-slate-100 tabular-nums">
                {filteredStations.length} {filteredStations.length === 1 ? 'station' : 'stations'}
              </span>
              <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">live bay status</span>
            </div>
            {activeHold ? (
              <button
                type="button"
                onClick={() => navigate('account')}
                className="inline-flex items-center gap-1.5 text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                <MaterialIcon name="bolt" className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                <span className="font-label text-label-md">
                  {activeHold.status === 'charging' ? 'Charging Live' : `Hold: ${activeHold.code}`}
                </span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-light-primary dark:text-dark-primary">
                <MaterialIcon name="solar_power" className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                <span className="font-label text-label-md">Grid &amp; Solar Telemetry Active</span>
              </span>
            )}
          </div>

          {/* Card Stack */}
          <div className="p-page-margin flex flex-col gap-gutter-lg">
            {filteredStations.length === 0 ? (
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl text-center flex flex-col items-center gap-gutter-md">
                <MaterialIcon name="ev_station" className="text-[32px] text-slate-500 dark:text-slate-400" />
                <div className="flex flex-col gap-1">
                  <p className="font-title text-title-md text-slate-900 dark:text-slate-100">
                    No charging stations match your filters
                  </p>
                  <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                    Try clearing the DC Fast or Solar/Gen Backup toggle, or switch to All Cities.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-gutter-lg py-gutter-sm rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary hover:bg-slate-800 dark:hover:bg-emerald-500 transition-colors cursor-pointer"
                >
                  <span className="font-label text-label-lg">Reset All Filters</span>
                </button>
              </div>
            ) : (
              filteredStations.map((st) => {
                const isSelected = activeStation?.id === st.id;
                return (
                  <article
                    key={st.id}
                    ref={(el) => {
                      cardRefs.current[st.id] = el;
                    }}
                    onClick={() => selectStation(st.id)}
                    className={`cursor-pointer rounded-md border bg-light-surface dark:bg-slate-900 p-gutter-lg transition-colors duration-state-change ease-state-change flex flex-col gap-gutter-md ${
                      isSelected
                        ? 'border-emerald-brand dark:border-emerald-500 ring-1 ring-emerald-brand dark:ring-emerald-500'
                        : 'border-slate-200 dark:border-slate-800 hover:border-emerald-brand dark:hover:border-emerald-500'
                    }`}
                  >
                    <header className="flex items-start justify-between gap-gutter-md">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 text-label-sm font-label text-slate-600 dark:text-slate-400 flex-wrap">
                          <span>{st.city}</span>
                          <span aria-hidden="true">·</span>
                          {st.verified ? (
                            <span className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary">
                              <MaterialIcon name="verified" filled className="text-[15px] text-emerald-brand dark:text-dark-primary" />
                              <span>{st.pendingReview ? 'Pending Review' : 'Verified'}</span>
                            </span>
                          ) : (
                            <span>Community</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate('station', st.id);
                          }}
                          className="text-left font-title text-title-md text-slate-900 dark:text-slate-100 hover:text-light-primary dark:hover:text-dark-primary transition-colors cursor-pointer"
                        >
                          {st.name}
                        </button>
                        <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">{st.address}</p>
                      </div>
                      <span
                        className={`font-mono text-mono-md px-2.5 py-1 rounded-full tabular-nums shrink-0 ${
                          st.maxKw >= 60
                            ? 'bg-slate-900 dark:bg-emerald-950/80 dark:border dark:border-emerald-700/70 text-light-on-primary dark:text-dark-primary'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {st.maxKw} kW
                      </span>
                    </header>

                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      {st.connectors.map((c) => (
                        <span
                          key={c.type}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-200"
                        >
                          <span className="font-mono text-mono-md">{c.type}</span>
                          <span className="font-label text-label-md text-light-primary dark:text-dark-primary tabular-nums">
                            {c.free}/{c.total} free
                          </span>
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-gutter-sm pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span
                        className={`inline-flex items-center gap-1.5 ${
                          st.backup ? 'text-light-primary dark:text-dark-primary' : 'text-amber-warning dark:text-amber-300'
                        }`}
                      >
                        <MaterialIcon name={st.backup ? 'solar_power' : 'power_off'} className="text-[16px]" />
                        <span className="font-label text-label-md">{st.backupLabel}</span>
                      </span>
                      <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums shrink-0 flex items-center gap-1.5">
                        {memberDiscountPct > 0 && (
                          <span className="line-through text-slate-400 dark:text-slate-500 text-[12px]">
                            {st.ratePkr}
                          </span>
                        )}
                        <span>PKR {getDiscountedRatePkr(st.ratePkr, membershipTier)}/kWh</span>
                      </span>
                    </div>

                    <footer className="grid grid-cols-2 gap-gutter-sm pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRequestDirections(st);
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-sm rounded border transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                          directionsTarget?.id === st.id
                            ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/70 text-light-primary dark:text-dark-primary'
                            : 'border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        <MaterialIcon name="directions" className="text-[16px]" />
                        <span className="font-label text-label-lg">
                          {directionsTarget?.id === st.id ? 'Routing' : 'Directions'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          selectStation(st.id);
                          openQuickReserve(st.id);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <MaterialIcon name="bolt" className="text-[16px]" />
                        <span className="font-label text-label-lg">Reserve / Charge</span>
                      </button>
                    </footer>
                  </article>
                );
              })
            )}
          </div>
        </section>

        {/* Right 60%: Full-Height Interactive Google Map Layer */}
        <div ref={mapContainerRef} className="w-full h-full">
          <StationMapLayer
            stations={filteredStations}
            activeStation={activeStation}
            directionsTarget={directionsTarget}
            onRequestDirections={handleRequestDirections}
            onClearDirections={() => setDirectionsTarget(null)}
            onSelectStation={handlePinClick}
            onOpenDetails={(id) => navigate('station', id)}
            onOpenReserve={openQuickReserve}
          />
        </div>
      </main>

      {/* Motorway Planner Modal */}
      {showM2Modal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-m2-title"
        >
          <div className="bg-light-surface dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-lg w-full p-gutter-xl shadow-xl flex flex-col gap-gutter-lg">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">Pakistan Motorway Network</span>
                <h2 id="modal-m2-title" className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                  Motorway Planner
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close planner"
                onClick={() => setShowM2Modal(false)}
                className="inline-flex items-center justify-center w-8 h-8 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 cursor-pointer"
              >
                <MaterialIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <p className="font-body text-body-md text-slate-600 dark:text-slate-400">
              Select any electrified motorway in Pakistan (M-1, M-2, M-3, M-4, M-5, M-9) to inspect service-area
              DC fast chargers and calculate your SoC route:
            </p>
            <div className="flex flex-col gap-gutter-sm border border-slate-200 dark:border-slate-800 rounded-md p-gutter-md bg-slate-50 dark:bg-slate-950 max-h-72 overflow-y-auto">
              {PAKISTAN_MOTORWAYS.map((mw) => {
                const peakKw = Math.max(...mw.stops.map((s) => s.maxKw));
                return (
                  <button
                    key={mw.id}
                    type="button"
                    onClick={() => openMotorwayCorridor(mw.id)}
                    className="flex items-center justify-between gap-3 text-left rounded px-2.5 py-2 hover:bg-light-surface dark:hover:bg-slate-900 border border-transparent hover:border-emerald-brand dark:hover:border-emerald-600 transition-colors cursor-pointer"
                  >
                    <div className="flex flex-col">
                      <span className="font-label text-label-md text-slate-900 dark:text-slate-100">
                        {mw.code} · {mw.routeLabel}
                      </span>
                      <span className="font-body text-[12px] text-slate-600 dark:text-slate-400">
                        {mw.stops.length} charging hubs · CCS2 &amp; GB/T
                      </span>
                    </div>
                    <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums whitespace-nowrap shrink-0">
                      {mw.totalKm} km · {peakKw} kW
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => {
                  setCity('Motorway M-2');
                  setShowM2Modal(false);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-gutter-lg py-gutter-sm rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <span className="font-label text-label-lg">Filter Motorway Stops</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowM2Modal(false);
                  navigate('planner');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors cursor-pointer"
              >
                <span className="font-label text-label-lg">Open Full Motorway Planner</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reserve / Charge Modal with Full Hold Tiers & Bay Locking */}
      {modalReserveStation && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-reserve-title"
        >
          <div className="bg-light-surface dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-lg w-full p-gutter-xl shadow-xl flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                  Bay Hold · Wallet PKR {driver.walletBalancePkr.toLocaleString('en-US')}
                </span>
                <h2 id="modal-reserve-title" className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                  Reserve Charging Bay
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close reservation dialog"
                onClick={() => setReserveModalStationId(null)}
                className="inline-flex items-center justify-center w-8 h-8 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 cursor-pointer"
              >
                <MaterialIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="p-gutter-md rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-body-sm text-slate-600 dark:text-slate-400">
              <div className="font-title text-title-md text-slate-900 dark:text-slate-100 mb-0.5">{modalReserveStation.name}</div>
              <div>{modalReserveStation.address}</div>
              <div className="mt-1.5 font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                {driver.primaryVehicle} · PKR{' '}
                {getDiscountedRatePkr(modalReserveStation.ratePkr, membershipTier)}/kWh
                {memberDiscountPct > 0 ? ` (-${memberDiscountPct}% Member Rate)` : ''}
              </div>
            </div>

            {/* Available Bay Picker */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="quick-bay-select" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                Available Charging Bay
              </label>
              {modalReserveStation.ports.some((p) => p.status === 'available') ? (
                <select
                  id="quick-bay-select"
                  value={selectedQuickPort?.id ?? ''}
                  onChange={(e) => {
                    setQuickPortId(e.target.value);
                    setReserveError(null);
                  }}
                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100"
                >
                  {modalReserveStation.ports
                    .filter((p) => p.status === 'available')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        Bay {p.id} · {p.connector} · {p.kw} kW
                      </option>
                    ))}
                </select>
              ) : (
                <p className="font-body text-body-sm text-amber-warning dark:text-amber-300">
                  No available bays at this station right now.
                </p>
              )}
            </div>

            {quickConnectorMismatch && selectedQuickPort && (
              <div className="rounded border border-amber-warning/40 dark:border-amber-700/60 bg-amber-soft dark:bg-amber-950/60 px-3 py-2 font-body text-body-sm text-slate-900 dark:text-amber-200">
                Note: Your primary EV uses <strong>{driverEvConnector}</strong>, while Bay{' '}
                {selectedQuickPort.id} is <strong>{selectedQuickPort.connector}</strong> (adapter needed).
              </div>
            )}

            {/* Arrival Hold Window Selector */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-slate-900 dark:text-slate-100">Arrival Hold Window</span>
                {membershipTier !== 'free' && (
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                    Plus: Up to 30m Free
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
                  const active = quickHoldMinutes === opt.mins;
                  const feePkr = getHoldFeePkr(opt.mins, membershipTier);
                  const baseFeePkr = getHoldFeePkr(opt.mins, 'free');
                  const feeText = feePkr === 0 ? 'Free' : `PKR ${feePkr}`;
                  return (
                    <button
                      key={opt.mins}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setQuickHoldMinutes(opt.mins);
                        setReserveError(null);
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
                  onClick={() => {
                    setReserveModalStationId(null);
                    navigate('premium');
                  }}
                  className="self-start font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                >
                  Unlock 30–60 min free holds &amp; up to 10% off kWh with Voltra Premium →
                </button>
              )}
            </div>

            {!driver.signedIn && (
              <div className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                  Sign in or register in Account to lock this charging bay.
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setReserveModalStationId(null);
                      navigate('account');
                    }}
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

            {driver.signedIn && !quickHasBalance && (
              <div className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-3 flex flex-col gap-1">
                <span className="font-body text-body-sm text-light-on-error-container dark:text-red-200">
                  Insufficient wallet balance for PKR {quickHoldFee} hold.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setReserveModalStationId(null);
                    navigate('account');
                  }}
                  className="self-start font-label text-label-sm text-light-on-error-container dark:text-red-200 underline cursor-pointer"
                >
                  Top Up via Raast →
                </button>
              </div>
            )}

            {reserveError && (
              <div className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-3 font-body text-body-sm text-light-on-error-container dark:text-red-200">
                {reserveError}
              </div>
            )}

            {reserveConfirmedCode && (
              <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-md flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-light-primary dark:text-dark-primary">Bay Hold Confirmed</span>
                  <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums">
                    Code: {reserveConfirmedCode}
                  </span>
                </div>
                <p className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                  Bay {selectedQuickPort?.id} is locked for{' '}
                  {quickHoldMinutes === 60 ? '1 hour' : `${quickHoldMinutes} minutes`} and synced to your
                  Driver Account.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-1">
              <button
                type="button"
                onClick={() => {
                  const id = modalReserveStation.id;
                  setReserveModalStationId(null);
                  navigate('station', id);
                }}
                className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                All Ports &amp; Details →
              </button>
              <div className="flex items-center gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setReserveModalStationId(null)}
                  className="px-gutter-lg py-gutter-sm rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <span className="font-label text-label-lg">
                    {reserveConfirmedCode ? 'Done' : 'Cancel'}
                  </span>
                </button>
                {!reserveConfirmedCode ? (
                  <button
                    type="button"
                    disabled={
                      !driver.signedIn ||
                      !selectedQuickPort ||
                      !quickHasBalance ||
                      activeHold?.status === 'charging' ||
                      isReserving
                    }
                    onClick={() => void handleConfirmQuickReserve()}
                    className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span className="font-label text-label-lg">
                      {isReserving
                        ? 'Locking Bay...'
                        : `Confirm ${quickHoldMinutes === 60 ? '1-Hour' : `${quickHoldMinutes}-Min`} Hold`}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setReserveModalStationId(null);
                      navigate('account');
                    }}
                    className="px-gutter-lg py-gutter-sm rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary hover:bg-slate-800 dark:hover:bg-emerald-500 cursor-pointer"
                  >
                    <span className="font-label text-label-lg">Open Driver Account</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
