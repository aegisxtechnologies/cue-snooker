import { prisma } from './prisma';

/**
 * Fetcher for active tables of a club.
 * Queries directly from the Postgres database for absolute reliability and freshness.
 */
export async function getCachedTables(clubId: string) {
  return prisma.table.findMany({
    where: { clubId, isActive: true },
    orderBy: { name: 'asc' }
  });
}

/**
 * Fetcher for historical game logs of a club.
 * Queries directly from the Postgres database for absolute reliability and freshness.
 */
export async function getCachedLogs(clubId: string) {
  return prisma.gameLog.findMany({
    where: {
      table: { clubId }
    },
    include: { table: { select: { name: true } } },
    orderBy: { loggedAt: 'desc' }
  });
}
