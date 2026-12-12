import React, { useEffect, useMemo, useState } from 'react';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import { useVoltPak } from '../context/VoltPakContext';
import { MarketplaceCategory, MarketplaceItem } from '../types/voltpak';

export function PartnerMarketplaceScreen() {
  const { marketplaceItems, navigate, submitMarketplaceInquiry, driver, signInWithGoogle } = useVoltPak();

  const [activeCat, setActiveCat] = useState<'all' | MarketplaceCategory>('all');
  const [query, setQuery] = useState('');
  const [modalItem, setModalItem] = useState<MarketplaceItem | null>(null);
  const [buyerName, setBuyerName] = useState(driver.signedIn ? driver.name : '');
  const [buyerPhone, setBuyerPhone] = useState(driver.phone);
  const [inquirySent, setInquirySent] = useState(false);
  const [inquiryError, setInquiryError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (driver.signedIn) {
      setBuyerName((prev) => prev || driver.name);
      setBuyerPhone((prev) => prev || driver.phone);
    }
  }, [driver.signedIn, driver.name, driver.phone]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return marketplaceItems.filter((i) => {
      if (i.status !== 'Active') return false;
      if (activeCat !== 'all' && i.cat !== activeCat) return false;
      if (q && !`${i.title} ${i.partner} ${i.spec2}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [marketplaceItems, activeCat, query]);

  const categories: Array<{ value: 'all' | MarketplaceCategory; label: string }> = [
    { value: 'all', label: 'All Products' },
    { value: 'ev', label: 'Electric Cars' },
    { value: 'two-wheeler', label: '2-Wheelers' },
    { value: 'wallbox', label: 'Home Wallboxes' },
    { value: 'adapter', label: 'Adapters & Cables' },
  ];

  const handleSubmitInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalItem) return;
    setInquiryError(null);
    setSubmitting(true);
    const res = await submitMarketplaceInquiry({
      itemId: modalItem.id,
      buyerName,
      phone: buyerPhone,
    });
    setSubmitting(false);
    if (!res.success) {
      setInquiryError(res.error ?? 'Could not send inquiry.');
      return;
    }
    setInquirySent(true);
    setTimeout(() => {
      setInquirySent(false);
      setModalItem(null);
    }, 1000);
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
              className="inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="arrow_back" className="text-[18px]" />
              <span className="font-label text-label-md">Back to Locator</span>
            </button>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" aria-hidden="true" />

            <div className="hidden sm:block">
              <VoltPakLogo size="sm" subtitle="Voltra Marketplace" />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton />
            <button
              type="button"
              onClick={() => navigate('partner')}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MaterialIcon name="storefront" className="text-[18px]" />
              <span className="font-label text-label-lg">Partner Seller Portal</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
        {/* Intro & Filter Bar */}
        <section className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
              Verified Dealers &amp; Hardware Partners
            </span>
            <h1 className="font-headline text-display-md-mobile sm:text-display-md text-slate-900 dark:text-slate-100 text-balance">
              EVs, Wallboxes &amp; Charging Gear
            </h1>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-gutter-md bg-light-surface dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-gutter-md">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by category">
              {categories.map((c) => {
                const on = activeCat === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setActiveCat(c.value)}
                    className={`px-gutter-md py-1.5 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      on
                        ? 'bg-slate-900 dark:bg-emerald-600 text-light-on-primary'
                        : 'border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="font-label text-label-md">{c.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative flex items-center w-full sm:w-64">
              <MaterialIcon
                name="search"
                className="text-[18px] text-slate-500 dark:text-slate-400 absolute left-3 pointer-events-none"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search BYD, MG, wallbox..."
                aria-label="Search marketplace products"
                className="w-full pl-9 pr-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
              />
            </div>
          </div>
        </section>

        {/* Catalog Grid */}
        {filteredItems.length === 0 ? (
          <section className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl text-center flex flex-col items-center gap-gutter-md">
            <MaterialIcon name="storefront" className="text-[32px] text-slate-500 dark:text-slate-400" />
            <p className="font-title text-title-md text-slate-900 dark:text-slate-100">No marketplace items match your search</p>
            <button
              type="button"
              onClick={() => {
                setActiveCat('all');
                setQuery('');
              }}
              className="px-gutter-lg py-gutter-sm rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary font-label text-label-md cursor-pointer"
            >
              Show All Products
            </button>
          </section>
        ) : (
          <section
            aria-label="Partner Listings"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch"
          >
            {filteredItems.map((i) => (
              <article
                key={i.id}
                className="h-full rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col justify-between gap-gutter-md hover:border-emerald-brand dark:hover:border-emerald-500 transition-colors"
              >
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-2 text-label-sm font-label">
                    <span className="text-slate-600 dark:text-slate-400">{i.badge}</span>
                    <span className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary">
                      <MaterialIcon name="verified" filled className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                      <span>Verified Partner</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <div className="w-11 h-11 rounded-md bg-emerald-soft dark:bg-emerald-950/60 border border-emerald-border dark:border-emerald-800 flex items-center justify-center shrink-0">
                      <MaterialIcon name={i.icon} className="text-[24px] text-light-primary dark:text-dark-primary" />
                    </div>
                    <div>
                      <h2 className="font-title text-title-md text-slate-900 dark:text-slate-100">{i.title}</h2>
                      <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">{i.partner}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-mono-md text-slate-900 dark:text-slate-200">
                    <span>{i.spec1}</span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span>{i.spec2}</span>
                  </div>
                </div>

                <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">Ex-Showroom / Retail</span>
                    <span className="font-mono text-headline-md text-slate-900 dark:text-slate-100 tabular-nums">
                      {i.price}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInquirySent(false);
                      setModalItem(i);
                    }}
                    className="w-full py-2 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 transition-colors cursor-pointer"
                  >
                    <span className="font-label text-label-lg">{i.cta}</span>
                  </button>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>

      {/* Lead / Quote Modal */}
      {modalItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mp-modal-title"
        >
          <form
            onSubmit={(e) => void handleSubmitInquiry(e)}
            className="bg-light-surface dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-gutter-xl shadow-xl flex flex-col gap-gutter-lg"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">Verified Partner Inquiry</span>
                <h2 id="mp-modal-title" className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                  Request Quote / Test Drive
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setModalItem(null)}
                className="w-8 h-8 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 inline-flex items-center justify-center cursor-pointer"
              >
                <MaterialIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-body-sm text-slate-700 dark:text-slate-300">
              <div className="font-title text-title-md text-slate-900 dark:text-slate-100">{modalItem.title}</div>
              <div>
                {modalItem.partner} · {modalItem.price}
              </div>
            </div>

            {!driver.signedIn && (
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                  Sign in or register in Account to send inquiries to verified dealers.
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModalItem(null);
                      navigate('account');
                    }}
                    className="px-3 py-1.5 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 font-label text-label-sm whitespace-nowrap cursor-pointer"
                  >
                    Account
                  </button>
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="px-2.5 py-1.5 rounded bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 text-light-on-primary hover:bg-slate-800 dark:hover:bg-slate-700 font-label text-label-sm whitespace-nowrap cursor-pointer"
                  >
                    Google
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-gutter-sm">
              <input
                type="text"
                required
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Your Name (e.g. Hamza Tariq)"
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
              <input
                type="tel"
                required
                minLength={5}
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
                placeholder="+92 300 XXXXXXX"
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
            </div>

            {inquiryError && (
              <div className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-3 font-body text-body-sm text-light-on-error-container dark:text-red-200">
                {inquiryError}
              </div>
            )}

            {inquirySent && (
              <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-3 font-label text-label-md text-light-primary dark:text-dark-primary">
                Inquiry sent! Visible in Partner Seller Portal.
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !driver.signedIn}
              className="w-full py-2.5 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed font-label text-label-lg cursor-pointer"
            >
              {submitting ? 'Sending Inquiry...' : 'Send Inquiry to Partner'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
