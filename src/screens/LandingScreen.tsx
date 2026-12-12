import React, { useState } from 'react';
import heroChargeImg from '../assets/images/hero_voltra_pakistan_1796461947988.jpg';
import motorwayImg from '../assets/images/card_motorway_corridor_1796461949463.jpg';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import { useVoltPak } from '../context/VoltPakContext';
import { ScreenRoute } from '../types/voltpak';

export function LandingScreen() {
  const { navigate, setPostAuthRoute, driver, stations, isAdmin } = useVoltPak();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [motorwayImgFailed, setMotorwayImgFailed] = useState(false);

  const openProtectedFeature = (target: ScreenRoute, authMode: 'auth' | 'register' = 'auth') => {
    if (driver.signedIn) {
      navigate(target);
      return;
    }
    setPostAuthRoute(target);
    navigate(authMode);
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: Brand wordmark — 4 concise single-line nav links — 1 primary CTA */}
      <header className="sticky top-0 z-30 bg-light-surface/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-page-margin h-16 flex items-center justify-between gap-8">
          <VoltPakLogo />

          <nav
            aria-label="Landing sections"
            className="hidden md:flex items-center gap-7 text-label-md font-label text-slate-600 dark:text-slate-300"
          >
            <button
              type="button"
              onClick={() => scrollToSection('network')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Network
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('motorways')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Motorways
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('membership')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Voltra Plus
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('partners')}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Host Partners
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <ThemeToggleButton />
            {driver.signedIn ? (
              <button
                type="button"
                onClick={() => navigate(isAdmin ? 'admin' : 'locator')}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isAdmin ? 'Open Master Admin' : 'Launch App'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPostAuthRoute('locator');
                  navigate('auth');
                }}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Section 1: Proposition Hero */}
        <section className="max-w-7xl mx-auto px-page-margin pt-10 pb-12 lg:pt-14 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between gap-6 py-2">
              <div className="flex flex-col gap-4">
                <p className="font-label text-label-md text-light-primary dark:text-dark-primary">
                  Pakistan EV Charging &amp; Motorway Network · Islamabad · Lahore · Karachi
                </p>
                <h1
                  className="font-headline font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.08 }}
                >
                  Pakistan&apos;s EV Charging Network, Built for Zero Range Anxiety.
                </h1>
                <p className="font-body text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl text-pretty">
                  Find verified GB/T and CCS2 chargers across major cities and national motorways, confirm
                  solar and backup power availability before driving, reserve charging bays in advance, and
                  settle in PKR via Raast.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => openProtectedFeature('locator', 'auth')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors font-label text-label-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{driver.signedIn ? 'Open Live Locator' : 'Sign In to Experience Voltra'}</span>
                  <MaterialIcon name="arrow_forward" className="text-[18px]" />
                </button>
                {!driver.signedIn && (
                  <button
                    type="button"
                    onClick={() => openProtectedFeature('locator', 'register')}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors font-label text-label-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Create Driver or Vendor Account</span>
                  </button>
                )}
              </div>

              <p className="font-body text-body-sm text-slate-500 dark:text-slate-400">
                Sign in with Google or email to access live charger bay holds, the Pakistan Motorway Planner,
                Voltra Plus discounts, and Station Partner payouts.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] lg:min-h-[400px] rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 relative">
                {!heroImgFailed ? (
                  <img
                    src={heroChargeImg}
                    alt="Electric SUV charging beneath a solar canopy fast-charging hub in Islamabad, Pakistan"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-8 bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-slate-100">
                    <MaterialIcon name="ev_station" className="text-[48px] text-dark-primary" />
                    <span className="font-title text-title-md">Voltra Solar Fast-Charging Hub</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Proof Strip */}
          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-md bg-light-surface dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-5 flex flex-col gap-1">
              <span className="font-mono text-headline-lg text-slate-900 dark:text-slate-100 tabular-nums">
                {stations.length}+
              </span>
              <span className="font-label text-label-md text-slate-600 dark:text-slate-400">
                Verified Charging Hubs Live
              </span>
            </div>
            <div className="p-5 flex flex-col gap-1">
              <span className="font-mono text-headline-lg text-slate-900 dark:text-slate-100 tabular-nums">
                6 Corridors
              </span>
              <span className="font-label text-label-md text-slate-600 dark:text-slate-400">
                M-1, M-2, M-3, M-4, M-5 &amp; M-9 Mapped
              </span>
            </div>
            <div className="p-5 flex flex-col gap-1">
              <span className="font-mono text-headline-lg text-light-primary dark:text-dark-primary tabular-nums">
                150 kW
              </span>
              <span className="font-label text-label-md text-slate-600 dark:text-slate-400">
                Peak DC Fast Charge (GB/T &amp; CCS2)
              </span>
            </div>
            <div className="p-5 flex flex-col gap-1">
              <span className="font-mono text-headline-lg text-slate-900 dark:text-slate-100 tabular-nums">
                PKR 0
              </span>
              <span className="font-label text-label-md text-slate-600 dark:text-slate-400">
                30-Min Arrival Hold with Voltra Plus
              </span>
            </div>
          </div>
        </section>

        {/* Section 2: Capabilities Bento Grid */}
        <section
          id="network"
          className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 py-14"
        >
          <div className="max-w-7xl mx-auto px-page-margin flex flex-col gap-8">
            <div className="flex flex-col gap-2 max-w-2xl">
              <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                Platform Capabilities
              </span>
              <h2 className="font-headline text-display-md-mobile sm:text-display-md text-slate-900 dark:text-slate-100 text-balance">
                Built Around Real Pakistani Charging &amp; Grid Realities.
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* 01: Wide Marquee Card (2 cols) */}
              <article className="lg:col-span-2 rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="flex flex-col gap-3">
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                    01. Live Bay Locator &amp; Grid Backup Verification
                  </span>
                  <h3 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                    Know Which Bays Are Free and Protected During Load-Shedding
                  </h3>
                  <p className="font-body text-body-md text-slate-600 dark:text-slate-300 max-w-2xl">
                    Filter every hub by connector standard (GB/T for BYD/Deepal/Honri, CCS2 for MG/Audi,
                    and Type 2 AC), verify solar canopy plus standby generator backup, lock your stall before
                    arriving, and pay per kWh directly from your Raast-funded wallet.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-mono text-title-md text-slate-900 dark:text-slate-100 tabular-nums">
                      10–60 min
                    </span>
                    <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      Advance Bay Lock Windows
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-mono text-title-md text-slate-900 dark:text-slate-100 tabular-nums">
                      Raast &amp; IBAN
                    </span>
                    <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      Instant Wallet &amp; Host Settlement
                    </span>
                  </div>
                  <div className="flex items-end sm:justify-end">
                    <button
                      type="button"
                      onClick={() => openProtectedFeature('locator', 'auth')}
                      className="inline-flex items-center gap-1.5 font-label text-label-md text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap cursor-pointer"
                    >
                      <span>Sign In for Locator</span>
                      <MaterialIcon name="arrow_forward" className="text-[16px]" />
                    </button>
                  </div>
                </div>
              </article>

              {/* 02: Motorway Planner Card */}
              <article
                id="motorways"
                className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] w-full bg-slate-900 overflow-hidden">
                  {!motorwayImgFailed ? (
                    <img
                      src={motorwayImg}
                      alt="Aerial view of Pakistani motorway highway rest area and EV charging corridor"
                      referrerPolicy="no-referrer"
                      onError={() => setMotorwayImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-slate-800 text-slate-300">
                      <MaterialIcon name="route" className="text-[40px]" />
                    </div>
                  )}
                </div>
                <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="flex flex-col gap-2">
                    <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                      02. All-Pakistan Motorway Planner
                    </span>
                    <h3 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                      Intercity Route &amp; Elevation Planning
                    </h3>
                    <p className="font-body text-body-sm text-slate-600 dark:text-slate-300">
                      Plan charging stops along M-1, M-2 (Salt Range grades), M-3, M-4, M-5, and M-9 with
                      highway speed and summer AC range calculations.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openProtectedFeature('planner', 'auth')}
                    className="self-start inline-flex items-center gap-1.5 font-label text-label-md text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap cursor-pointer"
                  >
                    <span>Plan Motorway Trip</span>
                    <MaterialIcon name="arrow_forward" className="text-[16px]" />
                  </button>
                </div>
              </article>

              {/* 03: Voltra Plus Membership */}
              <article
                id="membership"
                className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-6 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div className="flex flex-col gap-3">
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                    03. Voltra Plus Membership
                  </span>
                  <h3 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                    6% Off kWh &amp; Free 30-Min Bay Holds
                  </h3>
                  <p className="font-body text-body-sm text-slate-600 dark:text-slate-300">
                    Save on every fast charge across Pakistan with automatic per-kWh member rates,
                    free 30-minute bay holds, and a 3-vehicle Multi-EV Garage for family cars and e-bikes.
                  </p>
                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 grid grid-cols-2 gap-3 mt-1">
                    <div>
                      <span className="font-mono text-title-md text-slate-900 dark:text-slate-100 tabular-nums block">
                        PKR 1,499/mo
                      </span>
                      <span className="font-body text-[12px] text-slate-600 dark:text-slate-400">
                        Monthly Membership
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-title-md text-light-primary dark:text-dark-primary tabular-nums block">
                        Up to 3 EVs
                      </span>
                      <span className="font-body text-[12px] text-slate-600 dark:text-slate-400">
                        Multi-EV Garage Sync
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openProtectedFeature('premium', 'auth')}
                  className="self-start inline-flex items-center gap-1.5 font-label text-label-md text-light-primary dark:text-dark-primary hover:underline whitespace-nowrap cursor-pointer"
                >
                  <span>Explore Voltra Plus</span>
                  <MaterialIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </article>

              {/* 04: Host Onboarding, Marketplace & Master Governance */}
              <article
                id="partners"
                className="lg:col-span-2 rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-6 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div className="flex flex-col gap-3">
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                    04. Station Host Network, Marketplace &amp; Quality Governance
                  </span>
                  <h3 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                    Monetize Commercial Chargers With Direct Raast Payouts &amp; Master Review
                  </h3>
                  <p className="font-body text-body-md text-slate-600 dark:text-slate-300 max-w-2xl">
                    Commercial plazas, fuel forecourts, and EV dealerships register as Station Vendors,
                    configure direct payout accounts (Raast, IBAN, JazzCash, Easypaisa), and publish
                    hardware or EV listings—with every station inspected and approved by Voltra&apos;s
                    Master Administration before going live.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => openProtectedFeature('host', 'register')}
                    className="px-4 py-2.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 font-label text-label-md text-center whitespace-nowrap cursor-pointer"
                  >
                    Onboard as Station Vendor
                  </button>
                  <button
                    type="button"
                    onClick={() => openProtectedFeature('marketplace', 'auth')}
                    className="px-4 py-2.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 font-label text-label-md text-center whitespace-nowrap cursor-pointer"
                  >
                    Browse EV Marketplace
                  </button>
                  <button
                    type="button"
                    onClick={() => openProtectedFeature('admin', 'auth')}
                    className="px-4 py-2.5 rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary hover:bg-emerald-100 dark:hover:bg-emerald-950 font-label text-label-md text-center whitespace-nowrap cursor-pointer"
                  >
                    Master Admin Sign In
                  </button>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Section 3: Pakistan EV & Corridor Coverage Proof */}
        <section className="max-w-7xl mx-auto px-page-margin py-14 flex flex-col gap-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 border border-slate-200 dark:border-slate-800 rounded-md bg-light-surface dark:bg-slate-900 p-6 sm:p-8">
            <div className="flex flex-col gap-4">
              <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                Supported National Corridors
              </span>
              <h3 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                Islamabad to Karachi Fast-Charge Coverage
              </h3>
              <ul className="divide-y divide-slate-200 dark:divide-slate-800 font-body text-body-sm">
                <li className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-title text-slate-900 dark:text-slate-100">M-2 Islamabad – Lahore</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">375 km · Bhera &amp; Kallar Kahar</span>
                </li>
                <li className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-title text-slate-900 dark:text-slate-100">M-1 Peshawar – Islamabad</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">155 km · Burhan &amp; Rashakai</span>
                </li>
                <li className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-title text-slate-900 dark:text-slate-100">M-3 / M-4 / M-5 Multan – Sukkur</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">920 km · Faisalabad &amp; Rohri</span>
                </li>
                <li className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-title text-slate-900 dark:text-slate-100">M-9 Karachi – Hyderabad</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">136 km · DHA &amp; Nooriabad</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-4 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-8">
              <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                Vehicle &amp; Connector Matching
              </span>
              <h3 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                Pre-Calibrated for Pakistan&apos;s EV Cars &amp; Bikes
              </h3>
              <ul className="divide-y divide-slate-200 dark:divide-slate-800 font-body text-body-sm">
                <li className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-title text-slate-900 dark:text-slate-100">BYD Atto 3, Seal &amp; Dolphin</span>
                  <span className="font-mono text-light-primary dark:text-dark-primary">GB/T DC &amp; AC</span>
                </li>
                <li className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-title text-slate-900 dark:text-slate-100">Deepal S07 &amp; L07</span>
                  <span className="font-mono text-light-primary dark:text-dark-primary">GB/T Fast DC</span>
                </li>
                <li className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-title text-slate-900 dark:text-slate-100">MG4 EV, MG ZS EV &amp; Audi e-tron</span>
                  <span className="font-mono text-light-primary dark:text-dark-primary">CCS2 150 kW</span>
                </li>
                <li className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-title text-slate-900 dark:text-slate-100">Yadea, Evee &amp; Metro E-Bikes</span>
                  <span className="font-mono text-light-primary dark:text-dark-primary">Type 2 / AC Port</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Section 4: Final Conversion Callout */}
          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-[#0B1220] text-light-on-primary p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="flex flex-col gap-2 max-w-xl">
              <span className="font-label text-label-sm text-dark-primary">Account Required</span>
              <h2 className="font-headline text-headline-lg sm:text-display-md-mobile text-light-on-primary text-balance">
                Sign in to access live stations, trip planning, and partner tools.
              </h2>
              <p className="font-body text-body-md text-slate-300">
                Create a free EV Driver or Station Vendor profile in seconds, or sign in with Google.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => openProtectedFeature('locator', 'auth')}
                className="px-6 py-3 rounded bg-emerald-brand hover:bg-emerald-600 text-light-on-primary font-label text-label-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {driver.signedIn ? 'Enter Voltra App' : 'Sign In Now'}
              </button>
              {!driver.signedIn && (
                <button
                  type="button"
                  onClick={() => openProtectedFeature('locator', 'register')}
                  className="px-5 py-3 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-label text-label-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Register Account
                </button>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-page-margin py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <VoltPakLogo size="sm" />
            <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
              Pakistan EV Charging Network · Islamabad · Lahore · Karachi · National Motorways
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 font-label text-label-md text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => scrollToSection('network')}
              className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              Network
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('motorways')}
              className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              Motorways
            </button>
            <button
              type="button"
              onClick={() => openProtectedFeature('locator', 'auth')}
              className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => openProtectedFeature('admin', 'auth')}
              className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              Admin Portal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
