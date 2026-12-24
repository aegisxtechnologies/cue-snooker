import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';
import { syncedBooks, whenSynced } from '@/lib/web-club-api';
import type { GameType } from '@/lib/constants';
import type { WebBooks } from '@/core/web-books';

export const dynamic = 'force-dynamic';

/**
 * GET /api/club/books
 * The bills and every payment, refund, discount and correction against them. A Pro owner gets the club the phones sync with
 * (adjustable); everyone else gets the website's own bills (read only, no ledger).
 */
export async function GET() {
  const context = await getClubContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const synced = await whenSynced(context, syncedBooks);
  if (synced) return synced;

  const [club, tables, logs] = await Promise.all([
    prisma.club.findUnique({ where: { id: context.clubId }, select: { name: true } }),
    prisma.table.findMany({ where: { clubId: context.clubId, isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.gameLog.findMany({ where: { table: { clubId: context.clubId } }, include: { table: { select: { name: true } } }, orderBy: { loggedAt: 'desc' } }),
  ]);
  const books: WebBooks = {
    mode: 'legacy',
    clubName: club?.name ?? '',
    tables,
    ledger: [],
    logs: logs.map(l => ({
      id: l.id, sessionId: l.sessionId, tableId: l.tableId, tableName: l.table.name, gameType: l.gameType as GameType,
      gamesCount: l.gamesCount, cashAmount: l.cashAmount, timestamp: l.loggedAt.toISOString(),
    })),
  };
  return NextResponse.json(books);
}
