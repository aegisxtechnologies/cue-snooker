// Pure plan and entitlement rules. No I/O, no Node or browser APIs, so the server, the phone
// and the tests all use the same code. The server is the authority: it computes an Entitlement
// from the stored subscription. The phone only caches the result to decide what to show.

export type PlanKey = 'free' | 'pro_monthly' | 'pro_yearly';
export const PRO_PLAN_KEYS = ['pro_monthly', 'pro_yearly'] as const;
export type BillingProviderKey = 'stub' | 'google_play' | 'manual';
export type SubStatus = 'trialing' | 'active' | 'past_due' | 'cancel_scheduled' | 'paused' | 'expired';
export type ProFeature = 'multi_club' | 'sync' | 'staff' | 'backup' | 'summary' | 'web';
export const PRO_FEATURES: readonly ProFeature[] = ['multi_club', 'sync', 'staff', 'backup', 'summary', 'web'];
export type EntitlementState = 'free' | 'pro' | 'paused';

/** After the last successful check the phone keeps showing Pro this long past the period end. */
export const OFFLINE_GRACE_DAYS = 7;
const DAY = 86_400_000;

/**
 * Prices and limits are configuration. These are only the seed values for a new database and
 * for tests (the owner console edits the real rows). Never read these from a screen.
 */
export interface PlanConfig {
  key: PlanKey; name: string; priceRs: number; period: 'none' | 'month' | 'year';
  maxClubs: number; maxDevices: number; maxStaff: number; trialDays: number; active: boolean;
}
export const DEFAULT_PLANS: readonly PlanConfig[] = [
  { key: 'free', name: 'Free', priceRs: 0, period: 'none', maxClubs: 1, maxDevices: 1, maxStaff: 0, trialDays: 0, active: true },
  { key: 'pro_monthly', name: 'Pro monthly', priceRs: 2500, period: 'month', maxClubs: 3, maxDevices: 5, maxStaff: 10, trialDays: 14, active: true },
  { key: 'pro_yearly', name: 'Pro yearly', priceRs: 25000, period: 'year', maxClubs: 3, maxDevices: 5, maxStaff: 10, trialDays: 14, active: true },
];
/** What a Free or paused owner gets, whatever the plan table says. */
export const FREE_LIMITS = { clubs: 1, devices: 1, staff: 0 } as const;

export interface SubscriptionRecord {
  ownerId: string; planKey: PlanKey; status: SubStatus;
  trialEndsAt: string | null; currentPeriodEnd: string | null;
  provider: BillingProviderKey; providerLabel: string | null; providerRef: string | null;
  /** Price at sign-up: later price changes only affect new subscribers. */
  priceSnapshotRs: number; discountCode: string | null;
  /** A code the owner applied: this percent off, for this many more payments. Absent or 0 means none. */
  discountPercent?: number; discountPeriodsLeft?: number;
  /** The one club that keeps running when Pro ends. Null means the first created. */
  activeClubId: string | null; cancelledAt: string | null; trialUsed: boolean; createdAt: string;
}
export interface PaymentDto { id: string; date: string; label: string; amountRs: number }

export interface Entitlement {
  state: EntitlementState; pro: boolean;
  planKey: PlanKey; planName: string; status: SubStatus | 'none';
  priceRs: number; period: 'none' | 'month' | 'year';
  /** Trial end while trialing, otherwise the end of the paid period. */
  periodEnd: string | null; trial: boolean; cancelScheduled: boolean;
  provider: BillingProviderKey | null; billedBy: string | null;
  /** Row label on the billing screen: Renews, Next payment due, Trial ends or Ends. */
  periodLabel: 'Renews' | 'Next payment due' | 'Trial ends' | 'Ends' | null;
  limits: { clubs: number; devices: number; staff: number };
  features: ProFeature[]; activeClubId: string | null; history: PaymentDto[]; serverTime: string;
}

export class ProError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

const FREE_PLAN = DEFAULT_PLANS[0];
export const isProPlan = (key: unknown): key is typeof PRO_PLAN_KEYS[number] => PRO_PLAN_KEYS.includes(key as never);

function periodEndOf(sub: SubscriptionRecord) {
  return Date.parse((sub.status === 'trialing' ? sub.trialEndsAt ?? sub.currentPeriodEnd : sub.currentPeriodEnd) ?? '');
}

/**
 * A manually billed owner who has not paid yet keeps Pro for OFFLINE_GRACE_DAYS after the period end (the same
 * days the phone keeps showing Pro offline). A cancelled or trial period ends exactly on its date.
 */
const manualGraceMs = (sub: SubscriptionRecord | null) =>
  sub && sub.provider === 'manual' && (sub.status === 'active' || sub.status === 'past_due') ? OFFLINE_GRACE_DAYS * DAY : 0;

export interface PaymentLateness { daysLate: number; pausesAt: string }
/**
 * How late a manual payment is, from the period end. Null while it is not yet due (or when nothing is owed:
 * not manual, on a trial, or already cancelled). Pro pauses at the period end plus OFFLINE_GRACE_DAYS.
 * Pure, so the phone can recompute it offline from its cached entitlement.
 */
export function paymentLateness(e: Pick<Entitlement, 'provider' | 'periodEnd' | 'trial' | 'cancelScheduled'>, now: number): PaymentLateness | null {
  if (e.provider !== 'manual' || e.trial || e.cancelScheduled || !e.periodEnd) return null;
  const end = Date.parse(e.periodEnd);
  if (!Number.isFinite(end) || now < end) return null;
  return { daysLate: Math.floor((now - end) / DAY), pausesAt: new Date(end + OFFLINE_GRACE_DAYS * DAY).toISOString() };
}

export function entitlementFor(sub: SubscriptionRecord | null, plans: readonly PlanConfig[], now: number, history: PaymentDto[] = []): Entitlement {
  const freePlan = plans.find(p => p.key === 'free') ?? FREE_PLAN;
  const plan = (sub && plans.find(p => p.key === sub.planKey)) || freePlan;
  const end = sub ? periodEndOf(sub) : NaN;
  const everPro = !!sub && sub.planKey !== 'free';
  const grace = manualGraceMs(sub);
  const live = everPro && sub!.status !== 'paused' && sub!.status !== 'expired' && Number.isFinite(end) && now < end + grace;
  const late = live && grace > 0 && now >= end;
  const state: EntitlementState = live ? 'pro' : everPro ? 'paused' : 'free';
  const cancelScheduled = live && sub!.status === 'cancel_scheduled';
  const trial = live && sub!.status === 'trialing';
  const provider = sub?.provider ?? null;
  const billedBy = !sub ? null : provider === 'google_play' ? 'Google Play' : provider === 'manual' ? sub.providerLabel ?? 'Manual payment' : 'Free trial';
  return {
    state, pro: live, planKey: sub?.planKey ?? 'free', planName: plan.name, status: late ? 'past_due' : sub?.status ?? 'none',
    priceRs: sub ? sub.priceSnapshotRs : 0, period: plan.period,
    periodEnd: everPro && Number.isFinite(end) ? new Date(end).toISOString() : null, trial, cancelScheduled, provider, billedBy,
    periodLabel: !everPro ? null : cancelScheduled || !live ? 'Ends' : trial ? 'Trial ends' : provider === 'manual' ? 'Next payment due' : 'Renews',
    limits: live ? { clubs: plan.maxClubs, devices: plan.maxDevices, staff: plan.maxStaff } : { ...FREE_LIMITS },
    features: live ? [...PRO_FEATURES] : [], activeClubId: sub?.activeClubId ?? null, history, serverTime: new Date(now).toISOString(),
  };
}

export const hasFeature = (entitlement: Entitlement, feature: ProFeature) => entitlement.features.includes(feature);

/** Throws PRO_REQUIRED (HTTP 402) unless the owner is entitled to the feature. */
export function assertFeature(entitlement: Entitlement, feature: ProFeature) {
  if (!hasFeature(entitlement, feature)) {
    throw new ProError(402, 'PRO_REQUIRED', entitlement.state === 'paused'
      ? 'CueCloud Pro is paused. Upgrade to resume. Your data is safe.' : 'This is a CueCloud Pro feature.');
  }
}
/** Throws LIMIT_REACHED (HTTP 402) when adding one more would pass the plan limit. */
export function assertWithinLimit(entitlement: Entitlement, kind: keyof Entitlement['limits'], current: number) {
  if (current >= entitlement.limits[kind]) {
    throw new ProError(402, 'LIMIT_REACHED', `Your plan allows ${entitlement.limits[kind]} ${kind === 'staff' ? 'staff accounts' : kind}.`);
  }
}

export interface ProCacheEntry { ownerId: string; entitlement: Entitlement; checkedAt: string }
/** The longest paid period (a yearly plan, leap year included). A cached period end further than this past the last check is not believed. */
export const LONGEST_PERIOD_DAYS = 366;
/** Clock difference allowed between the phone and the server for the time of the last check. */
const CLOCK_SKEW_MS = DAY;

/**
 * The phone's offline decision about showing Pro screens. Fail closed: anything missing or malformed
 * is Free. The server still refuses Pro actions on its own during the grace days.
 * The cache is editable on a rooted phone, so it is only believed within what the server could have said at `checkedAt`:
 * a check time in the future is Free, and a period end is capped at one longest period after the check.
 */
export function cacheIsPro(cache: ProCacheEntry | null | undefined, now: number): boolean {
  const entitlement = cache?.entitlement;
  if (!entitlement || entitlement.pro !== true || typeof entitlement.periodEnd !== 'string') return false;
  const checked = Date.parse(cache?.checkedAt ?? '');
  if (!Number.isFinite(checked) || checked > now + CLOCK_SKEW_MS) return false;
  const end = Math.min(Date.parse(entitlement.periodEnd), checked + LONGEST_PERIOD_DAYS * DAY);
  return Number.isFinite(end) && now <= end + OFFLINE_GRACE_DAYS * DAY;
}

export function addPeriod(from: number, period: 'month' | 'year'): number {
  const date = new Date(from);
  date.setUTCMonth(date.getUTCMonth() + (period === 'year' ? 12 : 1));
  return date.getTime();
}
