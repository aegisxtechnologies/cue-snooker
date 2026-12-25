import { redirect } from 'next/navigation';
import { getClubContext } from '@/lib/auth';
import DuesScreen from '@/components/books/DuesScreen';

export const dynamic = 'force-dynamic';

/** Dues: everyone who still owes the club money. Owners and staff both see it, as on the phone. */
export default async function DuesPage() {
  const context = await getClubContext();
  if (!context) redirect('/login');
  return <DuesScreen />;
}
