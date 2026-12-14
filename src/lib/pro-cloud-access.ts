import { timingSafeEqual } from 'node:crypto';
import type { DeviceSyncClub, Prisma } from '../generated/client';
import { ProError, assertFeature, type ProFeature } from '../core/entitlements';
import { accessResponse, AccessError, deviceFor, staffFor } from './staff-auth';
import { proError } from './pro-http';
import { syncEntitlementOf } from './pro-auth';
import { prisma } from './prisma';

type CloudFeature = Extract<ProFeature, 'backup' | 'summary'>;

export async function lockCloudClub(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${id} FOR UPDATE`;
  return tx.deviceSyncClub.findUniqueOrThrow({ where: { id } });
}

export async function cloudClubOwner(tx: Prisma.TransactionClient, club: DeviceSyncClub, feature: CloudFeature) {
  const extra = club.proClubId ? await tx.proClub.findUnique({ where: { id: club.proClubId } }) : null;
  const website = club.websiteClubId ? await tx.club.findUnique({ where: { id: club.websiteClubId }, select: { suspended: true } }) : null;
  const websiteOwner = club.websiteClubId ? await tx.user.findFirst({ where: { clubId: club.websiteClubId, role: 'owner', supabaseId: { not: null } }, select: { supabaseId: true, phone: true } }) : null;
  const ownerId = extra?.ownerSupabaseId ?? websiteOwner?.supabaseId;
  if (!ownerId || extra?.archivedAt || website?.suspended || !club.staffRequired) {
    throw new ProError(403, 'CLUB_UNAVAILABLE', 'Connect an active Pro club to use this feature.');
  }
  const entitlement = await syncEntitlementOf(ownerId, tx);
  assertFeature(entitlement, feature);
  const profile = websiteOwner ?? await tx.user.findFirst({ where: { supabaseId: ownerId, role: 'owner' }, select: { phone: true } });
  return { phone: profile?.phone ?? '' };
}

export async function withCloudOwner<T>(request: Request, feature: CloudFeature, action: (context: {
  tx: Prisma.TransactionClient; club: DeviceSyncClub; staffId: string; deviceId: string; phone: string;
}) => Promise<T>): Promise<T> {
  const device = await deviceFor(request, request.headers.get('X-Cue-Device-Id') ?? undefined);
  return prisma.$transaction(async tx => {
    const club = await lockCloudClub(tx, device.clubId);
    const current = await tx.deviceSyncDevice.findUniqueOrThrow({ where: { id: device.id } });
    if (current.revoked || current.clubId !== club.id || current.tokenHash !== device.tokenHash) throw new AccessError(401, 'DEVICE_REQUIRED', 'Device access was revoked.');
    const session = await staffFor(tx, current, request.headers.get('X-Cue-Staff-Token'));
    if (session.staff.role !== 'owner') throw new ProError(403, 'OWNER_REQUIRED', 'Only an owner can use this feature.');
    const { phone } = await cloudClubOwner(tx, club, feature);
    return action({ tx, club, staffId: session.staffId, deviceId: device.id, phone });
  }, { timeout: 15000 });
}

export function cloudError(error: unknown) {
  return error instanceof AccessError ? accessResponse(error) : proError(error);
}

export function requireCronSecret(request: Request) {
  const secret = process.env.CRON_SECRET;
  const supplied = request.headers.get('authorization') ?? '';
  const expected = secret ? Buffer.from('Bearer ' + secret) : Buffer.alloc(0);
  const actual = Buffer.from(supplied);
  if (!secret || secret.length < 32 || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new ProError(401, 'CRON_REQUIRED', 'Cron authentication is required.');
  }
}
