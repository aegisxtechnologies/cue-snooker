import { ProError } from '@/core/entitlements';
import { cloudError } from '@/lib/pro-cloud-access';
import { proJson, proOptions, readJson } from '@/lib/pro-http';
import { cloudStaffAccess, manageTeam } from '@/lib/pro-staff';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';
import { AccessError, accessResponse } from '@/lib/staff-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

const WRITES = new Set(['team-create', 'team-update', 'team-remove']);
// A username already used in the club is a unique-key clash in the database. accessResponse turns it into the phone's
// "That username is already used" (409) instead of a server fault.
const duplicate = (error: unknown) => (error as { code?: unknown } | null)?.code === 'P2002';

/** The club's staff, from the website. The same rules as the phone's Staff and roles screen (lib/pro-staff). */
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-team-read', 60, 10 * 60_000);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      const access = await cloudStaffAccess(tx, club.id);
      if (!access) throw new AccessError(403, 'CLUB_UNAVAILABLE', 'Connect an active Pro club to manage staff.');
      return (await manageTeam(tx, access, owner, null, { action: 'team-list' })).data;
    }));
  } catch (error) { return cloudError(error); }
}

/** `action` is team-create, team-update or team-remove, with the same fields the phone sends. */
export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-team-write', 30, 10 * 60_000);
    const body = await readJson(request, 8192);
    const result = await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      // Checked after sign-in, so a caller who is not the owner learns nothing about which actions exist.
      if (typeof body.action !== 'string' || !WRITES.has(body.action)) throw new ProError(400, 'INVALID_ACTION', 'Unknown staff action.');
      const access = await cloudStaffAccess(tx, club.id);
      if (!access) throw new AccessError(403, 'CLUB_UNAVAILABLE', 'Connect an active Pro club to manage staff.');
      return manageTeam(tx, access, owner, null, body);
    });
    return proJson(result.data, result.status);
  } catch (error) { return duplicate(error) ? accessResponse(error) : cloudError(error); }
}
