import type { DeviceSyncClub, DeviceSyncStaff, Prisma } from '../generated/client';
import { ProError } from '../core/entitlements';
import { currentEntitlement } from '../core/pro-service';
import { chosenClubFromRequest, chosenSyncClub } from './club-choice';
import { lockCloudClub } from './pro-cloud-access';
import { proDeps, verifiedOwner } from './pro-auth';
import { prisma } from './prisma';

export interface WebOwnerClub {
  tx: Prisma.TransactionClient;
  /** The synced copy of the club the website shows, locked for the length of the action. */
  club: DeviceSyncClub;
  /** The owner's own staff account in that club. Changes made on the website are recorded under it. */
  owner: DeviceSyncStaff;
  ownerId: string;
}

/**
 * Runs an owner action from the website on the club the website shows, the same club the phones sync.
 * The owner is the person behind the Supabase token (never anything in the request body), they must be the website club's owner,
 * and they must have an active owner account in the synced club. Feature and plan checks are left to the action,
 * exactly as on the phone. An extra club the owner picked on this browser is used instead of the main club while it is
 * theirs, unarchived, on the cloud and the plan includes several clubs (see club-choice.ts).
 */
export async function withWebOwnerClub<T>(request: Request, action: (context: WebOwnerClub) => Promise<T>): Promise<T> {
  const user = await verifiedOwner(request);
  const member = await prisma.user.findUnique({ where: { supabaseId: user.id }, select: { role: true, clubId: true, club: { select: { suspended: true } } } });
  if (!member || member.role !== 'owner' || member.club.suspended) throw new ProError(403, 'OWNER_REQUIRED', 'Only the club owner can do this.');
  const choice = chosenClubFromRequest(request);
  const chosen = choice ? await chosenSyncClub(user.id, choice, await currentEntitlement(proDeps(), user.id, false)) : null;
  const linked = chosen ? { id: chosen.syncClubId } : await prisma.deviceSyncClub.findUnique({ where: { websiteClubId: member.clubId }, select: { id: true } });
  if (!linked) throw new ProError(409, 'CLUB_NOT_CONNECTED', 'Connect this club to your phones first. Open Settings on the phone app and turn on sync.');
  return prisma.$transaction(async tx => {
    const club = await lockCloudClub(tx, linked.id);
    const owner = await tx.deviceSyncStaff.findFirst({ where: { clubId: club.id, supabaseId: user.id, role: 'owner', disabled: false } });
    if (!owner) throw new ProError(403, 'OWNER_REQUIRED', 'Sign in to the phone app as the owner once, then try again.');
    return action({ tx, club, owner, ownerId: user.id });
  }, { timeout: 15000 });
}
