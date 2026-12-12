import React, { useMemo, useState } from 'react';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import { getStationPayoutLabel, useVoltPak } from '../context/VoltPakContext';
import { BuyerLead, PayoutMethod } from '../types/voltpak';

export function PartnerPortalScreen() {
  const {
    allStations,
    hostAccounts,
    stationPayouts,
    marketplaceItems,
    buyerLeads,
    driver,
    isAdmin,
    navigate,
    updateHostPayoutAccount,
    addSellerProduct,
    updateSellerProduct,
    deleteSellerProduct,
    updateLeadStatus,
    deleteLead,
  } = useVoltPak();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Electric SUV');
  const [price, setPrice] = useState('');
  const [spec1, setSpec1] = useState('');
  const [publishedBanner, setPublishedBanner] = useState<string | null>(null);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [editingAccountStationId, setEditingAccountStationId] = useState<string | null>(null);
  const [acctMethod, setAcctMethod] = useState<PayoutMethod>('Raast');
  const [acctBank, setAcctBank] = useState('');
  const [acctTitle, setAcctTitle] = useState('');
  const [acctNumber, setAcctNumber] = useState('');
  const [acctSavedBanner, setAcctSavedBanner] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPrice, setEditPrice] = useState('');

  const activeListingsCount = marketplaceItems.filter((i) => i.status === 'Active').length;
  const newLeadsCount = buyerLeads.filter((l) => l.status === 'New').length;

  const estPipelinePkr = useMemo(() => {
    return buyerLeads
      .filter((l) => l.status !== 'Closed')
      .reduce((sum, lead) => {
        const matched = marketplaceItems.find(
          (i) => i.title.toLowerCase() === lead.productTitle.toLowerCase()
        );
        return sum + (matched?.numericPrice ?? 165000);
      }, 0);
  }, [buyerLeads, marketplaceItems]);

  const ownedStations = useMemo(() => {
    if (!driver.signedIn || !driver.uid) return [];
    if (isAdmin) return allStations;
    return allStations.filter((s) => s.hostUid === driver.uid);
  }, [allStations, driver.signedIn, driver.uid, isAdmin]);

  const receivedPayouts = useMemo(() => {
    if (!driver.signedIn || !driver.uid) return [];
    if (isAdmin) return stationPayouts;
    return stationPayouts.filter((p) => p.hostUid === driver.uid);
  }, [stationPayouts, driver.signedIn, driver.uid, isAdmin]);

  const totalStationEarningsPkr = useMemo(
    () => ownedStations.reduce((sum, s) => sum + (s.totalEarnedPkr ?? 0), 0),
    [ownedStations]
  );

  const formattedPipeline =
    estPipelinePkr >= 1_000_000
      ? `PKR ${(estPipelinePkr / 1_000_000).toFixed(1)}M`
      : `PKR ${estPipelinePkr.toLocaleString('en-US')}`;

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !price.trim()) return;
    setPortalError(null);
    setBusy(true);
    const res = await addSellerProduct({
      title,
      categoryLabel: category,
      priceStr: price,
      spec1: spec1.trim() || undefined,
    });
    setBusy(false);
    if (res.error || !res.item) {
      setPortalError(res.error ?? 'Could not publish product.');
      return;
    }
    setTitle('');
    setPrice('');
    setSpec1('');
    setPublishedBanner(res.item.title);
  };

  const startEdit = (item: (typeof marketplaceItems)[number]) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditPrice(String(item.numericPrice));
    setPortalError(null);
  };

  const saveEdit = async (id: string) => {
    const cleanTitle = editTitle.trim();
    const numericPrice = Number(editPrice.replace(/[^0-9]/g, ''));
    if (!cleanTitle || !numericPrice) return;
    setPortalError(null);
    setBusy(true);
    const res = await updateSellerProduct(id, { title: cleanTitle, numericPrice });
    setBusy(false);
    if (!res.success) {
      setPortalError(res.error ?? 'Could not update product.');
      return;
    }
    setEditingId(null);
  };

  const handleToggleStatus = async (item: (typeof marketplaceItems)[number]) => {
    setPortalError(null);
    const res = await updateSellerProduct(item.id, {
      status: item.status === 'Active' ? 'Paused' : 'Active',
    });
    if (!res.success && res.error) {
      setPortalError(res.error);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    setPortalError(null);
    const res = await deleteSellerProduct(id);
    if (!res.success && res.error) {
      setPortalError(res.error);
    }
  };

  const handleLeadStatusChange = async (leadId: string, status: BuyerLead['status']) => {
    setPortalError(null);
    const res = await updateLeadStatus(leadId, status);
    if (!res.success && res.error) {
      setPortalError(res.error);
    }
  };

  const handleDeleteLead = async (leadId: string) => {
    setPortalError(null);
    const res = await deleteLead(leadId);
    if (!res.success && res.error) {
      setPortalError(res.error);
    }
  };

  const openEditAccount = (stationId: string) => {
    const existing = hostAccounts.find((a) => a.stationId === stationId);
    const st = allStations.find((s) => s.id === stationId);
    setEditingAccountStationId(stationId);
    setAcctMethod(existing?.payoutMethod ?? st?.payoutMethod ?? 'Raast');
    setAcctBank(existing?.bankName ?? '');
    setAcctTitle(existing?.accountTitle ?? driver.name);
    setAcctNumber(existing?.accountNumber ?? driver.phone ?? '+92 300 0000000');
    setPortalError(null);
    setAcctSavedBanner(null);
  };

  const handleSavePayoutAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccountStationId) return;
    setPortalError(null);
    setBusy(true);
    const res = await updateHostPayoutAccount({
      stationId: editingAccountStationId,
      payoutMethod: acctMethod,
      bankName: acctMethod === 'IBAN' ? acctBank : '',
      accountTitle: acctTitle,
      accountNumber: acctNumber,
    });
    setBusy(false);
    if (!res.success) {
      setPortalError(res.error ?? 'Could not update payout account.');
      return;
    }
    const st = allStations.find((s) => s.id === editingAccountStationId);
    setAcctSavedBanner(st?.name ?? 'Station');
    setEditingAccountStationId(null);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-light-surface dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-page-margin h-16 flex items-center justify-between gap-gutter-lg">
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              onClick={() => navigate('locator')}
              className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="arrow_back" className="text-[18px]" />
              <span className="font-label text-label-md">Back to Locator</span>
            </button>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" aria-hidden="true" />

            <div className="hidden sm:block">
              <VoltPakLogo size="sm" subtitle="Voltra Partner Portal" />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton />
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary hover:bg-emerald-brand/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MaterialIcon name="admin_panel_settings" className="text-[18px]" />
                <span className="font-label text-label-md">Master Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('marketplace')}
              className="inline-flex items-center gap-1.5 px-gutter-lg py-gutter-sm rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="open_in_new" className="text-[18px]" />
              <span className="font-label text-label-lg">View Marketplace</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
        {/* Partner Sign-In Banner */}
        {!driver.signedIn && (
          <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <MaterialIcon name="storefront" className="text-[22px] text-emerald-brand dark:text-dark-primary shrink-0" />
              <span className="font-body text-body-md text-slate-900 dark:text-slate-100">
                Sign in or register as a Station Vendor in Account to manage stations, view direct payouts,
                and publish EV inventory.
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('account')}
              className="px-gutter-lg py-2 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 font-label text-label-md whitespace-nowrap cursor-pointer"
            >
              Open Account
            </button>
          </section>
        )}

        {portalError && (
          <section
            role="alert"
            className="rounded-md border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-gutter-md flex items-center justify-between gap-2 text-light-on-error-container dark:text-red-200"
          >
            <span className="font-body text-body-sm">{portalError}</span>
            <button
              type="button"
              onClick={() => setPortalError(null)}
              className="font-label text-label-sm underline cursor-pointer"
            >
              Dismiss
            </button>
          </section>
        )}

        {/* Partner Header & Real KPIs */}
        <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-lg">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 font-label text-label-sm">
              <span className="text-light-primary dark:text-dark-primary">
                {driver.accountType === 'vendor' ? 'Station Vendor Portal' : 'Verified Partner Portal'}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className="text-slate-600 dark:text-slate-400">
                {driver.vendorProfile?.city ?? driver.homeCity ?? 'Lahore'}
              </span>
            </div>
            <h1 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
              {driver.vendorProfile?.businessName || 'Hub Motors & EV Hardware'}
            </h1>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md">
            <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 px-gutter-lg py-gutter-md">
              <span className="font-label text-label-sm text-light-primary dark:text-dark-primary block">Station Earnings</span>
              <span className="font-mono text-headline-md text-light-primary dark:text-dark-primary tabular-nums">
                PKR {totalStationEarningsPkr.toLocaleString('en-US')}
              </span>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-gutter-lg py-gutter-md">
              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400 block">Active Listings</span>
              <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                {activeListingsCount} / {marketplaceItems.length}
              </span>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-gutter-lg py-gutter-md">
              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400 block">Open Leads</span>
              <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                {buyerLeads.length}
              </span>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-gutter-lg py-gutter-md">
              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400 block">Active Pipeline</span>
              <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                {formattedPipeline}
              </span>
            </div>
          </div>
        </section>

        {/* Station Host Payouts & Settlement Accounts */}
        {driver.signedIn && (
          <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-hidden">
            <div className="px-gutter-xl py-gutter-lg border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col">
                <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                  Charging Stations &amp; Direct Settlement Accounts
                </h2>
                <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                  Every charging session and paid bay hold settles directly to the station&apos;s registered account.
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('host')}
                className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 font-label text-label-md cursor-pointer"
              >
                <MaterialIcon name="add" className="text-[16px]" />
                <span>List Another Charger</span>
              </button>
            </div>

            {acctSavedBanner && (
              <div className="mx-gutter-xl mt-gutter-md rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 px-gutter-md py-2 font-label text-label-md text-light-primary dark:text-dark-primary">
                Updated direct payout account for &ldquo;{acctSavedBanner}&rdquo;.
              </div>
            )}

            {editingAccountStationId && (
              <form
                onSubmit={(e) => void handleSavePayoutAccount(e)}
                className="m-gutter-xl rounded border border-emerald-border dark:border-emerald-800 bg-slate-50 dark:bg-slate-950 p-gutter-lg flex flex-col gap-gutter-md"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">
                    Update Payout Account (
                    {allStations.find((s) => s.id === editingAccountStationId)?.name ?? 'Station'})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingAccountStationId(null)}
                    className="font-label text-label-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-gutter-sm">
                  <select
                    aria-label="Settlement channel"
                    value={acctMethod}
                    onChange={(e) => setAcctMethod(e.target.value as PayoutMethod)}
                    className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="Raast">Raast ID</option>
                    <option value="IBAN">Bank IBAN</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                  </select>
                  {acctMethod === 'IBAN' && (
                    <input
                      type="text"
                      required
                      value={acctBank}
                      onChange={(e) => setAcctBank(e.target.value)}
                      placeholder="Bank Name (e.g. HBL)"
                      className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                  )}
                  <input
                    type="text"
                    required
                    value={acctTitle}
                    onChange={(e) => setAcctTitle(e.target.value)}
                    placeholder="Account Title"
                    className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                  <input
                    type="text"
                    required
                    value={acctNumber}
                    onChange={(e) => setAcctNumber(e.target.value)}
                    placeholder="Raast / IBAN / Wallet #"
                    className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-gutter-lg py-2 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 font-label text-label-md cursor-pointer"
                  >
                    {busy ? 'Saving...' : 'Save Settlement Account'}
                  </button>
                </div>
              </form>
            )}

            {ownedStations.length === 0 ? (
              <div className="p-gutter-xl text-center font-body text-body-md text-slate-600 dark:text-slate-400">
                You haven&apos;t listed a charging station yet. Use &ldquo;List Another Charger&rdquo; to publish a
                station with direct Raast / IBAN settlements.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                {/* Hosted Stations & Private Payout Accounts */}
                <div className="p-gutter-xl flex flex-col gap-gutter-md">
                  <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">
                    Your Stations ({ownedStations.length})
                  </h3>
                  <div className="flex flex-col gap-gutter-sm">
                    {ownedStations.map((st) => {
                      const acct = hostAccounts.find((a) => a.stationId === st.id);
                      const listingStatus =
                        st.listingStatus ??
                        (st.pendingReview ? 'pending' : st.verified ? 'approved' : 'pending');
                      const statusText =
                        listingStatus === 'approved'
                          ? 'Approved Live'
                          : listingStatus === 'delisted'
                          ? 'Delisted by Admin'
                          : 'Pending Master Admin Review';
                      const statusColor =
                        listingStatus === 'approved'
                          ? 'text-light-primary dark:text-dark-primary'
                          : listingStatus === 'delisted'
                          ? 'text-light-error dark:text-red-400'
                          : 'text-amber-warning dark:text-amber-300';
                      return (
                        <div
                          key={st.id}
                          className="rounded border border-slate-200 dark:border-slate-800 dark:bg-slate-950 p-gutter-md flex flex-col gap-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-col">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => navigate('station', st.id)}
                                  className="text-left font-title text-title-md text-slate-900 dark:text-slate-100 hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                                >
                                  {st.name}
                                </button>
                                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                                <span className={`font-label text-label-sm ${statusColor}`}>
                                  {statusText}
                                </span>
                              </div>
                              <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                                {st.city} · PKR {st.ratePkr}/kWh · {st.paidSessionsCount ?? 0} paid{' '}
                                {(st.paidSessionsCount ?? 0) === 1 ? 'settlement' : 'settlements'}
                              </span>
                            </div>
                            <span className="font-mono text-title-md text-light-primary dark:text-dark-primary tabular-nums shrink-0">
                              PKR {(st.totalEarnedPkr ?? 0).toLocaleString('en-US')}
                            </span>
                          </div>

                          <div className="rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-col">
                              <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">
                                {acct
                                  ? `${acct.payoutMethod}${acct.bankName ? ` · ${acct.bankName}` : ''} (${acct.accountTitle})`
                                  : getStationPayoutLabel(st)}
                              </span>
                              <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100">
                                {acct ? acct.accountNumber : 'Configure private IBAN / Raast ID'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openEditAccount(st.id)}
                              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-label text-label-sm text-slate-900 dark:text-slate-100 cursor-pointer"
                            >
                              {acct ? 'Edit Account' : 'Set Account'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live Direct Payouts Ledger */}
                <div className="p-gutter-xl flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">
                      Incoming Direct Station Payouts
                    </h3>
                    <span className="font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                      {receivedPayouts.length} Settled
                    </span>
                  </div>

                  {receivedPayouts.length === 0 ? (
                    <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      No driver settlements yet. When a driver completes a charging session or uses a paid bay
                      hold at your station, the payout appears here immediately.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-gutter-sm max-h-[340px] overflow-y-auto pr-1">
                      {receivedPayouts.map((payout) => (
                        <div
                          key={payout.id}
                          className="rounded border border-slate-200 dark:border-slate-800 dark:bg-slate-950 p-gutter-md flex items-center justify-between gap-3"
                        >
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <span className="font-title text-body-md text-slate-900 dark:text-slate-100 truncate">
                              {payout.stationName}
                            </span>
                            <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                              {payout.driverName} ·{' '}
                              {payout.paymentType === 'hold_fee'
                                ? 'Paid Arrival Hold'
                                : `${payout.energyKwh.toFixed(1)} kWh Charge`}
                            </span>
                            <span className="font-mono text-label-sm text-slate-500 dark:text-slate-400">
                              {payout.payoutDestinationMasked} · {payout.settledAt}
                            </span>
                          </div>
                          <div className="flex flex-col items-end shrink-0">
                            <span className="font-mono text-title-md text-light-primary dark:text-dark-primary tabular-nums">
                              +PKR {payout.amountPkr.toLocaleString('en-US')}
                            </span>
                            <span className="font-label text-label-sm px-2 py-0.5 rounded bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary">
                              {payout.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Two-Column Workspace: Left Inventory & Quick Add / Right Buyer Leads */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-gutter-xl items-start">
          {/* Left: Inventory Table + Quick Add */}
          <div className="flex flex-col gap-gutter-xl">
            <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 overflow-hidden">
              <div className="px-gutter-xl py-gutter-lg border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">Marketplace Inventory</h2>
                <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                  Synced with Storefront
                </span>
              </div>

              {marketplaceItems.length === 0 ? (
                <div className="p-gutter-xl text-center font-body text-body-md text-slate-600 dark:text-slate-400">
                  No inventory listings yet. Use the form below to publish a vehicle or EV charger.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                        <th className="px-gutter-lg py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                          Product / EV
                        </th>
                        <th className="px-gutter-lg py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                          Category
                        </th>
                        <th className="px-gutter-lg py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                          Price (PKR)
                        </th>
                        <th className="px-gutter-lg py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                          Leads
                        </th>
                        <th className="px-gutter-lg py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400">
                          Status
                        </th>
                        <th className="px-gutter-lg py-gutter-md font-label text-label-sm text-slate-600 dark:text-slate-400 text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {marketplaceItems.map((item) => {
                        const isEditing = editingId === item.id;
                        const canManage =
                          driver.signedIn && (!item.sellerUid || item.sellerUid === driver.uid || isAdmin);
                        return (
                          <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                            <td className="px-gutter-lg py-gutter-md font-title text-body-md text-slate-900 dark:text-slate-100">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editTitle}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  className="w-full rounded border border-emerald-brand bg-light-surface dark:bg-slate-800 px-2 py-1 text-body-sm text-slate-900 dark:text-slate-100"
                                />
                              ) : (
                                item.title
                              )}
                            </td>
                            <td className="px-gutter-lg py-gutter-md font-body text-body-sm text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {item.badge}
                            </td>
                            <td className="px-gutter-lg py-gutter-md font-mono text-body-sm text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min={100}
                                  value={editPrice}
                                  onChange={(e) => setEditPrice(e.target.value)}
                                  className="w-28 rounded border border-emerald-brand bg-light-surface dark:bg-slate-800 px-2 py-1 text-body-sm font-mono text-slate-900 dark:text-slate-100"
                                />
                              ) : (
                                item.numericPrice.toLocaleString('en-US')
                              )}
                            </td>
                            <td className="px-gutter-lg py-gutter-md font-mono text-body-sm text-slate-900 dark:text-slate-100 tabular-nums">
                              {item.leadsCount}
                            </td>
                            <td className="px-gutter-lg py-gutter-md">
                              <button
                                type="button"
                                disabled={!canManage}
                                onClick={() => void handleToggleStatus(item)}
                                className={`font-label text-label-sm px-2 py-0.5 rounded disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
                                  item.status === 'Active'
                                    ? 'bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary'
                                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {item.status}
                              </button>
                            </td>
                            <td className="px-gutter-lg py-gutter-md text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {isEditing ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void saveEdit(item.id)}
                                      className="px-2 py-1 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary font-label text-label-sm cursor-pointer"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingId(null)}
                                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-label text-label-sm cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      disabled={!canManage}
                                      title={canManage ? 'Edit listing' : 'Sign in as owner to edit'}
                                      aria-label={`Edit ${item.title}`}
                                      onClick={() => startEdit(item)}
                                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                      <MaterialIcon name="edit" className="text-[16px]" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!canManage}
                                      title={canManage ? 'Delete listing' : 'Sign in as owner to delete'}
                                      aria-label={`Delete ${item.title}`}
                                      onClick={() => void handleDeleteProduct(item.id)}
                                      className="p-1 rounded hover:bg-light-error-container dark:hover:bg-red-950/60 text-slate-600 dark:text-slate-400 hover:text-light-error dark:hover:text-red-300 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                      <MaterialIcon name="delete" className="text-[16px]" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Quick Add Listing Form */}
            <form
              onSubmit={(e) => void handlePublish(e)}
              className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-md"
            >
              <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">Add New Vehicle or Product</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Product or EV Name (e.g. Changan Lumin)"
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100"
                >
                  <option value="Electric SUV">Electric Car</option>
                  <option value="2-Wheeler">2-Wheeler</option>
                  <option value="Home Charger">Home Wallbox</option>
                  <option value="DC Adapter">Adapter / Cable</option>
                </select>
                <input
                  type="number"
                  required
                  min={100}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="Price in PKR (e.g. 3850000)"
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                />
                <input
                  type="text"
                  value={spec1}
                  onChange={(e) => setSpec1(e.target.value)}
                  placeholder="Key Spec (e.g. 301 km Range / 7.4 kW)"
                  className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={busy || !driver.signedIn}
                  className="px-gutter-lg py-2 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed font-label text-label-lg transition-colors cursor-pointer"
                >
                  {busy ? 'Publishing...' : 'Publish to Marketplace'}
                </button>
                {publishedBanner && (
                  <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                    Published &ldquo;{publishedBanner}&rdquo; to Marketplace
                  </span>
                )}
              </div>
            </form>
          </div>

          {/* Right: Buyer Leads */}
          <aside className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">Recent Buyer Leads</h2>
              <span className="font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                {newLeadsCount} New
              </span>
            </div>

            {!driver.signedIn ? (
              <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                Sign in or register to view inquiries submitted by EV buyers for your listings.
              </p>
            ) : buyerLeads.length === 0 ? (
              <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                No active buyer inquiries yet. Inquiries from the Marketplace appear here automatically.
              </p>
            ) : (
              <div className="flex flex-col gap-gutter-sm">
                {buyerLeads.map((lead) => {
                  const canManageLead = isAdmin || (lead.sellerUid === driver.uid && lead.status !== 'Closed');
                  const canDeleteLead = isAdmin || lead.sellerUid === driver.uid;
                  return (
                    <div key={lead.id} className="rounded border border-slate-200 dark:border-slate-800 dark:bg-slate-950 p-gutter-md flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-title text-title-md text-slate-900 dark:text-slate-100">{lead.buyerName}</span>
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Lead status for ${lead.buyerName}`}
                            disabled={!canManageLead}
                            value={lead.status}
                            onChange={(e) =>
                              void handleLeadStatusChange(lead.id, e.target.value as BuyerLead['status'])
                            }
                            className={`rounded border px-2 py-0.5 font-label text-label-sm disabled:opacity-60 cursor-pointer ${
                              lead.status === 'New'
                                ? 'border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary'
                                : lead.status === 'Contacted'
                                ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            <option value="New">New</option>
                            <option value="Contacted">Contacted</option>
                            <option value="Closed">Closed</option>
                          </select>
                          {canDeleteLead && (
                            <button
                              type="button"
                              aria-label={`Remove lead ${lead.buyerName}`}
                              onClick={() => void handleDeleteLead(lead.id)}
                              className="p-1 rounded hover:bg-light-error-container dark:hover:bg-red-950/60 text-slate-500 dark:text-slate-400 hover:text-light-error dark:hover:text-red-300 cursor-pointer"
                            >
                              <MaterialIcon name="close" className="text-[15px]" />
                            </button>
                          )}
                        </div>
                      </div>
                      <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                        {lead.inquiryType} · {lead.productTitle}
                      </span>
                      <div className="flex items-center justify-between pt-1">
                        <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums">{lead.phone}</span>
                        <span className="font-label text-label-sm text-slate-500 dark:text-slate-400">{lead.createdAt}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
