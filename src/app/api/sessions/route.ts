import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';

/**
 * GET /api/sessions
 * Returns all sessions (running or ended) for the authenticated club.
 */
export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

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
    const { tableId, gameType } = await req.json();

    if (!tableId || !gameType) {
      return NextResponse.json({ error: 'Missing tableId or gameType' }, { status: 400 });
    }

    // 1. Verify table ownership and active sessions in a single combined query
    const table = await prisma.table.findUnique({
      where: { id: tableId },
      include: {
        sessions: {
          where: { state: 'running' },
          take: 1
        }
      }
    });

    if (!table || table.clubId !== context.clubId) {
      return NextResponse.json({ error: 'Table not found or access denied' }, { status: 403 });
    }

    if (table.sessions.length > 0) {
      return NextResponse.json({ error: 'Table is already running an active session' }, { status: 400 });
    }

    // 3. Create the session
    const session = await prisma.session.create({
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

    return NextResponse.json(session);
  } catch (error: any) {
    console.error('[POST /api/sessions] Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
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
    const { sessionId } = await req.json();

    if (!sessionId) {
      return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
    }

    // 1. Verify session exists and belongs to the authenticated club
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: { table: true }
    });

    if (!session || session.table.clubId !== context.clubId) {
      return NextResponse.json({ error: 'Session not found or access denied' }, { status: 403 });
    }

    // 2. End the session without logging
    const endedSession = await prisma.session.update({
      where: { id: sessionId },
      data: {
        state: 'ended',
        endedAt: new Date()
      }
    });

    return NextResponse.json({ success: true, session: endedSession });
  } catch (error: any) {
    console.error('[DELETE /api/sessions] Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
