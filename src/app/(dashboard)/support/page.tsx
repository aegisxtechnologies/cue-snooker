import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import SupportScreen from '@/components/account/SupportScreen';

export const dynamic = 'force-dynamic';

export default async function SupportPage() {
  const context = await getClubContext();
  if (!context) redirect('/login');
  // Support requests belong to the owner's account; a staff login has none.
  if (context.userRole !== 'owner') redirect('/settings');
  return <SupportScreen />;
}
