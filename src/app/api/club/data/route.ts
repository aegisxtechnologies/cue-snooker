import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';

/**
 * GET /api/club/data
 * 
 * Combined endpoint returning tables + all game logs for the club.
 * Used by Dashboard, Log, and Reports pages.
 * Game logs include table name for display purposes.
 */
export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [tables, logs] = await Promise.all([
    prisma.table.findMany({
      where: { clubId: context.clubId, isActive: true },
      orderBy: { name: 'asc' }
    }),
    prisma.gameLog.findMany({
      where: {
        table: { clubId: context.clubId }
      },
      include: { table: { select: { name: true } } },
      orderBy: { loggedAt: 'desc' }
    })
  ]);

  // Transform logs to include tableName at top level for easy UI consumption
  const transformedLogs = logs.map(l => ({
    id: l.id,
    tableId: l.tableId,
    tableName: l.table.name,
    gameType: l.gameType,
    gamesCount: l.gamesCount,
    cashAmount: l.cashAmount,
    timestamp: l.loggedAt.toISOString(),
  }));

  return NextResponse.json({ tables, logs: transformedLogs });
}
