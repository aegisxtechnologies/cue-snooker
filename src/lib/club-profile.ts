import type { Prisma } from '../generated/client';
import { accessAudit } from './access-audit';

/** A club's name and city, as the owner may change them from the website or the phone. */
export interface ClubProfile { name: string; city: string }
export interface ProfileProblem { code: string; message: string }

export function checkProfile(input: { name?: unknown; city?: unknown }): ClubProfile | ProfileProblem {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const city = typeof input.city === 'string' ? input.city.trim() : '';
  if (name.length < 2 || name.length > 80) return { code: 'INVALID_NAME', message: 'Enter your club name (2 to 80 characters).' };
  if (city.length < 2 || city.length > 60) return { code: 'INVALID_CITY', message: 'Enter your city (2 to 60 characters).' };
  return { name, city };
}
export const isProblem = (value: ClubProfile | ProfileProblem): value is ProfileProblem => 'code' in value;

/**
 * Saves a club's name and city where CueCloud keeps them: the website club, or an extra club of a Pro owner, and the synced copy
 * the phones use. The change is noted in the club's activity trail (names only, nothing else). The caller holds the club row lock when there is one.
 */
export async function applyClubProfile(
  tx: Prisma.TransactionClient,
  link: { syncClubId: string | null; websiteClubId: string | null; proClubId: string | null },
  profile: ClubProfile, actorId: string | null, deviceId: string | null,
) {
  if (link.proClubId) await tx.proClub.update({ where: { id: link.proClubId }, data: { name: profile.name, city: profile.city, updatedAt: new Date() } });
  else if (link.websiteClubId) await tx.club.update({ where: { id: link.websiteClubId }, data: { name: profile.name, city: profile.city } });
  if (link.syncClubId) {
    await tx.deviceSyncClub.update({ where: { id: link.syncClubId }, data: { name: profile.name } });
    await accessAudit(tx, link.syncClubId, actorId, deviceId, 'club.profile', null, { name: profile.name, city: profile.city });
  }
}
