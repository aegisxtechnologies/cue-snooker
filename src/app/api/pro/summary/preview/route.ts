import { cloudError, withCloudOwner } from '@/lib/pro-cloud-access';
import { proJson, proOptions } from '@/lib/pro-http';
import { summarySettings, summaryText } from '@/lib/pro-summary';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try {
    return proJson(await withCloudOwner(request, 'summary', async ({ tx, club }) => {
      const settings = await summarySettings(tx, club.id);
      return { text: await summaryText(tx, club, settings, Date.now()), sendAt: settings.sendAt, delivery: 'dev-not-sent' };
    }));
  } catch (error) { return cloudError(error); }
}
