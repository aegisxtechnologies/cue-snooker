import BackupsScreen from '@/components/pro/BackupsScreen';
import { requireOwnerPage } from '@/lib/owner-page';

export const dynamic = 'force-dynamic';

export default async function BackupsPage() {
  await requireOwnerPage();
  return <BackupsScreen/>;
}
