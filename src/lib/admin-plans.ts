import { applyPlanEdits, describePlanEdits, planRows, planSubscribers, validatePlanEdits } from '../core/admin-plans';
import { DEFAULT_PLANS, type BillingProviderKey, type PlanConfig, type PlanKey, type SubStatus, type SubscriptionRecord } from '../core/entitlements';
import { prisma } from './prisma';
import { createProStore } from './pro-store';

const iso = (value: Date | null) => value?.toISOString() ?? null;

/** Every owner's subscription and the configured plans, in the shapes the pure rules take. Console use only. */
export async function loadSubscriptionData() {
  const [subscriptions, plans] = await Promise.all([prisma.proSubscription.findMany(), prisma.proPlan.findMany()]);
  const records: SubscriptionRecord[] = subscriptions.map(row => ({
    ownerId: row.ownerSupabaseId, planKey: row.planKey as PlanKey, status: row.status as SubStatus, trialEndsAt: iso(row.trialEndsAt),
    currentPeriodEnd: iso(row.currentPeriodEnd), provider: row.provider as BillingProviderKey, providerLabel: row.providerLabel,
    providerRef: row.providerRef, priceSnapshotRs: row.priceSnapshotRs, discountCode: row.discountCode,
    discountPercent: row.discountPercent, discountPeriodsLeft: row.discountPeriodsLeft, activeClubId: row.activeClubId,
    cancelledAt: iso(row.cancelledAt), trialUsed: row.trialUsed, createdAt: row.createdAt.toISOString(),
  }));
  const configs: PlanConfig[] | undefined = plans.length ? plans.map(row => ({
    key: row.key as PlanKey, name: row.name, priceRs: row.priceRs, period: row.period as PlanConfig['period'],
    maxClubs: row.maxClubs, maxDevices: row.maxDevices, maxStaff: row.maxStaff, trialDays: row.trialDays, active: row.active,
  })) : undefined;
  return { records, plans: configs };
}

/** The plans for the Plans and pricing page, with how many owners hold Pro on each. */
export async function adminPlans(now = Date.now()) {
  const data = await loadSubscriptionData();
  const plans = planRows(data.plans);
  return { plans, seeded: !data.plans, subscribers: planSubscribers(data.records, plans, now) };
}

/**
 * Saves plan edits and writes one audit row, all or nothing. Existing subscribers keep the price they signed up at
 * (`priceSnapshotRs` is stored on each subscription), so this only changes what new subscribers are offered.
 */
export async function savePlans(body: unknown, adminEmail: string) {
  return prisma.$transaction(async tx => {
    const stored = await createProStore(tx).plans();
    // A database that was never seeded gets the default rows first, so an edit has a row to change.
    const current = stored.length ? stored : DEFAULT_PLANS.map(plan => ({ ...plan }));
    const edits = validatePlanEdits(body, current);
    if (!edits.length) return { changed: 0, plans: current, audit: null };
    if (!stored.length) await tx.proPlan.createMany({ data: current.map(plan => ({ ...plan, updatedBy: adminEmail })) });
    const audit = describePlanEdits(current, edits);
    for (const edit of edits) {
      await tx.proPlan.update({ where: { key: edit.key }, data: {
        priceRs: edit.priceRs, maxClubs: edit.maxClubs, maxDevices: edit.maxDevices, maxStaff: edit.maxStaff,
        trialDays: edit.trialDays, active: edit.active, updatedBy: adminEmail, updatedAt: new Date(),
      } });
    }
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_PLANS', details: audit } });
    return { changed: edits.length, plans: applyPlanEdits(current, edits), audit };
  }, { isolationLevel: 'Serializable' });
}
