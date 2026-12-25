import ShiftsScreen from '@/components/pro/ShiftsScreen';
import { requireOwnerPage } from '@/lib/owner-page';

export const dynamic = 'force-dynamic';

export default async function ShiftsPage() {
  await requireOwnerPage();
  return <ShiftsScreen/>;
}
