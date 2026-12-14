import { buildAdminOverview, PAYMENT_MONTHS, type AdminClubInput, type AdminOverview } from '../core/admin-overview';
import type { BillingProviderKey, PlanConfig, PlanKey, SubStatus, SubscriptionRecord } from '../core/entitlements';
import { prisma } from './prisma';

const iso = (value: Date | null) => value?.toISOString() ?? null;
const MONTH_MS = 31 * 86_400_000;

/**
 * Reads every club, owner plan and payment on the platform and returns the Overview figures. Super admin only:
 * the caller must have run checkSuperAdmin(). Only counts, plan state, club and city names leave this function;
 * no club data, customer names, phone numbers or tokens are read.
 */
export async function adminOverview(now = Date.now()): Promise<AdminOverview> {
  const since = new Date(now - (PAYMENT_MONTHS + 1) * MONTH_MS);
  const [websiteClubs, proClubs, subscriptions, plans, payments, syncRows] = await Promise.all([
    prisma.club.findMany({ where: { suspended: false }, select: { id: true, name: true, city: true, users: { where: { role: 'owner', supabaseId: { not: null } }, take: 1, select: { supabaseId: true } } } }),
    prisma.proClub.findMany({ where: { archivedAt: null }, select: { id: true, name: true, city: true, ownerSupabaseId: true } }),
    prisma.proSubscription.findMany(),
    prisma.proPlan.findMany(),
    prisma.proPayment.findMany({ where: { receivedAt: { gte: since } }, select: { receivedAt: true, amountRs: true } }),
    prisma.deviceSyncClub.findMany({
      where: { OR: [{ websiteClubId: { not: null } }, { proClubId: { not: null } }] },
      select: { websiteClubId: true, proClubId: true, devices: { where: { revoked: false, lastSeen: { not: null } }, orderBy: { lastSeen: 'desc' }, take: 1, select: { lastSeen: true } } },
    }),
  ]);

  const lastSync = new Map<string, string | null>();
  for (const row of syncRows) {
    const key = row.websiteClubId ?? row.proClubId;
    if (key) lastSync.set(key, iso(row.devices[0]?.lastSeen ?? null));
  }
  const clubs: AdminClubInput[] = [
    ...websiteClubs.map(club => ({ id: club.id, name: club.name, city: club.city, ownerId: club.users[0]?.supabaseId ?? null, lastSync: lastSync.get(club.id) ?? null })),
    ...proClubs.map(club => ({ id: club.id, name: club.name, city: club.city, ownerId: club.ownerSupabaseId, lastSync: lastSync.get(club.id) ?? null })),
  ];
  const records: SubscriptionRecord[] = subscriptions.map(row => ({
    ownerId: row.ownerSupabaseId, planKey: row.planKey as PlanKey, status: row.status as SubStatus, trialEndsAt: iso(row.trialEndsAt),
    currentPeriodEnd: iso(row.currentPeriodEnd), provider: row.provider as BillingProviderKey, providerLabel: row.providerLabel,
    providerRef: row.providerRef, priceSnapshotRs: row.priceSnapshotRs, discountCode: row.discountCode, activeClubId: row.activeClubId,
    cancelledAt: iso(row.cancelledAt), trialUsed: row.trialUsed, createdAt: row.createdAt.toISOString(),
  }));
  const planConfigs: PlanConfig[] | undefined = plans.length ? plans.map(row => ({
    key: row.key as PlanKey, name: row.name, priceRs: row.priceRs, period: row.period as PlanConfig['period'],
    maxClubs: row.maxClubs, maxDevices: row.maxDevices, maxStaff: row.maxStaff, trialDays: row.trialDays, active: row.active,
  })) : undefined;

  return buildAdminOverview({
    clubs, subscriptions: records, plans: planConfigs,
    payments: payments.map(row => ({ receivedAt: row.receivedAt.toISOString(), amountRs: row.amountRs })),
  }, now);
}
