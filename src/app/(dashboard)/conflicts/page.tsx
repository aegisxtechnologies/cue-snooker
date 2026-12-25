import ConflictsScreen from '@/components/pro/ConflictsScreen';
import { requireOwnerPage } from '@/lib/owner-page';

export const dynamic = 'force-dynamic';

export default async function ConflictsPage() {
  await requireOwnerPage();
  return <ConflictsScreen/>;
}
