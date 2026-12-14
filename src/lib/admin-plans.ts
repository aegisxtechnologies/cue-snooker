import type { BillingProviderKey, PlanConfig, PlanKey, SubStatus, SubscriptionRecord } from '../core/entitlements';
import { prisma } from './prisma';

const iso = (value: Date | null) => value?.toISOString() ?? null;

/** Every owner's subscription and the configured plans, in the shapes the pure rules take. Console use only. */
export async function loadSubscriptionData() {
  const [subscriptions, plans] = await Promise.all([prisma.proSubscription.findMany(), prisma.proPlan.findMany()]);
  const records: SubscriptionRecord[] = subscriptions.map(row => ({
    ownerId: row.ownerSupabaseId, planKey: row.planKey as PlanKey, status: row.status as SubStatus, trialEndsAt: iso(row.trialEndsAt),
    currentPeriodEnd: iso(row.currentPeriodEnd), provider: row.provider as BillingProviderKey, providerLabel: row.providerLabel,
    providerRef: row.providerRef, priceSnapshotRs: row.priceSnapshotRs, discountCode: row.discountCode, activeClubId: row.activeClubId,
    cancelledAt: iso(row.cancelledAt), trialUsed: row.trialUsed, createdAt: row.createdAt.toISOString(),
  }));
  const configs: PlanConfig[] | undefined = plans.length ? plans.map(row => ({
    key: row.key as PlanKey, name: row.name, priceRs: row.priceRs, period: row.period as PlanConfig['period'],
    maxClubs: row.maxClubs, maxDevices: row.maxDevices, maxStaff: row.maxStaff, trialDays: row.trialDays, active: row.active,
  })) : undefined;
  return { records, plans: configs };
}
