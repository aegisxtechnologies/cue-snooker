import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import { getCachedTables, getCachedLogs } from '@/lib/queries';
import ReportsClient from '@/components/reports/ReportsClient';
import { GameType } from '@/lib/constants';

// Force dynamic rendering to ensure fresh, session-based user contexts on every load
export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const context = await getClubContext();
  if (!context) {
    redirect('/login');
  }

  // Fetch all necessary data server-side using cached Prisma queries
  const [tables, logs] = await Promise.all([
    getCachedTables(context.clubId),
    getCachedLogs(context.clubId)
  ]);

  // Map database tables to the required client component structure
  const initialTables = tables.map(t => ({
    id: t.id,
    name: t.name,
  }));

  // Map database logs to the structured LogEntry with correct typing
  const initialLogs = logs.map(l => ({
    id: l.id,
    tableId: l.tableId,
    tableName: l.table.name,
    gameType: l.gameType as GameType,
    gamesCount: l.gamesCount,
    cashAmount: l.cashAmount,
    timestamp: new Date(l.loggedAt).toISOString(),
  }));

  return <ReportsClient initialTables={initialTables} initialLogs={initialLogs} />;
}
