import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EvTypeModelSelector } from '../components/EvTypeModelSelector';
import { MaterialIcon, ThemeToggleButton, VoltPakLogo } from '../components/VoltPakBrand';
import { formatMaskedPayoutLabel, useVoltPak } from '../context/VoltPakContext';
import { PAKISTAN_EV_MODELS } from '../data/pakistanEvCatalog';
import {
  ChargingStation,
  CustomerAccountType,
  PayoutMethod,
  RegistrationOnboardingInput,
} from '../types/voltpak';
import { normalizeAndValidateMobilePhone, validatePermanentEmail } from '../utils/emailSecurity';

const CITY_OPTIONS: ChargingStation['city'][] = ['Lahore', 'Islamabad', 'Karachi', 'Motorway M-2'];

const PAYOUT_CHANNELS: Array<{ id: PayoutMethod; label: string; icon: string }> = [
  { id: 'Raast', label: 'Raast ID', icon: 'account_balance_wallet' },
  { id: 'IBAN', label: 'Bank IBAN', icon: 'account_balance' },
  { id: 'JazzCash', label: 'JazzCash', icon: 'smartphone' },
  { id: 'Easypaisa', label: 'Easypaisa', icon: 'payments' },
];

export function AuthScreen() {
  const {
    route,
    navigate,
    driver,
    isAdmin,
    postAuthRoute,
    setPostAuthRoute,
    authReady,
    authError,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    completeOnboarding,
    sendVerificationEmailLink,
    refreshEmailVerificationStatus,
    sendMobileOtp,
    verifyMobileOtp,
    signOutDriver,
    requireVerificationGate,
    updatePrimaryVehicle,
  } = useVoltPak();

  const [mode, setMode] = useState<'signin' | 'register'>(route === 'register' ? 'register' : 'signin');
  const [accountType, setAccountType] = useState<CustomerAccountType>(
    postAuthRoute === 'host' || postAuthRoute === 'partner' ? 'vendor' : 'driver'
  );

  // Sign-In state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Registration & Onboarding shared fields
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [homeCity, setHomeCity] = useState<ChargingStation['city']>('Lahore');
  const [primaryVehicle, setPrimaryVehicle] = useState<string>(PAKISTAN_EV_MODELS[0].storedValue);

  // Vendor-specific onboarding fields
  const [businessName, setBusinessName] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('Raast');
  const [bankName, setBankName] = useState('HBL');
  const [accountTitle, setAccountTitle] = useState('');
  const [accountNumber, setAccountNumber] = useState('');

  // Email + Mobile Verification Setup state
  const [verifyPhoneInput, setVerifyPhoneInput] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [emailCooldownSec, setEmailCooldownSec] = useState(0);
  const [smsCooldownSec, setSmsCooldownSec] = useState(0);
  const [verifyBusy, setVerifyBusy] = useState<'email-check' | 'email-send' | 'sms-send' | 'sms-verify' | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [phoneSetupRequired, setPhoneSetupRequired] = useState(false);
  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);

  // Signed-in upgrade-to-vendor state
  const [showVendorUpgrade, setShowVendorUpgrade] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [upgradeSuccess, setUpgradeSuccess] = useState(false);

  useEffect(() => {
    if (driver.phone && !verifyPhoneInput) {
      setVerifyPhoneInput(driver.phone);
    }
  }, [driver.phone, verifyPhoneInput]);

  useEffect(() => {
    if (emailCooldownSec <= 0) return;
    const t = window.setTimeout(() => setEmailCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [emailCooldownSec]);

  useEffect(() => {
    if (smsCooldownSec <= 0) return;
    const t = window.setTimeout(() => setSmsCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [smsCooldownSec]);

  const regEmailCheck = useMemo(
    () => (regEmail.includes('@') ? validatePermanentEmail(regEmail) : null),
    [regEmail]
  );
  const regPhoneCheck = useMemo(
    () => (phone.trim().length >= 5 ? normalizeAndValidateMobilePhone(phone) : null),
    [phone]
  );

  useEffect(() => {
    if (route === 'register') {
      setMode('register');
      if (postAuthRoute === 'host' || postAuthRoute === 'partner') {
        setAccountType('vendor');
      } else {
        setAccountType('driver');
      }
    } else if (route === 'auth') {
      setMode('signin');
    }
    setLocalError(null);
  }, [route, postAuthRoute]);

  const switchMode = (nextMode: 'signin' | 'register') => {
    setMode(nextMode);
    setLocalError(null);
    if (route !== 'account') {
      navigate(nextMode === 'register' ? 'register' : 'auth');
    }
  };

  const validateOnboarding = (requireAll = true): { payload?: RegistrationOnboardingInput; error?: string } => {
    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();

    if (requireAll && cleanName.length < 2) {
      return { error: 'Please enter your full name (at least 2 characters).' };
    }
    if (requireAll || cleanPhone.length > 0) {
      const phoneCheck = normalizeAndValidateMobilePhone(cleanPhone);
      if (!phoneCheck.valid) {
        return { error: phoneCheck.error ?? 'Please enter a valid mobile number for SMS OTP verification.' };
      }
    }

    const normalizedPhone = cleanPhone.length > 0 ? normalizeAndValidateMobilePhone(cleanPhone).e164 : '';

    if (accountType === 'vendor') {
      const cleanBiz = businessName.trim();
      const cleanTitle = (accountTitle || cleanBiz).trim();
      const cleanNumber = accountNumber.trim();
      if (cleanBiz.length < 2) {
        return { error: 'Please enter your Charging Station / Business Name.' };
      }
      if (cleanTitle.length < 2 || cleanNumber.length < 5) {
        return {
          error: 'Please enter your direct settlement Account Title and Raast ID / IBAN / Wallet number.',
        };
      }
      if (payoutMethod === 'IBAN' && bankName.trim().length < 2) {
        return { error: 'Please enter the bank name for your IBAN payout account.' };
      }
      return {
        payload: {
          accountType: 'vendor',
          fullName: cleanName || cleanBiz,
          phone: normalizedPhone,
          homeCity,
          primaryVehicle,
          businessName: cleanBiz,
          payoutMethod,
          bankName: payoutMethod === 'IBAN' ? bankName.trim() : '',
          accountTitle: cleanTitle,
          accountNumber: cleanNumber,
        },
      };
    }

    return {
      payload: {
        accountType: 'driver',
        fullName: cleanName || 'Voltra Driver',
        phone: normalizedPhone,
        homeCity,
        primaryVehicle,
      },
    };
  };

  const routeAfterSignIn = (fallback: 'locator' | 'account' | 'partner' | 'host') => {
    const target = postAuthRoute;
    setPostAuthRoute(null);
    if (target && target !== 'landing' && target !== 'auth' && target !== 'register') {
      navigate(target);
      return;
    }
    navigate(fallback);
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setBusy(true);
    const res = await signInWithEmail({ email: loginEmail.trim(), password: loginPassword });
    setBusy(false);
    if (res.success) {
      routeAfterSignIn(res.accountType === 'vendor' ? 'partner' : 'locator');
    } else if (res.error) {
      setLocalError(res.error);
    }
  };

  const handleSignInGoogle = async () => {
    setLocalError(null);
    setBusy(true);
    const res = await signInWithGoogle();
    setBusy(false);
    if (res.success) {
      if (!res.verificationPending) {
        routeAfterSignIn(res.accountType === 'vendor' ? 'partner' : 'locator');
      }
    } else if (res.error) {
      setLocalError(res.error);
    }
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setVerifyNotice(null);
    const check = validateOnboarding(true);
    if (check.error || !check.payload) {
      setLocalError(check.error ?? 'Please fill in all onboarding fields.');
      return;
    }
    const emailCheck = validatePermanentEmail(regEmail);
    if (!emailCheck.valid) {
      setLocalError(emailCheck.error ?? 'Please enter a valid permanent email address.');
      return;
    }
    if (regPassword.length < 6) {
      setLocalError('Password must be at least 6 characters long.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setLocalError('Passwords do not match. Please re-enter to confirm.');
      return;
    }

    setBusy(true);
    const res = await registerWithEmail({
      email: emailCheck.normalizedEmail,
      password: regPassword,
      onboarding: check.payload,
    });
    setBusy(false);
    if (res.success) {
      setVerifyPhoneInput(check.payload.phone);
      setVerifyNotice(
        `Account created! A verification link was sent to ${emailCheck.normalizedEmail}. Complete Email & Mobile OTP verification below to unlock Voltra.`
      );
      if (!res.verificationPending) {
        routeAfterSignIn(check.payload.accountType === 'vendor' ? 'host' : 'locator');
      }
    } else if (res.error) {
      setLocalError(res.error);
    }
  };

  const handleGoogleRegister = async () => {
    setLocalError(null);
    setVerifyNotice(null);
    const check = validateOnboarding(accountType === 'vendor');
    if (check.error || !check.payload) {
      setLocalError(check.error ?? 'Please complete the required onboarding details first.');
      return;
    }
    setBusy(true);
    const res = await signInWithGoogle(check.payload);
    setBusy(false);
    if (res.success) {
      if (check.payload.phone) {
        setVerifyPhoneInput(check.payload.phone);
      }
      if (!res.verificationPending) {
        routeAfterSignIn(check.payload.accountType === 'vendor' ? 'host' : 'locator');
      } else {
        setVerifyNotice(
          'Email verified via Google! Complete Mobile Number SMS verification below to activate your account.'
        );
      }
    } else if (res.error) {
      setLocalError(res.error);
    }
  };

  const handleResendVerificationEmail = async () => {
    setLocalError(null);
    setVerifyNotice(null);
    setVerifyBusy('email-send');
    const res = await sendVerificationEmailLink();
    setVerifyBusy(null);
    if (!res.success) {
      setLocalError(res.error ?? 'Could not send verification email.');
      return;
    }
    setEmailCooldownSec(60);
    setVerifyNotice(`Verification link re-sent to ${driver.email}. Check your Inbox or Spam folder.`);
  };

  const handleCheckEmailVerification = async () => {
    setLocalError(null);
    setVerifyNotice(null);
    setVerifyBusy('email-check');
    const res = await refreshEmailVerificationStatus();
    setVerifyBusy(null);
    if (!res.success) {
      setLocalError(res.error ?? 'Email not verified yet.');
      return;
    }
    setVerifyNotice('Email verified successfully!');
  };

  const handleSendSmsOtp = async () => {
    setLocalError(null);
    setVerifyNotice(null);
    setPhoneSetupRequired(false);
    const container = recaptchaContainerRef.current;
    if (!container) {
      setLocalError('Verification widget not ready. Please try again.');
      return;
    }
    const candidatePhone = verifyPhoneInput.trim() || driver.phone;
    setVerifyBusy('sms-send');
    const res = await sendMobileOtp({ phone: candidatePhone, recaptchaContainer: container });
    setVerifyBusy(null);
    if (!res.success) {
      if (res.setupRequired) {
        setPhoneSetupRequired(true);
      }
      setLocalError(res.error ?? 'Could not send SMS OTP.');
      return;
    }
    if (res.normalizedPhone) {
      setVerifyPhoneInput(res.normalizedPhone);
    }
    setOtpSent(true);
    setSmsCooldownSec(60);
    setVerifyNotice(`6-digit SMS verification code sent to ${res.normalizedPhone ?? candidatePhone}.`);
  };

  const handleConfirmSmsOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setVerifyNotice(null);
    setVerifyBusy('sms-verify');
    const res = await verifyMobileOtp(otpCode);
    setVerifyBusy(null);
    if (!res.success) {
      setLocalError(res.error ?? 'Could not verify SMS OTP code.');
      return;
    }
    setOtpSent(false);
    setOtpCode('');
    setVerifyNotice('Mobile number verified!');
  };

  const handleUpgradeToVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleanBiz = businessName.trim();
    const cleanTitle = (accountTitle || cleanBiz).trim();
    const cleanNumber = accountNumber.trim();
    const cleanPhone = (phone || driver.phone || '').trim();

    if (cleanBiz.length < 2 || cleanPhone.length < 5 || cleanTitle.length < 2 || cleanNumber.length < 5) {
      setLocalError('Enter business name, contact phone, settlement account title, and Raast/IBAN number.');
      return;
    }
    setBusy(true);
    const res = await completeOnboarding({
      accountType: 'vendor',
      fullName: driver.name,
      phone: cleanPhone,
      homeCity,
      primaryVehicle: driver.primaryVehicle,
      businessName: cleanBiz,
      payoutMethod,
      bankName: payoutMethod === 'IBAN' ? bankName.trim() : '',
      accountTitle: cleanTitle,
      accountNumber: cleanNumber,
    });
    setBusy(false);
    if (!res.success) {
      setLocalError(res.error ?? 'Could not save Station Vendor onboarding.');
      return;
    }
    setUpgradeSuccess(true);
    setShowVendorUpgrade(false);
  };

  const handleVehicleChange = async (vehicle: string) => {
    setSavingVehicle(true);
    await updatePrimaryVehicle(vehicle);
    setSavingVehicle(false);
  };

  const displayError = localError || authError;
  const isVendorMode = mode === 'register' && accountType === 'vendor';
  const showVerificationSetup = requireVerificationGate;
  const emailVerifiedDone = Boolean(driver.emailVerified || driver.verified);
  const phoneVerifiedDone = Boolean(driver.phoneVerified);
  const verifiedStepsCount = (emailVerifiedDone ? 1 : 0) + (phoneVerifiedDone ? 1 : 0);

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[42%_58%] bg-slate-50 dark:bg-slate-950">
      {/* Left Brand & Role-Adaptive Panel */}
      <aside className="bg-slate-900 dark:bg-[#0B1220] dark:border-r dark:border-slate-800 text-light-on-primary p-8 sm:p-10 flex flex-col justify-between gap-8">
        <VoltPakLogo dark />

        <div className="flex flex-col gap-gutter-lg max-w-md">
          <span className="font-label text-label-sm text-dark-primary">
            {showVerificationSetup
              ? 'Account Security Verification'
              : isVendorMode
                ? 'Voltra Station Partner Onboarding'
                : 'Pakistan EV Charging Network'}
          </span>
          <h1 className="font-headline text-display-md-mobile sm:text-display-md text-light-on-primary text-balance">
            {showVerificationSetup
              ? 'Verify your email and mobile number to activate.'
              : isVendorMode
                ? 'Monetize your EV chargers with instant direct payouts.'
                : 'Charge across Pakistan without range anxiety.'}
          </h1>
          <p className="font-body text-body-md text-slate-300 text-pretty">
            {showVerificationSetup
              ? 'Every newly registered EV Driver and Station Vendor verifies both a permanent email address and a mobile number via SMS OTP to protect bay reservations and Raast payouts.'
              : isVendorMode
                ? 'Onboard as a Charging Station Vendor to list DC/AC bays on the national locator and settle every charging session directly to your Raast, IBAN, JazzCash, or Easypaisa account.'
                : 'Reserve 150 kW DC fast bays on the M-2 Motorway, match GB/T and CCS2 connectors to your EV, and verify solar + generator load-shedding protection.'}
          </p>

          <div className="flex flex-col gap-gutter-sm pt-2">
            {showVerificationSetup ? (
              <>
                <div className="flex items-center gap-gutter-sm text-slate-200">
                  <MaterialIcon name="block" className="text-[18px] text-dark-primary" />
                  <span className="font-body text-body-sm">
                    Temporary &amp; disposable email domains are automatically blocked
                  </span>
                </div>
                <div className="flex items-center gap-gutter-sm text-slate-200">
                  <MaterialIcon name="mark_email_read" className="text-[18px] text-dark-primary" />
                  <span className="font-body text-body-sm">
                    Permanent inbox verification protects wallet recovery &amp; receipts
                  </span>
                </div>
                <div className="flex items-center gap-gutter-sm text-slate-200">
                  <MaterialIcon name="sms" className="text-[18px] text-dark-primary" />
                  <span className="font-body text-body-sm">
                    SMS OTP mobile verification secures 4-digit bay hold &amp; payout access
                  </span>
                </div>
              </>
            ) : isVendorMode ? (
              <>
                <div className="flex items-center gap-gutter-sm text-slate-200">
                  <MaterialIcon name="ev_station" className="text-[18px] text-dark-primary" />
                  <span className="font-body text-body-sm">
                    Zero listing fee for plazas, fuel pumps &amp; motorway hubs
                  </span>
                </div>
                <div className="flex items-center gap-gutter-sm text-slate-200">
                  <MaterialIcon name="account_balance_wallet" className="text-[18px] text-dark-primary" />
                  <span className="font-body text-body-sm">
                    Direct payouts via Raast, Pakistan IBAN, JazzCash or Easypaisa
                  </span>
                </div>
                <div className="flex items-center gap-gutter-sm text-slate-200">
                  <MaterialIcon name="receipt_long" className="text-[18px] text-dark-primary" />
                  <span className="font-body text-body-sm">
                    Live Partner Portal settlement ledger &amp; marketplace lead tools
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-gutter-sm text-slate-200">
                  <MaterialIcon name="verified" className="text-[18px] text-dark-primary" />
                  <span className="font-body text-body-sm">
                    10-minute free bay holds &amp; extended arrival locks with QR start
                  </span>
                </div>
                <div className="flex items-center gap-gutter-sm text-slate-200">
                  <MaterialIcon name="solar_power" className="text-[18px] text-dark-primary" />
                  <span className="font-body text-body-sm">
                    Real-time solar &amp; backup generator load-shedding telemetry
                  </span>
                </div>
                <div className="flex items-center gap-gutter-sm text-slate-200">
                  <MaterialIcon name="payments" className="text-[18px] text-dark-primary" />
                  <span className="font-body text-body-sm">
                    Seamless PKR/kWh billing from your Raast-funded Voltra wallet
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        <p className="font-label text-label-sm text-slate-300">
          Islamabad · M-2 Corridor · Lahore · Karachi
        </p>
      </aside>

      {/* Right Auth & Role Onboarding Area */}
      <main className="flex flex-col justify-center items-center p-6 sm:p-8 bg-slate-50 dark:bg-slate-950">
        <div className="w-full max-w-lg flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between">
            {showVerificationSetup ? (
              <button
                type="button"
                onClick={() => void signOutDriver()}
                className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer"
              >
                <MaterialIcon name="logout" className="text-[18px]" />
                <span className="font-label text-label-md">Sign Out &amp; Use Another Account</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!driver.signedIn) {
                    setPostAuthRoute(null);
                  }
                  navigate(driver.signedIn ? 'locator' : 'landing');
                }}
                className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer"
              >
                <MaterialIcon name="arrow_back" className="text-[18px]" />
                <span className="font-label text-label-md">
                  {driver.signedIn ? 'Back to Locator' : 'Back to Home'}
                </span>
              </button>
            )}
            <ThemeToggleButton />
          </div>

          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-light-surface dark:bg-slate-900 p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            {!authReady ? (
              <div className="py-8 text-center font-body text-body-md text-slate-600 dark:text-slate-400">
                Checking your Voltra session...
              </div>
            ) : showVerificationSetup ? (
              <div className="flex flex-col gap-gutter-lg">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                      Registration Security Check · {verifiedStepsCount}/2 Verified
                    </span>
                    <h2 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                      Verify email &amp; mobile number
                    </h2>
                    <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                      Signed in as <strong className="text-slate-900 dark:text-slate-100">{driver.name}</strong> (
                      {driver.accountType === 'vendor' ? 'Station Vendor' : 'EV Driver'}). Complete both steps to
                      unlock Voltra.
                    </p>
                  </div>
                </div>

                {verifyNotice && (
                  <div
                    role="status"
                    className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-md font-label text-label-sm text-light-primary dark:text-dark-primary"
                  >
                    {verifyNotice}
                  </div>
                )}

                {displayError && (
                  <div
                    role="alert"
                    className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-gutter-md font-body text-body-sm text-light-on-error-container dark:text-red-200"
                  >
                    {displayError}
                  </div>
                )}

                {/* Step 1: Email Verification */}
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <MaterialIcon
                        name={emailVerifiedDone ? 'check_circle' : 'mark_email_unread'}
                        filled={emailVerifiedDone}
                        className={`text-[20px] shrink-0 ${
                          emailVerifiedDone
                            ? 'text-emerald-brand dark:text-dark-primary'
                            : 'text-amber-warning dark:text-amber-300'
                        }`}
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="font-label text-label-md text-slate-900 dark:text-slate-100">
                          1. Permanent Email Verification
                        </span>
                        <span className="font-mono text-label-sm text-slate-600 dark:text-slate-400 truncate">
                          {driver.email}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`font-label text-label-sm ${
                        emailVerifiedDone
                          ? 'text-emerald-brand dark:text-dark-primary'
                          : 'text-amber-warning dark:text-amber-300'
                      }`}
                    >
                      {emailVerifiedDone ? 'Verified' : 'Pending Verification'}
                    </span>
                  </div>

                  {!emailVerifiedDone && (
                    <div className="flex flex-col gap-2.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                      <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                        Open the verification link sent to your email inbox (check Spam/Junk if needed), then tap
                        Check Email Status below.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={verifyBusy !== null}
                          onClick={() => void handleCheckEmailVerification()}
                          className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 font-label text-label-sm cursor-pointer"
                        >
                          {verifyBusy === 'email-check' ? 'Checking...' : "I've Verified — Check Status"}
                        </button>
                        <button
                          type="button"
                          disabled={verifyBusy !== null || emailCooldownSec > 0}
                          onClick={() => void handleResendVerificationEmail()}
                          className="px-3.5 py-2 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 font-label text-label-sm cursor-pointer"
                        >
                          {verifyBusy === 'email-send'
                            ? 'Sending...'
                            : emailCooldownSec > 0
                              ? `Resend (${emailCooldownSec}s)`
                              : 'Resend Verification Email'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Step 2: Mobile Number Verification (SMS OTP) */}
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <MaterialIcon
                        name={phoneVerifiedDone ? 'check_circle' : 'smartphone'}
                        filled={phoneVerifiedDone}
                        className={`text-[20px] shrink-0 ${
                          phoneVerifiedDone
                            ? 'text-emerald-brand dark:text-dark-primary'
                            : 'text-amber-warning dark:text-amber-300'
                        }`}
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="font-label text-label-md text-slate-900 dark:text-slate-100">
                          2. Mobile Number SMS Verification
                        </span>
                        <span className="font-mono text-label-sm text-slate-600 dark:text-slate-400 truncate">
                          {verifyPhoneInput || driver.phone || 'Enter +92 3XX XXXXXXX'}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`font-label text-label-sm ${
                        phoneVerifiedDone
                          ? 'text-emerald-brand dark:text-dark-primary'
                          : 'text-amber-warning dark:text-amber-300'
                      }`}
                    >
                      {phoneVerifiedDone ? 'Verified' : 'Pending SMS OTP'}
                    </span>
                  </div>

                  {!phoneVerifiedDone && (
                    <div className="flex flex-col gap-3 pt-1 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="tel"
                          aria-label="Mobile number for SMS OTP"
                          value={verifyPhoneInput}
                          onChange={(e) => setVerifyPhoneInput(e.target.value)}
                          placeholder="+92 300 1234567"
                          className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                        />
                        <button
                          type="button"
                          disabled={verifyBusy !== null || smsCooldownSec > 0}
                          onClick={() => void handleSendSmsOtp()}
                          className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 font-label text-label-sm whitespace-nowrap cursor-pointer"
                        >
                          {verifyBusy === 'sms-send'
                            ? 'Sending SMS...'
                            : smsCooldownSec > 0
                              ? `Resend (${smsCooldownSec}s)`
                              : otpSent
                                ? 'Resend SMS OTP'
                                : 'Send SMS Code'}
                        </button>
                      </div>

                      {otpSent && (
                        <form onSubmit={(e) => void handleConfirmSmsOtp(e)} className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            aria-label="6-digit SMS verification code"
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="Enter 6-digit OTP"
                            className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-md font-mono tracking-widest text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                          />
                          <button
                            type="submit"
                            disabled={verifyBusy !== null || otpCode.length !== 6}
                            className="px-4 py-2 rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-60 font-label text-label-sm whitespace-nowrap cursor-pointer"
                          >
                            {verifyBusy === 'sms-verify' ? 'Verifying...' : 'Verify Mobile OTP'}
                          </button>
                        </form>
                      )}

                      {phoneSetupRequired && (
                        <div className="rounded border border-amber-warning/40 dark:border-amber-700/60 bg-amber-soft dark:bg-amber-950/40 p-3 flex flex-col gap-1 text-body-sm text-slate-800 dark:text-amber-100">
                          <span className="font-label text-label-sm">
                            Firebase Console Phone Auth Setup Checklist
                          </span>
                          <span>
                            1. Open Firebase Console → <strong>Authentication → Sign-in method</strong> and enable{' '}
                            <strong>Phone</strong>.
                          </span>
                          <span>
                            2. Under <strong>Authentication → Settings → Authorized domains</strong>, add{' '}
                            <code className="font-mono">{window.location.hostname}</code>.
                          </span>
                          <span>
                            3. For QA without SMS billing, add your number under{' '}
                            <strong>Phone numbers for testing</strong> in Firebase Console.
                          </span>
                        </div>
                      )}

                      <div ref={recaptchaContainerRef} id="voltra-phone-recaptcha" />
                    </div>
                  )}
                </div>

                {emailVerifiedDone && phoneVerifiedDone && (
                  <button
                    type="button"
                    onClick={() => routeAfterSignIn(driver.accountType === 'vendor' ? 'host' : 'locator')}
                    className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg cursor-pointer"
                  >
                    Enter Voltra Network →
                  </button>
                )}
              </div>
            ) : driver.signedIn ? (
              <div className="flex flex-col gap-gutter-lg">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-gutter-md">
                    <div className="w-12 h-12 rounded-full bg-slate-900 dark:bg-emerald-950 dark:border dark:border-emerald-700/70 text-light-on-primary dark:text-dark-primary flex items-center justify-center font-headline text-headline-md shrink-0">
                      {driver.initials}
                    </div>
                    <div className="flex flex-col">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        {driver.accountType === 'vendor' ? 'Charging Station Vendor' : 'EV Driver Account'}
                      </span>
                      <h2 className="font-headline text-headline-md text-slate-900 dark:text-slate-100">
                        {driver.vendorProfile?.businessName || driver.name}
                      </h2>
                      <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                        {driver.email}
                        {driver.homeCity ? ` · ${driver.homeCity}` : ''}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span
                          className={`inline-flex items-center gap-1 font-label text-[11px] ${
                            emailVerifiedDone
                              ? 'text-emerald-brand dark:text-dark-primary'
                              : 'text-amber-warning dark:text-amber-300'
                          }`}
                        >
                          <MaterialIcon name={emailVerifiedDone ? 'verified' : 'schedule'} className="text-[14px]" />
                          <span>{emailVerifiedDone ? 'Email Verified' : 'Email Unverified'}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-label text-[11px] ${
                            phoneVerifiedDone
                              ? 'text-emerald-brand dark:text-dark-primary'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <MaterialIcon name={phoneVerifiedDone ? 'verified' : 'smartphone'} className="text-[14px]" />
                          <span>{phoneVerifiedDone ? 'Mobile Verified' : 'Mobile Unverified'}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {upgradeSuccess && (
                  <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-md font-label text-label-md text-light-primary dark:text-dark-primary">
                    Station Vendor profile &amp; direct settlement account saved.
                  </div>
                )}

                {driver.accountType === 'vendor' && driver.vendorProfile ? (
                  <div className="rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 p-gutter-md flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                      Default Direct Settlement Account
                    </span>
                    <span className="font-title text-title-md text-slate-900 dark:text-slate-100">
                      {driver.vendorProfile.businessName} ({driver.vendorProfile.city})
                    </span>
                    <span className="font-mono text-mono-md text-slate-800 dark:text-slate-200">
                      {formatMaskedPayoutLabel(
                        driver.vendorProfile.defaultPayoutMethod,
                        driver.vendorProfile.defaultAccountNumber,
                        driver.vendorProfile.defaultBankName
                      )}{' '}
                      · {driver.vendorProfile.defaultAccountTitle}
                    </span>
                  </div>
                ) : (
                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md flex flex-col gap-2">
                    <span className="font-label text-label-md text-slate-900 dark:text-slate-100">
                      Primary Electric Vehicle
                    </span>
                    <EvTypeModelSelector
                      value={driver.primaryVehicle}
                      disabled={savingVehicle}
                      onChange={(val) => void handleVehicleChange(val)}
                      idPrefix="auth-signed-ev"
                      compact
                      showSpecsSummary
                    />
                  </div>
                )}

                {displayError && (
                  <div
                    role="alert"
                    className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-gutter-md font-body text-body-sm text-light-on-error-container dark:text-red-200"
                  >
                    {displayError}
                  </div>
                )}

                <div className="flex flex-col gap-gutter-sm">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => navigate('admin')}
                      className="w-full py-2.5 rounded bg-slate-900 dark:bg-emerald-600 text-light-on-primary hover:bg-slate-800 dark:hover:bg-emerald-500 transition-colors cursor-pointer"
                    >
                      <span className="font-label text-label-lg">Open Master Admin Console</span>
                    </button>
                  )}
                  {driver.accountType === 'vendor' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => navigate('partner')}
                        className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors cursor-pointer"
                      >
                        <span className="font-label text-label-lg">Open Vendor Portal &amp; Payouts</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('host')}
                        className="w-full py-2 rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary hover:bg-slate-50 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
                      >
                        <span className="font-label text-label-md">List a New Charging Station</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('account')}
                        className="w-full py-2 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        <span className="font-label text-label-md">Open Driver Wallet &amp; Sessions</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => navigate('account')}
                        className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors cursor-pointer"
                      >
                        <span className="font-label text-label-lg">Open Driver Account &amp; Wallet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLocalError(null);
                          setShowVendorUpgrade((v) => !v);
                        }}
                        className="w-full py-2 rounded border border-emerald-border dark:border-emerald-800 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary hover:bg-slate-50 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
                      >
                        <span className="font-label text-label-md">
                          {showVendorUpgrade ? 'Hide Station Vendor Form' : 'Onboard as Charging Station Vendor'}
                        </span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => void signOutDriver()}
                    className="w-full py-2 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    <span className="font-label text-label-md">Sign Out</span>
                  </button>
                </div>

                {showVendorUpgrade && driver.accountType !== 'vendor' && (
                  <form
                    onSubmit={(e) => void handleUpgradeToVendor(e)}
                    className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md flex flex-col gap-gutter-sm"
                  >
                    <span className="font-title text-title-md text-slate-900 dark:text-slate-100">
                      Station Vendor &amp; Direct Payout Setup
                    </span>
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Station / Business Name (e.g. Packages Energy Hub)"
                      className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                      <input
                        type="tel"
                        required
                        value={phone || driver.phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Business WhatsApp (+92 3XX...)"
                        className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                      />
                      <select
                        value={homeCity}
                        onChange={(e) => setHomeCity(e.target.value as ChargingStation['city'])}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100"
                      >
                        {CITY_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {PAYOUT_CHANNELS.map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setPayoutMethod(ch.id)}
                          className={`py-1.5 px-2 rounded border font-label text-label-sm cursor-pointer ${
                            payoutMethod === ch.id
                              ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60 text-light-primary dark:text-dark-primary'
                              : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {ch.label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                      <input
                        type="text"
                        required
                        value={accountTitle}
                        onChange={(e) => setAccountTitle(e.target.value)}
                        placeholder="Payout Account Title"
                        className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                      />
                      <input
                        type="text"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder={payoutMethod === 'IBAN' ? 'PK36HABB...' : 'Raast / Wallet #'}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                      />
                    </div>
                    {payoutMethod === 'IBAN' && (
                      <input
                        type="text"
                        required
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="Bank Name (e.g. HBL, Meezan Bank)"
                        className="rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md cursor-pointer"
                    >
                      {busy ? 'Saving Vendor Profile...' : 'Save & Activate Vendor Account'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-gutter-lg">
                {/* Mode Toggle Tabs: Sign In vs Register */}
                <div
                  role="tablist"
                  aria-label="Account authentication mode"
                  className="grid grid-cols-2 p-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signin'}
                    onClick={() => switchMode('signin')}
                    className={`py-2 rounded text-center font-label text-label-md transition-colors cursor-pointer ${
                      mode === 'signin'
                        ? 'bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'register'}
                    onClick={() => switchMode('register')}
                    className={`py-2 rounded text-center font-label text-label-md transition-colors cursor-pointer ${
                      mode === 'register'
                        ? 'bg-light-surface dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Register (Driver / Vendor)
                  </button>
                </div>

                {displayError && (
                  <div
                    role="alert"
                    className="rounded border border-light-error/40 dark:border-red-800 bg-light-error-container dark:bg-red-950/60 p-gutter-md font-body text-body-sm text-light-on-error-container dark:text-red-200"
                  >
                    {displayError}
                  </div>
                )}

                {mode === 'signin' ? (
                  <div className="flex flex-col gap-gutter-lg">
                    <div className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        Voltra Account · Sign In
                      </span>
                      <h2 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                        Sign in to your account
                      </h2>
                      <p className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                        Access your EV Driver wallet &amp; bay holds, or manage Charging Station listings and
                        direct Raast payouts.
                      </p>
                    </div>

                    <form onSubmit={(e) => void handleEmailSignIn(e)} className="flex flex-col gap-gutter-md">
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="login-email" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                          Email Address
                        </label>
                        <input
                          id="login-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="login-password" className="font-label text-label-md text-slate-900 dark:text-slate-100">
                          Password
                        </label>
                        <div className="relative flex items-center">
                          <input
                            id="login-password"
                            type={showLoginPw ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            placeholder="Enter your password"
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-3 pr-10 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand focus:ring-1 focus:ring-emerald-brand"
                          />
                          <button
                            type="button"
                            aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                            onClick={() => setShowLoginPw((v) => !v)}
                            className="absolute right-2.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                          >
                            <MaterialIcon
                              name={showLoginPw ? 'visibility_off' : 'visibility'}
                              className="text-[18px]"
                            />
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <span className="font-label text-label-lg">
                          {busy ? 'Signing In...' : 'Sign In'}
                        </span>
                      </button>
                    </form>

                    <div className="flex items-center gap-3">
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      <span className="font-label text-label-sm text-slate-500 dark:text-slate-400">or</span>
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSignInGoogle()}
                      className="w-full inline-flex items-center justify-center gap-3 py-2.5 px-4 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-emerald-brand transition-colors disabled:opacity-60 cursor-pointer shadow-sm"
                    >
                      <GoogleIcon />
                      <span className="font-label text-label-lg">
                        {busy ? 'Connecting Google Account...' : 'Continue with Google'}
                      </span>
                    </button>

                    <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md flex flex-wrap items-center justify-between gap-2">
                      <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                        New to Voltra as an EV Driver or Station Vendor?
                      </span>
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                      >
                        Create an Account →
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-gutter-lg">
                    <div className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        Voltra Account · Registration &amp; Role Onboarding
                      </span>
                      <h2 className="font-headline text-headline-lg text-slate-900 dark:text-slate-100">
                        Create your Voltra account
                      </h2>
                    </div>

                    {/* Step 1: Select Customer Type */}
                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-md text-slate-900 dark:text-slate-100">
                        1. Choose Your Account Type
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                        <button
                          type="button"
                          aria-pressed={accountType === 'driver'}
                          onClick={() => {
                            setAccountType('driver');
                            setLocalError(null);
                          }}
                          className={`text-left rounded-md border p-gutter-md flex items-start gap-gutter-sm transition-colors cursor-pointer ${
                            accountType === 'driver'
                              ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60 ring-1 ring-emerald-brand dark:ring-emerald-500'
                              : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                          }`}
                        >
                          <MaterialIcon
                            name="directions_car"
                            className={`text-[20px] mt-0.5 shrink-0 ${
                              accountType === 'driver' ? 'text-light-primary dark:text-dark-primary' : 'text-slate-600 dark:text-slate-400'
                            }`}
                          />
                          <div className="flex flex-col">
                            <span className="font-label text-label-lg text-slate-900 dark:text-slate-100">EV Driver</span>
                            <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                              Charge at hubs, reserve bays &amp; pay via Raast wallet
                            </span>
                          </div>
                        </button>

                        <button
                          type="button"
                          aria-pressed={accountType === 'vendor'}
                          onClick={() => {
                            setAccountType('vendor');
                            setLocalError(null);
                          }}
                          className={`text-left rounded-md border p-gutter-md flex items-start gap-gutter-sm transition-colors cursor-pointer ${
                            accountType === 'vendor'
                              ? 'border-emerald-brand dark:border-emerald-500 bg-emerald-soft dark:bg-emerald-950/60 ring-1 ring-emerald-brand dark:ring-emerald-500'
                              : 'border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                          }`}
                        >
                          <MaterialIcon
                            name="ev_station"
                            className={`text-[20px] mt-0.5 shrink-0 ${
                              accountType === 'vendor' ? 'text-light-primary dark:text-dark-primary' : 'text-slate-600 dark:text-slate-400'
                            }`}
                          />
                          <div className="flex flex-col">
                            <span className="font-label text-label-lg text-slate-900 dark:text-slate-100">Station Vendor</span>
                            <span className="font-body text-body-sm text-slate-600 dark:text-slate-400">
                              List charging stations &amp; receive direct session payouts
                            </span>
                          </div>
                        </button>
                      </div>
                    </div>

                    <form onSubmit={(e) => void handleEmailRegister(e)} className="flex flex-col gap-gutter-md">
                      {/* Step 2: Role-Specific Onboarding */}
                      <div className="flex flex-col gap-gutter-sm rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-gutter-md">
                        <span className="font-label text-label-md text-slate-900 dark:text-slate-100">
                          {accountType === 'vendor'
                            ? '2. Station Business & Direct Settlement Info'
                            : '2. Driver & Vehicle Onboarding'}
                        </span>

                        {accountType === 'vendor' && (
                          <div className="flex flex-col gap-1">
                            <label htmlFor="reg-biz" className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                              Charging Station / Company Name
                            </label>
                            <input
                              id="reg-biz"
                              type="text"
                              required
                              value={businessName}
                              onChange={(e) => setBusinessName(e.target.value)}
                              placeholder="e.g. Nishat Energy Charge Hub"
                              className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                            />
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                          <div className="flex flex-col gap-1">
                            <label htmlFor="reg-name" className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                              {accountType === 'vendor' ? 'Operator Contact Name' : 'Full Name'}
                            </label>
                            <input
                              id="reg-name"
                              type="text"
                              required
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              placeholder="e.g. Usman Tariq"
                              className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="reg-phone" className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                              {accountType === 'vendor' ? 'Business WhatsApp (+92)' : 'Mobile / WhatsApp (+92)'}
                            </label>
                            <input
                              id="reg-phone"
                              type="tel"
                              required
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              placeholder="+92 300 1234567"
                              className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                            />
                            {regPhoneCheck && !regPhoneCheck.valid && (
                              <span className="font-body text-[11px] text-red-600 dark:text-red-400">
                                {regPhoneCheck.error}
                              </span>
                            )}
                            {regPhoneCheck?.valid && (
                              <span className="font-mono text-[11px] text-emerald-brand dark:text-dark-primary">
                                SMS OTP target: {regPhoneCheck.display}
                              </span>
                            )}
                          </div>
                        </div>

                        {accountType === 'driver' ? (
                          <div className="flex flex-col gap-gutter-sm">
                            <div className="flex flex-col gap-1">
                              <label htmlFor="reg-city" className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                                Home City / Route
                              </label>
                              <select
                                id="reg-city"
                                value={homeCity}
                                onChange={(e) => setHomeCity(e.target.value as ChargingStation['city'])}
                                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100"
                              >
                                {CITY_OPTIONS.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <EvTypeModelSelector
                              value={primaryVehicle}
                              onChange={setPrimaryVehicle}
                              idPrefix="auth-reg-ev"
                              compact
                              showSpecsSummary
                            />
                          </div>
                        ) : (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                              <div className="flex flex-col gap-1">
                                <label htmlFor="reg-v-city" className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                                  Primary Operating City
                                </label>
                                <select
                                  id="reg-v-city"
                                  value={homeCity}
                                  onChange={(e) => setHomeCity(e.target.value as ChargingStation['city'])}
                                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100"
                                >
                                  {CITY_OPTIONS.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex flex-col gap-1">
                                <span className="font-label text-label-sm text-slate-700 dark:text-slate-300">
                                  Default Payout Channel
                                </span>
                                <select
                                  aria-label="Default Payout Channel"
                                  value={payoutMethod}
                                  onChange={(e) => setPayoutMethod(e.target.value as PayoutMethod)}
                                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100"
                                >
                                  {PAYOUT_CHANNELS.map((ch) => (
                                    <option key={ch.id} value={ch.id}>
                                      {ch.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                              <div className="flex flex-col gap-1">
                                <label
                                  htmlFor="reg-acct-title"
                                  className="font-label text-label-sm text-slate-700 dark:text-slate-300"
                                >
                                  Settlement Account Title
                                </label>
                                <input
                                  id="reg-acct-title"
                                  type="text"
                                  required
                                  value={accountTitle}
                                  onChange={(e) => setAccountTitle(e.target.value)}
                                  placeholder="Legal title on bank / Raast"
                                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label
                                  htmlFor="reg-acct-num"
                                  className="font-label text-label-sm text-slate-700 dark:text-slate-300"
                                >
                                  {payoutMethod === 'IBAN' ? '24-Digit Pakistan IBAN' : `${payoutMethod} Account #`}
                                </label>
                                <input
                                  id="reg-acct-num"
                                  type="text"
                                  required
                                  value={accountNumber}
                                  onChange={(e) =>
                                    setAccountNumber(
                                      payoutMethod === 'IBAN' ? e.target.value.toUpperCase() : e.target.value
                                    )
                                  }
                                  placeholder={
                                    payoutMethod === 'IBAN' ? 'PK36HABB0001234567890123' : '+92 3XX XXXXXXX'
                                  }
                                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                                />
                              </div>
                            </div>

                            {payoutMethod === 'IBAN' && (
                              <div className="flex flex-col gap-1">
                                <label
                                  htmlFor="reg-bank-name"
                                  className="font-label text-label-sm text-slate-700 dark:text-slate-300"
                                >
                                  Bank Name
                                </label>
                                <input
                                  id="reg-bank-name"
                                  type="text"
                                  required
                                  value={bankName}
                                  onChange={(e) => setBankName(e.target.value)}
                                  placeholder="e.g. HBL, Meezan Bank, UBL"
                                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-light-surface dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                                />
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {/* Step 3: Login Credentials */}
                      <div className="flex flex-col gap-gutter-sm">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-label text-label-md text-slate-900 dark:text-slate-100">
                            3. Account Credentials &amp; Verification
                          </span>
                          <span className="font-label text-[11px] text-slate-500 dark:text-slate-400">
                            No temp/disposable emails
                          </span>
                        </div>
                        <div className="flex flex-col gap-1">
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            aria-label="Registration email address"
                            value={regEmail}
                            onChange={(e) => setRegEmail(e.target.value)}
                            placeholder="Permanent email (e.g. name@gmail.com or owner@station.pk)"
                            className={`w-full rounded border bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:ring-1 ${
                              regEmailCheck?.isDisposable
                                ? 'border-red-500 focus:border-red-500 focus:ring-red-500'
                                : 'border-slate-200 dark:border-slate-700 focus:border-emerald-brand focus:ring-emerald-brand'
                            }`}
                          />
                          {regEmailCheck?.isDisposable ? (
                            <span className="font-body text-[12px] text-red-600 dark:text-red-400">
                              {regEmailCheck.error}
                            </span>
                          ) : (
                            <span className="font-body text-[11px] text-slate-500 dark:text-slate-400">
                              A verification link and SMS OTP code will be required before activation.
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                          <div className="relative flex items-center">
                            <input
                              type={showRegPw ? 'text' : 'password'}
                              required
                              minLength={6}
                              autoComplete="new-password"
                              aria-label="Password"
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              placeholder="Password (min 6 chars)"
                              className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-3 pr-9 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand"
                            />
                            <button
                              type="button"
                              aria-label={showRegPw ? 'Hide password' : 'Show password'}
                              onClick={() => setShowRegPw((v) => !v)}
                              className="absolute right-2.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                            >
                              <MaterialIcon
                                name={showRegPw ? 'visibility_off' : 'visibility'}
                                className="text-[17px]"
                              />
                            </button>
                          </div>
                          <input
                            type={showRegPw ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            aria-label="Confirm password"
                            value={regConfirmPassword}
                            onChange={(e) => setRegConfirmPassword(e.target.value)}
                            placeholder="Confirm password"
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-body-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-light-surface dark:focus:bg-slate-900 focus:border-emerald-brand"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy || Boolean(regEmailCheck?.isDisposable)}
                        className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <span className="font-label text-label-lg">
                          {busy
                            ? 'Creating Account...'
                            : accountType === 'vendor'
                            ? 'Register & Verify Vendor Account'
                            : 'Register & Verify Driver Account'}
                        </span>
                      </button>
                    </form>

                    <div className="flex items-center gap-3">
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      <span className="font-label text-label-sm text-slate-500 dark:text-slate-400">or register faster with</span>
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleGoogleRegister()}
                      className="w-full inline-flex items-center justify-center gap-3 py-2.5 px-4 rounded border border-slate-300 dark:border-slate-700 bg-light-surface dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-emerald-brand transition-colors disabled:opacity-60 cursor-pointer shadow-sm"
                    >
                      <GoogleIcon />
                      <span className="font-label text-label-md">
                        {accountType === 'vendor'
                          ? 'Continue with Google as Station Vendor'
                          : 'Continue with Google as EV Driver'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}
