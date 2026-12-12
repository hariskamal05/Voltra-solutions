export type ScreenRoute =
  | 'landing'
  | 'locator'
  | 'station'
  | 'planner'
  | 'account'
  | 'host'
  | 'marketplace'
  | 'partner'
  | 'premium'
  | 'admin'
  | 'auth'
  | 'register';

export type StationListingStatus = 'pending' | 'approved' | 'delisted';

export type MembershipTier = 'free' | 'plus';

export type ConnectorType = 'GB/T' | 'CCS2' | 'Type 2';

export interface StationConnectorSummary {
  type: ConnectorType;
  free: number;
  total: number;
}

export interface StationPort {
  id: string;
  connector: ConnectorType;
  kw: number;
  status: 'available' | 'occupied' | 'held';
  note: string;
}

export interface StationAmenity {
  icon: string;
  label: string;
}

export type PayoutMethod = 'Raast' | 'IBAN' | 'JazzCash' | 'Easypaisa';

export interface ChargingStation {
  id: string;
  hostUid?: string;
  name: string;
  address: string;
  city: 'Motorway M-2' | 'Lahore' | 'Islamabad' | 'Karachi';
  verified: boolean;
  pendingReview?: boolean;
  listingStatus?: StationListingStatus;
  maxKw: number;
  connectors: StationConnectorSummary[];
  backup: boolean;
  backupLabel: string;
  backupDetail: string;
  solarPct: number;
  uptimePct: string;
  coords: string;
  ratePkr: number;
  pinX: number;
  pinY: number;
  ports: StationPort[];
  amenities: StationAmenity[];
  payoutMethod?: PayoutMethod;
  payoutLabel?: string;
  totalEarnedPkr?: number;
  paidSessionsCount?: number;
}

export interface HostPayoutAccount {
  stationId: string;
  hostUid: string;
  hostName: string;
  phone: string;
  payoutMethod: PayoutMethod;
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  payoutLabel: string;
  updatedAt?: string;
}

export interface StationPayoutRecord {
  id: string;
  stationId: string;
  stationName: string;
  hostUid: string;
  driverUid: string;
  driverName: string;
  paymentType: 'hold_fee' | 'charging_session';
  energyKwh: number;
  amountPkr: number;
  payoutMethod: PayoutMethod;
  payoutDestinationMasked: string;
  settledAt: string;
  createdAtMs?: number;
  status: 'Settled';
}

export interface ActiveHold {
  code: string;
  stationId: string;
  stationName: string;
  portId: string;
  connector: ConnectorType;
  kw: number;
  holdMinutes: number;
  holdFeePkr: number;
  evModel: string;
  createdAt: string;
  expiresAt: number;
  status: 'held' | 'charging';
  chargingStartedAt?: number;
}

export interface ChargingSessionRecord {
  id: string;
  date: string;
  station: string;
  stationId?: string;
  connector: string;
  energyKwh: number;
  totalPkr: number;
  status: 'Completed' | 'Held';
  payoutDestinationMasked?: string;
}

export type CustomerAccountType = 'driver' | 'vendor';

export interface VendorOnboardingProfile {
  businessName: string;
  city: ChargingStation['city'];
  defaultPayoutMethod: PayoutMethod;
  defaultBankName: string;
  defaultAccountTitle: string;
  defaultAccountNumber: string;
}

export interface RegistrationOnboardingInput {
  accountType: CustomerAccountType;
  fullName: string;
  phone: string;
  homeCity: ChargingStation['city'];
  primaryVehicle: string;
  businessName?: string;
  payoutMethod?: PayoutMethod;
  bankName?: string;
  accountTitle?: string;
  accountNumber?: string;
}

export interface DriverProfile {
  uid?: string;
  name: string;
  initials: string;
  phone: string;
  email: string;
  primaryVehicle: string;
  homeCity?: ChargingStation['city'];
  accountType: CustomerAccountType;
  onboardingCompleted: boolean;
  vendorProfile?: VendorOnboardingProfile;
  verified: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  verificationPending?: boolean;
  signedIn: boolean;
  walletBalancePkr: number;
  energyChargedKwh: number;
  totalSessions: number;
  avgTariffPkr: number;
  fuelSavedPkr: number;
  membershipTier?: MembershipTier;
  membershipRenewsAt?: string;
  garageVehicles?: string[];
}

export type MarketplaceCategory = 'ev' | 'two-wheeler' | 'wallbox' | 'adapter';

export interface MarketplaceItem {
  id: string;
  sellerUid?: string;
  cat: MarketplaceCategory;
  icon: string;
  badge: string;
  title: string;
  partner: string;
  spec1: string;
  spec2: string;
  price: string;
  numericPrice: number;
  leadsCount: number;
  status: 'Active' | 'Paused';
  cta: string;
}

export interface BuyerLead {
  id: string;
  buyerUid?: string;
  sellerUid?: string;
  itemId?: string;
  buyerName: string;
  phone: string;
  inquiryType: string;
  productTitle: string;
  location: string;
  status: 'New' | 'Contacted' | 'Closed';
  createdAt: string;
  createdAtMs?: number;
}

export interface HostApplicationRecord {
  id: string;
  hostUid: string;
  stationId: string;
  hostName: string;
  phone: string;
  createdAt: string;
  createdAtMs?: number;
}

export interface AdminUserSummary {
  uid: string;
  name: string;
  initials: string;
  phone: string;
  email: string;
  primaryVehicle: string;
  homeCity: ChargingStation['city'];
  accountType: CustomerAccountType;
  verified: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  verificationPending?: boolean;
  walletBalancePkr: number;
  totalSessions: number;
  energyChargedKwh: number;
  fuelSavedPkr?: number;
  membershipTier: MembershipTier;
  isMasterEmail?: boolean;
  hasAdminGrant?: boolean;
  createdAtMs?: number;
}
