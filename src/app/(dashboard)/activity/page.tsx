import ActivityScreen from '@/components/pro/ActivityScreen';
import { requireOwnerPage } from '@/lib/owner-page';

export const dynamic = 'force-dynamic';

export default async function ActivityPage() {
  await requireOwnerPage();
  return <ActivityScreen/>;
}
