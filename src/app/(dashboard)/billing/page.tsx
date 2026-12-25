import BillingScreen from '@/components/pro/BillingScreen';
import { requireOwnerPage } from '@/lib/owner-page';
import { entitlementOf } from '@/lib/pro-auth';
import { createSupabaseServerClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

export default async function BillingPage() {
  const { supabaseId, clubName } = await requireOwnerPage();
  const supabase = await createSupabaseServerClient();
  const [{ data: { user } }, entitlement] = await Promise.all([supabase.auth.getUser(), entitlementOf(supabaseId)]);
  return <BillingScreen initial={entitlement} email={user?.email ?? ''} clubName={clubName}/>;
}
