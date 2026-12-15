import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminAreas } from '@/lib/admin-areas';
import AreasTable from '@/components/admin/AreasTable';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Areas' };

export default async function AdminAreasPage() {
  if (!(await checkSuperAdmin())) redirect('/login');
  let data: Awaited<ReturnType<typeof adminAreas>>;
  try { data = await adminAreas(); } catch (error) {
    console.error('[Admin areas]', error);
    return <><header className="owner-heading"><div><h1>Areas</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">Areas are unavailable. Check the database connection and try again.</section></>;
  }
  return <>
    <header className="owner-heading"><div><h1>Areas</h1><p>Coverage by city and sales territory</p></div></header>
    <section className="owner-card" aria-labelledby="areas-title"><div className="owner-card-heading"><h2 id="areas-title">Territories</h2><span>Targets are your own estimate of clubs per city</span></div>
      {data.rows.length ? null : <p className="owner-empty">No clubs or territories yet. Add a city below to start.</p>}
      {/* Keyed by the saved rows so the form shows what the server now holds after a save. */}
      <AreasTable key={JSON.stringify(data.rows)} rows={data.rows}/>
      <p className="admin-more">{data.totals.clubs} clubs, {'Rs ' + data.totals.mrrRs.toLocaleString('en-US')} MRR{data.totals.target ? `, ${Math.round((data.totals.clubs / data.totals.target) * 100)}% of the ${data.totals.target.toLocaleString('en-US')} club target` : ''}. Free clubs count when their owner chose to share their area.</p>
    </section>
  </>;
}
