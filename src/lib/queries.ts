import { unstable_cache } from 'next/cache';
import { prisma } from './prisma';

/**
 * Cached fetcher for active tables of a club.
 * Cached indefinitely in server memory until 'tables-tag' is busted.
 */
export const getCachedTables = unstable_cache(
  async (clubId: string) => {
    return prisma.table.findMany({
      where: { clubId, isActive: true },
      orderBy: { name: 'asc' }
    });
  },
  ['club-tables'],
  { tags: ['tables-tag'] }
);

/**
 * Cached fetcher for historical game logs of a club.
 * Cached indefinitely until 'logs-tag' is busted.
 */
export const getCachedLogs = unstable_cache(
  async (clubId: string) => {
    return prisma.gameLog.findMany({
      where: {
        table: { clubId }
      },
      include: { table: { select: { name: true } } },
      orderBy: { loggedAt: 'desc' }
    });
  },
  ['club-logs'],
  { tags: ['logs-tag'] }
);
