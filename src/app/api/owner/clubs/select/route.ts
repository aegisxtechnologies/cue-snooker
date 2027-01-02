import { choiceCookie } from '@/lib/club-choice';
import { checkClubChoice } from '@/lib/owner-clubs';
import { verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** Picks which club this browser shows. `clubId` is an extra club's id, or null for the main club. */
export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-clubs-select', 60, 10 * 60_000);
    const user = await verifiedOwner(request);
    const body = await readJson(request);
    const chosen = await checkClubChoice(user.id, body.clubId ?? null);
    return proJson({ current: chosen?.proClubId ?? null, name: chosen?.name ?? null }, 200, { 'Set-Cookie': choiceCookie(chosen?.proClubId ?? null) });
  } catch (error) { return proError(error); }
}
