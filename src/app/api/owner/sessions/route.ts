import { cloudError } from '@/lib/pro-cloud-access';
import { proJson, proOptions, readJson } from '@/lib/pro-http';
import { cloudStaffAccess } from '@/lib/pro-staff';
import { listStaffSessions, revokeStaffSession } from '@/lib/staff-sessions';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';
import { AccessError } from '@/lib/staff-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

const unavailable = () => new AccessError(403, 'CLUB_UNAVAILABLE', 'Connect an active Pro club to manage staff.');

/** The phones one staff member is signed in on (`?staffId=`), as on the phone's Account security. */
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-sessions-read', 60, 10 * 60_000);
    const staffId = new URL(request.url).searchParams.get('staffId');
    return proJson(await withWebOwnerClub(request, async ({ tx, club }) => {
      if (!await cloudStaffAccess(tx, club.id)) throw unavailable();
      return listStaffSessions(tx, club, staffId);
    }));
  } catch (error) { return cloudError(error); }
}

/** Signs a person out of one phone: `{ sessionId }`. The next time that phone is online it asks them to sign in again. */
export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-sessions-write', 30, 10 * 60_000);
    const body = await readJson(request, 2048);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      if (!await cloudStaffAccess(tx, club.id)) throw unavailable();
      return revokeStaffSession(tx, club, owner, body.sessionId);
    }));
  } catch (error) { return cloudError(error); }
}
