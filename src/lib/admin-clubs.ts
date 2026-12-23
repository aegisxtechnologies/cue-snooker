import { adminClubContext, buildClubDetail, buildClubRows, type AdminClubRecord } from '../core/admin-clubs';
import type { ClubStats } from '../core/club-stats';
import { loadSubscriptionData } from './admin-plans';
import { loadClubStats } from './club-stats';
import { prisma } from './prisma';

/**
 * Every website club and every extra Pro club, with figures from its cloud copy and last check-in when it has synced.
 * Super admin only: callers must run checkSuperAdmin() first. The figures are the small saved summary (src/core/club-stats.ts),
 * not the bill history; staff, devices and tokens are not part of these records. Pages that only need names, owners and last
 * check-in pass `withStats: false`; their records then have `stats: null`.
 */
export async function loadClubRecords({ withStats = true }: { withStats?: boolean } = {}): Promise<AdminClubRecord[]> {
  const [websiteClubs, proClubs, tableCounts, syncRows, figures] = await Promise.all([
    prisma.club.findMany({ select: { id: true, name: true, city: true, suspended: true, createdAt: true,
      users: { where: { role: 'owner' }, orderBy: { createdAt: 'asc' }, take: 1, select: { name: true, phone: true, supabaseId: true } } } }),
    prisma.proClub.findMany({ where: { archivedAt: null }, select: { id: true, name: true, city: true, ownerSupabaseId: true, createdAt: true } }),
    prisma.table.groupBy({ by: ['clubId'], where: { isActive: true }, _count: { _all: true } }),
    prisma.deviceSyncClub.findMany({
      where: { OR: [{ websiteClubId: { not: null } }, { proClubId: { not: null } }] },
      select: { id: true, websiteClubId: true, proClubId: true, devices: { where: { revoked: false, lastSeen: { not: null } }, orderBy: { lastSeen: 'desc' }, take: 1, select: { lastSeen: true } } },
    }),
    withStats ? loadClubStats() : new Map<string, ClubStats>(),
  ]);
  const owners = new Map<string, { name: string; phone: string }>();
  for (const club of websiteClubs) { const owner = club.users[0]; if (owner?.supabaseId) owners.set(owner.supabaseId, { name: owner.name, phone: owner.phone }); }
  const tables = new Map(tableCounts.map(row => [row.clubId, row._count._all]));
  const synced = new Map<string, { stats: ClubStats | null; lastSync: string | null }>();
  for (const row of syncRows) {
    const key = row.websiteClubId ?? row.proClubId;
    if (key) synced.set(key, { stats: figures.get(row.id) ?? null, lastSync: row.devices[0]?.lastSeen?.toISOString() ?? null });
  }
  return [
    ...websiteClubs.map((club): AdminClubRecord => ({
      id: club.id, name: club.name, city: club.city, source: 'website', suspended: club.suspended, joinedAt: club.createdAt.toISOString(),
      ownerId: club.users[0]?.supabaseId ?? null, ownerName: club.users[0]?.name ?? '', ownerPhone: club.users[0]?.phone ?? '',
      stats: synced.get(club.id)?.stats ?? null, websiteTables: tables.get(club.id) ?? 0, lastSync: synced.get(club.id)?.lastSync ?? null,
    })),
    ...proClubs.map((club): AdminClubRecord => ({
      id: club.id, name: club.name, city: club.city, source: 'pro', suspended: false, joinedAt: club.createdAt.toISOString(),
      ownerId: club.ownerSupabaseId, ownerName: owners.get(club.ownerSupabaseId)?.name ?? '', ownerPhone: owners.get(club.ownerSupabaseId)?.phone ?? '',
      stats: synced.get(club.id)?.stats ?? null, websiteTables: 0, lastSync: synced.get(club.id)?.lastSync ?? null,
    })),
  ];
}

export async function adminClubRows(now = Date.now()) {
  const [records, subscriptions] = await Promise.all([loadClubRecords(), loadSubscriptionData()]);
  return buildClubRows(records, adminClubContext(subscriptions.records, subscriptions.plans, now));
}

/** One club for the detail page, or null when the id matches nothing. */
export async function adminClubDetail(id: string, now = Date.now()) {
  const [records, subscriptions] = await Promise.all([loadClubRecords(), loadSubscriptionData()]);
  const club = records.find(row => row.id === id);
  if (!club) return null;
  const [devices, staffAccounts, payments, audits] = await Promise.all([
    prisma.deviceSyncDevice.findMany({ where: { revoked: false, club: club.source === 'website' ? { websiteClubId: id } : { proClubId: id } },
      orderBy: { lastSeen: 'desc' }, select: { name: true, model: true, appVersion: true, lastSeen: true } }),
    prisma.deviceSyncStaff.count({ where: { disabled: false, club: club.source === 'website' ? { websiteClubId: id } : { proClubId: id } } }),
    club.ownerId ? prisma.proPayment.findMany({ where: { ownerSupabaseId: club.ownerId }, orderBy: { receivedAt: 'desc' }, take: 5, select: { receivedAt: true, amountRs: true, method: true } }) : [],
    club.source === 'website' ? prisma.auditLog.findMany({ where: { targetClubId: id }, orderBy: { createdAt: 'desc' }, take: 5, select: { createdAt: true, action: true, details: true } }) : [],
  ]);
  return buildClubDetail({
    club, staffAccounts,
    devices: devices.map(device => ({ name: device.name || device.model || 'Unnamed device', appVersion: device.appVersion, lastSeen: device.lastSeen?.toISOString() ?? null })),
    payments: payments.map(row => ({ receivedAt: row.receivedAt.toISOString(), amountRs: row.amountRs, method: row.method })),
    audits: audits.map(row => ({ createdAt: row.createdAt.toISOString(), action: row.action, details: row.details })),
  }, adminClubContext(subscriptions.records, subscriptions.plans, now));
}
