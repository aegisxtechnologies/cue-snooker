import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import { getCachedTables } from '@/lib/queries';
import SettingsClient from '@/components/settings/SettingsClient';

// Cache indefinitely until manually busted via revalidatePath
export const revalidate = false;

export default async function SettingsPage() {
  const context = await getClubContext();
  if (!context) {
    redirect('/login');
  }

  // Fetch tables using high-performance server-cached query
  const tables = await getCachedTables(context.clubId);

  // Map to the format needed by SettingsClient
  const initialTables = tables.map(t => ({
    id: t.id,
    name: t.name,
    rates: t.rates as Record<string, number>,
  }));

  return <SettingsClient initialTables={initialTables} />;
}
