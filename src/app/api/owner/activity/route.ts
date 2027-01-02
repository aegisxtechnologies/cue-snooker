import { assertFeature } from '@/core/entitlements';
import { cloudError } from '@/lib/pro-cloud-access';
import { syncEntitlementOf } from '@/lib/pro-auth';
import { proJson, proOptions } from '@/lib/pro-http';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';
import { clubActivity } from '@/lib/club-activity';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** Who signed in, who changed what and which phones were added or removed, for the club the website shows. Read only. */
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-activity-read', 60, 10 * 60_000);
    const before = new URL(request.url).searchParams.get('before');
    const cursor = before && /^[A-Za-z0-9_-]{8,64}$/.test(before) ? before : null;
    return proJson(await withWebOwnerClub(request, async ({ tx, club, ownerId }) => {
      assertFeature(await syncEntitlementOf(ownerId, tx), 'sync');
      return clubActivity(tx, club.id, cursor);
    }));
  } catch (error) { return cloudError(error); }
}
