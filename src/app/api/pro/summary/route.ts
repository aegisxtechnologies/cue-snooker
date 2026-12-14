import { accessAudit } from '@/lib/access-audit';
import { cloudError, withCloudOwner } from '@/lib/pro-cloud-access';
import { proJson, proOptions, readJson } from '@/lib/pro-http';
import { saveSummary, summarySettings } from '@/lib/pro-summary';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try { return proJson(await withCloudOwner(request, 'summary', async ({ tx, club }) => ({ settings: await summarySettings(tx, club.id) }))); }
  catch (error) { return cloudError(error); }
}
export async function PUT(request: Request) {
  try {
    const input = await readJson(request, 8192);
    return proJson(await withCloudOwner(request, 'summary', async ({ tx, club, staffId, deviceId }) => {
      const settings = await saveSummary(tx, club.id, input);
      await accessAudit(tx, club.id, staffId, deviceId, 'summary.updated', null, { enabled: settings.enabled, recipientCount: settings.recipients.length });
      return { settings };
    }));
  } catch (error) { return cloudError(error); }
}
