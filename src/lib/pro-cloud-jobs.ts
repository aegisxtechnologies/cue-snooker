import { dueClubDay } from '../core/pro-cloud';
import { ProError } from '../core/entitlements';
import { prisma } from './prisma';
import { cloudClubOwner, lockCloudClub } from './pro-cloud-access';
import { storeBackup } from './pro-backups';
import { runClubSummary } from './pro-summary';

export async function runCloudJob(action: 'backup' | 'summary', now = Date.now()) {
  const dayKey = action === 'backup' ? dueClubDay(now, '04:00') : null;
  if (action === 'backup' && !dayKey) return { recorded: 0, skipped: 0, failed: 0 };
  const result = { recorded: 0, skipped: 0, failed: 0 };
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.deviceSyncClub.findMany({
      where: { ...(cursor ? { id: { gt: cursor } } : {}), ...(action === 'summary' ? { summary: { enabled: true } } :
        { OR: [{ websiteClubId: { not: null } }, { proClubId: { not: null } }] }) },
      orderBy: { id: 'asc' }, take: 50, select: { id: true },
    });
    if (!rows.length) break;
    for (const row of rows) {
      try {
        const recorded = await prisma.$transaction(async tx => {
          const club = await lockCloudClub(tx, row.id);
          await cloudClubOwner(tx, club, action);
          return action === 'backup' ? Number(!!await storeBackup(tx, club, 'auto', dayKey ?? undefined)) : runClubSummary(tx, club, now);
        }, { timeout: 15000 });
        result.recorded += recorded;
        if (!recorded) result.skipped++;
      } catch (error) {
        if (error instanceof ProError && [402, 403].includes(error.status)) result.skipped++;
        else result.failed++;
      }
    }
    cursor = rows[rows.length - 1].id;
  }
  return result;
}
