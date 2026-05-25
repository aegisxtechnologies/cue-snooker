import { NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';

/**
 * GET /api/game-logs
 * Returns historical game logs for the authenticated club.
 */
export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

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
    const { sessionId, gamesCount } = await req.json();

    if (!sessionId || gamesCount === undefined || gamesCount <= 0) {
      return NextResponse.json({ error: 'Missing or invalid sessionId or gamesCount' }, { status: 400 });
    }

    // 1. Find session and verify club ownership
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: {
        table: true
      }
    });

    if (!session || session.table.clubId !== context.clubId) {
      return NextResponse.json({ error: 'Session not found or access denied' }, { status: 403 });
    }

    if (session.state !== 'running') {
      return NextResponse.json({ error: 'Session is already closed' }, { status: 400 });
    }

    // 2. Fetch rate and calculate cash amount
    const rates = (session.table.rates || {}) as Record<string, number>;
    const rate = rates[session.gameType] || 100;
    const cashAmount = Math.round(rate * gamesCount);

    // 3. Close session & create game log in a database transaction
    const gameLog = await prisma.$transaction(async (tx) => {
      // a. Close the session
      await tx.session.update({
        where: { id: sessionId },
        data: {
          state: 'ended',
          endedAt: new Date()
        }
      });

      // b. Create the game log
      return await tx.gameLog.create({
        data: {
          sessionId,
          tableId: session.tableId,
          loggedById: context.userId,
          gameType: session.gameType,
          gamesCount,
          cashAmount,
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
  } catch (error: any) {
    console.error('[POST /api/game-logs] Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
