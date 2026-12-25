import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import { loadClubPageData } from '@/lib/web-club-data';
import DashboardClient from '@/components/dashboard/DashboardClient';
import ProPausedNotice from '@/components/club/ProPausedNotice';
import LocalDashboard from '@/components/dashboard/LocalDashboard';
import { webClub } from '@/lib/web-club';

// Force dynamic rendering to ensure fresh, session-based user contexts on every load
export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const context = await getClubContext();
  if (!context) {
    redirect('/login');
  }

  // A Free club is kept in the browser (like a Free phone keeps its club), so its dashboard is drawn there.
  if ((await webClub(context)).mode === 'legacy') return <LocalDashboard />;
  // A Pro owner's dashboard comes from the club the phones sync with.
  const data = await loadClubPageData(context);
  if (data.mode === 'paused') return <ProPausedNotice />;

  const initialTables = data.tables.map(t => ({ id: t.id, name: t.name }));
  return <DashboardClient initialTables={initialTables} initialLogs={data.logs} />;
}
