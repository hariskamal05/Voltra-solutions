import React, { useMemo, useState } from 'react';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import { getMembershipPlan, useVoltPak } from '../context/VoltPakContext';
import { MEMBERSHIP_PLANS, MembershipPlanSpec } from '../data/membershipPlans';
import { MembershipTier } from '../types/voltpak';

export function PremiumScreen() {
  const { driver, navigate, upgradeMembership, signInWithGoogle } = useVoltPak();

  const currentTier: MembershipTier = driver.membershipTier ?? 'free';
  const currentPlan = getMembershipPlan(currentTier);

  // Interactive Voltra Plus savings estimator
  const [monthlyKwh, setMonthlyKwh] = useState<number>(300);
  const [monthlyHolds, setMonthlyHolds] = useState<number>(4);

  // Membership checkout modal state
  const [checkoutPlan, setCheckoutPlan] = useState<MembershipPlanSpec | null>(null);
  const [billingMethod, setBillingMethod] = useState<'raast' | 'wallet'>('raast');
  const [raastMandateId, setRaastMandateId] = useState<string>(driver.phone || '+92 300 0000000');
  const [busyUpgrade, setBusyUpgrade] = useState<boolean>(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  const [bannerSuccessMsg, setBannerSuccessMsg] = useState<string | null>(null);

  const avgStationTariffPkr = 102;

  const plusSavings = useMemo(() => {
    const baseEnergyCost = monthlyKwh * avgStationTariffPkr;
    const plusEnergySaved = Math.round(baseEnergyCost * 0.06);
    const plusHoldSaved = monthlyHolds * 300;
    const plusGrossSaved = plusEnergySaved + plusHoldSaved;
    const plusNetSaved = plusGrossSaved - 1499;
    return {
      plusEnergySaved,
      plusHoldSaved,
      plusGrossSaved,
      plusNetSaved,
    };
  }, [monthlyKwh, monthlyHolds]);

  const openCheckout = (plan: MembershipPlanSpec) => {
    setUpgradeError(null);
    setBannerSuccessMsg(null);
    setRaastMandateId(driver.phone || '+92 300 0000000');
    setBillingMethod(
      plan.monthlyPricePkr > 0 && driver.walletBalancePkr >= plan.monthlyPricePkr ? 'wallet' : 'raast'
    );
    setCheckoutPlan(plan);
  };

  const handleConfirmPlanChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan) return;
    setUpgradeError(null);

    if (checkoutPlan.id !== 'free' && billingMethod === 'raast' && raastMandateId.trim().length < 5) {
      setUpgradeError('Enter a valid Raast ID or +92 mobile number to activate instant billing.');
      return;
    }

    setBusyUpgrade(true);
    const res = await upgradeMembership(checkoutPlan.id, billingMethod);
    setBusyUpgrade(false);

    if (!res.success) {
      setUpgradeError(res.error ?? 'Could not update membership.');
      return;
    }

    setBannerSuccessMsg(
      checkoutPlan.id === 'free'
        ? 'Your account has been switched back to Voltra Standard.'
        : 'Voltra Plus is now active! Free 30-min bay holds, 6% kWh discounts, and your 3-EV garage apply automatically.'
    );
    setCheckoutPlan(null);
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
              className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="arrow_back" className="text-[18px]" />
              <span className="font-label text-label-md">Back to Locator</span>
            </button>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" aria-hidden="true" />

            <div className="hidden sm:block">
              <VoltPakLogo size="sm" subtitle="Voltra Plus" />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton />
            <button
              type="button"
              onClick={() => navigate('account')}
              className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="account_circle" className="text-[18px]" />
              <span className="font-label text-label-md">
                {driver.signedIn ? 'Driver Account' : 'Sign In'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
        {bannerSuccessMsg && (
          <section
            role="status"
            className="rounded-md border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-sm">
              <MaterialIcon
                name="verified"
                filled
                className="text-[22px] text-emerald-brand dark:text-dark-primary shrink-0"
              />
              <span className="font-body text-body-md text-slate-900 dark:text-slate-100">
                {bannerSuccessMsg}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('account')}
                className="px-gutter-md py-1.5 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
              >
                Open Driver Account
              </button>
              <button
                type="button"
                onClick={() => setBannerSuccessMsg(null)}
                className="font-label text-label-sm text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </section>
        )}

        {/* Active Membership Status Hero */}
        <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-xl">
          <div className="flex flex-col gap-gutter-sm max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-label text-label-sm px-2.5 py-0.5 rounded bg-emerald-soft dark:bg-emerald-950/70 text-light-primary dark:text-dark-primary">
                <MaterialIcon name="workspace_premium" className="text-[16px]" />
                <span>Voltra Plus Membership</span>
              </span>
              {driver.signedIn && (
                <span className="font-mono text-mono-md text-slate-600 dark:text-slate-400">
                  Plan: <strong className="text-slate-900 dark:text-slate-100">{currentPlan.name}</strong>
                  {currentTier === 'plus' && driver.membershipRenewsAt
                    ? ` · Renews ${driver.membershipRenewsAt}`
                    : ''}
                </span>
              )}
            </div>

            <h1 className="font-headline text-display-md-mobile sm:text-display-md text-slate-900 dark:text-slate-100 text-balance">
              One Simple Membership for City &amp; Motorway Charging
            </h1>
            <p className="font-body text-body-md text-slate-600 dark:text-slate-400">
              Go further across Pakistan with <strong>Voltra Plus</strong> for free 30-min bay holds, automatic 6% off
              every kWh, and a 3-vehicle Multi-EV Garage synced to your wallet.
            </p>
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-lg grid grid-cols-3 gap-gutter-md shrink-0">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">Free Bay Hold</span>
              <span className="font-mono text-headline-md text-light-primary dark:text-dark-primary tabular-nums">
                {currentPlan.freeHoldMaxMinutes} min
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">kWh Discount</span>
              <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                {currentPlan.kwhDiscountPct}% Off
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">Multi-EV Garage</span>
              <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                {currentPlan.maxGarageVehicles} EV{currentPlan.maxGarageVehicles > 1 ? 's' : ''}
              </span>
            </div>
          </div>
        </section>

        {/* 2-Column Grid: Standard Plan + Voltra Plus */}
        <section aria-label="Membership Plans" className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-stretch">
          {MEMBERSHIP_PLANS.map((plan) => {
            const isCurrent = currentTier === plan.id;
            const isPlus = plan.id === 'plus';

            return (
              <article
                key={plan.id}
                className={`rounded-md border p-gutter-xl flex flex-col justify-between gap-gutter-lg transition-colors bg-light-surface dark:bg-slate-900 ${
                  isCurrent
                    ? 'border-emerald-brand dark:border-emerald-500 ring-1 ring-emerald-brand dark:ring-emerald-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        {plan.id === 'free' ? 'Base Network Access' : 'Single All-In Membership'}
                      </span>
                      <h2 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                        {plan.name}
                      </h2>
                    </div>

                    {isCurrent ? (
                      <span className="font-label text-label-sm px-2.5 py-1 rounded bg-emerald-soft dark:bg-emerald-950/80 text-light-primary dark:text-dark-primary whitespace-nowrap shrink-0">
                        Current Plan
                      </span>
                    ) : plan.recommended ? (
                      <span className="font-label text-label-sm px-2.5 py-1 rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary whitespace-nowrap shrink-0">
                        Recommended
                      </span>
                    ) : null}
                  </div>

                  <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">{plan.tagline}</p>

                  <div className="flex items-baseline gap-1.5 pt-1">
                    <span className="font-mono text-display-md text-slate-900 dark:text-slate-100 tabular-nums">
                      {plan.monthlyPricePkr === 0
                        ? 'PKR 0'
                        : `PKR ${plan.monthlyPricePkr.toLocaleString('en-US')}`}
                    </span>
                    <span className="font-label text-label-sm text-slate-500 dark:text-slate-400">/ month</span>
                  </div>

                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                      {plan.holdWaiverLabel}
                    </span>
                    <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums shrink-0">
                      {plan.kwhDiscountPct > 0 ? `${plan.kwhDiscountPct}% Off kWh` : 'Standard Tariff'}
                    </span>
                  </div>

                  <ul className="flex flex-col gap-2 pt-1">
                    {plan.perks.map((perk) => (
                      <li key={perk} className="flex items-start gap-2">
                        <MaterialIcon
                          name="check_circle"
                          filled
                          className="text-[18px] shrink-0 mt-0.5 text-emerald-brand dark:text-dark-primary"
                        />
                        <span className="font-body text-body-sm text-slate-700 dark:text-slate-300">{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={isCurrent}
                  onClick={() => openCheckout(plan)}
                  className={`w-full py-2.5 px-gutter-lg rounded font-label text-label-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    isCurrent
                      ? 'border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      : isPlus
                      ? 'bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500'
                      : 'border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {isCurrent
                    ? `Active on ${plan.name}`
                    : plan.id === 'free'
                    ? 'Switch to Standard'
                    : 'Upgrade to Voltra Plus'}
                </button>
              </article>
            );
          })}
        </section>

        {/* Interactive Voltra Plus Savings Calculator */}
        <section
          aria-label="Voltra Plus Savings Calculator"
          className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-gutter-xl items-center"
        >
          <div className="flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                Voltra Plus Break-Even Estimator
              </span>
              <h2 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                Calculate Your Monthly PKR Savings
              </h2>
              <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                See how fast Voltra Plus (PKR 1,499/mo) pays for itself with 6% off kWh and free 30-minute bay holds.
              </p>
            </div>

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="calc-kwh" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    Monthly Fast Charging Energy
                  </label>
                  <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                    {monthlyKwh} kWh (~{Math.round(monthlyKwh * 5.8).toLocaleString('en-US')} km/mo)
                  </span>
                </div>
                <input
                  id="calc-kwh"
                  type="range"
                  min={50}
                  max={800}
                  step={25}
                  value={monthlyKwh}
                  onChange={(e) => setMonthlyKwh(Number(e.target.value))}
                  className="w-full accent-light-primary dark:accent-dark-primary cursor-pointer"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="calc-holds" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    30-Min Arrival Bay Holds per Month
                  </label>
                  <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary tabular-nums">
                    {monthlyHolds} {monthlyHolds === 1 ? 'hold' : 'holds'}/mo
                  </span>
                </div>
                <input
                  id="calc-holds"
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={monthlyHolds}
                  onChange={(e) => setMonthlyHolds(Number(e.target.value))}
                  className="w-full accent-light-primary dark:accent-dark-primary cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="rounded-md border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-xl flex flex-col gap-3">
            <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
              Estimated Voltra Plus Monthly Value
            </span>
            <span className="font-mono text-display-md text-slate-900 dark:text-slate-100 tabular-nums">
              {plusSavings.plusNetSaved >= 0
                ? `+PKR ${plusSavings.plusNetSaved.toLocaleString('en-US')}/mo net saved`
                : `PKR ${plusSavings.plusGrossSaved.toLocaleString('en-US')}/mo perks value`}
            </span>
            <div className="flex flex-col gap-1 pt-2 border-t border-emerald-border/60 dark:border-emerald-800/60 font-body text-body-sm text-slate-700 dark:text-slate-300">
              <div className="flex items-center justify-between">
                <span>6% Energy Discount ({monthlyKwh} kWh)</span>
                <span className="font-mono tabular-nums">PKR {plusSavings.plusEnergySaved.toLocaleString('en-US')}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Waived 30-Min Bay Holds ({monthlyHolds}x)</span>
                <span className="font-mono tabular-nums">PKR {plusSavings.plusHoldSaved.toLocaleString('en-US')}</span>
              </div>
              <div className="flex items-center justify-between font-label">
                <span>Voltra Plus Fee</span>
                <span className="font-mono tabular-nums">-PKR 1,499</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Membership Plan Checkout Modal */}
      {checkoutPlan && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="premium-checkout-title"
        >
          <form
            onSubmit={(e) => void handleConfirmPlanChange(e)}
            className="bg-light-surface dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-gutter-xl shadow-xl flex flex-col gap-gutter-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                  Voltra Membership Checkout
                </span>
                <h2
                  id="premium-checkout-title"
                  className="font-headline text-headline-md text-slate-900 dark:text-slate-100"
                >
                  {checkoutPlan.id === 'free' ? 'Switch to Voltra Standard' : 'Activate Voltra Plus'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close membership dialog"
                onClick={() => setCheckoutPlan(null)}
                className="w-8 h-8 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 inline-flex items-center justify-center cursor-pointer"
              >
                <MaterialIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-title text-title-md text-slate-900 dark:text-slate-100">
                  {checkoutPlan.name}
                </span>
                <span className="font-mono text-title-md text-light-primary dark:text-dark-primary tabular-nums">
                  {checkoutPlan.monthlyPricePkr === 0
                    ? 'PKR 0/mo'
                    : `PKR ${checkoutPlan.monthlyPricePkr.toLocaleString('en-US')}/mo`}
                </span>
              </div>
              <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                {checkoutPlan.holdWaiverLabel} ·{' '}
                {checkoutPlan.kwhDiscountPct > 0
                  ? `${checkoutPlan.kwhDiscountPct}% automatic off per kWh`
                  : 'Standard station tariffs'}
              </span>
            </div>

            {!driver.signedIn ? (
              <div className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-gutter-md flex flex-col gap-2">
                <p className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                  Sign in or create your Voltra account so your Voltra Plus perks sync to every bay hold and receipt.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutPlan(null);
                      navigate('account');
                    }}
                    className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-sm cursor-pointer"
                  >
                    Open Account / Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="px-3 py-1.5 rounded bg-slate-900 dark:bg-slate-700 text-light-on-primary hover:bg-slate-800 font-label text-label-sm cursor-pointer"
                  >
                    Continue with Google
                  </button>
                </div>
              </div>
            ) : checkoutPlan.monthlyPricePkr > 0 ? (
              <>
                <div className="flex flex-col gap-2">
                  <span className="font-label text-label-md text-slate-900 dark:text-slate-100">Billing Method</span>
                  <div className="grid grid-cols-2 gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setBillingMethod('raast');
                        setUpgradeError(null);
                      }}
                      className={`px-3 py-2 rounded border text-left transition-colors cursor-pointer ${
                        billingMethod === 'raast'
                          ? 'border-emerald-brand bg-emerald-soft dark:bg-emerald-950/70 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="font-label text-label-md block">Instant Raast</span>
                      <span className="font-body text-[12px] text-slate-600 dark:text-slate-400">
                        Direct bank debit
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBillingMethod('wallet');
                        setUpgradeError(null);
                      }}
                      className={`px-3 py-2 rounded border text-left transition-colors cursor-pointer ${
                        billingMethod === 'wallet'
                          ? 'border-emerald-brand bg-emerald-soft dark:bg-emerald-950/70 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="font-label text-label-md block">Voltra Wallet</span>
                      <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary tabular-nums">
                        PKR {driver.walletBalancePkr.toLocaleString('en-US')}
                      </span>
                    </button>
                  </div>
                </div>

                {billingMethod === 'raast' && (
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="premium-raast-id"
                      className="font-label text-label-md text-slate-900 dark:text-slate-100"
                    >
                      Raast ID / Mobile Number
                    </label>
                    <input
                      id="premium-raast-id"
                      type="text"
                      value={raastMandateId}
                      onChange={(e) => setRaastMandateId(e.target.value)}
                      placeholder="+92 300 0000000"
                      className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}

                {billingMethod === 'wallet' && driver.walletBalancePkr < checkoutPlan.monthlyPricePkr && (
                  <div className="rounded border border-amber-warning/40 dark:border-amber-700/60 bg-amber-soft dark:bg-amber-950/60 p-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-body text-body-sm text-slate-900 dark:text-amber-200">
                      Wallet needs PKR {checkoutPlan.monthlyPricePkr.toLocaleString('en-US')}. Switch to Instant
                      Raast or top up in Account.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCheckoutPlan(null);
                        navigate('account');
                      }}
                      className="font-label text-label-sm text-light-primary dark:text-dark-primary underline cursor-pointer"
                    >
                      Top Up Wallet →
                    </button>
                  </div>
                )}
              </>
            ) : null}

            {upgradeError && (
              <div className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-3 font-body text-body-sm text-light-on-error-container dark:text-red-200">
                {upgradeError}
              </div>
            )}

            <div className="flex items-center justify-end gap-gutter-sm pt-1">
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="px-gutter-lg py-gutter-sm rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  !driver.signedIn ||
                  busyUpgrade ||
                  (checkoutPlan.monthlyPricePkr > 0 &&
                    billingMethod === 'wallet' &&
                    driver.walletBalancePkr < checkoutPlan.monthlyPricePkr)
                }
                className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed font-label text-label-lg cursor-pointer"
              >
                {busyUpgrade
                  ? 'Activating...'
                  : checkoutPlan.id === 'free'
                  ? 'Confirm Standard Plan'
                  : 'Activate Voltra Plus'}
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
}
