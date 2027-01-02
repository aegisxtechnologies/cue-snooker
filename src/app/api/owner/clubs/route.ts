import { listClubs } from '@/core/pro-clubs';
import { currentEntitlement } from '@/core/pro-service';
import { choiceCookie, chosenClubFromRequest, chosenSyncClub } from '@/lib/club-choice';
import { createCloudClub } from '@/lib/owner-clubs';
import { clubDeps, proDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** The owner's clubs for the website's Clubs page and club switcher: the main club, the extra clubs and which one is shown. */
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-clubs-read', 120, 10 * 60_000);
    const user = await verifiedOwner(request);
    const clubs = await listClubs(clubDeps(), user.id);
    const member = await prisma.user.findUnique({ where: { supabaseId: user.id }, select: { club: { select: { name: true, city: true } } } });
    const chosen = await chosenSyncClub(user.id, chosenClubFromRequest(request), await currentEntitlement(proDeps(), user.id, false));
    return proJson({ main: { name: member?.club.name ?? 'Main club', city: member?.club.city ?? '' }, clubs, current: chosen?.proClubId ?? null });
  } catch (error) { return proError(error); }
}

/** Adds a club on the cloud and shows it on this browser straight away. */
export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-clubs-write', 10, 10 * 60_000);
    const user = await verifiedOwner(request);
    const body = await readJson(request);
    // `copyTables`: start with the tables, rates and game times of the club this browser is showing (the main club or a picked one).
    let copyFrom: string | null = null;
    if (body.copyTables === true) {
      const chosen = await chosenSyncClub(user.id, chosenClubFromRequest(request), await currentEntitlement(proDeps(), user.id, false));
      const member = await prisma.user.findUnique({ where: { supabaseId: user.id }, select: { clubId: true } });
      copyFrom = chosen?.syncClubId ?? (member ? (await prisma.deviceSyncClub.findUnique({ where: { websiteClubId: member.clubId }, select: { id: true } }))?.id ?? null : null);
    }
    const club = await createCloudClub(user.id, body, copyFrom);
    return proJson({ club }, 201, { 'Set-Cookie': choiceCookie(club.id) });
  } catch (error) { return proError(error); }
}
