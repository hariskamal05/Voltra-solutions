import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ConfirmationResult,
  createUserWithEmailAndPassword,
  linkWithPhoneNumber,
  onAuthStateChanged,
  PhoneAuthProvider,
  RecaptchaVerifier,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePhoneNumber,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  getDiscountedRatePkr,
  getMembershipDiscountPct,
  getMembershipPlan,
  getTierHoldFeePkr,
} from '../data/membershipPlans';
import { normalizeAndValidateMobilePhone, validatePermanentEmail } from '../utils/emailSecurity';
import {
  ActiveHold,
  AdminUserSummary,
  BuyerLead,
  ChargingSessionRecord,
  ChargingStation,
  ConnectorType,
  CustomerAccountType,
  DriverProfile,
  HostApplicationRecord,
  HostPayoutAccount,
  MarketplaceCategory,
  MarketplaceItem,
  MembershipTier,
  PayoutMethod,
  RegistrationOnboardingInput,
  ScreenRoute,
  StationConnectorSummary,
  StationListingStatus,
  StationPayoutRecord,
  StationPort,
  VendorOnboardingProfile,
} from '../types/voltpak';

export {
  getDiscountedRatePkr,
  getMembershipDiscountPct,
  getMembershipPlan,
};

const ADMIN_EMAIL = 'www.harikami@gmail.com';

export function generateSecureFourDigitCode(): number {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    const maxValid = Math.floor(0xffffffff / 9000) * 9000;
    let val = 0;
    do {
      window.crypto.getRandomValues(buf);
      val = buf[0];
    } while (val >= maxValid);
    return 1000 + (val % 9000);
  }
  return Math.floor(1000 + Math.random() * 9000);
}

function recomputeConnectors(ports: StationPort[]): StationConnectorSummary[] {
  const order: ConnectorType[] = [];
  const counts = new Map<ConnectorType, { free: number; total: number }>();

  for (const port of ports) {
    if (!counts.has(port.connector)) {
      order.push(port.connector);
      counts.set(port.connector, { free: 0, total: 0 });
    }
    const entry = counts.get(port.connector)!;
    entry.total += 1;
    if (port.status === 'available') {
      entry.free += 1;
    }
  }

  return order.map((type) => ({
    type,
    free: counts.get(type)!.free,
    total: counts.get(type)!.total,
  }));
}

export function getHoldFeePkr(holdMinutes: number, tier: MembershipTier = 'free'): number {
  return getTierHoldFeePkr(holdMinutes, tier);
}

export function getEvConnectorType(evModelLabel: string): ConnectorType {
  if (evModelLabel.includes('CCS2')) return 'CCS2';
  if (evModelLabel.includes('Type 2')) return 'Type 2';
  return 'GB/T';
}

export function formatMaskedPayoutLabel(
  method: PayoutMethod,
  accountNumber: string,
  bankName?: string
): string {
  const digitsOrChars = accountNumber.replace(/\s+/g, '');
  const tail = digitsOrChars.slice(-4) || '0000';
  if (method === 'IBAN' && bankName && bankName.trim().length > 0) {
    return `${bankName.trim().slice(0, 24)} IBAN ····${tail}`.slice(0, 64);
  }
  return `${method} ····${tail}`.slice(0, 64);
}

export function getStationPayoutLabel(station?: ChargingStation | null): string {
  if (station?.payoutLabel) return station.payoutLabel;
  const method = station?.payoutMethod ?? 'Raast';
  return `${method} · Direct Station Account`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VP';
  return (
    parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 4) || 'VP'
  );
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

const INITIAL_STATIONS: ChargingStation[] = [
  {
    id: 'bhera-m2',
    name: 'Bhera Service Area Superhub',
    address: 'M-2 Motorway, KM 185 Northbound & Southbound Plaza',
    city: 'Motorway M-2',
    verified: true,
    maxKw: 150,
    connectors: [
      { type: 'CCS2', free: 3, total: 4 },
      { type: 'GB/T', free: 2, total: 2 },
    ],
    backup: true,
    backupLabel: 'Solar + Diesel Backup · Load-Shedding Proof',
    backupDetail:
      '180 kWp solar canopy paired with an auto-start Perkins diesel generator ensures 0 ms transfer during grid outages.',
    solarPct: 64,
    uptimePct: '99.4%',
    coords: '32.4812° N, 72.9125° E',
    ratePkr: 110,
    pinX: 54,
    pinY: 33,
    ports: [
      { id: 'A1', connector: 'CCS2', kw: 150, status: 'available', note: 'Liquid-cooled cable · Ready' },
      { id: 'A2', connector: 'CCS2', kw: 150, status: 'available', note: 'Liquid-cooled cable · Ready' },
      { id: 'B1', connector: 'CCS2', kw: 120, status: 'occupied', note: 'MG ZS EV · 68% SoC (~14 min left)' },
      { id: 'B2', connector: 'CCS2', kw: 120, status: 'available', note: 'Standard DC fast · Ready' },
      { id: 'C1', connector: 'GB/T', kw: 120, status: 'available', note: 'BYD / Deepal native · Ready' },
      { id: 'C2', connector: 'GB/T', kw: 120, status: 'available', note: 'BYD / Deepal native · Ready' },
    ],
    amenities: [
      { icon: 'mosque', label: 'Masjid & Wudu' },
      { icon: 'restaurant', label: '24/7 Food Court' },
      { icon: 'roofing', label: 'Covered Canopy' },
      { icon: 'shield', label: 'M-2 Security' },
    ],
  },
  {
    id: 'packages-lhr',
    name: 'Packages Mall EV Plaza',
    address: 'Walton Road, Gate 3 Covered Parking, Lahore',
    city: 'Lahore',
    verified: true,
    maxKw: 120,
    connectors: [
      { type: 'CCS2', free: 2, total: 2 },
      { type: 'GB/T', free: 1, total: 2 },
    ],
    backup: true,
    backupLabel: 'Solar + Gen Backup · Zero Downtime',
    backupDetail:
      'Mall rooftop 250 kWp solar installation backed by synchronized dual-standby gas & diesel generators.',
    solarPct: 72,
    uptimePct: '99.7%',
    coords: '31.4715° N, 74.3547° E',
    ratePkr: 95,
    pinX: 73,
    pinY: 48,
    ports: [
      { id: 'P1', connector: 'CCS2', kw: 120, status: 'available', note: 'Basement Gate 3 · Ready' },
      { id: 'P2', connector: 'CCS2', kw: 120, status: 'available', note: 'Basement Gate 3 · Ready' },
      { id: 'P3', connector: 'GB/T', kw: 120, status: 'available', note: 'BYD / Deepal native · Ready' },
      { id: 'P4', connector: 'GB/T', kw: 90, status: 'occupied', note: 'BYD Atto 3 · 74% SoC (~11 min left)' },
    ],
    amenities: [
      { icon: 'local_mall', label: 'Mall Access' },
      { icon: 'local_cafe', label: 'Coffee & Lounge' },
      { icon: 'roofing', label: 'Covered Basement' },
      { icon: 'shield', label: '24/7 Security' },
    ],
  },
  {
    id: 'centaurus-isb',
    name: 'F-7 Markaz / Centaurus Rapid Hub',
    address: 'Jinnah Avenue, Sector F-7/G-8, Islamabad',
    city: 'Islamabad',
    verified: true,
    maxKw: 120,
    connectors: [
      { type: 'GB/T', free: 2, total: 3 },
      { type: 'CCS2', free: 1, total: 2 },
    ],
    backup: true,
    backupLabel: 'Solar Array + Hybrid Inverter Backup',
    backupDetail:
      'Net-metered solar array + 150 kWh LFP battery buffer prevents IESCO voltage dips and load-shedding drops.',
    solarPct: 58,
    uptimePct: '99.1%',
    coords: '33.7077° N, 73.0498° E',
    ratePkr: 98,
    pinX: 47,
    pinY: 15,
    ports: [
      { id: 'F1', connector: 'GB/T', kw: 120, status: 'available', note: 'Native GB/T DC · Ready' },
      { id: 'F2', connector: 'GB/T', kw: 120, status: 'available', note: 'Native GB/T DC · Ready' },
      { id: 'F3', connector: 'GB/T', kw: 60, status: 'occupied', note: 'Deepal S07 · 55% SoC (~19 min left)' },
      { id: 'F4', connector: 'CCS2', kw: 120, status: 'available', note: 'Standard DC fast · Ready' },
      { id: 'F5', connector: 'CCS2', kw: 60, status: 'occupied', note: 'Audi e-tron · 82% SoC (~7 min left)' },
    ],
    amenities: [
      { icon: 'local_cafe', label: 'F-7 Cafes' },
      { icon: 'mosque', label: 'Prayer Area' },
      { icon: 'wifi', label: 'Free Wi-Fi' },
      { icon: 'shield', label: 'Valet Attendant' },
    ],
  },
  {
    id: 'kallar-kahar-m2',
    name: 'Kallar Kahar Salt Range Station',
    address: 'M-2 Motorway Rest Area, Chakwal District',
    city: 'Motorway M-2',
    verified: true,
    maxKw: 90,
    connectors: [
      { type: 'GB/T', free: 1, total: 2 },
      { type: 'CCS2', free: 2, total: 2 },
    ],
    backup: true,
    backupLabel: 'Solar + Gen Backup · Load-Shedding Proof',
    backupDetail:
      'High-altitude Salt Range solar canopy with automated diesel backup, engineered for steep M-2 climbs.',
    solarPct: 68,
    uptimePct: '98.9%',
    coords: '32.7764° N, 72.7072° E',
    ratePkr: 108,
    pinX: 49,
    pinY: 25,
    ports: [
      { id: 'K1', connector: 'GB/T', kw: 90, status: 'available', note: 'Salt Range Express Bay · Ready' },
      { id: 'K2', connector: 'GB/T', kw: 90, status: 'occupied', note: 'BYD Atto 3 · 61% SoC (~16 min left)' },
      { id: 'K3', connector: 'CCS2', kw: 90, status: 'available', note: 'DC Fast Bay · Ready' },
      { id: 'K4', connector: 'CCS2', kw: 90, status: 'available', note: 'DC Fast Bay · Ready' },
    ],
    amenities: [
      { icon: 'mosque', label: 'Masjid & Wudu' },
      { icon: 'restaurant', label: 'Rest Area Tuck Shop' },
      { icon: 'landscape', label: 'Salt Range Overlook' },
      { icon: 'shield', label: 'Motorway Police Post' },
    ],
  },
  {
    id: 'dolmen-khi',
    name: 'Dolmen Mall Clifton Charger',
    address: 'Marine Drive, Block 4 Clifton, Karachi',
    city: 'Karachi',
    verified: true,
    maxKw: 80,
    connectors: [
      { type: 'CCS2', free: 2, total: 2 },
      { type: 'GB/T', free: 1, total: 1 },
    ],
    backup: true,
    backupLabel: 'Mall Solar + Heavy Gen Backup',
    backupDetail:
      'Protected by Dolmen Clifton coastal microgrid with full standby power and marine-grade IP65 enclosures.',
    solarPct: 54,
    uptimePct: '99.2%',
    coords: '24.8019° N, 67.0298° E',
    ratePkr: 102,
    pinX: 16,
    pinY: 83,
    ports: [
      { id: 'D1', connector: 'CCS2', kw: 80, status: 'available', note: 'P1 Valet Zone · Ready' },
      { id: 'D2', connector: 'CCS2', kw: 80, status: 'available', note: 'P1 Valet Zone · Ready' },
      { id: 'D3', connector: 'GB/T', kw: 80, status: 'available', note: 'BYD / Deepal Bay · Ready' },
    ],
    amenities: [
      { icon: 'local_mall', label: 'Dolmen Mall' },
      { icon: 'restaurant', label: 'Seafront Dining' },
      { icon: 'roofing', label: 'Covered Parking' },
      { icon: 'shield', label: 'Valet Security' },
    ],
  },
  {
    id: 'gulberg-lhr',
    name: 'Liberty Market Green Charge',
    address: 'Main Boulevard Gulberg III, Lahore',
    city: 'Lahore',
    verified: true,
    maxKw: 60,
    connectors: [{ type: 'GB/T', free: 2, total: 2 }],
    backup: false,
    backupLabel: 'LESCO Grid Only (Scheduled Outage Risk)',
    backupDetail:
      'Connected directly to LESCO commercial feeder. Check load-shedding schedule between 14:00 and 16:00.',
    solarPct: 0,
    uptimePct: '93.5%',
    coords: '31.5112° N, 74.3421° E',
    ratePkr: 84,
    pinX: 83,
    pinY: 42,
    ports: [
      { id: 'G1', connector: 'GB/T', kw: 60, status: 'available', note: 'Main Blvd Bay 1 · Ready' },
      { id: 'G2', connector: 'GB/T', kw: 60, status: 'available', note: 'Main Blvd Bay 2 · Ready' },
    ],
    amenities: [
      { icon: 'local_cafe', label: 'Gulberg Cafes' },
      { icon: 'shopping_bag', label: 'Liberty Market' },
    ],
  },
  {
    id: 'shahrah-faisal-khi',
    name: 'Shahrah-e-Faisal Tech Park',
    address: 'PECHS Block 6, Main Shahrah-e-Faisal, Karachi',
    city: 'Karachi',
    verified: false,
    maxKw: 22,
    connectors: [
      { type: 'CCS2', free: 1, total: 2 },
      { type: 'GB/T', free: 1, total: 1 },
    ],
    backup: false,
    backupLabel: 'K-Electric Grid Only',
    backupDetail:
      'Community AC/light DC workstation hub on K-Electric commercial feeder without diesel backup.',
    solarPct: 0,
    uptimePct: '91.8%',
    coords: '24.8654° N, 67.0671° E',
    ratePkr: 78,
    pinX: 29,
    pinY: 79,
    ports: [
      { id: 'S1', connector: 'CCS2', kw: 22, status: 'available', note: 'Tech Park Bay 1 · Ready' },
      { id: 'S2', connector: 'CCS2', kw: 22, status: 'occupied', note: 'MG ZS EV · Charging (~42 min left)' },
      { id: 'S3', connector: 'GB/T', kw: 22, status: 'available', note: 'Tech Park Bay 3 · Ready' },
    ],
    amenities: [
      { icon: 'wifi', label: 'Co-Working Lobby' },
      { icon: 'local_cafe', label: 'Espresso Bar' },
    ],
  },
];

const INITIAL_MARKETPLACE: MarketplaceItem[] = [
  {
    id: 'atto3',
    cat: 'ev',
    icon: 'directions_car',
    badge: 'Electric SUV',
    title: 'BYD Atto 3 Dynamic',
    partner: 'Hub Motors · Lahore',
    spec1: '420 km WLTP',
    spec2: 'GB/T Fast',
    price: 'PKR 8,990,000',
    numericPrice: 8990000,
    leadsCount: 0,
    status: 'Active',
    cta: 'Book Test Drive',
  },
  {
    id: 'deepal',
    cat: 'ev',
    icon: 'directions_car',
    badge: 'Electric SUV',
    title: 'Deepal S07 EV',
    partner: 'Master EV · Islamabad',
    spec1: '475 km Range',
    spec2: 'GB/T 110 kW',
    price: 'PKR 14,999,000',
    numericPrice: 14999000,
    leadsCount: 0,
    status: 'Active',
    cta: 'Book Test Drive',
  },
  {
    id: 'mgzs',
    cat: 'ev',
    icon: 'directions_car',
    badge: 'Electric SUV',
    title: 'MG ZS EV Essence',
    partner: 'MG JW · Lahore / KHI',
    spec1: '320 km Range',
    spec2: 'CCS2 76 kW',
    price: 'PKR 11,450,000',
    numericPrice: 11450000,
    leadsCount: 0,
    status: 'Active',
    cta: 'Book Test Drive',
  },
  {
    id: 'yadea',
    cat: 'two-wheeler',
    icon: 'two_wheeler',
    badge: '2-Wheeler',
    title: 'Yadea T5 Electric Scooter',
    partner: 'Evee Motors · Karachi',
    spec1: '95 km Range',
    spec2: 'Graphene Battery',
    price: 'PKR 245,000',
    numericPrice: 245000,
    leadsCount: 0,
    status: 'Active',
    cta: 'Request Quote',
  },
  {
    id: 'wallbox',
    cat: 'wallbox',
    icon: 'ev_station',
    badge: 'Home Charger',
    title: 'Voltra Home Wallbox 7.4 kW',
    partner: 'Voltra Hardware · Nationwide',
    spec1: 'GB/T or Type 2',
    spec2: 'Solar Net-Meter Ready',
    price: 'PKR 165,000',
    numericPrice: 165000,
    leadsCount: 0,
    status: 'Active',
    cta: 'Order + Install',
  },
  {
    id: 'adapter',
    cat: 'adapter',
    icon: 'electrical_services',
    badge: 'DC Adapter',
    title: 'GB/T ↔ CCS2 Fast Adapter',
    partner: 'PakCharge Gear · Lahore',
    spec1: 'Up to 150 kW DC',
    spec2: 'IP54 Rated',
    price: 'PKR 118,000',
    numericPrice: 118000,
    leadsCount: 0,
    status: 'Active',
    cta: 'Order Now',
  },
];

const GUEST_DRIVER: DriverProfile = {
  name: 'Guest Driver',
  initials: 'VP',
  phone: '',
  email: '',
  primaryVehicle: 'BYD Atto 3 (GB/T)',
  homeCity: 'Lahore',
  accountType: 'driver',
  onboardingCompleted: false,
  verified: false,
  signedIn: false,
  walletBalancePkr: 0,
  energyChargedKwh: 0,
  totalSessions: 0,
  avgTariffPkr: 102,
  fuelSavedPkr: 0,
  membershipTier: 'free',
  membershipRenewsAt: 'Standard Plan',
  garageVehicles: ['BYD Atto 3 (GB/T)'],
};

export interface ReserveBayResult {
  hold: ActiveHold | null;
  error?: string;
}

export interface CompleteSessionResult {
  success: boolean;
  error?: string;
  session?: ChargingSessionRecord;
}

export interface ActionResult {
  success: boolean;
  error?: string;
}

export interface SignInResult {
  success: boolean;
  error?: string;
  accountType?: CustomerAccountType;
  verificationPending?: boolean;
}

export interface HostStationResult {
  station: ChargingStation | null;
  error?: string;
}

export type ThemeMode = 'dark' | 'light';

interface VoltPakContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  route: ScreenRoute;
  selectedStationId: string;
  navigate: (route: ScreenRoute, stationId?: string) => void;
  authReady: boolean;
  authError: string | null;
  isAdmin: boolean;
  isUnverifiedMasterEmail: boolean;
  postAuthRoute: ScreenRoute | null;
  setPostAuthRoute: (next: ScreenRoute | null) => void;
  allStations: ChargingStation[];
  stations: ChargingStation[];
  selectStation: (stationId: string) => void;
  reserveBay: (params: {
    stationId: string;
    portId: string;
    holdMinutes: number;
    evModel: string;
  }) => Promise<ReserveBayResult>;
  cancelActiveHold: () => Promise<void>;
  startChargingSession: () => Promise<void>;
  completeChargingSession: (energyKwh: number) => Promise<CompleteSessionResult>;
  addHostedStation: (params: {
    name: string;
    city: ChargingStation['city'];
    address: string;
    connectors: ConnectorType[];
    kw: number;
    bays: number;
    ratePkr: number;
    backup: boolean;
    hostName: string;
    phone: string;
    payoutMethod: PayoutMethod;
    bankName?: string;
    accountTitle: string;
    accountNumber: string;
  }) => Promise<HostStationResult>;
  hostAccounts: HostPayoutAccount[];
  stationPayouts: StationPayoutRecord[];
  updateHostPayoutAccount: (params: {
    stationId: string;
    payoutMethod: PayoutMethod;
    bankName?: string;
    accountTitle: string;
    accountNumber: string;
  }) => Promise<ActionResult>;
  driver: DriverProfile;
  activeHold: ActiveHold | null;
  sessions: ChargingSessionRecord[];
  topUpWallet: (amountPkr: number) => Promise<ActionResult>;
  updatePrimaryVehicle: (vehicle: string) => Promise<ActionResult>;
  updateGarageVehicles: (vehicles: string[]) => Promise<ActionResult>;
  upgradeMembership: (tier: MembershipTier, billingMethod?: 'wallet' | 'raast') => Promise<ActionResult>;
  signInWithGoogle: (onboarding?: RegistrationOnboardingInput) => Promise<SignInResult>;
  signInWithEmail: (params: { email: string; password: string }) => Promise<SignInResult>;
  registerWithEmail: (params: {
    email: string;
    password: string;
    onboarding: RegistrationOnboardingInput;
  }) => Promise<SignInResult>;
  completeOnboarding: (onboarding: RegistrationOnboardingInput) => Promise<ActionResult>;
  sendVerificationEmailLink: () => Promise<ActionResult>;
  refreshEmailVerificationStatus: () => Promise<ActionResult & { emailVerified?: boolean }>;
  sendMobileOtp: (params: {
    phone: string;
    recaptchaContainer: HTMLElement;
  }) => Promise<ActionResult & { normalizedPhone?: string; setupRequired?: boolean }>;
  verifyMobileOtp: (otp: string) => Promise<ActionResult>;
  updatePendingPhoneNumber: (phone: string) => Promise<ActionResult & { normalizedPhone?: string }>;
  signOutDriver: () => Promise<void>;
  requireVerificationGate: boolean;
  marketplaceItems: MarketplaceItem[];
  buyerLeads: BuyerLead[];
  submitMarketplaceInquiry: (params: {
    itemId: string;
    buyerName: string;
    phone: string;
  }) => Promise<ActionResult>;
  addSellerProduct: (params: {
    title: string;
    categoryLabel: string;
    priceStr: string;
    partner?: string;
    spec1?: string;
    spec2?: string;
  }) => Promise<{ item: MarketplaceItem | null; error?: string }>;
  updateSellerProduct: (
    id: string,
    updates: Partial<Pick<MarketplaceItem, 'title' | 'numericPrice' | 'price' | 'status' | 'spec1' | 'spec2'>>
  ) => Promise<ActionResult>;
  deleteSellerProduct: (id: string) => Promise<ActionResult>;
  updateLeadStatus: (leadId: string, status: BuyerLead['status']) => Promise<ActionResult>;
  deleteLead: (leadId: string) => Promise<ActionResult>;
  adminUsers: AdminUserSummary[];
  adminHostApplications: HostApplicationRecord[];
  adminSetStationListingStatus: (stationId: string, status: StationListingStatus) => Promise<ActionResult>;
  adminUpdateStation: (
    stationId: string,
    updates: Partial<Pick<ChargingStation, 'name' | 'address' | 'city' | 'ratePkr' | 'maxKw' | 'backup' | 'solarPct'>>
  ) => Promise<ActionResult>;
  adminDeleteStation: (stationId: string) => Promise<ActionResult>;
  adminUpdateUser: (
    uid: string,
    updates: {
      accountType?: CustomerAccountType;
      membershipTier?: MembershipTier;
      verified?: boolean;
      walletBalancePkr?: number;
    }
  ) => Promise<ActionResult>;
  adminToggleAdminGrant: (targetUid: string, targetEmail: string, grant: boolean) => Promise<ActionResult>;
}

const VoltPakContext = createContext<VoltPakContextValue | null>(null);

const VALID_ROUTES: ScreenRoute[] = [
  'landing',
  'locator',
  'station',
  'planner',
  'account',
  'host',
  'marketplace',
  'partner',
  'premium',
  'admin',
  'auth',
  'register',
];

function parseHashRoute(): { route: ScreenRoute; stationId?: string } {
  try {
    const rawHash = window.location.hash.replace(/^#\/?/, '');
    if (!rawHash) return { route: 'landing' };
    const [seg0, seg1] = rawHash.split('/');
    if (VALID_ROUTES.includes(seg0 as ScreenRoute)) {
      return {
        route: seg0 as ScreenRoute,
        stationId: seg1 ? decodeURIComponent(seg1) : undefined,
      };
    }
  } catch {
    // ignore malformed hash
  }
  return { route: 'landing' };
}

function formatHash(route: ScreenRoute, stationId?: string): string {
  if (route === 'station' && stationId) {
    return `#/station/${encodeURIComponent(stationId)}`;
  }
  return `#/${route}`;
}

export function VoltPakProvider({ children }: { children: React.ReactNode }) {
  const initialUrl = parseHashRoute();

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem('voltra_theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    try {
      document.documentElement.classList.toggle('dark', theme === 'dark');
      window.localStorage.setItem('voltra_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const [route, setRoute] = useState<ScreenRoute>(initialUrl.route);
  const [postAuthRoute, setPostAuthRoute] = useState<ScreenRoute | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string>(initialUrl.stationId ?? 'bhera-m2');

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [hasAdminDoc, setHasAdminDoc] = useState<boolean>(false);

  const [firestoreStations, setFirestoreStations] = useState<ChargingStation[]>([]);
  const [stationsLoaded, setStationsLoaded] = useState<boolean>(false);
  const [firestoreMarketplace, setFirestoreMarketplace] = useState<MarketplaceItem[]>([]);
  const [marketplaceLoaded, setMarketplaceLoaded] = useState<boolean>(false);

  const [driver, setDriver] = useState<DriverProfile>(GUEST_DRIVER);
  const [activeHold, setActiveHold] = useState<ActiveHold | null>(null);
  const [sessions, setSessions] = useState<ChargingSessionRecord[]>([]);
  const [buyerLeads, setBuyerLeads] = useState<BuyerLead[]>([]);
  const [hostAccounts, setHostAccounts] = useState<HostPayoutAccount[]>([]);
  const [stationPayouts, setStationPayouts] = useState<StationPayoutRecord[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([]);
  const [adminHostApplications, setAdminHostApplications] = useState<HostApplicationRecord[]>([]);

  const seedingPromiseRef = useRef<Promise<void> | null>(null);
  const pendingOnboardingRef = useRef<RegistrationOnboardingInput | null>(null);
  const pendingAuthModeRef = useRef<'login' | 'register' | null>(null);
  const profileTaskRef = useRef<Map<string, Promise<CustomerAccountType>>>(new Map());
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const phoneConfirmationRef = useRef<ConfirmationResult | null>(null);
  const phoneVerificationIdRef = useRef<string | null>(null);
  const pendingVerifiedPhoneRef = useRef<string>('');
  const [loginBypassUid, setLoginBypassUidState] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem('voltra_login_bypass_uid');
    } catch {
      return null;
    }
  });

  const setLoginBypassUid = useCallback((uid: string | null) => {
    setLoginBypassUidState(uid);
    try {
      if (uid) {
        window.sessionStorage.setItem('voltra_login_bypass_uid', uid);
      } else {
        window.sessionStorage.removeItem('voltra_login_bypass_uid');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  if (fatalError) {
    throw fatalError;
  }

  const allStations = useMemo(
    () =>
      firestoreStations.length > 0
        ? firestoreStations
        : INITIAL_STATIONS.map((s) => ({ ...s, listingStatus: 'approved' as const })),
    [firestoreStations]
  );

  const stations = useMemo(
    () =>
      allStations.filter(
        (st) => st.listingStatus === 'approved' || (!st.listingStatus && st.verified && !st.pendingReview)
      ),
    [allStations]
  );

  const marketplaceItems = useMemo(
    () => (firestoreMarketplace.length > 0 ? firestoreMarketplace : INITIAL_MARKETPLACE),
    [firestoreMarketplace]
  );

  const isMasterEmailMatch = Boolean(
    firebaseUser?.email && firebaseUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
  const isUnverifiedMasterEmail = Boolean(isMasterEmailMatch && !firebaseUser?.emailVerified);
  const isAdmin = Boolean(
    firebaseUser && firebaseUser.emailVerified && (isMasterEmailMatch || hasAdminDoc)
  );

  const reportFatalFirestoreError = useCallback((err: unknown, op: OperationType, path: string | null) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  }, []);

  const ensureUserProfile = useCallback(
    async (
      user: User,
      onboarding?: RegistrationOnboardingInput,
      options?: { isRegistration?: boolean }
    ): Promise<CustomerAccountType> => {
      const existingInFlight = !onboarding ? profileTaskRef.current.get(user.uid) : undefined;
      if (existingInFlight) {
        return existingInFlight;
      }

      const task = (async (): Promise<CustomerAccountType> => {
        const userRef = doc(db, 'users', user.uid);
        try {
          const snap = await getDoc(userRef);

          const buildVendorProfile = (
            input: RegistrationOnboardingInput,
            fallbackName: string
          ): VendorOnboardingProfile | undefined => {
            if (input.accountType !== 'vendor') return undefined;
            const cleanBiz = (input.businessName || fallbackName).trim().slice(0, 120);
            const cleanTitle = (input.accountTitle || cleanBiz).trim().slice(0, 100);
            const cleanNum = (input.accountNumber || input.phone || '+92 300 0000000').trim().slice(0, 40);
            const method: PayoutMethod = input.payoutMethod ?? 'Raast';
            return {
              businessName: cleanBiz.length >= 2 ? cleanBiz : 'Voltra Partner Station',
              city: input.homeCity,
              defaultPayoutMethod: method,
              defaultBankName: method === 'IBAN' ? (input.bankName || '').trim().slice(0, 80) : '',
              defaultAccountTitle: cleanTitle.length >= 2 ? cleanTitle : 'Voltra Partner',
              defaultAccountNumber: cleanNum.length >= 5 ? cleanNum : '+92 300 0000000',
            };
          };

          if (!snap.exists()) {
            const rawName = (
              onboarding?.fullName ||
              user.displayName ||
              user.email?.split('@')[0] ||
              'Voltra Driver'
            ).trim();
            const name = rawName.slice(0, 100) || 'Voltra Driver';
            const email = (user.email || `${user.uid}@voltra.pk`).slice(0, 160);
            const isRegistration = options?.isRegistration ?? Boolean(onboarding);
            if (isRegistration) {
              const emailCheck = validatePermanentEmail(email);
              if (emailCheck.isDisposable) {
                throw new Error(emailCheck.error || 'Disposable email addresses are not permitted.');
              }
            }
            const accountType: CustomerAccountType = onboarding?.accountType ?? 'driver';
            const vendorProfile = onboarding ? buildVendorProfile(onboarding, name) : undefined;
            const isMasterAccount = email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
            const emailVerifiedNow = Boolean(user.emailVerified);
            const phoneVerifiedNow = Boolean(user.phoneNumber);
            const verificationPending =
              !isRegistration || isMasterAccount ? false : !(emailVerifiedNow && phoneVerifiedNow);

            const payload: Record<string, unknown> = {
              uid: user.uid,
              name,
              initials: getInitials(name),
              phone: (onboarding?.phone || user.phoneNumber || '').trim().slice(0, 32),
              email,
              primaryVehicle: (onboarding?.primaryVehicle || 'BYD Atto 3 (GB/T)').slice(0, 80),
              homeCity: onboarding?.homeCity ?? 'Lahore',
              accountType,
              onboardingCompleted: Boolean(onboarding),
              verified: emailVerifiedNow,
              emailVerified: emailVerifiedNow,
              phoneVerified: phoneVerifiedNow,
              verificationPending,
              walletBalancePkr: 2500,
              energyChargedKwh: 0,
              totalSessions: 0,
              avgTariffPkr: 102,
              fuelSavedPkr: 0,
              membershipTier: 'free',
              membershipRenewsAt: 'Standard Plan',
              garageVehicles: [(onboarding?.primaryVehicle || 'BYD Atto 3 (GB/T)').slice(0, 80)],
              role: 'driver',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };

            if (vendorProfile) {
              payload.vendorProfile = vendorProfile;
            }

            await setDoc(userRef, payload);
            return accountType;
          }

          const existingData = snap.data();
          const storedType: CustomerAccountType =
            existingData.accountType === 'vendor' ? 'vendor' : 'driver';

          if (onboarding) {
            const rawName = (onboarding.fullName || String(existingData.name ?? 'Voltra Driver')).trim();
            const name = rawName.slice(0, 100) || 'Voltra Driver';
            const vendorProfile = buildVendorProfile(onboarding, name);
            const updatePayload: Record<string, unknown> = {
              name,
              initials: getInitials(name),
              phone: (onboarding.phone || String(existingData.phone ?? '')).trim().slice(0, 32),
              primaryVehicle: (
                onboarding.primaryVehicle ||
                String(existingData.primaryVehicle ?? 'BYD Atto 3 (GB/T)')
              ).slice(0, 80),
              homeCity: onboarding.homeCity,
              accountType: onboarding.accountType,
              onboardingCompleted: true,
              updatedAt: serverTimestamp(),
            };
            if (vendorProfile) {
              updatePayload.vendorProfile = vendorProfile;
            }
            await updateDoc(userRef, updatePayload);
            return onboarding.accountType;
          }

          return storedType;
        } catch (err) {
          reportFatalFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
          return onboarding?.accountType ?? 'driver';
        } finally {
          profileTaskRef.current.delete(user.uid);
        }
      })();

      profileTaskRef.current.set(user.uid, task);
      return task;
    },
    [reportFatalFirestoreError]
  );

  const ensureInitialCatalogSeeded = useCallback(
    async (uid: string) => {
      if (seedingPromiseRef.current) {
        await seedingPromiseRef.current;
        return;
      }

      const task = (async () => {
        try {
          const [stSnap, mpSnap] = await Promise.all([
            getDocs(query(collection(db, 'stations'), limit(1))),
            getDocs(query(collection(db, 'marketplace'), limit(1))),
          ]);

          if (!stSnap.empty && !mpSnap.empty) {
            return;
          }

          const batch = writeBatch(db);
          let hasWrites = false;

          if (stSnap.empty) {
            for (const st of INITIAL_STATIONS) {
              const stRef = doc(db, 'stations', st.id);
              batch.set(stRef, {
                id: st.id,
                hostUid: uid,
                name: st.name,
                address: st.address,
                city: st.city,
                verified: st.verified,
                maxKw: st.maxKw,
                connectors: st.connectors,
                backup: st.backup,
                backupLabel: st.backupLabel,
                backupDetail: st.backupDetail,
                solarPct: st.solarPct,
                uptimePct: st.uptimePct,
                coords: st.coords,
                ratePkr: st.ratePkr,
                pinX: st.pinX,
                pinY: st.pinY,
                ports: st.ports,
                amenities: st.amenities,
                payoutMethod: st.payoutMethod ?? 'Raast',
                payoutLabel: st.payoutLabel ?? 'Raast · Direct Hub Settlement',
                totalEarnedPkr: st.totalEarnedPkr ?? 0,
                paidSessionsCount: st.paidSessionsCount ?? 0,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              hasWrites = true;
            }
          }

          if (mpSnap.empty) {
            for (const item of INITIAL_MARKETPLACE) {
              const mpRef = doc(db, 'marketplace', item.id);
              batch.set(mpRef, {
                id: item.id,
                sellerUid: uid,
                cat: item.cat,
                icon: item.icon,
                badge: item.badge,
                title: item.title,
                partner: item.partner,
                spec1: item.spec1,
                spec2: item.spec2,
                price: item.price,
                numericPrice: item.numericPrice,
                leadsCount: 0,
                status: item.status,
                cta: item.cta,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              hasWrites = true;
            }
          }

          if (hasWrites) {
            await batch.commit();
          }
        } catch (err) {
          reportFatalFirestoreError(err, OperationType.WRITE, 'stations');
        } finally {
          seedingPromiseRef.current = null;
        }
      })();

      seedingPromiseRef.current = task;
      await task;
    },
    [reportFatalFirestoreError]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setDriver(GUEST_DRIVER);
        setActiveHold(null);
        setSessions([]);
        setBuyerLeads([]);
        setHostAccounts([]);
        setStationPayouts([]);
        setHasAdminDoc(false);
        setAdminUsers([]);
        setAdminHostApplications([]);
        setAuthReady(true);
        return;
      }

      const pending = pendingOnboardingRef.current ?? undefined;
      const authMode = pendingAuthModeRef.current;
      pendingOnboardingRef.current = null;
      pendingAuthModeRef.current = null;

      if (authMode === 'login') {
        setLoginBypassUid(user.uid);
      } else if (authMode === 'register') {
        setLoginBypassUid(null);
      }

      await ensureUserProfile(user, pending, {
        isRegistration: authMode === 'register' || Boolean(pending),
      });
      await ensureInitialCatalogSeeded(user.uid);

      setAuthReady(true);
    });

    return () => unsub();
  }, [ensureInitialCatalogSeeded, ensureUserProfile, setLoginBypassUid]);

  useEffect(() => {
    return () => {
      if (recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current.clear();
        recaptchaVerifierRef.current = null;
      }
    };
  }, []);

  // Listen to own admin grant document
  useEffect(() => {
    if (!firebaseUser) {
      setHasAdminDoc(false);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'admins', firebaseUser.uid),
      (snap) => {
        setHasAdminDoc(snap.exists());
      },
      () => {
        setHasAdminDoc(false);
      }
    );
    return () => unsub();
  }, [firebaseUser]);

  // Public Stations snapshot
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'stations'),
      (snap) => {
        const items: Array<{ st: ChargingStation; ts: number }> = snap.docs.map((d) => {
          const data = d.data();
          const rawListingStatus = data.listingStatus;
          const listingStatus: StationListingStatus =
            rawListingStatus === 'pending' ||
            rawListingStatus === 'approved' ||
            rawListingStatus === 'delisted'
              ? rawListingStatus
              : data.pendingReview
                ? 'pending'
                : data.verified
                  ? 'approved'
                  : 'pending';
          const st: ChargingStation = {
            id: String(data.id ?? d.id),
            hostUid: typeof data.hostUid === 'string' ? data.hostUid : undefined,
            name: String(data.name ?? ''),
            address: String(data.address ?? ''),
            city: data.city as ChargingStation['city'],
            verified: Boolean(data.verified),
            pendingReview: typeof data.pendingReview === 'boolean' ? data.pendingReview : undefined,
            listingStatus,
            maxKw: Number(data.maxKw ?? 60),
            connectors: (data.connectors as StationConnectorSummary[]) ?? [],
            backup: Boolean(data.backup),
            backupLabel: String(data.backupLabel ?? ''),
            backupDetail: String(data.backupDetail ?? ''),
            solarPct: Number(data.solarPct ?? 0),
            uptimePct: String(data.uptimePct ?? '99.0%'),
            coords: String(data.coords ?? ''),
            ratePkr: Number(data.ratePkr ?? 100),
            pinX: Number(data.pinX ?? 50),
            pinY: Number(data.pinY ?? 50),
            ports: (data.ports as StationPort[]) ?? [],
            amenities: (data.amenities as ChargingStation['amenities']) ?? [],
            payoutMethod:
              typeof data.payoutMethod === 'string' ? (data.payoutMethod as PayoutMethod) : undefined,
            payoutLabel: typeof data.payoutLabel === 'string' ? data.payoutLabel : undefined,
            totalEarnedPkr: typeof data.totalEarnedPkr === 'number' ? data.totalEarnedPkr : 0,
            paidSessionsCount: typeof data.paidSessionsCount === 'number' ? data.paidSessionsCount : 0,
          };
          return { st, ts: toMillis(data.createdAt) };
        });

        // Sort newer host stations or initial order predictably
        const initOrder = new Map(INITIAL_STATIONS.map((s, idx) => [s.id, idx]));
        items.sort((a, b) => {
          const ia = initOrder.get(a.st.id);
          const ib = initOrder.get(b.st.id);
          if (ia !== undefined && ib !== undefined) return ia - ib;
          if (ia === undefined && ib !== undefined) return -1;
          if (ia !== undefined && ib === undefined) return 1;
          return b.ts - a.ts;
        });

        setFirestoreStations(items.map((x) => x.st));
        setStationsLoaded(true);
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'stations')
    );
    return () => unsub();
  }, [reportFatalFirestoreError]);

  // Public Marketplace snapshot
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'marketplace'),
      (snap) => {
        const items: Array<{ item: MarketplaceItem; ts: number }> = snap.docs.map((d) => {
          const data = d.data();
          const item: MarketplaceItem = {
            id: String(data.id ?? d.id),
            sellerUid: typeof data.sellerUid === 'string' ? data.sellerUid : undefined,
            cat: data.cat as MarketplaceCategory,
            icon: String(data.icon ?? 'directions_car'),
            badge: String(data.badge ?? ''),
            title: String(data.title ?? ''),
            partner: String(data.partner ?? ''),
            spec1: String(data.spec1 ?? ''),
            spec2: String(data.spec2 ?? ''),
            price: String(data.price ?? ''),
            numericPrice: Number(data.numericPrice ?? 0),
            leadsCount: Number(data.leadsCount ?? 0),
            status: (data.status as 'Active' | 'Paused') ?? 'Active',
            cta: String(data.cta ?? 'Request Quote'),
          };
          return { item, ts: toMillis(data.createdAt) };
        });

        const initOrder = new Map(INITIAL_MARKETPLACE.map((m, idx) => [m.id, idx]));
        items.sort((a, b) => {
          const ia = initOrder.get(a.item.id);
          const ib = initOrder.get(b.item.id);
          if (ia !== undefined && ib !== undefined) return ia - ib;
          if (ia === undefined && ib !== undefined) return -1;
          if (ia !== undefined && ib === undefined) return 1;
          return b.ts - a.ts;
        });

        setFirestoreMarketplace(items.map((x) => x.item));
        setMarketplaceLoaded(true);
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'marketplace')
    );
    return () => unsub();
  }, [reportFatalFirestoreError]);

  // Authenticated Driver Profile, Active Hold, & Charging Sessions listeners
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;

    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const rawVendor = data.vendorProfile as Record<string, unknown> | undefined;
        const vendorProfile: VendorOnboardingProfile | undefined =
          rawVendor && typeof rawVendor === 'object'
            ? {
                businessName: String(rawVendor.businessName ?? ''),
                city: (rawVendor.city as ChargingStation['city']) ?? 'Lahore',
                defaultPayoutMethod: (rawVendor.defaultPayoutMethod as PayoutMethod) ?? 'Raast',
                defaultBankName: String(rawVendor.defaultBankName ?? ''),
                defaultAccountTitle: String(rawVendor.defaultAccountTitle ?? ''),
                defaultAccountNumber: String(rawVendor.defaultAccountNumber ?? ''),
              }
            : undefined;
        const primaryVehicle = String(data.primaryVehicle ?? 'BYD Atto 3 (GB/T)');
        const membershipTier: MembershipTier =
          data.membershipTier === 'plus' || data.membershipTier === 'black' ? 'plus' : 'free';
        const membershipRenewsAt =
          typeof data.membershipRenewsAt === 'string' && data.membershipRenewsAt.length >= 2
            ? data.membershipRenewsAt
            : 'Standard Plan';
        const rawGarage = Array.isArray(data.garageVehicles)
          ? data.garageVehicles
              .filter((v): v is string => typeof v === 'string' && v.trim().length >= 2)
              .slice(0, 4)
          : [];
        const garageVehicles = rawGarage.length > 0 ? rawGarage : [primaryVehicle];

        const emailStr = String(data.email ?? firebaseUser.email ?? '');
        const isMasterAccount = emailStr.toLowerCase() === ADMIN_EMAIL.toLowerCase();
        const emailVerifiedNow = Boolean(data.emailVerified ?? firebaseUser.emailVerified);
        const phoneVerifiedNow = Boolean(data.phoneVerified ?? firebaseUser.phoneNumber);
        const verificationPending =
          typeof data.verificationPending === 'boolean'
            ? (isMasterAccount ? false : data.verificationPending)
            : false;

        setDriver({
          uid,
          name: String(data.name ?? firebaseUser.displayName ?? 'Voltra Driver'),
          initials: String(data.initials ?? getInitials(String(data.name ?? 'VT'))),
          phone: String(data.phone ?? firebaseUser.phoneNumber ?? ''),
          email: emailStr,
          primaryVehicle,
          homeCity: (data.homeCity as ChargingStation['city']) ?? 'Lahore',
          accountType: data.accountType === 'vendor' ? 'vendor' : 'driver',
          onboardingCompleted: Boolean(data.onboardingCompleted),
          vendorProfile,
          verified: Boolean(data.verified ?? firebaseUser.emailVerified),
          emailVerified: emailVerifiedNow,
          phoneVerified: phoneVerifiedNow,
          verificationPending,
          signedIn: true,
          walletBalancePkr: Number(data.walletBalancePkr ?? 0),
          energyChargedKwh: Number(data.energyChargedKwh ?? 0),
          totalSessions: Number(data.totalSessions ?? 0),
          avgTariffPkr: Number(data.avgTariffPkr ?? 102),
          fuelSavedPkr: Number(data.fuelSavedPkr ?? 0),
          membershipTier,
          membershipRenewsAt,
          garageVehicles,
        });
      },
      (err) => reportFatalFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubHold = onSnapshot(
      doc(db, 'users', uid, 'holds', 'current'),
      (snap) => {
        if (!snap.exists()) {
          setActiveHold(null);
          return;
        }
        const data = snap.data();
        const hold: ActiveHold = {
          code: String(data.code ?? ''),
          stationId: String(data.stationId ?? ''),
          stationName: String(data.stationName ?? ''),
          portId: String(data.portId ?? ''),
          connector: data.connector as ConnectorType,
          kw: Number(data.kw ?? 0),
          holdMinutes: Number(data.holdMinutes ?? 10),
          holdFeePkr: Number(data.holdFeePkr ?? 0),
          evModel: String(data.evModel ?? ''),
          createdAt: String(data.createdAtLabel ?? 'Just now'),
          expiresAt: Number(data.expiresAt ?? 0),
          status: data.status === 'charging' ? 'charging' : 'held',
          chargingStartedAt: typeof data.chargingStartedAt === 'number' ? data.chargingStartedAt : undefined,
        };
        setActiveHold(hold);
      },
      (err) => reportFatalFirestoreError(err, OperationType.GET, `users/${uid}/holds/current`)
    );

    const sessionsQuery = query(collection(db, 'users', uid, 'sessions'), where('uid', '==', uid));
    const unsubSessions = onSnapshot(
      sessionsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              ts: toMillis(data.createdAt),
              record: {
                id: d.id,
                date: String(data.date ?? ''),
                station: String(data.station ?? ''),
                stationId: typeof data.stationId === 'string' ? data.stationId : undefined,
                connector: String(data.connector ?? ''),
                energyKwh: Number(data.energyKwh ?? 0),
                totalPkr: Number(data.totalPkr ?? 0),
                status: 'Completed' as const,
                payoutDestinationMasked:
                  typeof data.payoutDestinationMasked === 'string'
                    ? data.payoutDestinationMasked
                    : undefined,
              },
            };
          })
          .sort((a, b) => b.ts - a.ts)
          .map((x) => x.record);
        setSessions(list);
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, `users/${uid}/sessions`)
    );

    return () => {
      unsubUser();
      unsubHold();
      unsubSessions();
    };
  }, [firebaseUser, reportFatalFirestoreError]);

  // Authenticated Buyer Leads listener (scoped strictly to security rules)
  useEffect(() => {
    if (!firebaseUser) {
      setBuyerLeads([]);
      return;
    }
    const uid = firebaseUser.uid;

    const mapLeadDoc = (d: { id: string; data: () => Record<string, unknown> }) => {
      const data = d.data();
      const ts = toMillis(data.createdAt);
      const lead: BuyerLead = {
        id: d.id,
        buyerUid: typeof data.buyerUid === 'string' ? data.buyerUid : undefined,
        sellerUid: typeof data.sellerUid === 'string' ? data.sellerUid : undefined,
        itemId: typeof data.itemId === 'string' ? data.itemId : undefined,
        buyerName: String(data.buyerName ?? ''),
        phone: String(data.phone ?? ''),
        inquiryType: String(data.inquiryType ?? ''),
        productTitle: String(data.productTitle ?? ''),
        location: String(data.location ?? ''),
        status: (data.status as BuyerLead['status']) ?? 'New',
        createdAt: String(data.createdAtLabel ?? 'Just now'),
        createdAtMs: ts || undefined,
      };
      return { lead, ts };
    };

    if (isAdmin) {
      const unsubAdminLeads = onSnapshot(
        collection(db, 'leads'),
        (snap) => {
          const merged = snap.docs
            .map((d) => mapLeadDoc({ id: d.id, data: () => d.data() }))
            .sort((a, b) => b.ts - a.ts)
            .map((x) => x.lead);
          setBuyerLeads(merged);
        },
        (err) => reportFatalFirestoreError(err, OperationType.LIST, 'leads')
      );
      return () => unsubAdminLeads();
    }

    let sellerMap = new Map<string, { lead: BuyerLead; ts: number }>();
    let buyerMap = new Map<string, { lead: BuyerLead; ts: number }>();

    const syncMerged = () => {
      const combined = new Map<string, { lead: BuyerLead; ts: number }>();
      sellerMap.forEach((v, k) => combined.set(k, v));
      buyerMap.forEach((v, k) => combined.set(k, v));
      const sorted = Array.from(combined.values())
        .sort((a, b) => b.ts - a.ts)
        .map((x) => x.lead);
      setBuyerLeads(sorted);
    };

    const unsubSeller = onSnapshot(
      query(collection(db, 'leads'), where('sellerUid', '==', uid)),
      (snap) => {
        sellerMap = new Map(
          snap.docs.map((d) => {
            const parsed = mapLeadDoc({ id: d.id, data: () => d.data() });
            return [d.id, parsed];
          })
        );
        syncMerged();
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'leads')
    );

    const unsubBuyer = onSnapshot(
      query(collection(db, 'leads'), where('buyerUid', '==', uid)),
      (snap) => {
        buyerMap = new Map(
          snap.docs.map((d) => {
            const parsed = mapLeadDoc({ id: d.id, data: () => d.data() });
            return [d.id, parsed];
          })
        );
        syncMerged();
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'leads')
    );

    return () => {
      unsubSeller();
      unsubBuyer();
    };
  }, [firebaseUser, isAdmin, reportFatalFirestoreError]);

  // Authenticated Host Payout Accounts & Direct Station Payouts listeners
  useEffect(() => {
    if (!firebaseUser) {
      setHostAccounts([]);
      setStationPayouts([]);
      return;
    }
    const uid = firebaseUser.uid;

    const mapAccountDoc = (d: { id: string; data: () => Record<string, unknown> }): HostPayoutAccount => {
      const data = d.data();
      return {
        stationId: String(data.stationId ?? d.id),
        hostUid: String(data.hostUid ?? ''),
        hostName: String(data.hostName ?? ''),
        phone: String(data.phone ?? ''),
        payoutMethod: (data.payoutMethod as PayoutMethod) ?? 'Raast',
        bankName: String(data.bankName ?? ''),
        accountTitle: String(data.accountTitle ?? ''),
        accountNumber: String(data.accountNumber ?? ''),
        payoutLabel: String(data.payoutLabel ?? ''),
        updatedAt: toMillis(data.updatedAt)
          ? new Date(toMillis(data.updatedAt)).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
            })
          : undefined,
      };
    };

    const accountsSource = isAdmin
      ? collection(db, 'hostAccounts')
      : query(collection(db, 'hostAccounts'), where('hostUid', '==', uid));

    const unsubAccounts = onSnapshot(
      accountsSource,
      (snap) => {
        setHostAccounts(snap.docs.map((d) => mapAccountDoc({ id: d.id, data: () => d.data() })));
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'hostAccounts')
    );

    const mapPayoutDoc = (d: { id: string; data: () => Record<string, unknown> }) => {
      const data = d.data();
      const ts = toMillis(data.createdAt);
      const record: StationPayoutRecord = {
        id: String(data.id ?? d.id),
        stationId: String(data.stationId ?? ''),
        stationName: String(data.stationName ?? ''),
        hostUid: String(data.hostUid ?? ''),
        driverUid: String(data.driverUid ?? ''),
        driverName: String(data.driverName ?? 'Voltra Driver'),
        paymentType: data.paymentType === 'hold_fee' ? 'hold_fee' : 'charging_session',
        energyKwh: Number(data.energyKwh ?? 0),
        amountPkr: Number(data.amountPkr ?? 0),
        payoutMethod: (data.payoutMethod as PayoutMethod) ?? 'Raast',
        payoutDestinationMasked: String(data.payoutDestinationMasked ?? 'Raast Direct'),
        settledAt: String(data.settledAtLabel ?? 'Just now'),
        createdAtMs: ts || undefined,
        status: 'Settled',
      };
      return { record, ts };
    };

    if (isAdmin) {
      const unsubAdminPayouts = onSnapshot(
        collection(db, 'stationPayouts'),
        (snap) => {
          const list = snap.docs
            .map((d) => mapPayoutDoc({ id: d.id, data: () => d.data() }))
            .sort((a, b) => b.ts - a.ts)
            .map((x) => x.record);
          setStationPayouts(list);
        },
        (err) => reportFatalFirestoreError(err, OperationType.LIST, 'stationPayouts')
      );
      return () => {
        unsubAccounts();
        unsubAdminPayouts();
      };
    }

    let hostMap = new Map<string, { record: StationPayoutRecord; ts: number }>();
    let driverMap = new Map<string, { record: StationPayoutRecord; ts: number }>();

    const syncMergedPayouts = () => {
      const combined = new Map<string, { record: StationPayoutRecord; ts: number }>();
      hostMap.forEach((v, k) => combined.set(k, v));
      driverMap.forEach((v, k) => combined.set(k, v));
      const sorted = Array.from(combined.values())
        .sort((a, b) => b.ts - a.ts)
        .map((x) => x.record);
      setStationPayouts(sorted);
    };

    const unsubHostPayouts = onSnapshot(
      query(collection(db, 'stationPayouts'), where('hostUid', '==', uid)),
      (snap) => {
        hostMap = new Map(
          snap.docs.map((d) => [d.id, mapPayoutDoc({ id: d.id, data: () => d.data() })])
        );
        syncMergedPayouts();
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'stationPayouts')
    );

    const unsubDriverPayouts = onSnapshot(
      query(collection(db, 'stationPayouts'), where('driverUid', '==', uid)),
      (snap) => {
        driverMap = new Map(
          snap.docs.map((d) => [d.id, mapPayoutDoc({ id: d.id, data: () => d.data() })])
        );
        syncMergedPayouts();
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'stationPayouts')
    );

    return () => {
      unsubAccounts();
      unsubHostPayouts();
      unsubDriverPayouts();
    };
  }, [firebaseUser, isAdmin, reportFatalFirestoreError]);

  // Master Administrator global listeners (users, host applications, admin grants)
  useEffect(() => {
    if (!firebaseUser || !isAdmin) {
      setAdminUsers([]);
      setAdminHostApplications([]);
      return;
    }

    let grantIds = new Set<string>();
    let rawUsers: Array<Omit<AdminUserSummary, 'hasAdminGrant'>> = [];

    const syncUsers = () => {
      setAdminUsers(
        rawUsers.map((u) => ({
          ...u,
          hasAdminGrant: Boolean(u.isMasterEmail || grantIds.has(u.uid)),
        }))
      );
    };

    const unsubGrants = onSnapshot(
      collection(db, 'admins'),
      (snap) => {
        grantIds = new Set(snap.docs.map((d) => d.id));
        syncUsers();
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'admins')
    );

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        rawUsers = snap.docs
          .map((d) => {
            const data = d.data();
            const uid = String(data.uid ?? d.id);
            const email = String(data.email ?? '');

            const createdAtMs = toMillis(data.createdAt) || undefined;
            return {
              uid,
              name: String(data.name ?? 'Voltra User'),
              initials: String(data.initials ?? getInitials(String(data.name ?? 'VU'))),
              phone: String(data.phone ?? ''),
              email,
              primaryVehicle: String(data.primaryVehicle ?? 'BYD Atto 3 (GB/T)'),
              homeCity: (data.homeCity as ChargingStation['city']) ?? 'Lahore',
              accountType: (data.accountType === 'vendor' ? 'vendor' : 'driver') as CustomerAccountType,
              verified: Boolean(data.verified),
              emailVerified: typeof data.emailVerified === 'boolean' ? data.emailVerified : Boolean(data.verified),
              phoneVerified: typeof data.phoneVerified === 'boolean' ? data.phoneVerified : false,
              verificationPending: typeof data.verificationPending === 'boolean' ? data.verificationPending : false,
              walletBalancePkr: Number(data.walletBalancePkr ?? 0),
              totalSessions: Number(data.totalSessions ?? 0),
              energyChargedKwh: Number(data.energyChargedKwh ?? 0),
              fuelSavedPkr: Number(data.fuelSavedPkr ?? 0),
              membershipTier: (data.membershipTier === 'plus' ? 'plus' : 'free') as MembershipTier,
              isMasterEmail: email.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
              createdAtMs,
            };
          })
          .sort((a, b) => {
            if (a.isMasterEmail && !b.isMasterEmail) return -1;
            if (!a.isMasterEmail && b.isMasterEmail) return 1;
            return b.totalSessions - a.totalSessions;
          });
        syncUsers();
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubApps = onSnapshot(
      collection(db, 'hostApplications'),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            const ts = toMillis(data.createdAt);
            return {
              ts,
              record: {
                id: d.id,
                hostUid: String(data.hostUid ?? ''),
                stationId: String(data.stationId ?? ''),
                hostName: String(data.hostName ?? ''),
                phone: String(data.phone ?? ''),
                createdAt: ts
                  ? new Date(ts).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  : 'Just now',
                createdAtMs: ts || undefined,
              },
            };
          })
          .sort((a, b) => b.ts - a.ts)
          .map((x) => x.record);
        setAdminHostApplications(list);
      },
      (err) => reportFatalFirestoreError(err, OperationType.LIST, 'hostApplications')
    );

    return () => {
      unsubGrants();
      unsubUsers();
      unsubApps();
    };
  }, [firebaseUser, isAdmin, reportFatalFirestoreError]);

  // Auto-release expired held bay in Firestore when countdown reaches 0
  useEffect(() => {
    if (!firebaseUser || !activeHold || activeHold.status !== 'held') return;
    if (!stationsLoaded) return;

    const uid = firebaseUser.uid;
    const msLeft = activeHold.expiresAt - Date.now();

    const releaseExpired = async () => {
      try {
        const batch = writeBatch(db);
        const st = firestoreStations.find((s) => s.id === activeHold.stationId);
        if (st) {
          const nextPorts = st.ports.map((p) =>
            p.id === activeHold.portId && p.status === 'held'
              ? { ...p, status: 'available' as const, note: `${p.connector} bay · Ready` }
              : p
          );
          batch.update(doc(db, 'stations', st.id), {
            ports: nextPorts,
            connectors: recomputeConnectors(nextPorts),
            updatedAt: serverTimestamp(),
          });
        }
        batch.delete(doc(db, 'users', uid, 'holds', 'current'));
        await batch.commit();
      } catch (err) {
        reportFatalFirestoreError(err, OperationType.WRITE, `users/${uid}/holds/current`);
      }
    };

    if (msLeft <= 0) {
      void releaseExpired();
      return;
    }

    const timer = window.setTimeout(() => {
      void releaseExpired();
    }, msLeft);
    return () => window.clearTimeout(timer);
  }, [activeHold, firebaseUser, firestoreStations, stationsLoaded, reportFatalFirestoreError]);

  // Sync browser hash back/forward
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute();
      setRoute(parsed.route);
      if (parsed.stationId) {
        setSelectedStationId(parsed.stationId);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback(
    (nextRoute: ScreenRoute, stationId?: string) => {
      const targetStation = stationId ?? selectedStationId;
      if (stationId) {
        setSelectedStationId(stationId);
      }
      setRoute(nextRoute);
      const nextHash = formatHash(nextRoute, nextRoute === 'station' ? targetStation : undefined);
      if (window.location.hash !== nextHash) {
        window.history.pushState(null, '', nextHash);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [selectedStationId]
  );

  const selectStation = (stationId: string) => {
    setSelectedStationId(stationId);
  };

  const signInWithGoogle = async (onboarding?: RegistrationOnboardingInput): Promise<SignInResult> => {
    setAuthError(null);
    const isRegistration = Boolean(onboarding);
    let normalizedOnboarding = onboarding;
    if (onboarding?.phone) {
      const phoneCheck = normalizeAndValidateMobilePhone(onboarding.phone);
      if (!phoneCheck.valid) {
        setAuthError(phoneCheck.error ?? 'Invalid mobile number.');
        return { success: false, error: phoneCheck.error };
      }
      normalizedOnboarding = { ...onboarding, phone: phoneCheck.e164 };
    }

    pendingOnboardingRef.current = normalizedOnboarding ?? null;
    pendingAuthModeRef.current = isRegistration ? 'register' : 'login';
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (isRegistration) {
        const emailCheck = validatePermanentEmail(cred.user.email ?? '');
        if (!emailCheck.valid) {
          pendingOnboardingRef.current = null;
          pendingAuthModeRef.current = null;
          await signOut(auth).catch(() => undefined);
          const msg = emailCheck.error ?? 'Temporary or disposable email addresses are blocked.';
          setAuthError(msg);
          return { success: false, error: msg };
        }
        setLoginBypassUid(null);
      } else {
        setLoginBypassUid(cred.user.uid);
      }

      const pending = pendingOnboardingRef.current ?? normalizedOnboarding;
      pendingOnboardingRef.current = null;
      pendingAuthModeRef.current = null;
      const accountType = await ensureUserProfile(cred.user, pending, { isRegistration });
      await ensureInitialCatalogSeeded(cred.user.uid);
      const isMaster = (cred.user.email ?? '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
      const verificationPending =
        !isRegistration || isMaster ? false : !(Boolean(cred.user.emailVerified) && Boolean(cred.user.phoneNumber));
      return { success: true, accountType, verificationPending };
    } catch (err: unknown) {
      pendingOnboardingRef.current = null;
      pendingAuthModeRef.current = null;
      const code = (err as { code?: string })?.code ?? '';
      let message = 'Google sign-in could not be completed. Please try again.';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        message = 'Sign-in window was closed before completing.';
      } else if (code === 'auth/popup-blocked') {
        message = 'Pop-up was blocked by your browser. Please allow pop-ups for this preview and try again.';
      }
      setAuthError(message);
      return { success: false, error: message };
    }
  };

  const signInWithEmail = async ({
    email,
    password,
  }: {
    email: string;
    password: string;
  }): Promise<SignInResult> => {
    setAuthError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      return { success: false, error: 'Please enter both your email address and password.' };
    }
    pendingAuthModeRef.current = 'login';
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      pendingAuthModeRef.current = null;
      setLoginBypassUid(cred.user.uid);
      const accountType = await ensureUserProfile(cred.user, undefined, { isRegistration: false });
      await ensureInitialCatalogSeeded(cred.user.uid);
      return { success: true, accountType, verificationPending: false };
    } catch (err: unknown) {
      pendingAuthModeRef.current = null;
      const code = (err as { code?: string })?.code ?? '';
      let message = 'Sign-in failed. Please verify your email and password.';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        message = 'Incorrect email or password. Please check your credentials or continue with Google.';
      } else if (code === 'auth/invalid-email') {
        message = 'Please enter a valid email address.';
      } else if (code === 'auth/operation-not-allowed') {
        message =
          'Email/Password sign-in is not enabled in Firebase Authentication. Please use Continue with Google.';
      } else if (code === 'auth/too-many-requests') {
        message = 'Too many failed attempts. Please wait a moment and try again.';
      }
      setAuthError(message);
      return { success: false, error: message };
    }
  };

  const registerWithEmail = async ({
    email,
    password,
    onboarding,
  }: {
    email: string;
    password: string;
    onboarding: RegistrationOnboardingInput;
  }): Promise<SignInResult> => {
    setAuthError(null);
    const emailCheck = validatePermanentEmail(email);
    if (!emailCheck.valid) {
      const msg = emailCheck.error ?? 'Temporary or disposable email addresses are blocked.';
      setAuthError(msg);
      return { success: false, error: msg };
    }
    if (password.length < 6) {
      return {
        success: false,
        error: 'Password must be at least 6 characters long.',
      };
    }
    const phoneCheck = normalizeAndValidateMobilePhone(onboarding.phone);
    if (!phoneCheck.valid) {
      const msg = phoneCheck.error ?? 'Please enter a valid mobile number.';
      setAuthError(msg);
      return { success: false, error: msg };
    }

    const normalizedOnboarding: RegistrationOnboardingInput = {
      ...onboarding,
      phone: phoneCheck.e164,
    };

    pendingOnboardingRef.current = normalizedOnboarding;
    pendingAuthModeRef.current = 'register';
    setLoginBypassUid(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, emailCheck.normalizedEmail, password);
      const displayName =
        normalizedOnboarding.accountType === 'vendor'
          ? (normalizedOnboarding.businessName || normalizedOnboarding.fullName).trim().slice(0, 100)
          : normalizedOnboarding.fullName.trim().slice(0, 100);
      if (displayName) {
        await updateProfile(cred.user, { displayName }).catch(() => undefined);
      }
      pendingOnboardingRef.current = null;
      pendingAuthModeRef.current = null;
      const accountType = await ensureUserProfile(cred.user, normalizedOnboarding, { isRegistration: true });
      await ensureInitialCatalogSeeded(cred.user.uid);
      await sendEmailVerification(cred.user).catch(() => undefined);
      return { success: true, accountType, verificationPending: true };
    } catch (err: unknown) {
      pendingOnboardingRef.current = null;
      pendingAuthModeRef.current = null;
      const code = (err as { code?: string })?.code ?? '';
      let message = 'Could not create your Voltra account. Please try again.';
      if (code === 'auth/email-already-in-use') {
        message = 'An account with this email already exists. Switch to Sign In or use Continue with Google.';
      } else if (code === 'auth/weak-password') {
        message = 'Password must be at least 6 characters long.';
      } else if (code === 'auth/invalid-email') {
        message = 'Please enter a valid permanent email address.';
      } else if (code === 'auth/operation-not-allowed') {
        message =
          'Email/Password sign-up is not enabled in Firebase Authentication. Click "Continue with Google" below to complete your onboarding immediately.';
      }
      setAuthError(message);
      return { success: false, error: message };
    }
  };

  const completeOnboarding = async (onboarding: RegistrationOnboardingInput): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register first.' };
    }
    try {
      await ensureUserProfile(firebaseUser, onboarding);
      return { success: true };
    } catch {
      return { success: false, error: 'Could not save onboarding profile.' };
    }
  };

  const sendVerificationEmailLink = async (): Promise<ActionResult> => {
    const current = auth.currentUser;
    if (!current) {
      return { success: false, error: 'Please sign in first.' };
    }
    if (current.emailVerified) {
      return { success: true };
    }
    try {
      await sendEmailVerification(current);
      return { success: true };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/too-many-requests') {
        return {
          success: false,
          error: 'Verification email sent recently. Please check your inbox/spam or wait 60 seconds.',
        };
      }
      return { success: false, error: 'Could not dispatch verification email. Please try again shortly.' };
    }
  };

  const refreshEmailVerificationStatus = async (): Promise<ActionResult & { emailVerified?: boolean }> => {
    const current = auth.currentUser;
    if (!current) {
      return { success: false, error: 'Please sign in first.' };
    }
    try {
      await reload(current);
      await current.getIdToken(true);
      const isNowEmailVerified = Boolean(current.emailVerified);
      if (!isNowEmailVerified) {
        return {
          success: false,
          emailVerified: false,
          error: 'Email is not verified yet. Open the verification link sent to your inbox, then click Check Status again.',
        };
      }

      const phoneVerifiedNow = Boolean(current.phoneNumber) || Boolean(driver.phoneVerified);
      const isMaster = (current.email ?? '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
      await updateDoc(doc(db, 'users', current.uid), {
        emailVerified: true,
        verified: true,
        verificationPending: isMaster ? false : !phoneVerifiedNow,
        updatedAt: serverTimestamp(),
      });
      return { success: true, emailVerified: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `users/${current.uid}`);
      return { success: false, error: 'Could not refresh email verification status.' };
    }
  };

  const updatePendingPhoneNumber = async (
    phone: string
  ): Promise<ActionResult & { normalizedPhone?: string }> => {
    const current = auth.currentUser;
    if (!current) {
      return { success: false, error: 'Please sign in first.' };
    }
    const phoneCheck = normalizeAndValidateMobilePhone(phone);
    if (!phoneCheck.valid) {
      return { success: false, error: phoneCheck.error ?? 'Invalid mobile number.' };
    }
    try {
      await updateDoc(doc(db, 'users', current.uid), {
        phone: phoneCheck.e164,
        updatedAt: serverTimestamp(),
      });
      return { success: true, normalizedPhone: phoneCheck.e164 };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `users/${current.uid}`);
      return { success: false, error: 'Could not update mobile number.' };
    }
  };

  const sendMobileOtp = async ({
    phone,
    recaptchaContainer,
  }: {
    phone: string;
    recaptchaContainer: HTMLElement;
  }): Promise<ActionResult & { normalizedPhone?: string; setupRequired?: boolean }> => {
    const current = auth.currentUser;
    if (!current) {
      return { success: false, error: 'Please sign in first.' };
    }
    const phoneCheck = normalizeAndValidateMobilePhone(phone);
    if (!phoneCheck.valid) {
      return { success: false, error: phoneCheck.error ?? 'Enter a valid mobile number.' };
    }

    // If this exact phone number is already linked in Firebase Auth, sync immediately
    if (current.phoneNumber && current.phoneNumber === phoneCheck.e164) {
      await current.getIdToken(true);
      const emailVerifiedNow = Boolean(current.emailVerified);
      const isMaster = (current.email ?? '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
      await updateDoc(doc(db, 'users', current.uid), {
        phone: phoneCheck.e164,
        phoneVerified: true,
        verificationPending: isMaster ? false : !emailVerifiedNow,
        updatedAt: serverTimestamp(),
      });
      return { success: true, normalizedPhone: phoneCheck.e164 };
    }

    try {
      if (recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current.clear();
        recaptchaVerifierRef.current = null;
      }
      recaptchaContainer.textContent = '';

      const verifier = new RecaptchaVerifier(auth, recaptchaContainer, {
        size: 'invisible',
      });
      recaptchaVerifierRef.current = verifier;
      phoneConfirmationRef.current = null;
      phoneVerificationIdRef.current = null;
      pendingVerifiedPhoneRef.current = phoneCheck.e164;

      try {
        const confirmation = await linkWithPhoneNumber(current, phoneCheck.e164, verifier);
        phoneConfirmationRef.current = confirmation;
      } catch (linkErr: unknown) {
        const linkCode = (linkErr as { code?: string })?.code ?? '';
        if (linkCode === 'auth/provider-already-linked') {
          const phoneProvider = new PhoneAuthProvider(auth);
          const verificationId = await phoneProvider.verifyPhoneNumber(phoneCheck.e164, verifier);
          phoneVerificationIdRef.current = verificationId;
        } else {
          throw linkErr;
        }
      }

      if (driver.phone !== phoneCheck.e164) {
        await updateDoc(doc(db, 'users', current.uid), {
          phone: phoneCheck.e164,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }

      return { success: true, normalizedPhone: phoneCheck.e164 };
    } catch (err: unknown) {
      if (recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current.clear();
        recaptchaVerifierRef.current = null;
      }
      recaptchaContainer.textContent = '';

      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/billing-not-enabled' ||
        code === 'auth/unauthorized-domain' ||
        code === 'auth/captcha-check-failed' ||
        code === 'auth/invalid-app-credential'
      ) {
        return {
          success: false,
          setupRequired: true,
          error:
            code === 'auth/unauthorized-domain'
              ? `This preview domain (${window.location.hostname}) must be added to Firebase Console → Authentication → Settings → Authorized domains to send SMS OTPs.`
              : 'Firebase Phone Authentication is not active on this project yet. Enable the Phone provider (and optionally Test Phone Numbers) in Firebase Console → Authentication → Sign-in method.',
        };
      }
      if (code === 'auth/credential-already-in-use') {
        return {
          success: false,
          error: 'This mobile number is already linked to another Voltra account.',
        };
      }
      if (code === 'auth/invalid-phone-number') {
        return {
          success: false,
          error: 'Invalid mobile number format. Use +92 3XX XXXXXXX.',
        };
      }
      if (code === 'auth/too-many-requests') {
        return {
          success: false,
          error: 'Too many SMS attempts. Please wait a minute before requesting another code.',
        };
      }
      return {
        success: false,
        error: 'Could not send SMS verification code. Please double-check your number and try again.',
      };
    }
  };

  const verifyMobileOtp = async (otp: string): Promise<ActionResult> => {
    const current = auth.currentUser;
    if (!current) {
      return { success: false, error: 'Please sign in first.' };
    }
    const cleanOtp = otp.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      return { success: false, error: 'Enter the 6-digit SMS verification code.' };
    }

    try {
      if (phoneConfirmationRef.current) {
        await phoneConfirmationRef.current.confirm(cleanOtp);
      } else if (phoneVerificationIdRef.current) {
        const credential = PhoneAuthProvider.credential(phoneVerificationIdRef.current, cleanOtp);
        await updatePhoneNumber(current, credential);
      } else {
        return { success: false, error: 'Request an SMS verification code first.' };
      }

      await reload(current);
      await current.getIdToken(true);

      const verifiedPhone = current.phoneNumber || pendingVerifiedPhoneRef.current || driver.phone;
      const emailVerifiedNow = Boolean(current.emailVerified);
      const isMaster = (current.email ?? '').toLowerCase() === ADMIN_EMAIL.toLowerCase();

      await updateDoc(doc(db, 'users', current.uid), {
        phone: verifiedPhone.slice(0, 32),
        phoneVerified: true,
        emailVerified: emailVerifiedNow,
        verified: emailVerifiedNow,
        verificationPending: isMaster ? false : !emailVerifiedNow,
        updatedAt: serverTimestamp(),
      });

      phoneConfirmationRef.current = null;
      phoneVerificationIdRef.current = null;
      return { success: true };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/invalid-verification-code') {
        return { success: false, error: 'Incorrect 6-digit SMS code. Please check and try again.' };
      }
      if (code === 'auth/code-expired') {
        return { success: false, error: 'This SMS verification code has expired. Request a new code.' };
      }
      if (code === 'auth/credential-already-in-use') {
        return { success: false, error: 'This mobile number is already verified on another Voltra account.' };
      }
      return { success: false, error: 'Could not verify the SMS code. Please try again.' };
    }
  };

  const signOutDriver = async () => {
    phoneConfirmationRef.current = null;
    phoneVerificationIdRef.current = null;
    pendingAuthModeRef.current = null;
    setLoginBypassUid(null);
    if (recaptchaVerifierRef.current) {
      recaptchaVerifierRef.current.clear();
      recaptchaVerifierRef.current = null;
    }
    await signOut(auth);
    setPostAuthRoute(null);
    navigate('landing');
  };

  const requireVerificationGate = Boolean(
    driver.signedIn &&
      driver.verificationPending &&
      !isAdmin &&
      (!driver.uid || loginBypassUid !== driver.uid)
  );

  const reserveBay = async ({
    stationId,
    portId,
    holdMinutes,
    evModel,
  }: {
    stationId: string;
    portId: string;
    holdMinutes: number;
    evModel: string;
  }): Promise<ReserveBayResult> => {
    if (!firebaseUser) {
      return {
        hold: null,
        error: 'Please sign in or register first to lock a charging bay.',
      };
    }

    if (activeHold?.status === 'charging') {
      return {
        hold: null,
        error: 'Finish your active charging session in Driver Account before reserving another bay.',
      };
    }

    await ensureUserProfile(firebaseUser);
    await ensureInitialCatalogSeeded(firebaseUser.uid);

    const sourceStations = firestoreStations.length > 0 ? firestoreStations : stations;
    const station = sourceStations.find((s) => s.id === stationId);
    if (!station) {
      return { hold: null, error: 'Station not found.' };
    }
    const resolvedListingStatus =
      station.listingStatus ??
      (station.pendingReview ? 'pending' : station.verified ? 'approved' : 'pending');
    if (resolvedListingStatus !== 'approved') {
      return {
        hold: null,
        error:
          resolvedListingStatus === 'delisted'
            ? 'This station has been delisted by Master Administration and cannot accept reservations.'
            : 'This station is pending Master Administrator approval and cannot accept reservations yet.',
      };
    }

    const port = station.ports.find((p) => p.id === portId);
    if (!port || port.status !== 'available') {
      return {
        hold: null,
        error: 'This charging bay is no longer available. Please choose another available bay.',
      };
    }

    const holdFeePkr = getHoldFeePkr(holdMinutes, driver.membershipTier ?? 'free');
    const refundablePriorFee = activeHold?.status === 'held' ? activeHold.holdFeePkr : 0;
    const effectiveBalance = driver.walletBalancePkr + refundablePriorFee;

    if (effectiveBalance < holdFeePkr) {
      return {
        hold: null,
        error: `Insufficient Voltra Wallet balance. This hold requires PKR ${holdFeePkr.toLocaleString(
          'en-US'
        )}, and your available balance is PKR ${effectiveBalance.toLocaleString('en-US')}.`,
      };
    }

    const codeNum = generateSecureFourDigitCode();
    const prefix = station.city === 'Motorway M-2' ? 'M2' : station.city.slice(0, 3).toUpperCase();
    const holdLabel = holdMinutes === 60 ? '1h' : `${holdMinutes}m`;
    const expiresAt = Date.now() + holdMinutes * 60_000;
    const code = `VP-${prefix}-${codeNum}`;

    const newHold: ActiveHold = {
      code,
      stationId: station.id,
      stationName: station.name,
      portId: port.id,
      connector: port.connector,
      kw: port.kw,
      holdMinutes,
      holdFeePkr,
      evModel: evModel.slice(0, 80),
      createdAt: 'Just now',
      expiresAt,
      status: 'held',
    };

    try {
      const batch = writeBatch(db);
      const uid = firebaseUser.uid;

      // Release prior station bay if replacing an active hold on a different station
      if (activeHold && activeHold.stationId !== station.id) {
        const prevStation = sourceStations.find((s) => s.id === activeHold.stationId);
        if (prevStation) {
          const prevPorts = prevStation.ports.map((p) =>
            p.id === activeHold.portId && p.status === 'held'
              ? { ...p, status: 'available' as const, note: `${p.connector} bay · Ready` }
              : p
          );
          batch.update(doc(db, 'stations', prevStation.id), {
            ports: prevPorts,
            connectors: recomputeConnectors(prevPorts),
            updatedAt: serverTimestamp(),
          });
        }
      }

      // Update target station ports (release old port if same station + lock new port)
      const nextPorts = station.ports.map((p) => {
        if (activeHold && activeHold.stationId === station.id && p.id === activeHold.portId && p.status === 'held') {
          return { ...p, status: 'available' as const, note: `${p.connector} bay · Ready` };
        }
        if (p.id === port.id) {
          return {
            ...p,
            status: 'held' as const,
            note: `Reserved (${code} · ${holdLabel} hold)`,
          };
        }
        return p;
      });

      batch.update(doc(db, 'stations', station.id), {
        ports: nextPorts,
        connectors: recomputeConnectors(nextPorts),
        updatedAt: serverTimestamp(),
      });

      const holdRef = doc(db, 'users', uid, 'holds', 'current');
      if (activeHold) {
        batch.update(holdRef, {
          code,
          stationId: station.id,
          stationName: station.name,
          portId: port.id,
          connector: port.connector,
          kw: port.kw,
          holdMinutes,
          holdFeePkr,
          evModel: evModel.slice(0, 80),
          createdAtLabel: 'Just now',
          expiresAt,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(holdRef, {
          uid,
          code,
          stationId: station.id,
          stationName: station.name,
          portId: port.id,
          connector: port.connector,
          kw: port.kw,
          holdMinutes,
          holdFeePkr,
          evModel: evModel.slice(0, 80),
          createdAtLabel: 'Just now',
          expiresAt,
          status: 'held',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const nextBalance = driver.walletBalancePkr + refundablePriorFee - holdFeePkr;
      if (nextBalance !== driver.walletBalancePkr) {
        batch.update(doc(db, 'users', uid), {
          walletBalancePkr: nextBalance,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      return { hold: newHold };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/holds/current`);
      return { hold: null, error: 'Could not save bay hold. Please try again.' };
    }
  };

  const cancelActiveHold = async () => {
    if (!firebaseUser || !activeHold || activeHold.status === 'charging') return;
    const holdToCancel = activeHold;
    const uid = firebaseUser.uid;

    try {
      const batch = writeBatch(db);
      const st = stations.find((s) => s.id === holdToCancel.stationId);
      if (st) {
        const nextPorts = st.ports.map((p) =>
          p.id === holdToCancel.portId && p.status === 'held'
            ? { ...p, status: 'available' as const, note: `${p.connector} bay · Ready` }
            : p
        );
        batch.update(doc(db, 'stations', st.id), {
          ports: nextPorts,
          connectors: recomputeConnectors(nextPorts),
          updatedAt: serverTimestamp(),
        });
      }

      if (holdToCancel.holdFeePkr > 0) {
        batch.update(doc(db, 'users', uid), {
          walletBalancePkr: driver.walletBalancePkr + holdToCancel.holdFeePkr,
          updatedAt: serverTimestamp(),
        });
      }

      batch.delete(doc(db, 'users', uid, 'holds', 'current'));
      await batch.commit();
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.DELETE, `users/${uid}/holds/current`);
    }
  };

  const startChargingSession = async () => {
    if (!firebaseUser || !activeHold || activeHold.status !== 'held') return;
    const hold = activeHold;
    const uid = firebaseUser.uid;

    try {
      const batch = writeBatch(db);
      const st = stations.find((s) => s.id === hold.stationId);
      if (st) {
        const nextPorts = st.ports.map((p) =>
          p.id === hold.portId
            ? {
                ...p,
                status: 'occupied' as const,
                note: `${hold.evModel.split(' (')[0]} · Charging live (${hold.code})`,
              }
            : p
        );

        const stationUpdates: Record<string, unknown> = {
          ports: nextPorts,
          connectors: recomputeConnectors(nextPorts),
          updatedAt: serverTimestamp(),
        };

        // Paid arrival hold becomes non-refundable when driver plugs in — settle directly to station
        if (hold.holdFeePkr > 0 && st.hostUid) {
          const payoutRef = doc(collection(db, 'stationPayouts'));
          const payoutMethod: PayoutMethod = st.payoutMethod ?? 'Raast';
          const payoutDest = getStationPayoutLabel(st);
          const todayLabel = new Date().toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });
          stationUpdates.totalEarnedPkr = (st.totalEarnedPkr ?? 0) + hold.holdFeePkr;
          stationUpdates.paidSessionsCount = (st.paidSessionsCount ?? 0) + 1;

          batch.set(payoutRef, {
            id: payoutRef.id,
            stationId: st.id,
            stationName: st.name.slice(0, 120),
            hostUid: st.hostUid,
            driverUid: uid,
            driverName: (driver.name || 'Voltra Driver').slice(0, 100),
            paymentType: 'hold_fee',
            energyKwh: 0,
            amountPkr: hold.holdFeePkr,
            payoutMethod,
            payoutDestinationMasked: payoutDest.slice(0, 64),
            settledAtLabel: todayLabel,
            status: 'Settled',
            createdAt: serverTimestamp(),
          });
        }

        batch.update(doc(db, 'stations', st.id), stationUpdates);
      }

      batch.update(doc(db, 'users', uid, 'holds', 'current'), {
        status: 'charging',
        chargingStartedAt: Date.now(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `users/${uid}/holds/current`);
    }
  };

  const completeChargingSession = async (energyKwh: number): Promise<CompleteSessionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register first.' };
    }
    if (!activeHold) {
      return { success: false, error: 'No active session found.' };
    }

    if (!Number.isFinite(energyKwh) || energyKwh <= 0) {
      return { success: false, error: 'Please enter a valid charging energy amount (kWh).' };
    }

    const station = stations.find((s) => s.id === activeHold.stationId);
    const baseRatePkr = station?.ratePkr ?? 102;
    const ratePkr = getDiscountedRatePkr(baseRatePkr, driver.membershipTier ?? 'free');
    const cleanKwh = Math.max(1, Math.min(500, Math.round(energyKwh * 10) / 10));
    const totalPkr = Math.round(cleanKwh * ratePkr);

    if (driver.walletBalancePkr < totalPkr) {
      return {
        success: false,
        error: `Insufficient wallet balance for PKR ${totalPkr.toLocaleString(
          'en-US'
        )}. Please top up via Raast to settle and unlock cable.`,
      };
    }

    const today = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    const uid = firebaseUser.uid;
    const sessionRef = doc(collection(db, 'users', uid, 'sessions'));
    const completedHold = activeHold;
    const payoutMethod: PayoutMethod = station?.payoutMethod ?? 'Raast';
    const payoutDestinationMasked = getStationPayoutLabel(station).slice(0, 64);

    const newSession: ChargingSessionRecord = {
      id: sessionRef.id,
      date: today,
      station: completedHold.stationName,
      stationId: completedHold.stationId,
      connector: `${completedHold.connector} · ${completedHold.kw} kW`,
      energyKwh: cleanKwh,
      totalPkr,
      status: 'Completed',
      payoutDestinationMasked,
    };

    try {
      const batch = writeBatch(db);

      if (station) {
        const nextPorts = station.ports.map((p) =>
          p.id === completedHold.portId
            ? { ...p, status: 'available' as const, note: `${p.connector} bay · Ready` }
            : p
        );
        const stationUpdate: Record<string, unknown> = {
          ports: nextPorts,
          connectors: recomputeConnectors(nextPorts),
          updatedAt: serverTimestamp(),
        };

        if (station.hostUid && totalPkr > 0) {
          stationUpdate.totalEarnedPkr = (station.totalEarnedPkr ?? 0) + totalPkr;
          stationUpdate.paidSessionsCount = (station.paidSessionsCount ?? 0) + 1;

          const payoutRef = doc(collection(db, 'stationPayouts'));
          batch.set(payoutRef, {
            id: payoutRef.id,
            stationId: station.id,
            stationName: completedHold.stationName.slice(0, 120),
            hostUid: station.hostUid,
            driverUid: uid,
            driverName: (driver.name || 'Voltra Driver').slice(0, 100),
            paymentType: 'charging_session',
            energyKwh: cleanKwh,
            amountPkr: totalPkr,
            payoutMethod,
            payoutDestinationMasked,
            settledAtLabel: today,
            status: 'Settled',
            createdAt: serverTimestamp(),
          });
        }

        batch.update(doc(db, 'stations', station.id), stationUpdate);
      }

      batch.set(sessionRef, {
        uid,
        date: today,
        station: completedHold.stationName,
        stationId: completedHold.stationId,
        connector: `${completedHold.connector} · ${completedHold.kw} kW`,
        energyKwh: cleanKwh,
        totalPkr,
        status: 'Completed',
        payoutDestinationMasked,
        createdAt: serverTimestamp(),
      });

      const nextSessions = driver.totalSessions + 1;
      const nextKwh = Math.round((driver.energyChargedKwh + cleanKwh) * 10) / 10;
      const addedSavings = Math.max(0, Math.round(cleanKwh * 200 - totalPkr));
      const nextAvgTariff =
        driver.totalSessions === 0
          ? ratePkr
          : Math.round((driver.avgTariffPkr * driver.totalSessions + ratePkr) / nextSessions);

      batch.update(doc(db, 'users', uid), {
        walletBalancePkr: driver.walletBalancePkr - totalPkr,
        energyChargedKwh: nextKwh,
        totalSessions: nextSessions,
        avgTariffPkr: nextAvgTariff,
        fuelSavedPkr: driver.fuelSavedPkr + addedSavings,
        updatedAt: serverTimestamp(),
      });

      batch.delete(doc(db, 'users', uid, 'holds', 'current'));

      await batch.commit();
      return { success: true, session: newSession };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.WRITE, `users/${uid}/sessions/${sessionRef.id}`);
      return { success: false, error: 'Failed to settle charging session. Please retry.' };
    }
  };

  const addHostedStation = async ({
    name,
    city,
    address,
    connectors,
    kw,
    bays,
    ratePkr,
    backup,
    hostName,
    phone,
    payoutMethod,
    bankName = '',
    accountTitle,
    accountNumber,
  }: {
    name: string;
    city: ChargingStation['city'];
    address: string;
    connectors: ConnectorType[];
    kw: number;
    bays: number;
    ratePkr: number;
    backup: boolean;
    hostName: string;
    phone: string;
    payoutMethod: PayoutMethod;
    bankName?: string;
    accountTitle: string;
    accountNumber: string;
  }): Promise<HostStationResult> => {
    if (!firebaseUser) {
      return {
        station: null,
        error: 'Please sign in or register as a Station Vendor to submit a charger.',
      };
    }

    const cleanName = name.trim();
    const cleanAddress = address.trim();
    const cleanHost = hostName.trim();
    const cleanPhone = phone.trim();
    const cleanBank = bankName.trim().slice(0, 80);
    const cleanAccountTitle = accountTitle.trim();
    const cleanAccountNumber = accountNumber.trim();

    if (cleanName.length < 2 || cleanAddress.length < 3 || cleanHost.length < 2 || cleanPhone.length < 5) {
      return {
        station: null,
        error: 'Please enter a valid station name, address, operator name, and phone number.',
      };
    }

    if (cleanAccountTitle.length < 2 || cleanAccountNumber.length < 5) {
      return {
        station: null,
        error: 'Please enter a valid settlement account title and Raast ID / IBAN / mobile wallet number.',
      };
    }

    await ensureInitialCatalogSeeded(firebaseUser.uid);

    const id = `host-${Date.now()}`;
    const safeBays = Number.isFinite(bays) ? Math.max(1, Math.min(24, Math.round(bays))) : 2;
    const safeKw = Number.isFinite(kw) ? Math.max(1, Math.min(500, Math.round(kw))) : 60;
    const safeConnectors: ConnectorType[] = (connectors.length > 0 ? connectors : (['GB/T'] as ConnectorType[])).slice(
      0,
      Math.min(5, safeBays)
    );
    const perConn = Math.max(1, Math.floor(safeBays / safeConnectors.length));

    const summary: StationConnectorSummary[] = safeConnectors.map((type, idx) => {
      const count = idx === 0 ? safeBays - perConn * (safeConnectors.length - 1) : perConn;
      return { type, free: Math.max(1, count), total: Math.max(1, count) };
    });

    const ports: StationPort[] = [];
    let bayCounter = 1;
    summary.forEach((c) => {
      for (let i = 0; i < c.total; i++) {
        ports.push({
          id: `H${bayCounter++}`,
          connector: c.type,
          kw: safeKw,
          status: 'available',
          note: `${c.type} host bay · Ready`,
        });
      }
    });

    const cityCoords: Record<
      ChargingStation['city'],
      { x: number; y: number; lat: number; lng: number }
    > = {
      Lahore: { x: 78, y: 45, lat: 31.4697, lng: 74.2728 },
      Islamabad: { x: 43, y: 17, lat: 33.6844, lng: 73.0479 },
      Karachi: { x: 22, y: 81, lat: 24.8607, lng: 67.0011 },
      'Motorway M-2': { x: 52, y: 29, lat: 32.612, lng: 72.811 },
    };

    const basePin = cityCoords[city];
    const sameCityCount = stations.filter((s) => s.city === city).length;
    const offsets = [
      { dx: 0, dy: 0 },
      { dx: -6, dy: 5 },
      { dx: 6, dy: -4 },
      { dx: -5, dy: -6 },
      { dx: 7, dy: 6 },
    ];
    const offset = offsets[sameCityCount % offsets.length];
    const pinX = Math.max(10, Math.min(90, basePin.x + offset.dx));
    const pinY = Math.max(10, Math.min(90, basePin.y + offset.dy));
    const geoLat = (basePin.lat + offset.dy * 0.0035).toFixed(4);
    const geoLng = (basePin.lng + offset.dx * 0.004).toFixed(4);
    const formattedCoords = `${geoLat}° N, ${geoLng}° E`;
    const safeRate = Math.max(10, Math.min(500, Number(ratePkr) || 95));
    const payoutLabel = formatMaskedPayoutLabel(payoutMethod, cleanAccountNumber, cleanBank);

    const newStation: ChargingStation = {
      id,
      hostUid: firebaseUser.uid,
      name: cleanName.slice(0, 120),
      address: cleanAddress.slice(0, 220),
      city,
      verified: isAdmin,
      pendingReview: !isAdmin,
      listingStatus: isAdmin ? 'approved' : 'pending',
      maxKw: safeKw,
      connectors: summary,
      backup,
      backupLabel: backup ? 'Solar + Gen Backup · Load-Shedding Proof' : 'Grid Supply Only',
      backupDetail: backup
        ? 'Host-verified solar canopy & standby generator backup for uninterrupted charging.'
        : 'Connected to local utility distribution feeder.',
      solarPct: backup ? 60 : 0,
      uptimePct: '100%',
      coords: formattedCoords,
      ratePkr: safeRate,
      pinX,
      pinY,
      ports,
      amenities: [
        { icon: 'local_parking', label: 'Dedicated EV Bay' },
        { icon: 'shield', label: 'Site Security' },
      ],
      payoutMethod,
      payoutLabel,
      totalEarnedPkr: 0,
      paidSessionsCount: 0,
    };

    try {
      // Commit public station doc first so hostApplications & hostAccounts rules checking exists(/stations/id) pass
      await setDoc(doc(db, 'stations', id), {
        ...newStation,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await Promise.all([
        setDoc(doc(db, 'hostApplications', `app-${Date.now()}`), {
          hostUid: firebaseUser.uid,
          stationId: id,
          hostName: cleanHost.slice(0, 100),
          phone: cleanPhone.slice(0, 32),
          createdAt: serverTimestamp(),
        }),
        setDoc(doc(db, 'hostAccounts', id), {
          stationId: id,
          hostUid: firebaseUser.uid,
          hostName: cleanHost.slice(0, 100),
          phone: cleanPhone.slice(0, 32),
          payoutMethod,
          bankName: cleanBank,
          accountTitle: cleanAccountTitle.slice(0, 100),
          accountNumber: cleanAccountNumber.slice(0, 40),
          payoutLabel,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      ]);

      setSelectedStationId(id);
      return { station: newStation };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.CREATE, `stations/${id}`);
      return { station: null, error: 'Could not publish charger listing.' };
    }
  };

  const updateHostPayoutAccount = async ({
    stationId,
    payoutMethod,
    bankName = '',
    accountTitle,
    accountNumber,
  }: {
    stationId: string;
    payoutMethod: PayoutMethod;
    bankName?: string;
    accountTitle: string;
    accountNumber: string;
  }): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register first.' };
    }

    const station = stations.find((s) => s.id === stationId);
    if (!station) {
      return { success: false, error: 'Charging station not found.' };
    }
    if (station.hostUid && station.hostUid !== firebaseUser.uid && !isAdmin) {
      return { success: false, error: 'Only the station owner can update settlement account info.' };
    }

    const cleanBank = bankName.trim().slice(0, 80);
    const cleanTitle = accountTitle.trim().slice(0, 100);
    const cleanNumber = accountNumber.trim().slice(0, 40);
    if (cleanTitle.length < 2 || cleanNumber.length < 5) {
      return {
        success: false,
        error: 'Enter a valid account title and Raast ID / IBAN / mobile wallet number.',
      };
    }

    const payoutLabel = formatMaskedPayoutLabel(payoutMethod, cleanNumber, cleanBank);
    const existingAccount = hostAccounts.find((a) => a.stationId === stationId);

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'stations', stationId), {
        payoutMethod,
        payoutLabel,
        updatedAt: serverTimestamp(),
      });

      const accountRef = doc(db, 'hostAccounts', stationId);
      if (existingAccount) {
        batch.update(accountRef, {
          payoutMethod,
          bankName: cleanBank,
          accountTitle: cleanTitle,
          accountNumber: cleanNumber,
          payoutLabel,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(accountRef, {
          stationId,
          hostUid: station.hostUid || firebaseUser.uid,
          hostName: (driver.name || 'Voltra Host').slice(0, 100),
          phone: (driver.phone || '+92 300 0000000').slice(0, 32),
          payoutMethod,
          bankName: cleanBank,
          accountTitle: cleanTitle,
          accountNumber: cleanNumber,
          payoutLabel,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.WRITE, `hostAccounts/${stationId}`);
      return { success: false, error: 'Could not update station payout account.' };
    }
  };

  const topUpWallet = async (amountPkr: number): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register first.' };
    }
    if (!Number.isFinite(amountPkr) || amountPkr <= 0) {
      return { success: false, error: 'Please enter a valid top-up amount in PKR.' };
    }
    const cleanAmount = Math.max(100, Math.round(amountPkr));
    const uid = firebaseUser.uid;
    try {
      await updateDoc(doc(db, 'users', uid), {
        walletBalancePkr: Math.min(10_000_000, driver.walletBalancePkr + cleanAmount),
        updatedAt: serverTimestamp(),
      });
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      return { success: false, error: 'Wallet top-up failed.' };
    }
  };

  const updatePrimaryVehicle = async (vehicle: string): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register first.' };
    }
    const cleanVehicle = vehicle.trim().slice(0, 80);
    if (cleanVehicle.length < 2) {
      return { success: false, error: 'Please choose a valid EV model.' };
    }
    const uid = firebaseUser.uid;
    const maxGarage = getMembershipPlan(driver.membershipTier).maxGarageVehicles;
    const existingOthers = (driver.garageVehicles ?? [driver.primaryVehicle]).filter(
      (v) => v !== cleanVehicle
    );
    const nextGarage = [cleanVehicle, ...existingOthers].slice(0, maxGarage);

    try {
      await updateDoc(doc(db, 'users', uid), {
        primaryVehicle: cleanVehicle,
        garageVehicles: nextGarage,
        updatedAt: serverTimestamp(),
      });
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      return { success: false, error: 'Could not update EV model.' };
    }
  };

  const updateGarageVehicles = async (vehicles: string[]): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register first.' };
    }
    const uid = firebaseUser.uid;
    const maxGarage = getMembershipPlan(driver.membershipTier).maxGarageVehicles;
    const cleaned = Array.from(
      new Set(vehicles.map((v) => v.trim().slice(0, 80)).filter((v) => v.length >= 2))
    ).slice(0, maxGarage);

    const nextGarage = cleaned.length > 0 ? cleaned : [driver.primaryVehicle];
    const nextPrimary = nextGarage.includes(driver.primaryVehicle)
      ? driver.primaryVehicle
      : nextGarage[0];

    try {
      await updateDoc(doc(db, 'users', uid), {
        primaryVehicle: nextPrimary,
        garageVehicles: nextGarage,
        updatedAt: serverTimestamp(),
      });
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      return { success: false, error: 'Could not update EV garage.' };
    }
  };

  const upgradeMembership = async (
    tier: MembershipTier,
    billingMethod: 'wallet' | 'raast' = 'raast'
  ): Promise<ActionResult> => {
    if (!firebaseUser) {
      return {
        success: false,
        error: 'Please sign in or register first to activate Voltra Premium.',
      };
    }

    const plan = getMembershipPlan(tier);
    const uid = firebaseUser.uid;
    let nextWalletBalance = driver.walletBalancePkr;

    if (tier !== 'free' && billingMethod === 'wallet') {
      if (driver.walletBalancePkr < plan.monthlyPricePkr) {
        return {
          success: false,
          error: `Insufficient Voltra Wallet balance. ${plan.name} is PKR ${plan.monthlyPricePkr.toLocaleString(
            'en-US'
          )}/mo, while your wallet has PKR ${driver.walletBalancePkr.toLocaleString('en-US')}.`,
        };
      }
      nextWalletBalance = driver.walletBalancePkr - plan.monthlyPricePkr;
    }

    const renewsLabel =
      tier === 'free'
        ? 'Standard Plan'
        : new Date(Date.now() + 30 * 86_400_000)
            .toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })
            .slice(0, 32);

    try {
      await updateDoc(doc(db, 'users', uid), {
        membershipTier: tier,
        membershipRenewsAt: renewsLabel,
        walletBalancePkr: nextWalletBalance,
        updatedAt: serverTimestamp(),
      });
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      return { success: false, error: 'Could not update membership plan. Please try again.' };
    }
  };

  const submitMarketplaceInquiry = async ({
    itemId,
    buyerName,
    phone,
  }: {
    itemId: string;
    buyerName: string;
    phone: string;
  }): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register before sending an inquiry.' };
    }

    const cleanName = (buyerName.trim() || driver.name).slice(0, 100);
    const cleanPhone = (phone.trim() || driver.phone).slice(0, 32);

    if (cleanPhone.length < 5) {
      return { success: false, error: 'Please enter a valid +92 mobile or WhatsApp number.' };
    }

    await ensureInitialCatalogSeeded(firebaseUser.uid);

    const sourceItems = firestoreMarketplace.length > 0 ? firestoreMarketplace : marketplaceItems;
    const item = sourceItems.find((i) => i.id === itemId);
    if (!item) {
      return { success: false, error: 'Marketplace listing not found.' };
    }

    const leadId = `lead-${Date.now()}`;
    const inquiryType =
      item.cat === 'ev' ? 'Test Drive' : item.cat === 'wallbox' ? 'Install Quote' : 'Order Inquiry';

    let resolvedSellerUid = item.sellerUid;
    if (!resolvedSellerUid) {
      try {
        const marketSnap = await getDoc(doc(db, 'marketplace', item.id));
        if (marketSnap.exists()) {
          const data = marketSnap.data();
          if (typeof data.sellerUid === 'string' && data.sellerUid.length > 0) {
            resolvedSellerUid = data.sellerUid;
          }
        }
      } catch {
        // Fall through to validation error if marketplace doc cannot be read
      }
    }

    if (!resolvedSellerUid) {
      return {
        success: false,
        error: 'Listing seller information is currently unavailable. Please try again.',
      };
    }

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'leads', leadId), {
        buyerUid: firebaseUser.uid,
        sellerUid: resolvedSellerUid,
        itemId: item.id,
        buyerName: cleanName,
        phone: cleanPhone,
        inquiryType,
        productTitle: item.title.slice(0, 120),
        location: 'Pakistan · Voltra Marketplace',
        status: 'New',
        createdAtLabel: 'Just now',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'marketplace', item.id), {
        leadsCount: item.leadsCount + 1,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.CREATE, `leads/${leadId}`);
      return { success: false, error: 'Could not send inquiry.' };
    }
  };

  const addSellerProduct = async ({
    title,
    categoryLabel,
    priceStr,
    partner,
    spec1,
    spec2,
  }: {
    title: string;
    categoryLabel: string;
    priceStr: string;
    partner?: string;
    spec1?: string;
    spec2?: string;
  }): Promise<{ item: MarketplaceItem | null; error?: string }> => {
    if (!firebaseUser) {
      return { item: null, error: 'Please sign in or register to publish a product listing.' };
    }

    await ensureInitialCatalogSeeded(firebaseUser.uid);

    const cleanTitle = title.trim().slice(0, 120);
    const numeric = Number(priceStr.replace(/[^0-9]/g, '')) || 0;

    if (cleanTitle.length < 2 || numeric < 100) {
      return { item: null, error: 'Enter a valid product title and price (at least PKR 100).' };
    }

    const catMap: Record<string, { cat: MarketplaceCategory; icon: string; badge: string; cta: string }> = {
      'Electric SUV': { cat: 'ev', icon: 'directions_car', badge: 'Electric Car', cta: 'Book Test Drive' },
      '2-Wheeler': { cat: 'two-wheeler', icon: 'two_wheeler', badge: '2-Wheeler', cta: 'Request Quote' },
      'Home Charger': { cat: 'wallbox', icon: 'ev_station', badge: 'Home Charger', cta: 'Order + Install' },
      'DC Adapter': { cat: 'adapter', icon: 'electrical_services', badge: 'DC Adapter', cta: 'Order Now' },
    };

    const meta = catMap[categoryLabel] ?? catMap['Electric SUV'];
    const id = `mp-${Date.now()}`;

    const newItem: MarketplaceItem = {
      id,
      sellerUid: firebaseUser.uid,
      cat: meta.cat,
      icon: meta.icon,
      badge: meta.badge,
      title: cleanTitle,
      partner: (partner?.trim() || 'Hub Motors · Lahore').slice(0, 100),
      spec1: (
        spec1?.trim() ||
        (meta.cat === 'ev' ? '301 km Range' : meta.cat === 'wallbox' ? '7.4 kW AC' : 'Verified Gear')
      ).slice(0, 60),
      spec2: (spec2?.trim() || (meta.cat === 'ev' ? 'GB/T Ready' : 'Warranty Included')).slice(0, 60),
      price: `PKR ${numeric.toLocaleString('en-US')}`,
      numericPrice: Math.min(200_000_000, numeric),
      leadsCount: 0,
      status: 'Active',
      cta: meta.cta,
    };

    try {
      await setDoc(doc(db, 'marketplace', id), {
        ...newItem,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { item: newItem };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.CREATE, `marketplace/${id}`);
      return { item: null, error: 'Could not publish marketplace item.' };
    }
  };

  const updateSellerProduct = async (
    id: string,
    updates: Partial<Pick<MarketplaceItem, 'title' | 'numericPrice' | 'price' | 'status' | 'spec1' | 'spec2'>>
  ): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register to edit listings.' };
    }

    const existing = marketplaceItems.find((m) => m.id === id);
    if (!existing) {
      return { success: false, error: 'Listing not found.' };
    }

    if (existing.sellerUid && existing.sellerUid !== firebaseUser.uid && !isAdmin) {
      return { success: false, error: 'Only the listing owner can edit this product.' };
    }

    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) {
      const t = updates.title.trim().slice(0, 120);
      if (t.length < 2) return { success: false, error: 'Title must be at least 2 characters.' };
      payload.title = t;
    }
    if (updates.numericPrice !== undefined) {
      const np = Math.max(100, Math.min(200_000_000, updates.numericPrice));
      payload.numericPrice = np;
      payload.price = updates.price ?? `PKR ${np.toLocaleString('en-US')}`;
    } else if (updates.price !== undefined) {
      payload.price = updates.price.slice(0, 40);
    }
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.spec1 !== undefined) payload.spec1 = updates.spec1.slice(0, 60);
    if (updates.spec2 !== undefined) payload.spec2 = updates.spec2.slice(0, 60);

    try {
      await updateDoc(doc(db, 'marketplace', id), payload);
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `marketplace/${id}`);
      return { success: false, error: 'Could not update listing.' };
    }
  };

  const deleteSellerProduct = async (id: string): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register to remove listings.' };
    }

    const existing = marketplaceItems.find((m) => m.id === id);
    if (existing?.sellerUid && existing.sellerUid !== firebaseUser.uid && !isAdmin) {
      return { success: false, error: 'Only the listing owner can delete this product.' };
    }

    try {
      await deleteDoc(doc(db, 'marketplace', id));
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.DELETE, `marketplace/${id}`);
      return { success: false, error: 'Could not delete listing.' };
    }
  };

  const updateLeadStatus = async (leadId: string, status: BuyerLead['status']): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register first.' };
    }
    try {
      await updateDoc(doc(db, 'leads', leadId), {
        status,
        updatedAt: serverTimestamp(),
      });
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `leads/${leadId}`);
      return { success: false, error: 'Could not update lead status.' };
    }
  };

  const deleteLead = async (leadId: string): Promise<ActionResult> => {
    if (!firebaseUser) {
      return { success: false, error: 'Please sign in or register first.' };
    }
    try {
      await deleteDoc(doc(db, 'leads', leadId));
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.DELETE, `leads/${leadId}`);
      return { success: false, error: 'Could not remove lead.' };
    }
  };

  const adminSetStationListingStatus = async (
    stationId: string,
    status: StationListingStatus
  ): Promise<ActionResult> => {
    if (!firebaseUser || !isAdmin) {
      return { success: false, error: 'Master Administrator privileges required.' };
    }
    try {
      await updateDoc(doc(db, 'stations', stationId), {
        listingStatus: status,
        verified: status === 'approved',
        pendingReview: status === 'pending',
        updatedAt: serverTimestamp(),
      });
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `stations/${stationId}`);
      return { success: false, error: 'Could not update station listing status.' };
    }
  };

  const adminUpdateStation = async (
    stationId: string,
    updates: Partial<Pick<ChargingStation, 'name' | 'address' | 'city' | 'ratePkr' | 'maxKw' | 'backup' | 'solarPct'>>
  ): Promise<ActionResult> => {
    if (!firebaseUser || !isAdmin) {
      return { success: false, error: 'Master Administrator privileges required.' };
    }
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) {
      const cleanName = updates.name.trim().slice(0, 120);
      if (cleanName.length < 2) {
        return { success: false, error: 'Station name must be at least 2 characters.' };
      }
      payload.name = cleanName;
    }
    if (updates.address !== undefined) {
      const cleanAddress = updates.address.trim().slice(0, 220);
      if (cleanAddress.length < 3) {
        return { success: false, error: 'Address must be at least 3 characters.' };
      }
      payload.address = cleanAddress;
    }
    if (updates.city !== undefined) {
      payload.city = updates.city;
    }
    if (updates.ratePkr !== undefined) {
      if (!Number.isFinite(updates.ratePkr)) {
        return { success: false, error: 'Invalid tariff value.' };
      }
      payload.ratePkr = Math.max(10, Math.min(500, Math.round(updates.ratePkr)));
    }
    if (updates.maxKw !== undefined) {
      if (!Number.isFinite(updates.maxKw)) {
        return { success: false, error: 'Invalid kW rating.' };
      }
      payload.maxKw = Math.max(1, Math.min(500, Math.round(updates.maxKw)));
    }
    if (updates.backup !== undefined) {
      payload.backup = updates.backup;
      payload.backupLabel = updates.backup
        ? 'Solar + Gen Backup · Load-Shedding Proof'
        : 'Grid Supply Only';
      payload.backupDetail = updates.backup
        ? 'Master-verified solar canopy & standby generator backup for uninterrupted charging.'
        : 'Connected to local utility distribution feeder.';
    }
    if (updates.solarPct !== undefined) {
      if (!Number.isFinite(updates.solarPct)) {
        return { success: false, error: 'Invalid solar percentage.' };
      }
      payload.solarPct = Math.max(0, Math.min(100, Math.round(updates.solarPct)));
    }

    try {
      await updateDoc(doc(db, 'stations', stationId), payload);
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `stations/${stationId}`);
      return { success: false, error: 'Could not update charging station.' };
    }
  };

  const adminDeleteStation = async (stationId: string): Promise<ActionResult> => {
    if (!firebaseUser || !isAdmin) {
      return { success: false, error: 'Master Administrator privileges required.' };
    }
    try {
      await deleteDoc(doc(db, 'stations', stationId));
      const hasAcct = hostAccounts.some((a) => a.stationId === stationId);
      if (hasAcct) {
        await deleteDoc(doc(db, 'hostAccounts', stationId)).catch(() => undefined);
      }
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.DELETE, `stations/${stationId}`);
      return { success: false, error: 'Could not delete charging station.' };
    }
  };

  const adminUpdateUser = async (
    targetUid: string,
    updates: {
      accountType?: CustomerAccountType;
      membershipTier?: MembershipTier;
      verified?: boolean;
      walletBalancePkr?: number;
    }
  ): Promise<ActionResult> => {
    if (!firebaseUser || !isAdmin) {
      return { success: false, error: 'Master Administrator privileges required.' };
    }
    const target = adminUsers.find((u) => u.uid === targetUid);
    if (!target) {
      return { success: false, error: 'User account not found.' };
    }

    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.accountType !== undefined) {
      payload.accountType = updates.accountType;
    }
    if (updates.membershipTier !== undefined) {
      payload.membershipTier = updates.membershipTier;
      payload.membershipRenewsAt =
        updates.membershipTier === 'plus'
          ? new Date(Date.now() + 30 * 86_400_000)
              .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
              .slice(0, 32)
          : 'Standard Plan';
    }
    if (updates.verified !== undefined) {
      payload.verified = updates.verified;
    }
    if (updates.walletBalancePkr !== undefined) {
      if (!Number.isFinite(updates.walletBalancePkr)) {
        return { success: false, error: 'Invalid wallet balance.' };
      }
      payload.walletBalancePkr = Math.max(0, Math.min(10_000_000, Math.round(updates.walletBalancePkr)));
    }

    try {
      await updateDoc(doc(db, 'users', targetUid), payload);
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
      return { success: false, error: 'Could not update user account.' };
    }
  };

  const adminToggleAdminGrant = async (
    targetUid: string,
    targetEmail: string,
    grant: boolean
  ): Promise<ActionResult> => {
    if (!firebaseUser || !isAdmin) {
      return { success: false, error: 'Master Administrator privileges required.' };
    }
    if (!grant && targetEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
      return {
        success: false,
        error: 'The primary Master Administrator account cannot be revoked.',
      };
    }
    try {
      const ref = doc(db, 'admins', targetUid);
      if (grant) {
        await setDoc(ref, {
          uid: targetUid,
          email: targetEmail.slice(0, 160),
          grantedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(ref);
      }
      return { success: true };
    } catch (err) {
      reportFatalFirestoreError(err, OperationType.WRITE, `admins/${targetUid}`);
      return { success: false, error: 'Could not update administrator privileges.' };
    }
  };

  return (
    <VoltPakContext.Provider
      value={{
        theme,
        toggleTheme,
        route,
        selectedStationId,
        navigate,
        authReady,
        authError,
        isAdmin,
        isUnverifiedMasterEmail,
        postAuthRoute,
        setPostAuthRoute,
        allStations,
        stations,
        selectStation,
        reserveBay,
        cancelActiveHold,
        startChargingSession,
        completeChargingSession,
        addHostedStation,
        hostAccounts,
        stationPayouts,
        updateHostPayoutAccount,
        driver,
        activeHold,
        sessions,
        topUpWallet,
        updatePrimaryVehicle,
        updateGarageVehicles,
        upgradeMembership,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        completeOnboarding,
        sendVerificationEmailLink,
        refreshEmailVerificationStatus,
        sendMobileOtp,
        verifyMobileOtp,
        updatePendingPhoneNumber,
        signOutDriver,
        requireVerificationGate,
        marketplaceItems: marketplaceLoaded || marketplaceItems.length > 0 ? marketplaceItems : INITIAL_MARKETPLACE,
        buyerLeads,
        submitMarketplaceInquiry,
        addSellerProduct,
        updateSellerProduct,
        deleteSellerProduct,
        updateLeadStatus,
        deleteLead,
        adminUsers,
        adminHostApplications,
        adminSetStationListingStatus,
        adminUpdateStation,
        adminDeleteStation,
        adminUpdateUser,
        adminToggleAdminGrant,
      }}
    >
      {children}
    </VoltPakContext.Provider>
  );
}

export function useVoltPak() {
  const ctx = useContext(VoltPakContext);
  if (!ctx) {
    throw new Error('useVoltPak must be used inside VoltPakProvider');
  }
  return ctx;
}
