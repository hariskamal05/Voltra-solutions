import { MembershipTier } from '../types/voltpak';

export interface MembershipPlanSpec {
  id: MembershipTier;
  name: string;
  tagline: string;
  monthlyPricePkr: number;
  holdWaiverLabel: string;
  freeHoldMaxMinutes: 10 | 30;
  kwhDiscountPct: number;
  maxGarageVehicles: number;
  recommended?: boolean;
  perks: string[];
}

export const MEMBERSHIP_PLANS: MembershipPlanSpec[] = [
  {
    id: 'free',
    name: 'Voltra Standard',
    tagline: 'Pay-as-you-go city and motorway charging across Pakistan.',
    monthlyPricePkr: 0,
    holdWaiverLabel: '10-min free bay hold',
    freeHoldMaxMinutes: 10,
    kwhDiscountPct: 0,
    maxGarageVehicles: 1,
    perks: [
      '10-minute free arrival bay hold (PKR 150–500 for 20–60 min)',
      'Standard station PKR/kWh tariffs via Raast wallet',
      'Live Motorway Planner coverage (M-1, M-2, M-3, M-4, M-5, M-9)',
      '1 primary EV profile saved to Driver Account',
    ],
  },
  {
    id: 'plus',
    name: 'Voltra Plus',
    tagline: 'One all-inclusive membership for frequent city & motorway EV drivers.',
    monthlyPricePkr: 1499,
    holdWaiverLabel: 'Free holds up to 30 min (50% off 1h)',
    freeHoldMaxMinutes: 30,
    kwhDiscountPct: 6,
    maxGarageVehicles: 3,
    recommended: true,
    perks: [
      'PKR 0 hold fee on 10, 20, & 30-min bay locks (PKR 250 for 1h)',
      'Automatic 6% per-kWh discount across verified Voltra stations',
      'Multi-EV Garage: save up to 3 EVs (family cars & e-scooters)',
      'Priority customer & motorway support + digital GST charging receipts',
    ],
  },
];

export function getMembershipPlan(tier?: MembershipTier): MembershipPlanSpec {
  return MEMBERSHIP_PLANS.find((p) => p.id === tier) ?? MEMBERSHIP_PLANS[0];
}

export function getMembershipDiscountPct(tier?: MembershipTier): number {
  return getMembershipPlan(tier).kwhDiscountPct;
}

export function getDiscountedRatePkr(baseRatePkr: number, tier?: MembershipTier): number {
  const pct = getMembershipDiscountPct(tier);
  if (pct <= 0) return baseRatePkr;
  return Math.max(1, Math.round(baseRatePkr * (1 - pct / 100)));
}

export function getTierHoldFeePkr(holdMinutes: number, tier?: MembershipTier): number {
  const activeTier: MembershipTier = tier ?? 'free';
  if (activeTier === 'plus') {
    if (holdMinutes <= 30) return 0;
    if (holdMinutes === 60) return 250;
    return 0;
  }
  if (holdMinutes === 20) return 150;
  if (holdMinutes === 30) return 300;
  if (holdMinutes === 60) return 500;
  return 0;
}
