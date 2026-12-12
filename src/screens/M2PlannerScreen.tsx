import React, { useCallback, useMemo, useState } from 'react';
import { CorridorMarker, RouteCorridorMap } from '../components/RouteCorridorMap';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import { getDiscountedRatePkr, getMembershipDiscountPct, useVoltPak } from '../context/VoltPakContext';
import {
  findPakistanEvModel,
  getEvCategory,
  PAKISTAN_EV_CARS,
} from '../data/pakistanEvCatalog';
import {
  MotorwayId,
  PAKISTAN_MOTORWAYS,
  toPlannerStation,
} from '../data/pakistanMotorways';
import { formatRouteDistance, formatRouteDuration, parseStationCoords } from '../utils/maps';

const CONSUMPTION: Record<number, number> = {
  100: 16.5,
  115: 18.5,
  120: 20.5,
};

const PLANNER_CORRIDOR_STORAGE_KEY = 'voltra_planner_corridor';

function consumeInitialCorridorId(): MotorwayId {
  try {
    const saved = window.sessionStorage.getItem(PLANNER_CORRIDOR_STORAGE_KEY);
    if (saved) {
      window.sessionStorage.removeItem(PLANNER_CORRIDOR_STORAGE_KEY);
      if (PAKISTAN_MOTORWAYS.some((m) => m.id === saved)) {
        return saved as MotorwayId;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'm2';
}

export function M2PlannerScreen() {
  const { navigate, stations, driver, theme } = useVoltPak();
  const isDark = theme === 'dark';
  const membershipTier = driver.membershipTier ?? 'free';
  const memberDiscountPct = getMembershipDiscountPct(membershipTier);

  const [corridorId, setCorridorId] = useState<MotorwayId>(() => consumeInitialCorridorId());
  const [direction, setDirection] = useState<'forward' | 'reverse'>('forward');
  const [modelId, setModelId] = useState<string>(() =>
    driver.signedIn && getEvCategory(driver.primaryVehicle) === 'car'
      ? findPakistanEvModel(driver.primaryVehicle).id
      : 'byd-atto-3'
  );
  const [startSoc, setStartSoc] = useState<number>(85);
  const [speed, setSpeed] = useState<number>(115);
  const [corridorRoute, setCorridorRoute] = useState<{
    distanceMeters: number;
    durationMillis: number;
  } | null>(null);
  const [corridorRouteError, setCorridorRouteError] = useState<string | null>(null);

  const corridor = useMemo(
    () => PAKISTAN_MOTORWAYS.find((c) => c.id === corridorId) ?? PAKISTAN_MOTORWAYS[0],
    [corridorId]
  );

  const handleSelectCorridor = (nextId: MotorwayId) => {
    if (nextId === corridorId) return;
    setCorridorId(nextId);
    setDirection('forward');
    setCorridorRoute(null);
    setCorridorRouteError(null);
  };

  const handleCorridorRouteComputed = useCallback(
    (summary: { distanceMeters: number; durationMillis: number } | null, error: string | null) => {
      setCorridorRoute(summary);
      setCorridorRouteError(error);
    },
    []
  );

  const plan = useMemo(() => {
    const m = PAKISTAN_EV_CARS.find((car) => car.id === modelId) ?? PAKISTAN_EV_CARS[0];
    const whPerKm = CONSUMPTION[speed] ?? 18.5;

    const rawStops = direction === 'forward' ? corridor.stops : [...corridor.stops].reverse();
    const nodes = rawStops.map((stop) => {
      const liveStation = stop.linkedStationId
        ? stations.find((s) => s.id === stop.linkedStationId)
        : undefined;
      const distKm =
        direction === 'forward' ? stop.kmFromStart : corridor.totalKm - stop.kmFromStart;
      const climbFactor =
        direction === 'forward' ? stop.climbFactorForward ?? 1 : stop.climbFactorReverse ?? 1;

      const compatPorts = liveStation
        ? liveStation.ports.filter((p) => p.connector === m.connector)
        : [];
      const freeBays = liveStation
        ? compatPorts.filter((p) => p.status === 'available').length
        : 2;
      const totalBays = liveStation ? compatPorts.length : 2;
      const baseRatePkr = liveStation?.ratePkr ?? stop.ratePkr;
      const ratePkr = getDiscountedRatePkr(baseRatePkr, membershipTier);
      const maxKw = liveStation?.maxKw ?? stop.maxKw;
      const hasCompatConnector = liveStation
        ? compatPorts.length > 0
        : stop.connectors.includes(m.connector);

      return {
        stop,
        liveStation,
        distKm,
        climbFactor,
        freeBays,
        totalBays,
        ratePkr,
        maxKw,
        hasCompatConnector,
      };
    });

    const legUsedPct = (
      from: (typeof nodes)[number],
      to: (typeof nodes)[number]
    ): number => {
      const km = Math.max(0, to.distKm - from.distKm);
      const factor = Math.max(from.climbFactor, to.climbFactor);
      return Math.round(((km * whPerKm * factor) / 100 / m.kwh) * 100);
    };

    const xForKm = (km: number) =>
      Math.round(36 + (km / Math.max(1, corridor.totalKm)) * (400 - 36));
    const yForSoc = (pct: number) =>
      Math.round(170 - (Math.max(0, Math.min(100, pct)) / 100) * 150);

    let currentSoc = startSoc;
    let totalChargeMin = 0;
    let totalChargeCost = 0;
    let stopsCount = 0;
    let rangeWarning: string | null = null;
    let recommendedStopId: string =
      nodes.length > 2 ? nodes[Math.floor(nodes.length / 2)].stop.id : nodes[0].stop.id;
    let recommendedStopName: string =
      nodes.length > 2 ? nodes[Math.floor(nodes.length / 2)].stop.name : nodes[0].stop.name;
    let recommendedLinkedStationId: string | undefined =
      nodes.length > 2 ? nodes[Math.floor(nodes.length / 2)].stop.linkedStationId : undefined;
    let noCompatBaysAtStop = false;

    const chartCoords: Array<{ x: number; y: number }> = [
      { x: xForKm(0), y: yForSoc(startSoc) },
    ];
    const chartDots: Array<{ cx: number; cy: number; warn?: boolean }> = [
      { cx: xForKm(0), cy: yForSoc(startSoc) },
    ];

    const timelineStops: Array<{
      title: string;
      km: string;
      tag: string;
      tagCls: string;
      detail: string;
      action: boolean;
      stationId: string;
      linkedStationId?: string;
      coords: string;
      operator: string;
      warn?: boolean;
    }> = [
      {
        title: nodes[0].stop.name,
        km: '0 km',
        tag: 'Departure',
        tagCls: 'bg-slate-900 dark:bg-emerald-600 text-light-on-primary',
        detail: `Depart with ${startSoc}% battery (${Math.round(
          (startSoc / 100) * m.kwh
        )} kWh available) · ${nodes[0].stop.operator}.`,
        action: false,
        stationId: nodes[0].stop.id,
        linkedStationId: nodes[0].stop.linkedStationId,
        coords: nodes[0].stop.coords,
        operator: nodes[0].stop.operator,
      },
    ];

    const destNode = nodes[nodes.length - 1];

    for (let i = 1; i < nodes.length - 1; i += 1) {
      const prev = nodes[i - 1];
      const curr = nodes[i];
      const next = nodes[i + 1];

      const arriveSoc = currentSoc - legUsedPct(prev, curr);
      chartCoords.push({ x: xForKm(curr.distKm), y: yForSoc(arriveSoc) });
      chartDots.push({
        cx: xForKm(curr.distKm),
        cy: yForSoc(arriveSoc),
        warn: arriveSoc < 15,
      });

      if (arriveSoc < 15 && !rangeWarning) {
        const neededPct = Math.min(100, startSoc + (15 - arriveSoc));
        rangeWarning = `Low Range Warning before ${curr.stop.name} (${curr.distKm} km): Arriving at ${arriveSoc}% SoC. Start with at least ${neededPct}% SoC or cruise at 100 km/h.`;
      }

      const socToDestWithoutCharge = arriveSoc - legUsedPct(curr, destNode);
      const socToNextWithoutCharge = arriveSoc - legUsedPct(curr, next);

      const isLastCharger = i === nodes.length - 2;
      const canReachNextSafely = !isLastCharger && socToNextWithoutCharge >= 15;
      const nextCanReachDestAfterCharge =
        !isLastCharger && 85 - legUsedPct(next, destNode) >= 15;
      const preferNextHub =
        canReachNextSafely &&
        nextCanReachDestAfterCharge &&
        (next.maxKw >= curr.maxKw || !curr.hasCompatConnector);

      const shouldChargeHere = socToDestWithoutCharge < 15 && !preferNextHub;

      if (shouldChargeHere) {
        const targetSoc = 85 - legUsedPct(curr, destNode) < 15 ? 92 : 85;
        const chargePct = Math.max(0, targetSoc - Math.max(0, arriveSoc));
        const chargeKwh = Math.round((chargePct / 100) * m.kwh);
        const effKw = Math.min(m.maxChargeKw, curr.maxKw);
        const chargeMin = Math.max(10, Math.round((chargeKwh / Math.max(22, effKw)) * 60));
        const chargeCost = chargeKwh * curr.ratePkr;

        totalChargeMin += chargeMin;
        totalChargeCost += chargeCost;
        stopsCount += 1;
        currentSoc = Math.max(arriveSoc, targetSoc);

        if (stopsCount === 1) {
          recommendedStopId = curr.stop.id;
          recommendedStopName = curr.stop.name;
          recommendedLinkedStationId = curr.stop.linkedStationId;
          noCompatBaysAtStop = curr.freeBays === 0 || !curr.hasCompatConnector;
        }

        chartCoords.push({ x: xForKm(curr.distKm), y: yForSoc(currentSoc) });
        chartDots.push({ cx: xForKm(curr.distKm), cy: yForSoc(currentSoc) });

        const bayLabel = curr.liveStation
          ? `${curr.freeBays}/${curr.totalBays} live ${m.connector} bays free`
          : `${curr.maxKw} kW DC · ${curr.stop.connectors.join(' / ')}`;

        timelineStops.push({
          title: curr.stop.name,
          km: `${curr.distKm} km`,
          tag:
            arriveSoc < 10
              ? 'Critical Stop'
              : stopsCount === 1
              ? 'Recommended Stop'
              : `Charging Stop ${stopsCount}`,
          tagCls:
            arriveSoc < 10
              ? 'bg-light-error-container dark:bg-red-950/70 text-light-on-error-container dark:text-red-200'
              : 'bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary',
          detail: `Arrive at ${arriveSoc}% SoC → Charge to ${currentSoc}% in ~${chargeMin} min (${chargeKwh} kWh · PKR ${chargeCost.toLocaleString(
            'en-US'
          )} @ PKR ${curr.ratePkr}/kWh). ${bayLabel}.`,
          action: true,
          stationId: curr.stop.id,
          linkedStationId: curr.stop.linkedStationId,
          coords: curr.stop.coords,
          operator: curr.stop.operator,
          warn: arriveSoc < 10,
        });
      } else {
        currentSoc = arriveSoc;
        const bayLabel = curr.liveStation
          ? `${curr.freeBays}/${curr.totalBays} live ${m.connector} bays free`
          : `${curr.stop.connectors.join(' / ')} ready`;

        timelineStops.push({
          title: curr.stop.name,
          km: `${curr.distKm} km`,
          tag: socToDestWithoutCharge >= 15 ? 'En-Route Fast Hub' : 'Pass-Through Backup',
          tagCls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
          detail: `${curr.maxKw} kW DC · ${curr.stop.backupLabel} · ${bayLabel} (Est. ${arriveSoc}% SoC passing).`,
          action: Boolean(curr.stop.linkedStationId),
          stationId: curr.stop.id,
          linkedStationId: curr.stop.linkedStationId,
          coords: curr.stop.coords,
          operator: curr.stop.operator,
        });
      }
    }

    const arriveDest = currentSoc - legUsedPct(nodes[nodes.length - 2], destNode);
    chartCoords.push({ x: xForKm(corridor.totalKm), y: yForSoc(arriveDest) });
    chartDots.push({
      cx: xForKm(corridor.totalKm),
      cy: yForSoc(arriveDest),
      warn: arriveDest < 15,
    });

    if (arriveDest < 15 && !rangeWarning) {
      rangeWarning = `Low Destination Buffer (${arriveDest}% at ${destNode.stop.name}): Stop briefly at the preceding motorway service area or cruise at 100 km/h.`;
    }

    timelineStops.push({
      title: destNode.stop.name,
      km: `${corridor.totalKm} km`,
      tag: 'Destination',
      tagCls: 'bg-slate-900 dark:bg-emerald-600 text-light-on-primary',
      detail: `Arrive with ${arriveDest}% SoC remaining (~${Math.max(
        0,
        Math.round((arriveDest / 100) * m.kwh)
      )} kWh buffer) · ${destNode.stop.operator}.`,
      action: false,
      stationId: destNode.stop.id,
      linkedStationId: destNode.stop.linkedStationId,
      coords: destNode.stop.coords,
      operator: destNode.stop.operator,
      warn: arriveDest < 15,
    });

    const chartPoints = chartCoords.map((pt) => `${pt.x},${pt.y}`).join(' ');

    const midStop =
      nodes.find((n) => n.stop.id === recommendedStopId) ??
      nodes[Math.floor(nodes.length / 2)];

    return {
      m,
      stopsCount,
      chargeMin: totalChargeMin,
      chargeCost: totalChargeCost,
      arriveDest,
      stops: timelineStops,
      rangeWarning,
      recommendedStopId,
      recommendedStopName,
      recommendedLinkedStationId,
      noCompatBaysAtStop,
      midLabel: midStop.stop.name.split(' ')[0],
      midX: xForKm(midStop.distKm),
      chart: {
        points: chartPoints,
        dots: chartDots,
      },
    };
  }, [corridor, direction, modelId, startSoc, speed, stations, membershipTier]);

  const corridorMapProps = useMemo(() => {
    const orderedStops =
      direction === 'forward' ? corridor.stops : [...corridor.stops].reverse();

    const mapped = orderedStops.map((stop) => {
      const stationObj = toPlannerStation(stop, stations);
      const pos = parseStationCoords(stationObj.coords, stationObj.city);
      const isRec = stop.id === plan.recommendedStopId && plan.stopsCount > 0;
      const shortName = stop.name.split('/')[0].split('Service')[0].trim();
      return {
        stop,
        station: stationObj,
        pos,
        marker: {
          station: stationObj,
          badgeText: isRec ? `${shortName} · STOP` : `${shortName} ${stop.maxKw}kW`,
          highlighted: isRec,
        } satisfies CorridorMarker,
      };
    });

    return {
      markers: mapped.map((x) => x.marker),
      origin: mapped[0].pos,
      destination: mapped[mapped.length - 1].pos,
      intermediates: mapped.slice(1, -1).map((x) => x.pos),
    };
  }, [corridor, direction, stations, plan.recommendedStopId, plan.stopsCount]);

  const handleOpenStopStation = (stationId: string, linkedStationId?: string) => {
    const targetId = linkedStationId ?? stationId;
    if (stations.some((s) => s.id === targetId)) {
      navigate('station', targetId);
      return;
    }
    navigate('locator');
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
              className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="arrow_back" className="text-[18px]" />
              <span className="font-label text-label-md">Back to Locator</span>
            </button>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" aria-hidden="true" />

            <div className="hidden sm:block">
              <VoltPakLogo size="sm" />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton />
            {plan.recommendedLinkedStationId ? (
              <button
                type="button"
                onClick={() => navigate('station', plan.recommendedLinkedStationId)}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MaterialIcon name="bolt" className="text-[18px]" />
                <span className="font-label text-label-lg">Reserve {plan.recommendedStopName.split(' ')[0]}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('locator')}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MaterialIcon name="ev_station" className="text-[18px]" />
                <span className="font-label text-label-lg">Browse Live Map</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
        {/* Critical Battery / Range Warning */}
        {plan.rangeWarning && (
          <section
            role="alert"
            className="rounded-md border border-light-error/50 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-gutter-lg flex items-start gap-gutter-md"
          >
            <MaterialIcon name="battery_alert" className="text-[24px] text-light-error dark:text-red-300 shrink-0 mt-0.5" />
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-error-container dark:text-red-200">
                Range Safety Alert
              </span>
              <p className="font-body text-body-md text-light-on-error-container dark:text-red-200">{plan.rangeWarning}</p>
            </div>
          </section>
        )}

        {plan.noCompatBaysAtStop && plan.recommendedLinkedStationId && (
          <section
            role="alert"
            className="rounded-md border border-amber-warning/40 dark:border-amber-700/60 bg-amber-soft dark:bg-amber-950/60 p-gutter-lg flex items-center justify-between gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-sm">
              <MaterialIcon name="warning" className="text-[20px] text-amber-warning dark:text-amber-300 shrink-0" />
              <span className="font-body text-body-sm text-slate-900 dark:text-slate-100">
                All {plan.m.connector} bays at {plan.recommendedStopName} are currently occupied or held. Check
                backup stations before departure.
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('station', plan.recommendedLinkedStationId)}
              className="font-label text-label-md text-amber-warning dark:text-amber-300 underline whitespace-nowrap cursor-pointer"
            >
              Inspect Bays →
            </button>
          </section>
        )}

        {/* Route Configurator Bar */}
        <section
          aria-label="Trip Parameters"
          className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-lg"
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                Pakistan Motorway Network · 6 Electrified Corridors
              </span>
              <h1 className="font-headline text-display-md-mobile sm:text-display-md text-slate-900 dark:text-slate-100 text-balance">
                Motorway Planner
              </h1>
              <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                {corridor.code} ({corridor.routeLabel}) — {corridor.summary}
              </p>
            </div>

            {/* Direction Switch */}
            <div className="inline-flex rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1 self-start shrink-0">
              <button
                type="button"
                aria-pressed={direction === 'forward'}
                onClick={() => setDirection('forward')}
                className={`px-gutter-md py-1.5 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  direction === 'forward'
                    ? 'bg-slate-900 dark:bg-emerald-600 text-light-on-primary'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="font-label text-label-md">{corridor.forwardLabel}</span>
              </button>
              <button
                type="button"
                aria-pressed={direction === 'reverse'}
                onClick={() => setDirection('reverse')}
                className={`px-gutter-md py-1.5 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  direction === 'reverse'
                    ? 'bg-slate-900 dark:bg-emerald-600 text-light-on-primary'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="font-label text-label-md">{corridor.reverseLabel}</span>
              </button>
            </div>
          </div>

          {/* All Electrified Pakistan Motorways Selector */}
          <div className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">
              Select Motorway Corridor with EV Chargers
            </span>
            <div
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-sm"
              role="radiogroup"
              aria-label="Electrified Pakistan Motorways"
            >
              {PAKISTAN_MOTORWAYS.map((mw) => {
                const selected = mw.id === corridor.id;
                return (
                  <button
                    key={mw.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleSelectCorridor(mw.id)}
                    className={`rounded-md border p-gutter-md text-left transition-colors duration-state-change cursor-pointer flex flex-col gap-1 ${
                      selected
                        ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60 ring-1 ring-emerald-brand dark:ring-emerald-500'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-emerald-brand dark:hover:border-emerald-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`font-mono text-mono-md font-bold ${
                          selected
                            ? 'text-light-primary dark:text-dark-primary'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {mw.code}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {mw.totalKm} km
                      </span>
                    </div>
                    <span className="font-label text-label-sm text-slate-900 dark:text-slate-200 leading-tight">
                      {mw.routeLabel}
                    </span>
                    <span className="font-body text-[11px] text-slate-500 dark:text-slate-400">
                      {mw.stops.length} charging hubs
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inputs Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ev-model" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                Electric Car Model (Motorway)
              </label>
              <select
                id="ev-model"
                value={modelId}
                onChange={(e) => setModelId(e.target.value)}
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
              >
                {PAKISTAN_EV_CARS.map((car) => (
                  <option key={car.id} value={car.id}>
                    {car.detailLabel}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="start-soc" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                  Starting Battery SoC
                </label>
                <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">{startSoc}%</span>
              </div>
              <input
                id="start-soc"
                type="range"
                min={50}
                max={100}
                step={5}
                value={startSoc}
                onChange={(e) => setStartSoc(Number(e.target.value))}
                className="w-full accent-light-primary dark:accent-dark-primary cursor-pointer mt-1.5"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="cruise-speed" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                Motorway Cruising Speed
              </label>
              <select
                id="cruise-speed"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
              >
                <option value={100}>100 km/h (Eco · 16.5 kWh/100km)</option>
                <option value={115}>115 km/h (Balanced · 18.5 kWh/100km)</option>
                <option value={120}>120 km/h (Express · 20.5 kWh/100km)</option>
              </select>
            </div>
          </div>

          {/* Summary Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-gutter-lg py-gutter-md flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">
                {corridor.code} Distance
              </span>
              <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                {corridor.totalKm} km
              </span>
            </div>
            <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 px-gutter-lg py-gutter-md flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                Charging Stops
              </span>
              <span className="font-mono text-headline-md text-light-primary dark:text-dark-primary tabular-nums">
                {plan.stopsCount === 0
                  ? 'Direct (0 Stops)'
                  : `${plan.stopsCount} ${plan.stopsCount === 1 ? 'Stop' : 'Stops'} (${plan.chargeMin} min)`}
              </span>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-gutter-lg py-gutter-md flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">
                {memberDiscountPct > 0
                  ? `Est. Cost (-${memberDiscountPct}% Member)`
                  : 'Est. Charging Cost'}
              </span>
              <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                PKR {plan.chargeCost.toLocaleString('en-US')}
              </span>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-gutter-lg py-gutter-md flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">Arrival SoC</span>
              <span
                className={`font-mono text-headline-md tabular-nums ${
                  plan.arriveDest < 15 ? 'text-light-error dark:text-red-400' : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {plan.arriveDest}%
              </span>
            </div>
          </div>
        </section>

        {/* Main Split: Stop-by-Stop Timeline + SoC Profile Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-gutter-xl items-start">
          {/* Left: Stop-by-Stop Timeline */}
          <section
            aria-label="Route Stops"
            className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-lg"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                {corridor.code} Stop-by-Stop Battery Plan
              </h2>
              <span className="font-mono text-mono-md px-2.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                {plan.m.connector} Checked
              </span>
            </div>

            <div className="flex flex-col gap-gutter-md">
              {plan.stops.map((s) => (
                <div
                  key={`${corridor.id}-${s.km}-${s.title}`}
                  className={`rounded-md border p-gutter-lg flex flex-col gap-gutter-sm ${
                    s.warn
                      ? 'border-light-error dark:border-red-800 bg-light-error-container/30 dark:bg-red-950/40'
                      : s.tag === 'Recommended Stop' || s.tag === 'Critical Stop' || s.tag.startsWith('Charging Stop')
                      ? 'border-emerald-brand dark:border-emerald-700 bg-emerald-soft/30 dark:bg-emerald-950/35'
                      : 'border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-950'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-gutter-sm">
                      <span className="font-mono text-mono-md px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums">
                        {s.km}
                      </span>
                      {s.linkedStationId ? (
                        <button
                          type="button"
                          onClick={() => navigate('station', s.linkedStationId)}
                          className="font-title text-title-md text-slate-900 dark:text-slate-100 hover:text-light-primary dark:hover:text-dark-primary transition-colors text-left cursor-pointer"
                        >
                          {s.title}
                        </button>
                      ) : (
                        <span className="font-title text-title-md text-slate-900 dark:text-slate-100 text-left">
                          {s.title}
                        </span>
                      )}
                    </div>
                    <span className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${s.tagCls}`}>
                      {s.tag}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">{s.detail}</p>
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-1">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {s.operator} · {s.coords}
                    </span>
                    {s.linkedStationId && s.action && (
                      <button
                        type="button"
                        onClick={() => navigate('station', s.linkedStationId)}
                        className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 transition-colors cursor-pointer"
                      >
                        <MaterialIcon name="bolt" className="text-[16px]" />
                        <span className="font-label text-label-md">Reserve Bay at {s.title.split(' ')[0]}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Right: Live Google Maps Corridor + Battery SoC Profile + Assurance */}
          <aside aria-label="Corridor Map and Battery SoC Profile" className="lg:sticky lg:top-24 flex flex-col gap-gutter-lg">
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col">
                  <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">
                    Interactive {corridor.code} Route Map
                  </h3>
                  <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                    Click any charger pin to inspect station details
                  </span>
                </div>
                {corridorRoute ? (
                  <span className="font-mono text-mono-md px-2.5 py-1 rounded bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary tabular-nums">
                    {formatRouteDistance(corridorRoute.distanceMeters)} ·{' '}
                    {formatRouteDuration(corridorRoute.durationMillis)} drive
                  </span>
                ) : corridorRouteError ? (
                  <span className="font-label text-label-sm text-amber-warning dark:text-amber-300">{corridorRouteError}</span>
                ) : (
                  <span className="font-label text-label-sm text-slate-500 dark:text-slate-400">Loading route...</span>
                )}
              </div>

              <RouteCorridorMap
                key={`${corridor.id}-${direction}`}
                markers={corridorMapProps.markers}
                routeOrigin={corridorMapProps.origin}
                routeDestination={corridorMapProps.destination}
                routeIntermediates={corridorMapProps.intermediates}
                defaultCenter={corridor.center}
                defaultZoom={corridor.defaultZoom}
                heightClass="h-[260px]"
                onSelectStation={(id) => {
                  const stop = corridor.stops.find((s) => s.id === id || s.linkedStationId === id);
                  handleOpenStopStation(id, stop?.linkedStationId);
                }}
                onRouteComputed={handleCorridorRouteComputed}
              />
            </div>

            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">
                  Battery SoC Corridor Profile
                </h3>
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">15% Floor Protected</span>
              </div>

              {/* SVG SoC Curve */}
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md">
                <svg
                  viewBox="0 0 420 200"
                  className="w-full h-auto"
                  aria-label={`Battery State of Charge across ${corridor.name}`}
                >
                  {/* Grid lines */}
                  <line x1="36" y1="20" x2="400" y2="20" stroke={isDark ? '#1E293B' : '#E2E8F0'} strokeWidth="1" />
                  <line x1="36" y1="60" x2="400" y2="60" stroke={isDark ? '#1E293B' : '#E2E8F0'} strokeWidth="1" />
                  <line x1="36" y1="100" x2="400" y2="100" stroke={isDark ? '#1E293B' : '#E2E8F0'} strokeWidth="1" />
                  <line
                    x1="36"
                    y1="147"
                    x2="400"
                    y2="147"
                    stroke={isDark ? '#F59E0B' : '#B45309'}
                    strokeWidth="1"
                    strokeDasharray="4 4"
                  />
                  <line x1="36" y1="170" x2="400" y2="170" stroke={isDark ? '#334155' : '#CBD5E1'} strokeWidth="1" />

                  {/* Y-axis labels */}
                  <text x="6" y="24" fill={isDark ? '#94A3B8' : '#64748B'} fontFamily="Source Code Pro, monospace" fontSize="10">
                    100%
                  </text>
                  <text x="12" y="104" fill={isDark ? '#94A3B8' : '#64748B'} fontFamily="Source Code Pro, monospace" fontSize="10">
                    50%
                  </text>
                  <text x="12" y="150" fill={isDark ? '#F59E0B' : '#B45309'} fontFamily="Source Code Pro, monospace" fontSize="10">
                    15%
                  </text>
                  <text x="18" y="174" fill={isDark ? '#94A3B8' : '#64748B'} fontFamily="Source Code Pro, monospace" fontSize="10">
                    0%
                  </text>

                  {/* Dynamic polyline */}
                  <polyline
                    fill="none"
                    stroke={
                      plan.rangeWarning
                        ? isDark
                          ? '#F87171'
                          : '#BA1A1A'
                        : isDark
                        ? '#34D399'
                        : '#006948'
                    }
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={plan.chart.points}
                  />
                  <g>
                    {plan.chart.dots.map((d, idx) => (
                      <circle
                        key={idx}
                        cx={d.cx}
                        cy={d.cy}
                        r="4.5"
                        fill={
                          d.warn
                            ? isDark
                              ? '#F87171'
                              : '#BA1A1A'
                            : idx === 0 || idx === plan.chart.dots.length - 1
                            ? isDark
                              ? '#F1F5F9'
                              : '#0F172A'
                            : isDark
                            ? '#34D399'
                            : '#006948'
                        }
                      />
                    ))}
                  </g>

                  {/* X-axis labels */}
                  <text x="36" y="190" fill={isDark ? '#94A3B8' : '#475569'} fontFamily="Instrument Sans, sans-serif" fontSize="10">
                    0 km
                  </text>
                  <text
                    x={Math.max(95, Math.min(310, plan.midX - 18))}
                    y="190"
                    fill={isDark ? '#34D399' : '#006948'}
                    fontFamily="Instrument Sans, sans-serif"
                    fontSize="10"
                    fontWeight="600"
                  >
                    {plan.midLabel}
                  </text>
                  <text x="358" y="190" fill={isDark ? '#94A3B8' : '#475569'} fontFamily="Instrument Sans, sans-serif" fontSize="10">
                    {corridor.totalKm} km
                  </text>
                </svg>
              </div>

              <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                Accounts for motorway grade, cruising speed, and highway AC load across {corridor.name}, with live
                telemetry from Voltra &amp; OMC partner hubs.
              </p>
            </div>

            <div className="rounded-md border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-lg flex items-start gap-gutter-md">
              <MaterialIcon name="solar_power" className="text-[22px] text-emerald-brand dark:text-dark-primary shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-lg text-slate-900 dark:text-slate-100">
                  100% Load-Shedding Proof Corridor
                </span>
                <span className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                  {corridor.corridorBackupHighlight}
                </span>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
