import { accessAudit } from '@/lib/access-audit';
import { restoreBackup } from '@/lib/pro-backups';
import { cloudClubOwner, cloudError } from '@/lib/pro-cloud-access';
import { proJson, proOptions, readJson } from '@/lib/pro-http';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** Restores a backup from the website. The phones pick up the restored records on their next sync, as after a restore on a phone. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await enforceRateLimit(request, 'owner-backups-restore', 5, 10 * 60_000);
    const { id } = await context.params;
    const body = await readJson(request);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      await cloudClubOwner(tx, club, 'backup');
      const restored = await restoreBackup(tx, club, id, body.expectedRevision);
      await accessAudit(tx, club.id, owner.id, null, 'backup.restored', id, { previousRevision: club.revision, revision: restored.revision, from: 'website' });
      return restored;
    }));
  } catch (error) { return cloudError(error); }
}
