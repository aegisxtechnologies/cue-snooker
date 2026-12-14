import { backupDto, backupFields, storeBackup } from '@/lib/pro-backups';
import { accessAudit } from '@/lib/access-audit';
import { cloudError, withCloudOwner } from '@/lib/pro-cloud-access';
import { proJson, proOptions } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try {
    return proJson(await withCloudOwner(request, 'backup', async ({ tx, club }) => ({
      revision: club.revision,
      backups: (await tx.proCloudBackup.findMany({ where: { clubId: club.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50, select: backupFields })).map(backupDto),
    })));
  } catch (error) { return cloudError(error); }
}
export async function POST(request: Request) {
  try {
    return proJson(await withCloudOwner(request, 'backup', async ({ tx, club, staffId, deviceId }) => {
      const backup = await storeBackup(tx, club, 'manual');
      await accessAudit(tx, club.id, staffId, deviceId, 'backup.created', backup?.id ?? null);
      return { backup };
    }), 201);
  } catch (error) { return cloudError(error); }
}
