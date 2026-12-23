import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminGrowth } from '@/lib/admin-growth';
import LeadsBoard from '@/components/admin/LeadsBoard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Growth' };

export default async function AdminGrowthPage() {
  if (!(await checkSuperAdmin())) redirect('/login');
  let data: Awaited<ReturnType<typeof adminGrowth>>;
  try { data = await adminGrowth(); } catch (error) {
    console.error('[Admin growth]', error);
    return <><header className="owner-heading"><div><h1>Growth</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">Growth is unavailable. Check the database connection and try again.</section></>;
  }
  const { funnel } = data;
  return <>
    <header className="owner-heading"><div><h1>Growth</h1><p>Sign-ups, trials and leads</p></div></header>
    <section className="owner-card" aria-labelledby="gf-title"><div className="owner-card-heading"><h2 id="gf-title">From account to Pro</h2><span>Clubs created in the last {funnel.days} days</span></div>
      <ol className="admin-funnel">{funnel.steps.map(step => <li key={step.key}>
        <span>{step.label}</span><span className="admin-track" aria-hidden="true">{step.percent > 0 && <i style={{ width: step.percent + '%' }}/>}</span><strong>{step.count}</strong><span>{step.percent}%</span></li>)}</ol>
      <p className="admin-more">App installs are not recorded, so the funnel starts at the account. “Still logging” means a bill a week or more after the club joined.</p></section>
    <section className="owner-card" aria-labelledby="gl-title"><div className="owner-card-heading"><h2 id="gl-title">Leads pipeline</h2><span>Clubs you plan to sign up</span></div>
      <LeadsBoard columns={data.board} lost={data.lost}/></section>
  </>;
}
