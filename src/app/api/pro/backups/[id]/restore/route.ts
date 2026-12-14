import { restoreBackup } from '@/lib/pro-backups';
import { accessAudit } from '@/lib/access-audit';
import { cloudError, withCloudOwner } from '@/lib/pro-cloud-access';
import { proJson, proOptions, readJson } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await readJson(request);
    return proJson(await withCloudOwner(request, 'backup', async ({ tx, club, staffId, deviceId }) => {
      const restored = await restoreBackup(tx, club, id, body.expectedRevision);
      await accessAudit(tx, club.id, staffId, deviceId, 'backup.restored', id, { previousRevision: club.revision, revision: restored.revision });
      return restored;
    }));
  } catch (error) { return cloudError(error); }
}
