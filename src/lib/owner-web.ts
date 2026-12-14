import { cache } from 'react';
import { ProError, assertFeature } from '../core/entitlements';
import type { State } from '../core/club-sync';
import { buildOwnerReport, ownerRange, pickOwnerClubs, type OwnerClubState } from '../core/owner-report';
import { ONLINE_WINDOW_MS } from '../core/pro-devices';
import { prisma } from './prisma';
import { entitlementOf } from './pro-auth';
import { createSupabaseServerClient } from './supabase-server';

export const ownerWebAccess = cache(async () => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    throw new ProError(503, 'AUTH_UNAVAILABLE', 'Owner sign-in is unavailable on this server.');
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new ProError(401, 'AUTH_REQUIRED', 'Sign in to view your clubs.');
  if (!user.email_confirmed_at) throw new ProError(403, 'EMAIL_UNCONFIRMED', 'Confirm your email before accessing CueCloud Pro.');

  const { id, email } = user;
  const [member, entitlement] = await Promise.all([
    prisma.user.findUnique({ where: { supabaseId: id }, select: { role: true, club: { select: { suspended: true } } } }),
    entitlementOf(id),
  ]);
  if (member && (member.role !== 'owner' || member.club.suspended)) throw new ProError(403, 'OWNER_REQUIRED', 'This owner account cannot access the club workspace.');
  assertFeature(entitlement, 'web');
  return { id, email: email ?? '', entitlement };
});

const projectionWhere = (ownerId: string, primaryIds: string[]) => ({
  OR: [
    { websiteClubId: { in: primaryIds } },
    { proClub: { ownerSupabaseId: ownerId, archivedAt: null } },
  ],
});
async function primaryClubIds(ownerId: string) {
  const rows = await prisma.user.findMany({ where: { supabaseId: ownerId, role: 'owner', club: { suspended: false } }, select: { clubId: true } });
  return rows.map(row => row.clubId);
}

export async function ownerClubStates(ownerId: string, now = Date.now()): Promise<OwnerClubState[]> {
  const primary = await primaryClubIds(ownerId);
  const rows = await prisma.deviceSyncClub.findMany({
    where: projectionWhere(ownerId, primary),
    orderBy: { name: 'asc' },
    select: {
      id: true, name: true, state: true,
      proClub: { select: { name: true } },
      devices: { where: { revoked: false, lastSeen: { not: null } }, orderBy: { lastSeen: 'desc' }, take: 1, select: { lastSeen: true } },
      backups: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
    },
  });
  return rows.map(row => {
    const last = row.devices[0]?.lastSeen;
    return { id: row.id, name: row.proClub?.name ?? row.name, state: row.state as unknown as State, online: !!last && now - last.getTime() <= ONLINE_WINDOW_MS,
      lastSync: last?.toISOString() ?? null, lastBackup: row.backups[0]?.createdAt.toISOString() ?? null };
  });
}

export async function ownerReportData(ownerId: string, query: URLSearchParams, now = Date.now()) {
  const range = ownerRange(query, now);
  const clubs = await ownerClubStates(ownerId, now);
  const club = query.get('club') || 'all';
  const report = buildOwnerReport(pickOwnerClubs(clubs, club), range, now);
  return { report, club, clubs: clubs.map(({ id, name }) => ({ id, name })) };
}

export async function ownerDirectory(ownerId: string, section: 'clubs' | 'staff' | 'devices') {
  const primary = await primaryClubIds(ownerId);
  const where = projectionWhere(ownerId, primary);
  const label = (club: { name: string; proClub?: {name: string} | null }) => club.proClub?.name ?? club.name;
  if (section === 'clubs') {
    const synced = await ownerClubStates(ownerId);
    return synced.map(row => [row.name, String(row.state.tables.length), row.online ? 'Online' : 'Offline']);
  }
  const clubSelect = { name: true, proClub: { select: { name: true } } } as const;
  if (section === 'staff') {
    const rows = await prisma.deviceSyncStaff.findMany({ where: { club: where }, orderBy: { name: 'asc' }, select: {
      name: true, role: true, disabled: true, club: { select: clubSelect },
    } });
    return rows.map(row => [row.name, label(row.club), row.role[0].toUpperCase() + row.role.slice(1), row.disabled ? 'Removed' : 'Active']);
  }
  const rows = await prisma.deviceSyncDevice.findMany({ where: { club: where, revoked: false }, orderBy: { lastSeen: 'desc' }, select: {
    name: true, model: true, lastSeen: true, club: { select: clubSelect },
  } });
  return rows.map(row => [row.name || row.model || 'Unnamed device', label(row.club), row.lastSeen?.toISOString() ?? '']);
}

export function queryParams(raw: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) if (typeof value === 'string') params.set(key, value);
  return params;
}
