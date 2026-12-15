import { afterPayment } from './discounts';
import { addPeriod, ProError, type BillingProviderKey, type PlanConfig, type SubscriptionRecord } from './entitlements';

// Payment providers plug in here. Nothing in this file moves real money.
// Billing is still undecided (Google Play Billing vs manual JazzCash/Easypaisa/bank), so:
//   - StubProvider   : development only. Starts a free trial without any payment.
//   - ManualProvider : a CueCloud admin records a payment received outside the app (owner console, Phase 7).
//   - Google Play    : NOT implemented. It needs a Capacitor plugin and a boundary-test change, decided later.

export interface BillingContext { ownerId: string; plan: PlanConfig; existing: SubscriptionRecord | null; now: number }
export interface BillingResult {
  status: SubscriptionRecord['status']; trialEndsAt: string | null; currentPeriodEnd: string;
  provider: BillingProviderKey; providerLabel: string | null; providerRef: string | null; trialUsed: boolean;
}
export interface BillingProvider {
  key: BillingProviderKey;
  /** Starts a subscription for the owner. Throws ProError when this provider cannot do it. */
  start(context: BillingContext): Promise<BillingResult>;
}

const DAY = 86_400_000;

/** DEVELOPMENT ONLY. PAYMENT PROVIDER PLUGS IN HERE: a real provider verifies a purchase instead. */
export class StubProvider implements BillingProvider {
  key = 'stub' as const;
  async start({ plan, existing, now }: BillingContext): Promise<BillingResult> {
    if (plan.period === 'none') throw new ProError(400, 'INVALID_PLAN', 'Choose a Pro plan.');
    const trial = !existing?.trialUsed && plan.trialDays > 0;
    const end = trial ? now + plan.trialDays * DAY : addPeriod(now, plan.period);
    return {
      status: trial ? 'trialing' : 'active', trialEndsAt: trial ? new Date(end).toISOString() : existing?.trialEndsAt ?? null,
      currentPeriodEnd: new Date(end).toISOString(), provider: 'stub', providerLabel: null, providerRef: null, trialUsed: true,
    };
  }
}

/** Manual billing starts only when a payment is recorded; the owner cannot start it from the app. */
export class ManualProvider implements BillingProvider {
  key = 'manual' as const;
  async start(): Promise<BillingResult> {
    throw new ProError(409, 'BILLING_MANUAL', 'Your CueCloud contact activates Pro for you.');
  }
}

/** Placeholder until a real provider is chosen. Refuses cleanly instead of pretending to work. */
export class NotConfiguredProvider implements BillingProvider {
  constructor(public key: BillingProviderKey = 'google_play') {}
  async start(): Promise<BillingResult> {
    throw new ProError(503, 'BILLING_NOT_CONFIGURED', 'Buying Pro is not available yet.');
  }
}

export interface ManualPayment { receivedAt: number; methodLabel: string; reference?: string | null }
/**
 * Applies a manual payment (recorded by an admin) to a subscription: Pro runs one more period from
 * the later of the payment date and the current end. The price stays as it was at sign-up.
 */
export function applyManualPayment(ownerId: string, existing: SubscriptionRecord | null, plan: PlanConfig, payment: ManualPayment): SubscriptionRecord {
  if (plan.period === 'none') throw new ProError(400, 'INVALID_PLAN', 'Choose a Pro plan.');
  const currentEnd = existing?.currentPeriodEnd ? Date.parse(existing.currentPeriodEnd) : 0;
  const base = Math.max(payment.receivedAt, Number.isFinite(currentEnd) ? currentEnd : 0);
  return {
    ownerId, planKey: plan.key, status: 'active', trialEndsAt: existing?.trialEndsAt ?? null,
    currentPeriodEnd: new Date(addPeriod(base, plan.period)).toISOString(),
    provider: 'manual', providerLabel: payment.methodLabel, providerRef: payment.reference ?? null,
    priceSnapshotRs: existing && existing.provider === 'manual' && existing.planKey === plan.key ? existing.priceSnapshotRs : plan.priceRs,
    discountCode: existing?.discountCode ?? null, ...afterPayment(existing), activeClubId: existing?.activeClubId ?? null, cancelledAt: null,
    trialUsed: existing?.trialUsed ?? false, createdAt: existing?.createdAt ?? new Date(payment.receivedAt).toISOString(),
  };
}
