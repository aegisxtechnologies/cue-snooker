import { accessAudit } from '@/lib/access-audit';
import { cloudClubOwner, cloudError } from '@/lib/pro-cloud-access';
import { proJson, proOptions } from '@/lib/pro-http';
import { testSummary } from '@/lib/pro-summary';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** Sends (or, with the development provider, records) a test summary to the owner's own number. */
export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-summary-test', 5, 10 * 60_000);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      const { phone } = await cloudClubOwner(tx, club, 'summary');
      const result = await testSummary(tx, club, phone);
      await accessAudit(tx, club.id, owner.id, null, 'summary.tested', null, { status: result.status, from: 'website' });
      return result;
    }));
  } catch (error) { return cloudError(error); }
}
