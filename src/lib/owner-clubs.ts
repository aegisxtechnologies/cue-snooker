import { randomBytes, randomUUID } from 'node:crypto';
import { emptyState, type State } from '../core/club-sync';
import { assertFeature, assertWithinLimit, ProError } from '../core/entitlements';
import { cleanClubInput, type ProClubDto } from '../core/pro-clubs';
import { requireEntitlement } from '../core/pro-service';
import { webDeviceId } from '../core/web-club-view';
import { accessAudit } from './access-audit';
import { chosenSyncClub, type ChosenClub } from './club-choice';
import { prisma } from './prisma';
import { proDeps } from './pro-auth';
import { hashPassword } from './staff-auth';

async function websiteOwner(ownerId: string) {
  const member = await prisma.user.findUnique({ where: { supabaseId: ownerId }, select: { role: true, clubId: true, name: true, club: { select: { suspended: true } } } });
  if (!member || member.role !== 'owner' || member.club.suspended) throw new ProError(403, 'OWNER_REQUIRED', 'Only the club owner can do this.');
  return member;
}

/**
 * A new club added from the website (Pro, several clubs). It goes straight onto the cloud with no tables, and the owner gets
 * an owner account in it, so the website can open it at once and any of the owner's phones can open it from Devices.
 * Uses the same lock and the same two limits as a phone opening an extra club (device-sync/owner): the plan's club count,
 * and at most limits.clubs - 1 extra clubs on the cloud next to the main club.
 */
export async function createCloudClub(ownerId: string, input: Record<string, unknown>, copyFromSyncClubId: string | null = null): Promise<ProClubDto> {
  const entitlement = await requireEntitlement(proDeps(), ownerId, 'multi_club');
  assertFeature(entitlement, 'sync');
  const fields = cleanClubInput(input);
  const member = await websiteOwner(ownerId);
  const unusablePassword = await hashPassword(randomBytes(24).toString('base64url'));
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Club" WHERE id=${member.clubId} FOR UPDATE`;
    assertWithinLimit(entitlement, 'clubs', await tx.proClub.count({ where: { ownerSupabaseId: ownerId, archivedAt: null } }));
    const onCloud = await tx.deviceSyncClub.count({ where: { proClub: { ownerSupabaseId: ownerId, archivedAt: null } } });
    if (onCloud >= entitlement.limits.clubs - 1) throw new ProError(402, 'LIMIT_REACHED', `Your plan allows ${entitlement.limits.clubs} clubs.`);
    const id = randomUUID(), now = new Date();
    await tx.proClub.create({ data: { id, ownerSupabaseId: ownerId, name: fields.name!, city: fields.city ?? '', address: fields.address ?? '', createdAt: now, updatedAt: now } });
    const deviceId = webDeviceId(ownerId);
    // As on the phone: the new club can start with the tables, rates and game times of the club being shown. Bills are never copied.
    const state = emptyState();
    if (copyFromSyncClubId) {
      const source = await tx.deviceSyncClub.findFirst({ where: { id: copyFromSyncClubId, OR: [{ websiteClubId: member.clubId }, { proClub: { ownerSupabaseId: ownerId } }] }, select: { state: true } });
      const from = source?.state as unknown as State | undefined;
      if (from) {
        state.tables = from.tables.map(table => ({ id: randomUUID(), name: table.name, rates: { ...table.rates }, ownerDeviceId: deviceId }));
        state.durations = { ...from.durations };
      }
    }
    const club = await tx.deviceSyncClub.create({ data: { name: fields.name!.slice(0, 100), proClubId: id, staffRequired: true, state: JSON.parse(JSON.stringify(state)) } });
    await accessAudit(tx, club.id, null, deviceId, 'club.linked', id, { source: 'website' });
    const owner = await tx.deviceSyncStaff.create({ data: { clubId: club.id, username: 'owner', name: (member.name || 'Owner').slice(0, 80), role: 'owner', passwordHash: unusablePassword, supabaseId: ownerId } });
    await accessAudit(tx, club.id, owner.id, deviceId, 'owner.provisioned', owner.id, { source: 'website' });
    return { id, name: fields.name!, city: fields.city ?? '', address: fields.address ?? '', archived: false, createdAt: now.toISOString(), cloudLinked: true };
  }, { timeout: 15000 });
}

/** Checks a pick before it is stored on the browser. null is always allowed: it means the main club. */
export async function checkClubChoice(ownerId: string, proClubId: unknown): Promise<ChosenClub | null> {
  await websiteOwner(ownerId);
  if (proClubId === null) return null;
  if (typeof proClubId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(proClubId)) throw new ProError(400, 'INVALID_CLUB', 'Choose a club.');
  const entitlement = await requireEntitlement(proDeps(), ownerId, 'multi_club');
  assertFeature(entitlement, 'sync');
  const chosen = await chosenSyncClub(ownerId, proClubId, entitlement);
  if (!chosen) throw new ProError(404, 'CLUB_UNAVAILABLE', 'That club is not on the cloud yet. Open it once on a phone with sync turned on.');
  return chosen;
}
