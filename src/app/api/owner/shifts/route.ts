import { cloudError } from '@/lib/pro-cloud-access';
import { proJson, proOptions, readJson } from '@/lib/pro-http';
import { closeShiftAsOwner, cloudStaffAccess, listShifts } from '@/lib/pro-staff';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';
import { AccessError } from '@/lib/staff-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** Every staff shift with its cash and sales, as the owner sees it on the phone. Shifts are opened on the phones; the owner can close one here. */
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-shifts-read', 60, 10 * 60_000);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      if (!await cloudStaffAccess(tx, club.id)) throw new AccessError(403, 'CLUB_UNAVAILABLE', 'Connect an active Pro club to see shifts.');
      return { shifts: await listShifts(tx, club, owner.id, 'owner') };
    }));
  } catch (error) { return cloudError(error); }
}

/** Closes an open shift with the cash handed over: `{ shiftId, cashHandedOver }`. Only the club's owner can do this from the website. */
export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-shifts-write', 30, 10 * 60_000);
    const body = await readJson(request, 2048);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      if (!await cloudStaffAccess(tx, club.id)) throw new AccessError(403, 'CLUB_UNAVAILABLE', 'Connect an active Pro club to close shifts.');
      return closeShiftAsOwner(tx, club, owner, body.shiftId, body.cashHandedOver);
    }));
  } catch (error) { return cloudError(error); }
}
