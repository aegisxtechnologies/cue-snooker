import { cloudClubOwner, cloudError } from '@/lib/pro-cloud-access';
import { proJson, proOptions } from '@/lib/pro-http';
import { summarySettings, summaryText } from '@/lib/pro-summary';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-summary-preview', 30, 10 * 60_000);
    return proJson(await withWebOwnerClub(request, async ({ tx, club }) => {
      await cloudClubOwner(tx, club, 'summary');
      const settings = await summarySettings(tx, club.id);
      return { text: await summaryText(tx, club, settings, Date.now()), sendAt: settings.sendAt, delivery: 'dev-not-sent' };
    }));
  } catch (error) { return cloudError(error); }
}
