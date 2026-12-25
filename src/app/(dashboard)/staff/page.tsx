import StaffScreen from '@/components/pro/StaffScreen';
import { requireOwnerPage } from '@/lib/owner-page';

export const dynamic = 'force-dynamic';

export default async function StaffPage() {
  const { clubName } = await requireOwnerPage();
  return <StaffScreen clubName={clubName}/>;
}
