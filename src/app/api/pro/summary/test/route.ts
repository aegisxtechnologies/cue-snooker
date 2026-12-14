import { accessAudit } from '@/lib/access-audit';
import { cloudError, withCloudOwner } from '@/lib/pro-cloud-access';
import { proJson, proOptions } from '@/lib/pro-http';
import { testSummary } from '@/lib/pro-summary';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;
export async function POST(request: Request) {
  try {
    return proJson(await withCloudOwner(request, 'summary', async ({ tx, club, phone, staffId, deviceId }) => {
      const result = await testSummary(tx, club, phone);
      await accessAudit(tx, club.id, staffId, deviceId, 'summary.tested', null, { status: result.status });
      return result;
    }));
  } catch (error) { return cloudError(error); }
}
