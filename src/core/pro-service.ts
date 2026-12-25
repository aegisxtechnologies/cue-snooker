import type { BillingProvider } from './billing';
import {
  assertFeature, DEFAULT_PLANS, entitlementFor, isProPlan, ProError,
  type Entitlement, type PaymentDto, type PlanConfig, type ProFeature, type SubscriptionRecord,
} from './entitlements';

// The rules behind the /api/pro routes, written against a small store interface so the same code
// runs against Postgres (src/lib/pro-store.ts), in tests, and in the development-only phone preview.

export interface ProStore {
  plans(): Promise<PlanConfig[]>;
  subscription(ownerId: string): Promise<SubscriptionRecord | null>;
  saveSubscription(sub: SubscriptionRecord): Promise<void>;
  payments(ownerId: string): Promise<PaymentDto[]>;
}
export interface ProDeps { store: ProStore; provider: BillingProvider; now: () => number }

export class InMemoryProStore implements ProStore {
  subs = new Map<string, SubscriptionRecord>();
  paymentRows = new Map<string, PaymentDto[]>();
  constructor(public planRows: PlanConfig[] = DEFAULT_PLANS.map(p => ({ ...p }))) {}
  async plans() { return this.planRows.map(p => ({ ...p })); }
  async subscription(ownerId: string) { const row = this.subs.get(ownerId); return row ? { ...row } : null; }
  async saveSubscription(sub: SubscriptionRecord) { this.subs.set(sub.ownerId, { ...sub }); }
  async payments(ownerId: string) { return [...(this.paymentRows.get(ownerId) ?? [])]; }
}

export const validOwner = (ownerId: unknown): string => {
  if (typeof ownerId !== 'string' || !ownerId || ownerId.length > 100) throw new ProError(401, 'AUTH_REQUIRED', 'Sign in first.');
  return ownerId;
};

/** Plans shown to the owner: only active ones, never anything about other owners. */
export async function listPlans({ store }: ProDeps) {
  return (await store.plans()).filter(p => p.active);
}

export async function currentEntitlement(deps: ProDeps, ownerId: string, includeHistory = true): Promise<Entitlement> {
  const id = validOwner(ownerId);
  const [plans, sub, history] = await Promise.all([deps.store.plans(), deps.store.subscription(id), includeHistory ? deps.store.payments(id) : []]);
  return entitlementFor(sub, plans, deps.now(), history);
}

/** The server-side check every Pro route calls. Free and paused owners get PRO_REQUIRED (HTTP 402). */
export async function requireEntitlement(deps: ProDeps, ownerId: string, feature: ProFeature): Promise<Entitlement> {
  const entitlement = await currentEntitlement(deps, ownerId);
  assertFeature(entitlement, feature);
  return entitlement;
}

export async function subscribe(deps: ProDeps, ownerId: string, input: { planKey?: unknown }): Promise<Entitlement> {
  const id = validOwner(ownerId);
  if (!isProPlan(input.planKey)) throw new ProError(400, 'INVALID_PLAN', 'Choose monthly or yearly.');
  const plans = await deps.store.plans();
  const plan = plans.find(p => p.key === input.planKey);
  if (!plan || !plan.active) throw new ProError(400, 'INVALID_PLAN', 'That plan is not available.');
  const existing = await deps.store.subscription(id);
  const before = await currentEntitlement(deps, id);
  if (before.pro && !before.cancelScheduled) throw new ProError(409, 'ALREADY_PRO', 'This account is already on Pro.');
  if (before.pro && before.cancelScheduled) return resume(deps, id);
  const now = deps.now();
  const result = await deps.provider.start({ ownerId: id, plan, existing, now });
  await deps.store.saveSubscription({
    ownerId: id, planKey: plan.key, status: result.status, trialEndsAt: result.trialEndsAt, currentPeriodEnd: result.currentPeriodEnd,
    provider: result.provider, providerLabel: result.providerLabel, providerRef: result.providerRef,
    priceSnapshotRs: plan.priceRs, discountCode: existing?.discountCode ?? null,
    // A discount the owner already applied survives resubscribing; leaving these out would silently wipe it.
    discountPercent: existing?.discountPercent ?? 0, discountPeriodsLeft: existing?.discountPeriodsLeft ?? 0,
    activeClubId: existing?.activeClubId ?? null,
    cancelledAt: null, trialUsed: result.trialUsed || !!existing?.trialUsed, createdAt: existing?.createdAt ?? new Date(now).toISOString(),
  });
  return currentEntitlement(deps, id);
}

/**
 * Pro stays until the end of the paid period. Nothing is deleted; afterwards the owner is paused.
 * `activeClubId` is the club that keeps running: an extra club's id, null for the main club, or left out to keep the earlier choice.
 */
export async function cancel(deps: ProDeps, ownerId: string, input: { activeClubId?: unknown } = {}): Promise<Entitlement> {
  const id = validOwner(ownerId);
  const sub = await deps.store.subscription(id);
  const before = await currentEntitlement(deps, id);
  if (!sub || !before.pro) throw new ProError(409, 'NOT_PRO', 'There is no active Pro plan to cancel.');
  if (before.cancelScheduled) return before;
  const club = input.activeClubId;
  if (club !== undefined && club !== null && (typeof club !== 'string' || !club || club.length > 64)) throw new ProError(400, 'INVALID_CLUB', 'Choose which club keeps running.');
  await deps.store.saveSubscription({ ...sub, status: 'cancel_scheduled', cancelledAt: new Date(deps.now()).toISOString(), activeClubId: club === undefined ? sub.activeClubId : club as string | null });
  return currentEntitlement(deps, id);
}

/** Undo a cancel before the period ends ("Keep Pro"). */
export async function resume(deps: ProDeps, ownerId: string): Promise<Entitlement> {
  const id = validOwner(ownerId);
  const sub = await deps.store.subscription(id);
  const before = await currentEntitlement(deps, id);
  if (!sub || !before.pro) throw new ProError(409, 'NOT_PRO', 'Pro has ended. Subscribe again to resume.');
  if (!before.cancelScheduled) return before;
  const wasTrial = !!sub.trialEndsAt && sub.trialEndsAt === sub.currentPeriodEnd;
  await deps.store.saveSubscription({ ...sub, status: wasTrial ? 'trialing' : 'active', cancelledAt: null });
  return currentEntitlement(deps, id);
}

/** Re-reads what the server knows. A real provider would also re-link a purchase made on another phone. */
export async function restorePurchase(deps: ProDeps, ownerId: string): Promise<Entitlement> {
  return currentEntitlement(deps, validOwner(ownerId));
}
