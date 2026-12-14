import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminPaymentSettings } from '@/lib/admin-settings';
import { adminPlans } from '@/lib/admin-plans';
import PaymentDetailsEditor from '@/components/admin/PaymentDetailsEditor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Payment details' };

export default async function AdminPaymentDetailsPage() {
  if (!(await checkSuperAdmin())) redirect('/login');
  let data: { settings: Awaited<ReturnType<typeof adminPaymentSettings>>; amount: number };
  try {
    const [settings, plans] = await Promise.all([adminPaymentSettings(), adminPlans()]);
    data = { settings, amount: plans.plans.find(plan => plan.key === 'pro_monthly')?.priceRs ?? 0 };
  } catch (error) {
    console.error('[Admin payment details]', error);
    return <><header className="owner-heading"><div><h1>Payment details</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">Payment details are unavailable. Check the database connection and try again.</section></>;
  }
  // Keyed by the saved values so the form resets to what the server now holds after a save.
  return <PaymentDetailsEditor key={JSON.stringify(data.settings)} initial={data.settings} exampleAmountRs={data.amount}/>;
}
