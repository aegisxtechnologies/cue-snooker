import BillingScreen, { type KeepChoice, type StartMode } from '@/components/pro/BillingScreen';
import { ManualProvider, StubProvider } from '@/core/billing';
import { isProPlan } from '@/core/entitlements';
import { listPlans } from '@/core/pro-service';
import { activeProvider } from '@/lib/billing-config';
import { requireOwnerPage } from '@/lib/owner-page';
import { entitlementOf, proDeps } from '@/lib/pro-auth';
import { prisma } from '@/lib/prisma';
import { createSupabaseServerClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

export default async function BillingPage() {
  const { supabaseId, clubId, mainClubName } = await requireOwnerPage();
  const supabase = await createSupabaseServerClient();
  const [{ data: { user } }, entitlement, plans, main] = await Promise.all([
    supabase.auth.getUser(), entitlementOf(supabaseId), listPlans(proDeps()),
    prisma.club.findUnique({ where: { id: clubId }, select: { city: true } }),
  ]);
  // How Pro starts on this server: a free trial (development), a request to CueCloud who activates it after payment (manual),
  // or not yet (no billing provider). The server decides again when the request arrives.
  const provider = activeProvider();
  const startMode: StartMode = provider instanceof StubProvider ? 'trial' : provider instanceof ManualProvider ? 'request' : 'unavailable';
  // The clubs that can keep running after Pro ends: the main club and the extra clubs already on the cloud.
  const extras = entitlement.features.includes('multi_club')
    ? await prisma.proClub.findMany({ where: { ownerSupabaseId: supabaseId, archivedAt: null, syncClub: { isNot: null } }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, city: true } })
    : [];
  const keepChoices: KeepChoice[] = [{ id: null, name: mainClubName, city: main?.city ?? '' }, ...extras];
  return <BillingScreen initial={entitlement} email={user?.email ?? ''} clubName={mainClubName}
    plans={plans.filter(plan => isProPlan(plan.key))} startMode={startMode} keepChoices={keepChoices}/>;
}
