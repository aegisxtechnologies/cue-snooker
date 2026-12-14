import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminPlans } from '@/lib/admin-plans';
import PlansEditor from '@/components/admin/PlansEditor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Plans and pricing' };

export default async function AdminPlansPage() {
  if (!(await checkSuperAdmin())) redirect('/login');
  let data: Awaited<ReturnType<typeof adminPlans>>;
  try { data = await adminPlans(); } catch (error) {
    console.error('[Admin plans]', error);
    return <><header className="owner-heading"><div><h1>Plans and pricing</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">Plans are unavailable. Check the database connection and try again.</section></>;
  }
  // Keyed by the saved values so the form resets to the new numbers after a save.
  return <PlansEditor key={JSON.stringify(data.plans)} plans={data.plans} subscribers={data.subscribers}/>;
}
