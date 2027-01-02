import { accessAudit } from '@/lib/access-audit';
import { backupDto, backupFields, storeBackup } from '@/lib/pro-backups';
import { cloudClubOwner, cloudError } from '@/lib/pro-cloud-access';
import { proJson, proOptions } from '@/lib/pro-http';
import { withWebOwnerClub } from '@/lib/owner-web-club';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const OPTIONS = proOptions;

/** The club's cloud backups, from the website. Same data and rules as the phone's Cloud backup screen. */
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-backups-read', 60, 10 * 60_000);
    return proJson(await withWebOwnerClub(request, async ({ tx, club }) => {
      await cloudClubOwner(tx, club, 'backup');
      return {
        revision: club.revision,
        backups: (await tx.proCloudBackup.findMany({ where: { clubId: club.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50, select: backupFields })).map(backupDto),
      };
    }));
  } catch (error) { return cloudError(error); }
}

export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-backups-write', 10, 10 * 60_000);
    return proJson(await withWebOwnerClub(request, async ({ tx, club, owner }) => {
      await cloudClubOwner(tx, club, 'backup');
      const backup = await storeBackup(tx, club, 'manual');
      await accessAudit(tx, club.id, owner.id, null, 'backup.created', backup?.id ?? null, { from: 'website' });
      return { backup };
    }), 201);
  } catch (error) { return cloudError(error); }
}
