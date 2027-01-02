import { assertFeature } from '@/core/entitlements';
import { cloudError } from '@/lib/pro-cloud-access';
import { syncEntitlementOf } from '@/lib/pro-auth';
import { proJson, proOptions } from '@/lib/pro-http';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';
import { clubConflicts } from '@/lib/sync-conflicts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** Phones with changes waiting for review, and past reviews, for the club the website shows. Read only. */
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-conflicts-read', 60, 10 * 60_000);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, ownerId }) => {
      assertFeature(await syncEntitlementOf(ownerId, tx), 'sync');
      return clubConflicts(tx, club.id);
    }));
  } catch (error) { return cloudError(error); }
}
