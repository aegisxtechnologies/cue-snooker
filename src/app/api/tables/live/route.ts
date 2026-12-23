import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';
import { syncedLive, whenSynced } from '@/lib/web-club-api';

/**
 * GET /api/tables/live
 * 
 * Combined endpoint that returns tables, active sessions, and today's game logs
 * in a single API call. This eliminates 3 separate fetch() calls from the client,
 * reducing auth overhead from 6 DB roundtrips to 1, and data queries from 3 to 3
 * (but all on the same connection, no HTTP overhead between them).
 */
export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // A Pro owner's board is the same club the phones sync with.
  const synced = await whenSynced(context, syncedLive);
  if (synced) return synced;

  // Run all 3 queries in parallel on the server side
  // This saves ~200-600ms vs making 3 separate HTTP requests from the browser
  const [tables, activeSessions, todayLogs] = await Promise.all([
    // 1. Active tables for this club
    prisma.table.findMany({
      where: { 
        clubId: context.clubId, 
        isActive: true 
      },
      orderBy: { name: 'asc' }
    }),

    // 2. Currently running sessions
    prisma.session.findMany({
      where: {
        state: 'running',
        table: { clubId: context.clubId }
      },
      include: { table: true },
      orderBy: { startedAt: 'desc' }
    }),

    // 3. Today's game logs only (not all-time)
    prisma.gameLog.findMany({
      where: {
        table: { clubId: context.clubId },
        loggedAt: {
          gte: getTodayStart()
        }
      },
      orderBy: { loggedAt: 'desc' }
    })
  ]);

  return NextResponse.json({
    tables,
    activeSessions,
    todayLogs
  });
}

function getTodayStart(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
