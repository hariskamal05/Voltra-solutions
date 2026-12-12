import React, { useEffect, useRef, useState } from 'react';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import { formatMaskedPayoutLabel, generateSecureFourDigitCode, useVoltPak } from '../context/VoltPakContext';
import { ChargingStation, ConnectorType, PayoutMethod } from '../types/voltpak';

export function ListChargerScreen() {
  const { navigate, addHostedStation, driver, isAdmin } = useVoltPak();

  const [name, setName] = useState('Emporium Mall Solar Charge Hub');
  const [city, setCity] = useState<ChargingStation['city']>('Lahore');
  const [address, setAddress] = useState('Abdul Haque Road, Johar Town Gate 2 Parking');
  const [connectors, setConnectors] = useState<ConnectorType[]>(['GB/T', 'CCS2']);
  const [kw, setKw] = useState<number>(120);
  const [bays, setBays] = useState<number>(4);
  const [rate, setRate] = useState<number>(98);
  const [backup, setBackup] = useState<boolean>(true);
  const [hostName, setHostName] = useState('Nishat Energy Solutions');
  const [phone, setPhone] = useState('+92 300 8421950');
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('Raast');
  const [bankName, setBankName] = useState('HBL');
  const [accountTitle, setAccountTitle] = useState('Nishat Energy Solutions');
  const [accountNumber, setAccountNumber] = useState('+92 300 8421950');
  const [submittedStationId, setSubmittedStationId] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string>('VP-HOST-9042');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const prefilledVendorUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!driver.signedIn || !driver.uid) {
      prefilledVendorUidRef.current = null;
      return;
    }
    if (driver.vendorProfile && prefilledVendorUidRef.current !== driver.uid) {
      const vp = driver.vendorProfile;
      setCity(vp.city);
      setHostName(vp.businessName);
      if (driver.phone) setPhone(driver.phone);
      setPayoutMethod(vp.defaultPayoutMethod);
      if (vp.defaultBankName) setBankName(vp.defaultBankName);
      setAccountTitle(vp.defaultAccountTitle);
      setAccountNumber(vp.defaultAccountNumber);
      prefilledVendorUidRef.current = driver.uid;
    }
  }, [driver.signedIn, driver.uid, driver.phone, driver.vendorProfile]);

  const toggleConnector = (val: ConnectorType) => {
    setConnectors((prev) => {
      if (prev.includes(val)) {
        return prev.length > 1 ? prev.filter((c) => c !== val) : prev;
      }
      return [...prev, val];
    });
  };

  const perConn = Math.max(1, Math.floor(bays / Math.max(1, connectors.length)));
  const monthlyEstimate = Math.round(bays * 3.5 * 30 * 30 * (Number(rate) || 0));
  const maskedPayoutPreview = formatMaskedPayoutLabel(
    payoutMethod,
    accountNumber || '0000',
    payoutMethod === 'IBAN' ? bankName : ''
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitting(true);
    const res = await addHostedStation({
      name,
      city,
      address,
      connectors,
      kw,
      bays,
      ratePkr: rate,
      backup,
      hostName,
      phone,
      payoutMethod,
      bankName: payoutMethod === 'IBAN' ? bankName : '',
      accountTitle,
      accountNumber,
    });
    setSubmitting(false);
    if (res.error || !res.station) {
      setSubmitError(res.error ?? 'Could not submit charger listing.');
      return;
    }
    setSubmittedCode(`VP-HOST-${generateSecureFourDigitCode()}`);
    setSubmittedStationId(res.station.id);
  };

  return (
    <div className="min-h-screen flex flex-col">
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

          <div className="flex items-center gap-3 shrink-0">
            <ThemeToggleButton />
            <span className="hidden sm:inline-flex items-center gap-1.5 text-light-primary dark:text-dark-primary font-label text-label-md whitespace-nowrap shrink-0">
              <MaterialIcon name="verified_user" className="text-[16px] text-emerald-brand dark:text-dark-primary" />
              <span>Zero Listing Fee · Automated Raast Payouts</span>
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
        {/* Page Intro */}
        <section className="flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">Voltra Host Network</span>
          <h1 className="font-headline text-display-md-mobile sm:text-display-md text-slate-900 dark:text-slate-100 text-balance">
            List Your EV Charger
          </h1>
          <p className="font-body text-body-md text-slate-600 dark:text-slate-400 max-w-2xl text-pretty">
            Connect your commercial plaza, fuel forecourt, or solar-backed charger to Pakistan&apos;s largest
            EV driver map with live bay reservations and PKR/kWh billing.
          </p>
        </section>

        {/* Two-Column Form + Live Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-gutter-xl items-start">
          {/* Left Column: Submission Form */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-xl"
          >
            {/* Step 1: Station Location */}
            <div className="flex flex-col gap-gutter-md">
              <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-100 dark:border-slate-800">
                1. Station &amp; Location
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="input-name" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    Station / Plaza Name
                  </label>
                  <input
                    id="input-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Emporium Mall EV Hub"
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="input-city" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    City or Corridor
                  </label>
                  <select
                    id="input-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value as ChargingStation['city'])}
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                  >
                    <option value="Lahore">Lahore</option>
                    <option value="Islamabad">Islamabad</option>
                    <option value="Karachi">Karachi</option>
                    <option value="Motorway M-2">Motorway M-2</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="input-address" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                  Street Address / Motorway Marker
                </label>
                <input
                  id="input-address"
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, sector, or M-2 service area"
                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                />
              </div>
            </div>

            {/* Step 2: Hardware & Pricing */}
            <div className="flex flex-col gap-gutter-md">
              <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-100 dark:border-slate-800">
                2. Charger Hardware &amp; Tariff
              </h2>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-slate-900 dark:text-slate-100">Supported Connectors</span>
                <div className="flex flex-wrap gap-gutter-sm">
                  {(
                    [
                      { val: 'GB/T', icon: 'ev_station', label: 'GB/T (BYD / Deepal)' },
                      { val: 'CCS2', icon: 'electrical_services', label: 'CCS2 (MG / Audi)' },
                      { val: 'Type 2', icon: 'power', label: 'Type 2 AC' },
                    ] as const
                  ).map((item) => {
                    const active = connectors.includes(item.val);
                    return (
                      <button
                        key={item.val}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleConnector(item.val)}
                        className={`inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded-full border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary'
                            : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <MaterialIcon name={item.icon} className="text-[16px]" />
                        <span className="font-label text-label-md">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="input-kw" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    Max Power (kW)
                  </label>
                  <select
                    id="input-kw"
                    value={kw}
                    onChange={(e) => setKw(Number(e.target.value))}
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                  >
                    <option value={22}>22 kW AC</option>
                    <option value={60}>60 kW DC</option>
                    <option value={90}>90 kW DC</option>
                    <option value={120}>120 kW DC</option>
                    <option value={150}>150 kW DC</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="input-bays" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    Charging Bays
                  </label>
                  <select
                    id="input-bays"
                    value={bays}
                    onChange={(e) => setBays(Number(e.target.value))}
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                  >
                    <option value={2}>2 Bays</option>
                    <option value={4}>4 Bays</option>
                    <option value={6}>6 Bays</option>
                    <option value={8}>8 Bays</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="input-rate" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    Tariff (PKR / kWh)
                  </label>
                  <input
                    id="input-rate"
                    type="number"
                    min={40}
                    max={250}
                    value={rate}
                    onChange={(e) => setRate(Number(e.target.value))}
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                  />
                </div>
              </div>
            </div>

            {/* Step 3: Load-Shedding Backup & Host Info */}
            <div className="flex flex-col gap-gutter-md">
              <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-100 dark:border-slate-800">
                3. Load-Shedding Protection &amp; Host Contact
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <button
                  type="button"
                  aria-pressed={backup}
                  onClick={() => setBackup(true)}
                  className={`text-left rounded-md border p-gutter-md flex items-start gap-gutter-sm transition-colors cursor-pointer ${
                    backup
                      ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60'
                      : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <MaterialIcon name="solar_power" className="text-[20px] text-emerald-brand dark:text-dark-primary mt-0.5" />
                  <div className="flex flex-col">
                    <span className="font-label text-label-lg text-slate-900 dark:text-slate-100">Solar / Gen Backup</span>
                    <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      Stays online during WAPDA/LESCO outages
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  aria-pressed={!backup}
                  onClick={() => setBackup(false)}
                  className={`text-left rounded-md border p-gutter-md flex items-start gap-gutter-sm transition-colors cursor-pointer ${
                    !backup
                      ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60'
                      : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <MaterialIcon name="bolt" className="text-[20px] text-slate-600 dark:text-slate-400 mt-0.5" />
                  <div className="flex flex-col">
                    <span className="font-label text-label-lg text-slate-900 dark:text-slate-100">Grid Supply Only</span>
                    <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      Standard utility feeder without backup
                    </span>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-1">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="input-host" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    Operator / Business Name
                  </label>
                  <input
                    id="input-host"
                    type="text"
                    required
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder="Company or property owner"
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="input-phone" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    WhatsApp / Phone Number
                  </label>
                  <input
                    id="input-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 3XX XXXXXXX"
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                  />
                </div>
              </div>
            </div>

            {/* Step 4: Direct-to-Station Settlement Account */}
            <div className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                  4. Direct Station Payout Account
                </h2>
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                  {driver.vendorProfile
                    ? 'Pre-filled from your Vendor Onboarding Profile'
                    : 'Driver payments settle directly here'}
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-slate-900 dark:text-slate-100">Settlement Channel</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                  {(
                    [
                      { id: 'Raast', label: 'Raast ID', icon: 'account_balance_wallet' },
                      { id: 'IBAN', label: 'Bank IBAN', icon: 'account_balance' },
                      { id: 'JazzCash', label: 'JazzCash', icon: 'smartphone' },
                      { id: 'Easypaisa', label: 'Easypaisa', icon: 'payments' },
                    ] as const
                  ).map((method) => {
                    const active = payoutMethod === method.id;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setPayoutMethod(method.id);
                          if (method.id === 'IBAN' && accountNumber.startsWith('+92')) {
                            setAccountNumber('PK36HABB0001234567890123');
                          } else if (method.id !== 'IBAN' && accountNumber.startsWith('PK')) {
                            setAccountNumber(phone || '+92 300 8421950');
                          }
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 px-gutter-sm py-2 rounded border transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary'
                            : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <MaterialIcon name={method.icon} className="text-[16px]" />
                        <span className="font-label text-label-md">{method.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="input-acct-title" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    Account Title
                  </label>
                  <input
                    id="input-acct-title"
                    type="text"
                    required
                    value={accountTitle}
                    onChange={(e) => setAccountTitle(e.target.value)}
                    placeholder="Legal business or owner title"
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                  />
                </div>

                {payoutMethod === 'IBAN' ? (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="input-bank-name" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                      Bank Name
                    </label>
                    <input
                      id="input-bank-name"
                      type="text"
                      required
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. HBL, Meezan Bank, UBL"
                      className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                    />
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="input-acct-num" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                      {payoutMethod === 'Raast' ? 'Raast ID / Mobile Number' : `${payoutMethod} Account Number`}
                    </label>
                    <input
                      id="input-acct-num"
                      type="text"
                      required
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="+92 3XX XXXXXXX"
                      className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                    />
                  </div>
                )}
              </div>

              {payoutMethod === 'IBAN' && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="input-acct-iban" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                    24-Digit Pakistan IBAN
                  </label>
                  <input
                    id="input-acct-iban"
                    type="text"
                    required
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value.toUpperCase())}
                    placeholder="PK36HABB0001234567890123"
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                  />
                </div>
              )}

              <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                Full account numbers are stored securely for settlement only. Drivers see{' '}
                <span className="font-mono text-slate-900 dark:text-slate-100">{maskedPayoutPreview}</span> on checkout receipts.
              </p>
            </div>

            {/* Submit Row */}
            <div className="flex flex-col gap-gutter-md pt-2">
              {!driver.signedIn && (
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md flex flex-wrap items-center justify-between gap-3">
                  <span className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                    Sign in or register as a Station Vendor in Account to publish this charger.
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('account')}
                    className="px-gutter-md py-1.5 rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary hover:bg-slate-800 dark:hover:bg-emerald-500 font-label text-label-md whitespace-nowrap cursor-pointer"
                  >
                    Open Account
                  </button>
                </div>
              )}

              {submitError && (
                <div
                  role="alert"
                  className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-gutter-md font-body text-body-sm text-light-on-error-container dark:text-red-200"
                >
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !driver.signedIn}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary hover:bg-light-primary-container dark:hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 cursor-pointer"
              >
                <MaterialIcon name="publish" className="text-[18px]" />
                <span className="font-label text-label-lg">
                  {submitting ? 'Publishing Station...' : 'Submit Charger for Verification'}
                </span>
              </button>

              {submittedStationId && (
                <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
                  <div className="flex items-center gap-gutter-sm">
                    <MaterialIcon
                      name={isAdmin ? 'check_circle' : 'pending_actions'}
                      filled
                      className="text-[20px] text-emerald-brand dark:text-dark-primary shrink-0"
                    />
                    <div className="flex flex-col">
                      <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                        {isAdmin ? 'Approved & Published Live' : 'Submitted for Master Admin Approval'}
                      </span>
                      <span className="font-body text-body-sm text-slate-700 dark:text-slate-300">
                        {isAdmin
                          ? 'Verified by Master Administration and published to the live locator map.'
                          : 'Submitted to the Master Administrator review queue. Your charger will appear on the public Locator map once accepted.'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums">
                      {submittedCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate('partner')}
                      className="px-gutter-md py-1.5 rounded border border-emerald-border dark:border-emerald-800 bg-light-surface dark:bg-slate-900 text-light-primary dark:text-dark-primary font-label text-label-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Manage Payouts
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(isAdmin ? 'locator' : 'station', submittedStationId)
                      }
                      className="px-gutter-md py-1.5 rounded bg-light-primary dark:bg-emerald-600 text-light-on-primary font-label text-label-md hover:bg-light-primary-container dark:hover:bg-emerald-500 cursor-pointer"
                    >
                      {isAdmin ? 'View on Map' : 'View Station Preview'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </form>

          {/* Right Column: Live Station Card Preview & Revenue Estimator */}
          <aside aria-label="Live Listing Preview" className="lg:sticky lg:top-24 flex flex-col gap-gutter-lg">
            {/* Live Card Preview */}
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">Live Driver Map Preview</span>
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">Auto-synced</span>
              </div>

              <article className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-950 p-gutter-lg flex flex-col gap-gutter-md shadow-sm">
                <header className="flex items-start justify-between gap-gutter-md">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2 text-label-sm font-label flex-wrap">
                      <span className="text-slate-600 dark:text-slate-400">{city}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary">
                        <MaterialIcon name="verified" filled className="text-[16px] text-emerald-brand dark:text-dark-primary" />
                        <span>{isAdmin ? 'Master Approved' : 'Pending Master Review'}</span>
                      </span>
                    </div>
                    <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">
                      {name || 'Your Station Name'}
                    </h3>
                    <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      {address || 'Station address'}
                    </p>
                  </div>
                  <span className="font-mono text-mono-md px-2.5 py-1 rounded-full bg-slate-900 dark:bg-emerald-600 text-light-on-primary tabular-nums shrink-0">
                    {kw} kW
                  </span>
                </header>

                <div className="flex flex-wrap items-center gap-gutter-sm">
                  {connectors.map((c) => (
                    <span
                      key={c}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <span className="font-mono text-mono-md">{c}</span>
                      <span className="font-label text-label-md text-light-primary dark:text-dark-primary tabular-nums">
                        {perConn}/{perConn} free
                      </span>
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-gutter-sm pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      backup ? 'text-light-primary dark:text-dark-primary' : 'text-amber-warning dark:text-amber-300'
                    }`}
                  >
                    <MaterialIcon name={backup ? 'solar_power' : 'power_off'} className="text-[16px]" />
                    <span className="font-label text-label-md">
                      {backup ? 'Solar + Gen Backup · Load-Shedding Proof' : 'Grid Supply Only'}
                    </span>
                  </span>
                  <span className="font-mono text-mono-md text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                    PKR {rate || 0}/kWh
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2">
                  <span className="font-label text-label-sm text-slate-600 dark:text-slate-400">Direct Payout</span>
                  <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary">{maskedPayoutPreview}</span>
                </div>
              </article>
            </div>

            {/* Revenue Estimator Card */}
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-title text-title-md text-slate-900 dark:text-slate-100">Estimated Monthly Payout</h3>
                <MaterialIcon name="payments" className="text-[20px] text-emerald-brand dark:text-dark-primary" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-display-md-mobile text-light-primary dark:text-dark-primary tabular-nums">
                  PKR {monthlyEstimate.toLocaleString('en-US')}
                </span>
                <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">/ month</span>
              </div>
              <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                Based on 3.5 charging sessions per bay daily (avg. 30 kWh/session). Every completed session
                settles directly to <strong className="text-slate-900 dark:text-slate-100">{maskedPayoutPreview}</strong>.
              </p>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
