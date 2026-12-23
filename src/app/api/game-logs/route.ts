import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';
import { syncedLog, syncedLogs, whenSynced } from '@/lib/web-club-api';

/** Guards against a typo or hostile client booking an absurd charge in one entry. */
const MAX_GAMES_PER_LOG = 1000;

class LogError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/**
 * GET /api/game-logs
 * Returns historical game logs for the authenticated club.
 */
export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const synced = await whenSynced(context, syncedLogs);
  if (synced) return synced;

  const logs = await prisma.gameLog.findMany({
    where: {
      table: {
        clubId: context.clubId
      }
    },
    include: {
      table: true,
      session: true
    },
    orderBy: {
      loggedAt: 'desc'
    }
  });

  return NextResponse.json(logs);
}

/**
 * POST /api/game-logs
 * Closes an active session and saves the logged games + revenue.
 */
export async function POST(req: Request) {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const synced = await whenSynced(context, club => syncedLog(club, body ?? {}));
    if (synced) return synced;
    const { sessionId, gamesCount } = body;

    if (typeof sessionId !== 'string' || !sessionId) {
      return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
    }
    // Number.isInteger rejects fractions, Infinity and NaN, which all slipped past a
    // bare `gamesCount <= 0` check and produced a corrupt or unsaveable charge.
    if (!Number.isInteger(gamesCount) || gamesCount < 1 || gamesCount > MAX_GAMES_PER_LOG) {
      return NextResponse.json(
        { error: `gamesCount must be a whole number between 1 and ${MAX_GAMES_PER_LOG}` },
        { status: 400 }
      );
    }

    // Closing the session is the idempotency guard. updateMany with state:'running'
    // in the WHERE clause means only one of two concurrent requests can match a row,
    // so the same session cannot be billed twice.
    const gameLog = await prisma.$transaction(async (tx) => {
      const session = await tx.session.findUnique({
        where: { id: sessionId },
        include: { table: true }
      });

      if (!session || session.table.clubId !== context.clubId) {
        throw new LogError('Session not found or access denied', 403);
      }

      const closed = await tx.session.updateMany({
        where: { id: sessionId, state: 'running' },
        data: { state: 'ended', endedAt: new Date() }
      });

      if (closed.count === 0) {
        throw new LogError('Session is already closed', 409);
      }

      const rates = (session.table.rates || {}) as Record<string, number>;
      const configured = Number(rates[session.gameType]);
      const rate = Number.isFinite(configured) && configured >= 0 ? configured : 100;

      return tx.gameLog.create({
        data: {
          sessionId,
          tableId: session.tableId,
          loggedById: context.userId,
          gameType: session.gameType,
          gamesCount,
          cashAmount: Math.round(rate * gamesCount),
          loggedAt: new Date()
        },
        include: {
          table: true,
          session: true
        }
      });
    });

    // Bust cache on all affected pages asynchronously (non-blocking)
    setTimeout(() => {
      revalidateTag('logs-tag');
      revalidatePath('/dashboard');
      revalidatePath('/log');
      revalidatePath('/reports');
    }, 0);

    return NextResponse.json(gameLog);
  } catch (error) {
    if (error instanceof LogError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[POST /api/game-logs] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
