import ClubsScreen from '@/components/pro/ClubsScreen';
import { requireOwnerPage } from '@/lib/owner-page';

export const dynamic = 'force-dynamic';

export default async function ClubsPage() {
  await requireOwnerPage();
  return <ClubsScreen/>;
}
