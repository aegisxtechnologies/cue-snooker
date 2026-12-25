import { cloudError } from '@/lib/pro-cloud-access';
import { proJson, proOptions } from '@/lib/pro-http';
import { cloudStaffAccess, listShifts } from '@/lib/pro-staff';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';
import { AccessError } from '@/lib/staff-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** Every staff shift with its cash and sales, as the owner sees it on the phone. Shifts are opened and closed on the phones only. */
export async function GET(request: Request) {
  try {
    enforceRateLimit(request, 'owner-shifts-read', 60, 10 * 60_000);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      if (!await cloudStaffAccess(tx, club.id)) throw new AccessError(403, 'CLUB_UNAVAILABLE', 'Connect an active Pro club to see shifts.');
      return { shifts: await listShifts(tx, club, owner.id, 'owner') };
    }));
  } catch (error) { return cloudError(error); }
}
