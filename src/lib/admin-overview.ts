import { buildAdminOverview, PAYMENT_MONTHS, type AdminClubInput, type AdminOverview } from '../core/admin-overview';
import { loadSubscriptionData } from './admin-plans';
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
  const [websiteClubs, proClubs, subscriptions, payments, syncRows] = await Promise.all([
    prisma.club.findMany({ where: { suspended: false }, select: { id: true, name: true, city: true, users: { where: { role: 'owner', supabaseId: { not: null } }, take: 1, select: { supabaseId: true } } } }),
    prisma.proClub.findMany({ where: { archivedAt: null }, select: { id: true, name: true, city: true, ownerSupabaseId: true } }),
    loadSubscriptionData(),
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
  return buildAdminOverview({
    clubs, subscriptions: subscriptions.records, plans: subscriptions.plans,
    payments: payments.map(row => ({ receivedAt: row.receivedAt.toISOString(), amountRs: row.amountRs })),
  }, now);
}
