import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import { loadClubPageData } from '@/lib/web-club-data';
import DashboardClient from '@/components/dashboard/DashboardClient';
import ProPausedNotice from '@/components/club/ProPausedNotice';

// Force dynamic rendering to ensure fresh, session-based user contexts on every load
export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const context = await getClubContext();
  if (!context) {
    redirect('/login');
  }

  // A Pro owner's dashboard comes from the club the phones sync with; everyone else's from the website's own data.
  const data = await loadClubPageData(context);
  if (data.mode === 'paused') return <ProPausedNotice />;

  const initialTables = data.tables.map(t => ({ id: t.id, name: t.name }));
  return <DashboardClient initialTables={initialTables} initialLogs={data.logs} />;
}
