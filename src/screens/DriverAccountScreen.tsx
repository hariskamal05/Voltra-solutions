import React, { useEffect, useState } from 'react';
import { EvTypeModelSelector } from '../components/EvTypeModelSelector';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import {
  getDiscountedRatePkr,
  getMembershipDiscountPct,
  getMembershipPlan,
  getStationPayoutLabel,
  useVoltPak,
} from '../context/VoltPakContext';
import { PAKISTAN_EV_BIKES, PAKISTAN_EV_CARS } from '../data/pakistanEvCatalog';
import { ChargingSessionRecord } from '../types/voltpak';
import { AuthScreen } from './AuthScreen';

function formatCountdown(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function DriverAccountScreen() {
  const {
    driver,
    isAdmin,
    authReady,
    activeHold,
    stations,
    sessions,
    navigate,
    topUpWallet,
    updatePrimaryVehicle,
    updateGarageVehicles,
    cancelActiveHold,
    startChargingSession,
    completeChargingSession,
    signOutDriver,
  } = useVoltPak();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [kwhDelivered, setKwhDelivered] = useState<number>(32);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [lastCompleted, setLastCompleted] = useState<ChargingSessionRecord | null>(null);
  const [busyAction, setBusyAction] = useState<boolean>(false);

  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState<number>(5000);
  const [raastId, setRaastId] = useState(driver.phone || '+92 300 0000000');
  const [topUpSuccess, setTopUpSuccess] = useState(false);

  useEffect(() => {
    if (driver.phone) {
      setRaastId(driver.phone);
    }
  }, [driver.phone]);

  useEffect(() => {
    if (!activeHold) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeHold]);

  const membershipTier = driver.membershipTier ?? 'free';
  const membershipPlan = getMembershipPlan(membershipTier);
  const memberDiscountPct = getMembershipDiscountPct(membershipTier);
  const garageVehicles =
    driver.garageVehicles && driver.garageVehicles.length > 0
      ? driver.garageVehicles
      : [driver.primaryVehicle];
  const [garageCandidate, setGarageCandidate] = useState<string>('Deepal S07 EV (GB/T)');

  const activeStation = activeHold
    ? stations.find((s) => s.id === activeHold.stationId)
    : undefined;
  const baseActiveRatePkr = activeStation?.ratePkr ?? 105;
  const activeRatePkr = getDiscountedRatePkr(baseActiveRatePkr, membershipTier);

  const holdSecondsLeft =
    activeHold && activeHold.status === 'held'
      ? Math.max(0, Math.ceil((activeHold.expiresAt - nowMs) / 1000))
      : 0;

  const chargingElapsedSec =
    activeHold && activeHold.status === 'charging' && activeHold.chargingStartedAt
      ? Math.max(0, Math.floor((nowMs - activeHold.chargingStartedAt) / 1000))
      : 0;

  const estSessionCost = Math.round(kwhDelivered * activeRatePkr);

  const handleConfirmTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    const res = await topUpWallet(topUpAmount);
    setBusyAction(false);
    if (!res.success) {
      setSessionError(res.error ?? 'Wallet top-up failed.');
      return;
    }
    setSessionError(null);
    setTopUpSuccess(true);
    setTimeout(() => {
      setTopUpSuccess(false);
      setShowTopUpModal(false);
    }, 800);
  };

  const handleCompleteSession = async () => {
    setSessionError(null);
    setBusyAction(true);
    const res = await completeChargingSession(kwhDelivered);
    setBusyAction(false);
    if (!res.success) {
      setSessionError(res.error ?? 'Could not complete charging session.');
      return;
    }
    if (res.session) {
      setLastCompleted(res.session);
    }
  };

  if (authReady && !driver.signedIn) {
    return <AuthScreen />;
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Contextual Header */}
      <header className="sticky top-0 z-30 bg-light-surface dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-page-margin h-16 flex items-center justify-between gap-gutter-lg">
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              onClick={() => navigate('locator')}
              className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="arrow_back" className="text-[18px]" />
              <span className="font-label text-label-md">Back to Locator</span>
            </button>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" aria-hidden="true" />

            <div className="hidden sm:block">
              <VoltPakLogo size="sm" subtitle="Account" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggleButton />
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary hover:bg-slate-800 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MaterialIcon name="admin_panel_settings" className="text-[18px]" />
                <span className="font-label text-label-md">Master Admin</span>
              </button>
            )}
            {driver.accountType === 'vendor' ? (
              <button
                type="button"
                onClick={() => navigate('partner')}
                className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary hover:bg-slate-50 dark:hover:bg-emerald-900/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MaterialIcon name="storefront" className="text-[18px]" />
                <span className="font-label text-label-md">Vendor Portal</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('auth')}
                className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary hover:bg-slate-50 dark:hover:bg-emerald-900/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MaterialIcon name="ev_station" className="text-[18px]" />
                <span className="font-label text-label-md">Become Station Vendor</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOutDriver()}
              className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="logout" className="text-[18px]" />
              <span className="font-label text-label-md">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {!authReady ? (
        <main className="flex-1 max-w-7xl w-full mx-auto px-page-margin py-gutter-xl flex items-center justify-center">
          <p className="font-body text-body-md text-slate-600 dark:text-slate-400">Loading account...</p>
        </main>
      ) : (
        <main className="flex-1 max-w-7xl w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
          {/* Profile & Wallet Summary */}
          <section className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-gutter-lg items-stretch">
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col justify-between gap-gutter-lg">
              <div className="flex flex-wrap items-center justify-between gap-gutter-md">
                <div className="flex items-center gap-gutter-md">
                  <div className="w-12 h-12 rounded-full bg-slate-900 dark:bg-emerald-600 text-light-on-primary flex items-center justify-center font-headline text-headline-md shrink-0">
                    {driver.initials}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <h1 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">{driver.name}</h1>
                    <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      {driver.phone || driver.email}
                      {driver.homeCity ? ` · ${driver.homeCity}` : ''}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary dark:text-dark-primary">
                    <MaterialIcon name="verified" filled className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                    <span>
                      {driver.accountType === 'vendor' ? 'Station Vendor' : 'EV Driver'}
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-label text-[11px] ${
                      driver.emailVerified || driver.verified
                        ? 'text-emerald-brand dark:text-dark-primary'
                        : 'text-amber-warning dark:text-amber-300'
                    }`}
                  >
                    <MaterialIcon
                      name={driver.emailVerified || driver.verified ? 'mark_email_read' : 'schedule'}
                      className="text-[14px]"
                    />
                    <span>{driver.emailVerified || driver.verified ? 'Email Verified' : 'Email Pending'}</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-label text-[11px] ${
                      driver.phoneVerified
                        ? 'text-emerald-brand dark:text-dark-primary'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <MaterialIcon name={driver.phoneVerified ? 'phonelink_lock' : 'smartphone'} className="text-[14px]" />
                    <span>{driver.phoneVerified ? 'Mobile Verified' : 'Mobile Unverified'}</span>
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-3">
                <EvTypeModelSelector
                  value={driver.primaryVehicle}
                  onChange={(val) => void updatePrimaryVehicle(val)}
                  idPrefix="account-ev"
                  compact
                  showSpecsSummary
                />

                {membershipPlan.maxGarageVehicles > 1 && (
                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        Multi-EV Garage ({garageVehicles.length}/{membershipPlan.maxGarageVehicles} · {membershipPlan.name})
                      </span>
                      {garageVehicles.length < membershipPlan.maxGarageVehicles && (
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="Add EV to garage"
                            value={garageCandidate}
                            onChange={(e) => setGarageCandidate(e.target.value)}
                            className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-2 py-1 text-[12px] text-slate-900 dark:text-slate-100"
                          >
                            {[...PAKISTAN_EV_CARS, ...PAKISTAN_EV_BIKES].map((ev) => (
                              <option key={ev.id} value={ev.storedValue}>
                                {ev.name} ({ev.connector})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void updateGarageVehicles([...garageVehicles, garageCandidate])}
                            className="px-2.5 py-1 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                          >
                            + Add EV
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {garageVehicles.map((ev) => {
                        const isActiveEv = ev === driver.primaryVehicle;
                        return (
                          <div
                            key={ev}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[12px] ${
                              isActiveEv
                                ? 'border-emerald-brand bg-emerald-soft dark:bg-emerald-950/70 text-light-primary dark:text-dark-primary font-label'
                                : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => void updatePrimaryVehicle(ev)}
                              className="cursor-pointer hover:underline"
                            >
                              {ev}
                            </button>
                            {garageVehicles.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Remove ${ev}`}
                                onClick={() =>
                                  void updateGarageVehicles(garageVehicles.filter((item) => item !== ev))
                                }
                                className="text-slate-400 hover:text-light-error dark:hover:text-red-400 cursor-pointer"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <span className="font-label text-label-sm text-slate-600 dark:text-slate-400 block">Energy Charged</span>
                  <span className="font-mono text-title-md text-slate-900 dark:text-slate-100 tabular-nums">
                    {driver.energyChargedKwh} kWh
                  </span>
                </div>
                <div>
                  <span className="font-label text-label-sm text-slate-600 dark:text-slate-400 block">Total Sessions</span>
                  <span className="font-mono text-title-md text-slate-900 dark:text-slate-100 tabular-nums">
                    {driver.totalSessions}
                  </span>
                </div>
                <div>
                  <span className="font-label text-label-sm text-slate-600 dark:text-slate-400 block">Avg. Tariff</span>
                  <span className="font-mono text-title-md text-slate-900 dark:text-slate-100 tabular-nums">
                    PKR {driver.avgTariffPkr}/kWh
                  </span>
                </div>
                <div>
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary block">Fuel Saved</span>
                  <span className="font-mono text-title-md text-light-primary dark:text-dark-primary tabular-nums">
                    PKR {driver.fuelSavedPkr.toLocaleString('en-US')}
                  </span>
                </div>
              </div>
            </div>

            {/* Voltra Wallet Card */}
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-[#0B1220] text-light-on-primary p-gutter-xl flex flex-col justify-between gap-gutter-md">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-slate-300">Voltra Wallet (Raast)</span>
                <MaterialIcon name="account_balance_wallet" className="text-[20px] text-dark-primary" />
              </div>
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <span className="font-mono text-display-md text-light-on-primary tabular-nums">
                  PKR {driver.walletBalancePkr.toLocaleString('en-US')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowTopUpModal(true)}
                  className="px-gutter-md py-1.5 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="font-label text-label-md">Top Up via Raast</span>
                </button>
              </div>
              <span className="font-body text-body-sm text-slate-300">
                Auto-debit enabled for Motorway &amp; City stations
              </span>
            </div>
          </section>

          {/* Voltra Plus Membership Section */}
          <section aria-label="Voltra Membership">
            <div className="rounded-md border border-emerald-border dark:border-emerald-800 bg-light-surface dark:bg-slate-900 p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-start gap-gutter-md">
                <MaterialIcon
                  name="workspace_premium"
                  className="text-[26px] text-emerald-brand dark:text-dark-primary shrink-0 mt-0.5"
                />
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-title text-title-md text-slate-900 dark:text-slate-100">
                      {membershipPlan.name}
                    </span>
                    {membershipTier !== 'free' && driver.membershipRenewsAt && (
                      <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary">
                        · Renews {driver.membershipRenewsAt}
                      </span>
                    )}
                  </div>
                  <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                    {membershipTier === 'free'
                      ? 'Upgrade to Voltra Plus (PKR 1,499/mo) for 30-min free bay holds, 6% off kWh, and a 3-EV multi-vehicle garage.'
                      : `Active perks: ${membershipPlan.holdWaiverLabel} · ${membershipPlan.kwhDiscountPct}% automatic off kWh · Up to ${membershipPlan.maxGarageVehicles} EVs`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('premium')}
                className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="font-label text-label-md">
                  {membershipTier === 'free' ? 'Upgrade to Voltra Plus' : 'Manage Voltra Plus'}
                </span>
              </button>
            </div>
          </section>

          {/* Completed Session Receipt Notice */}
          {lastCompleted && !activeHold && (
            <section className="rounded-md border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <MaterialIcon name="check_circle" filled className="text-[22px] text-emerald-brand dark:text-dark-primary shrink-0" />
                <div className="flex flex-col">
                  <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                    Session Settled &amp; Bay Released
                  </span>
                  <span className="font-body text-body-sm text-slate-800 dark:text-slate-200">
                    {lastCompleted.energyKwh} kWh at {lastCompleted.station} · Paid PKR{' '}
                    {lastCompleted.totalPkr.toLocaleString('en-US')} directly to station (
                    {lastCompleted.payoutDestinationMasked ?? 'Direct Station Account'}).
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLastCompleted(null)}
                className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </section>
          )}

          {/* Active Bay Hold OR Live Charging Session Banner */}
          {activeHold ? (
            activeHold.status === 'held' ? (
              <section className="rounded-md border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-lg flex flex-col gap-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-gutter-md">
                  <div className="flex items-center gap-gutter-md">
                    <MaterialIcon name="timer" className="text-[24px] text-emerald-brand dark:text-dark-primary shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        Active {activeHold.holdMinutes === 60 ? '1-Hour' : `${activeHold.holdMinutes}-Minute`}{' '}
                        Bay Hold · {activeHold.holdFeePkr === 0 ? 'Free' : `PKR ${activeHold.holdFeePkr} Paid`}
                      </span>
                      <span className="font-title text-title-md text-slate-900 dark:text-slate-100">
                        {activeHold.stationName} · Bay {activeHold.portId} ({activeHold.connector} ·{' '}
                        {activeHold.kw} kW)
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <span className="font-mono text-mono-md px-3 py-1 rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary tabular-nums">
                      {formatCountdown(holdSecondsLeft)} left
                    </span>
                    <span className="font-mono text-mono-md px-3 py-1 rounded bg-light-surface dark:bg-slate-900 border border-emerald-border dark:border-emerald-800 text-slate-900 dark:text-slate-100 tabular-nums">
                      Code: {activeHold.code}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-2 border-t border-emerald-border/60 dark:border-emerald-800/60">
                  <span className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                    Arrived at Bay {activeHold.portId}? Start charging now to unlock the DC gun. Canceling
                    early releases the bay{activeHold.holdFeePkr > 0 ? ` and refunds PKR ${activeHold.holdFeePkr}` : ''}.
                  </span>
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void cancelActiveHold()}
                      className="px-gutter-md py-gutter-sm rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <span className="font-label text-label-md">Release Hold</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('station', activeHold.stationId)}
                      className="px-gutter-md py-gutter-sm rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <span className="font-label text-label-md">View Bay</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => {
                        setSessionError(null);
                        setLastCompleted(null);
                        void startChargingSession();
                      }}
                      className="inline-flex items-center gap-1.5 px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <MaterialIcon name="qr_code_scanner" className="text-[18px]" />
                      <span className="font-label text-label-md">Start Charging (Scan QR)</span>
                    </button>
                  </div>
                </div>
              </section>
            ) : (
              <section className="rounded-md border border-slate-900 dark:border-slate-700 bg-slate-900 dark:bg-[#0B1220] text-light-on-primary p-gutter-xl flex flex-col gap-gutter-lg">
                <div className="flex flex-wrap items-center justify-between gap-gutter-md">
                  <div className="flex items-center gap-gutter-md">
                    <MaterialIcon name="ev_station" className="text-[26px] text-dark-primary shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-label text-label-sm text-dark-primary">
                        Live DC Charging Session · Code {activeHold.code}
                      </span>
                      <h2 className="font-headline text-headline-md text-light-on-primary">
                        {activeHold.stationName} · Bay {activeHold.portId} ({activeHold.connector} ·{' '}
                        {activeHold.kw} kW)
                      </h2>
                    </div>
                  </div>
                  <span className="font-mono text-mono-md px-3 py-1 rounded bg-light-surface/10 text-dark-primary tabular-nums">
                    Elapsed {formatCountdown(chargingElapsedSec)}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-center rounded border border-slate-700 dark:border-slate-800 bg-slate-800 dark:bg-slate-900 p-gutter-md">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="kwh-slider" className="font-label text-label-sm text-slate-300">
                        Energy Delivered
                      </label>
                      <span className="font-mono text-mono-md text-dark-primary tabular-nums">
                        {kwhDelivered.toFixed(1)} kWh
                      </span>
                    </div>
                    <input
                      id="kwh-slider"
                      type="range"
                      min={0.5}
                      max={65}
                      step={0.5}
                      value={kwhDelivered}
                      onChange={(e) => {
                        setKwhDelivered(Number(e.target.value));
                        setSessionError(null);
                      }}
                      className="w-full accent-dark-primary cursor-pointer"
                    />
                  </div>

                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-slate-300">
                      {memberDiscountPct > 0
                        ? `Member Tariff (-${memberDiscountPct}%)`
                        : 'Station Tariff'}
                    </span>
                    <span className="font-mono text-title-md text-light-on-primary tabular-nums">
                      PKR {activeRatePkr}/kWh
                    </span>
                  </div>

                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-slate-300">Session Total</span>
                    <span className="font-mono text-headline-md text-dark-primary tabular-nums">
                      PKR {estSessionCost.toLocaleString('en-US')}
                    </span>
                  </div>
                </div>

                {sessionError && (
                  <div className="rounded border border-light-error/50 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-gutter-md flex flex-wrap items-center justify-between gap-2 text-light-on-error-container dark:text-red-200">
                    <span className="font-body text-body-sm">{sessionError}</span>
                    <button
                      type="button"
                      onClick={() => setShowTopUpModal(true)}
                      className="font-label text-label-md underline cursor-pointer"
                    >
                      Top Up via Raast
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-sm text-slate-300">
                    Direct settlement destination:{' '}
                    <span className="font-mono text-dark-primary">
                      {getStationPayoutLabel(activeStation)}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCompleteSession()}
                    className="inline-flex items-center gap-1.5 px-gutter-xl py-2.5 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <MaterialIcon name="stop_circle" className="text-[18px]" />
                    <span className="font-label text-label-lg">
                      {busyAction
                        ? 'Settling Session...'
                        : `Stop & Pay PKR ${estSessionCost.toLocaleString('en-US')}`}
                    </span>
                  </button>
                </div>
              </section>
            )
          ) : (
            <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md">
                <MaterialIcon name="ev_station" className="text-[24px] text-slate-500 dark:text-slate-400 shrink-0" />
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">No Active Bay Hold</span>
                  <span className="font-body text-body-md text-slate-900 dark:text-slate-100">
                    Reserve a 10-minute free DC fast bay from the locator before arriving at a hub.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('locator')}
                className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 transition-colors cursor-pointer"
              >
                <span className="font-label text-label-md">Find a Charger</span>
              </button>
            </section>
          )}

          {/* Charging History Table */}
          <section
            aria-label="Charging History"
            className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-hidden"
          >
            <div className="px-gutter-xl py-gutter-lg border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">Recent Charging Sessions</h2>
              <span className="font-label text-label-md text-slate-600 dark:text-slate-400 tabular-nums">
                {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}
              </span>
            </div>

            {sessions.length === 0 ? (
              <div className="p-gutter-xl text-center font-body text-body-md text-slate-600 dark:text-slate-400">
                No completed charging sessions yet. Reserve a bay and complete your first charge to view
                receipts here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                      <th className="px-gutter-xl py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">Date</th>
                      <th className="px-gutter-xl py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                        Station
                      </th>
                      <th className="px-gutter-xl py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                        Connector
                      </th>
                      <th className="px-gutter-xl py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                        Energy
                      </th>
                      <th className="px-gutter-xl py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">Total</th>
                      <th className="px-gutter-xl py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                        Paid To Station
                      </th>
                      <th className="px-gutter-xl py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sessions.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <td className="px-gutter-xl py-gutter-md font-mono text-body-sm text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {s.date}
                        </td>
                        <td className="px-gutter-xl py-gutter-md font-title text-body-md text-slate-900 dark:text-slate-100">
                          {s.station}
                        </td>
                        <td className="px-gutter-xl py-gutter-md font-mono text-body-sm text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {s.connector}
                        </td>
                        <td className="px-gutter-xl py-gutter-md font-mono text-body-sm text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {s.energyKwh.toFixed(1)} kWh
                        </td>
                        <td className="px-gutter-xl py-gutter-md font-mono text-body-sm text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          PKR {s.totalPkr.toLocaleString('en-US')}
                        </td>
                        <td className="px-gutter-xl py-gutter-md font-mono text-label-sm text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {s.payoutDestinationMasked ?? 'Direct Station Account'}
                        </td>
                        <td className="px-gutter-xl py-gutter-md font-label text-label-sm text-light-primary dark:text-dark-primary">
                          {s.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      )}

      {/* Raast Top-Up Modal */}
      {showTopUpModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="raast-modal-title"
        >
          <form
            onSubmit={(e) => void handleConfirmTopUp(e)}
            className="bg-light-surface dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-gutter-xl shadow-xl flex flex-col gap-gutter-lg"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">Instant Raast Transfer</span>
                <h2 id="raast-modal-title" className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                  Top Up Voltra Wallet
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setShowTopUpModal(false)}
                className="w-8 h-8 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 inline-flex items-center justify-center cursor-pointer"
              >
                <MaterialIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-gutter-sm">
              {[2000, 5000, 10000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setTopUpAmount(amt)}
                  className={`py-2 px-3 rounded border font-mono text-mono-md tabular-nums cursor-pointer ${
                    topUpAmount === amt
                      ? 'border-emerald-brand bg-slate-900 dark:bg-emerald-600 text-light-on-primary'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  PKR {amt.toLocaleString('en-US')}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="raast-id" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                Raast ID / Mobile Number
              </label>
              <input
                id="raast-id"
                type="text"
                required
                value={raastId}
                onChange={(e) => setRaastId(e.target.value)}
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100 focus:bg-light-surface dark:focus:bg-slate-900"
              />
            </div>

            {topUpSuccess && (
              <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-md font-label text-label-md text-light-primary dark:text-dark-primary">
                PKR {topUpAmount.toLocaleString('en-US')} added to your Voltra Wallet.
              </div>
            )}

            <button
              type="submit"
              disabled={busyAction}
              className="w-full py-2.5 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 disabled:opacity-50 font-label text-label-lg cursor-pointer"
            >
              {busyAction ? 'Processing Top Up...' : `Confirm Top Up (PKR ${topUpAmount.toLocaleString('en-US')})`}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
