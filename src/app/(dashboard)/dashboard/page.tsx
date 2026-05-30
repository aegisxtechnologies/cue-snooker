import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import { getCachedTables, getCachedLogs } from '@/lib/queries';
import DashboardClient from '@/components/dashboard/DashboardClient';

// Force dynamic rendering to ensure fresh, session-based user contexts on every load
export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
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

  // Map database logs to include table name at top level and format timestamps
  const initialLogs = logs.map(l => ({
    id: l.id,
    tableId: l.tableId,
    tableName: l.table.name,
    gameType: l.gameType,
    gamesCount: l.gamesCount,
    cashAmount: l.cashAmount,
    timestamp: new Date(l.loggedAt).toISOString(),
  }));

  return <DashboardClient initialTables={initialTables} initialLogs={initialLogs} />;
}
