import { NextResponse } from 'next/server';
import { errorMessage } from '@/lib/error-message';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';
import { syncedClubData, syncedResetRefused, whenSynced } from '@/lib/web-club-api';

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

  const synced = await whenSynced(context, syncedClubData);
  if (synced) return synced;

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

/**
 * DELETE /api/club/data — Reset all logs, sessions, and daily summaries for the club
 */
export async function DELETE() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // This erases the club's entire trading history. Only an owner may do it;
  // previously any signed-in member of the club could.
  if (context.userRole !== 'owner') {
    return NextResponse.json(
      { error: 'Only the club owner can reset club data' },
      { status: 403 }
    );
  }

  // The history is shared with the owner's phones and the owner console, so the website cannot wipe it.
  const synced = await whenSynced(context, async () => syncedResetRefused());
  if (synced) return synced;

  try {
    await prisma.$transaction(async (tx) => {
      // 1. Delete all game logs for this club
      await tx.gameLog.deleteMany({
        where: {
          table: { clubId: context.clubId }
        }
      });

      // 2. Delete all sessions for this club
      await tx.session.deleteMany({
        where: {
          table: { clubId: context.clubId }
        }
      });

      // 3. Delete all daily summaries for this club
      await tx.dailySummary.deleteMany({
        where: { clubId: context.clubId }
      });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[DELETE /api/club/data] Error:', error);
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
