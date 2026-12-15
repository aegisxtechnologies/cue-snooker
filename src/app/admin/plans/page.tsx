import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminPlans } from '@/lib/admin-plans';
import { adminDiscounts } from '@/lib/discounts';
import PlansEditor from '@/components/admin/PlansEditor';
import DiscountCodes from '@/components/admin/DiscountCodes';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Plans and pricing' };

export default async function AdminPlansPage() {
  if (!(await checkSuperAdmin())) redirect('/login');
  let plans: Awaited<ReturnType<typeof adminPlans>>;
  try { plans = await adminPlans(); } catch (error) {
    console.error('[Admin plans]', error);
    return <><header className="owner-heading"><div><h1>Plans and pricing</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">Plans are unavailable. Check the database connection and try again.</section></>;
  }
  // Codes load on their own: if the discount tables are missing (the SQL has not been applied yet) the price editor must still work.
  let codes: Awaited<ReturnType<typeof adminDiscounts>> | null = null;
  try { codes = await adminDiscounts(); } catch (error) { console.error('[Admin discount codes]', error); }
  // Keyed by the saved values so the form resets to the new numbers after a save.
  return <>
    <PlansEditor key={JSON.stringify(plans.plans)} plans={plans.plans} subscribers={plans.subscribers}/>
    {codes ? <DiscountCodes codes={codes}/> : <section className="owner-card admin-unavailable" role="alert">Discount codes are unavailable. Apply prisma/pro-console.sql to the database.</section>}
  </>;
}
