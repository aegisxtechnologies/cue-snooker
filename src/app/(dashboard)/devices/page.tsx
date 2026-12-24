import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import DevicesScreen from '@/components/account/DevicesScreen';

export const dynamic = 'force-dynamic';

export default async function DevicesPage() {
  const context = await getClubContext();
  if (!context) redirect('/login');
  if (context.userRole !== 'owner') redirect('/settings');
  return <DevicesScreen />;
}
