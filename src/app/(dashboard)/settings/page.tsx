import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import { loadClubPageData } from '@/lib/web-club-data';
import { prisma } from '@/lib/prisma';
import SettingsClient from '@/components/settings/SettingsClient';
import ProPausedNotice from '@/components/club/ProPausedNotice';
import LocalSettings from '@/components/settings/LocalSettings';
import { webClub } from '@/lib/web-club';

// Force dynamic rendering to ensure fresh, session-based user contexts on every load
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const context = await getClubContext();
  if (!context) {
    redirect('/login');
  }

  // Fetch the actual registered club details from the database
  const club = await prisma.club.findUnique({
    where: { id: context.clubId }
  });

  // A Free club is kept in the browser: its tables and timers are loaded and saved there.
  if ((await webClub(context)).mode === 'legacy') {
    return <LocalSettings clubName={club?.name || 'My Snooker Club'} clubCity={club?.city || '—'} isOwner={context.userRole === 'owner'} />;
  }
  // A Pro owner's tables and timers are the club the phones sync with.
  const data = await loadClubPageData(context);
  if (data.mode === 'paused') return <ProPausedNotice />;

  return (
    <SettingsClient 
      initialTables={data.tables}
      clubName={data.extra?.name || club?.name || 'My Snooker Club'}
      clubCity={data.extra ? data.extra.city || '—' : club?.city || 'Rawalpindi'}
      isOwner={context.userRole === 'owner'}
      syncedDurations={data.mode === 'synced' ? data.durations : undefined}
      extraClub={!!data.extra}
    />
  );
}
