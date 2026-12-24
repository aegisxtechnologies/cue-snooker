import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import ReportsScreen from '@/components/books/ReportsScreen';

// Force dynamic rendering to ensure fresh, session-based user contexts on every load
export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const context = await getClubContext();
  if (!context) {
    redirect('/login');
  }

  // The screen loads the club's bills itself (a Pro owner's from the club the phones sync with, everyone else's from the website's own data).
  return <ReportsScreen />;
}
