import SummaryScreen from '@/components/pro/SummaryScreen';
import { requireOwnerPage } from '@/lib/owner-page';

export const dynamic = 'force-dynamic';

export default async function SummaryPage() {
  await requireOwnerPage();
  return <SummaryScreen/>;
}
