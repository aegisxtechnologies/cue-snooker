import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import { getCachedTables } from '@/lib/queries';
import { prisma } from '@/lib/prisma';
import SettingsClient from '@/components/settings/SettingsClient';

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

  // Fetch tables using high-performance server query
  const tables = await getCachedTables(context.clubId);

  // Map to the format needed by SettingsClient
  const initialTables = tables.map(t => ({
    id: t.id,
    name: t.name,
    rates: t.rates as Record<string, number>,
  }));

  return (
    <SettingsClient 
      initialTables={initialTables} 
      clubName={club?.name || 'My Snooker Club'} 
      clubCity={club?.city || 'Rawalpindi'}
      waNumber={club?.waNumber || ''}
      ownerName={context.userName}
    />
  );
}
