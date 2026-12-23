import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';
import { syncedActiveSessions, syncedStart, syncedStop, whenSynced } from '@/lib/web-club-api';
import { GAME_TYPES, type GameType } from '@/lib/constants';
import { Prisma } from '../../../generated/client';

class SessionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/**
 * GET /api/sessions
 * Returns all sessions (running or ended) for the authenticated club.
 */
export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const synced = await whenSynced(context, syncedActiveSessions);
  if (synced) return synced;

  const sessions = await prisma.session.findMany({
    where: {
      table: {
        clubId: context.clubId
      }
    },
    include: {
      table: true
    },
    orderBy: {
      startedAt: 'desc'
    }
  });

  return NextResponse.json(sessions);
}

/**
 * POST /api/sessions
 * Creates a new snooker session for a table.
 */
export async function POST(req: Request) {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const synced = await whenSynced(context, club => syncedStart(club, body ?? {}));
    if (synced) return synced;
    const { tableId, gameType } = body;

    if (typeof tableId !== 'string' || !tableId) {
      return NextResponse.json({ error: 'Missing tableId' }, { status: 400 });
    }
    if (!GAME_TYPES.includes(gameType as GameType)) {
      return NextResponse.json({ error: 'Unknown game type' }, { status: 400 });
    }

    // Ownership check and the "one running session per table" rule must hold together.
    // Serializable isolation makes Postgres abort one of two concurrent starts instead
    // of letting both pass the check and create a duplicate running session.
    const session = await prisma.$transaction(async (tx) => {
      const table = await tx.table.findUnique({
        where: { id: tableId },
        include: {
          sessions: {
            where: { state: 'running' },
            take: 1
          }
        }
      });

      if (!table || table.clubId !== context.clubId) {
        throw new SessionError('Table not found or access denied', 403);
      }

      if (table.sessions.length > 0) {
        throw new SessionError('Table is already running an active session', 409);
      }

      return tx.session.create({
        data: {
          tableId,
          startedById: context.userId,
          gameType,
          state: 'running',
          startedAt: new Date()
        },
        include: {
          table: true
        }
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });


    return NextResponse.json(session);
  } catch (error) {
    if (error instanceof SessionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    // 40001 is a serialization failure: a concurrent request won the race.
    const failure = error as { code?: unknown; meta?: { code?: unknown } } | null | undefined;
    if (failure?.code === 'P2034' || failure?.meta?.code === '40001') {
      return NextResponse.json({ error: 'Table is already running an active session' }, { status: 409 });
    }
    console.error('[POST /api/sessions] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE /api/sessions
 * Ends an active session without creating a game log (Stop without logging).
 */
export async function DELETE(req: Request) {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const synced = await whenSynced(context, club => syncedStop(club, body ?? {}));
    if (synced) return synced;
    const { sessionId } = body;

    if (!sessionId) {
      return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
    }

    // One conditional write: club ownership and the running state are part of the
    // WHERE clause, so a second concurrent stop matches no rows instead of
    // overwriting the first one's endedAt.
    const ended = await prisma.session.updateMany({
      where: {
        id: sessionId,
        state: 'running',
        table: { clubId: context.clubId }
      },
      data: {
        state: 'ended',
        endedAt: new Date()
      }
    });

    if (ended.count === 0) {
      return NextResponse.json(
        { error: 'Session not found, already ended, or access denied' },
        { status: 403 }
      );
    }

    const session = await prisma.session.findUnique({ where: { id: sessionId } });
    return NextResponse.json({ success: true, session });
  } catch (error) {
    console.error('[DELETE /api/sessions] Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
