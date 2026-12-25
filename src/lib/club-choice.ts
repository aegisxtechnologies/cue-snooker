import { cookies } from 'next/headers';
import type { Entitlement } from '../core/entitlements';
import type { Prisma } from '../generated/client';
import { prisma } from './prisma';

// An owner with several clubs (Pro) picks on the website which one the pages show. The pick is only a pointer kept in a cookie on
// this browser: it never grants anything. Every read checks again that the club belongs to the signed-in owner, is not archived,
// is already on the cloud and that the plan still includes several clubs. Anything else means the main club.

export const CLUB_COOKIE = 'cue_club';
const ID = /^[A-Za-z0-9_-]{8,64}$/;

export const cleanChoice = (value: string | null | undefined): string | null => (value && ID.test(value) ? value : null);

/** The extra club picked on this browser (a ProClub id), or null for the main club. Outside a request there is no pick. */
export async function chosenClubCookie(): Promise<string | null> {
  try { return cleanChoice((await cookies()).get(CLUB_COOKIE)?.value); } catch { return null; }
}

/** The same pick, read from a request's Cookie header (route handlers that receive the Request). */
export function chosenClubFromRequest(request: Request): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === CLUB_COOKIE) {
      try { return cleanChoice(decodeURIComponent(part.slice(at + 1).trim())); } catch { return null; }
    }
  }
  return null;
}

export interface ChosenClub { syncClubId: string; proClubId: string; name: string; city: string }

/** The cloud club behind the owner's pick, or null when the main club should be shown. */
export async function chosenSyncClub(ownerId: string, proClubId: string | null, entitlement: Entitlement, db: Prisma.TransactionClient = prisma): Promise<ChosenClub | null> {
  if (!proClubId || !entitlement.features.includes('multi_club')) return null;
  const club = await db.proClub.findFirst({ where: { id: proClubId, ownerSupabaseId: ownerId, archivedAt: null }, select: { id: true, name: true, city: true, syncClub: { select: { id: true } } } });
  return club?.syncClub ? { syncClubId: club.syncClub.id, proClubId: club.id, name: club.name, city: club.city } : null;
}

/** Set-Cookie value for a pick (null clears it and goes back to the main club). */
export function choiceCookie(proClubId: string | null): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return proClubId
    ? `${CLUB_COOKIE}=${encodeURIComponent(proClubId)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`
    : `${CLUB_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`;
}
