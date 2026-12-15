import { notFound, redirect } from 'next/navigation';
import { IconEye } from '@tabler/icons-react';
import { checkSuperAdmin, superAdminEmail } from '@/lib/adminAuth';
import { viewAsOwner } from '@/lib/admin-support';
import { rs } from '@/core/admin-overview';
import { clubTimeZone } from '@/core/accounting';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · View as owner', robots: { index: false } };

const when = new Intl.DateTimeFormat('en-GB', { timeZone: clubTimeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** What a club's owner sees for the last 7 days, read-only. Opening this page writes an audit row before any data is read. */
export default async function ViewAsOwnerPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await checkSuperAdmin())) redirect('/login');
  const { id } = await params;
  const data = await viewAsOwner(id, superAdminEmail() ?? 'super-admin');
  if (!data) notFound();
  const { report } = data;
  return <>
    <p className="admin-banner" role="status"><IconEye size={18} aria-hidden="true"/>Viewing {data.club} as its owner. Read-only, and this view was written to the audit log.</p>
    <header className="owner-heading"><div><h1>{data.club}</h1><p>Owner view, last 7 days · Karachi time</p></div><a className="owner-button" href={'/admin/clubs/' + id}>Back to the club</a></header>
    {!report ? <section className="owner-card"><p className="owner-empty">This club has no owner account yet, so there is nothing to show.</p></section> : <>
      <dl className="owner-metrics">
        <div className="owner-card owner-metric"><dt>Net sales</dt><dd>{rs(report.sales)}</dd><dd>{report.games} games</dd></div>
        <div className="owner-card owner-metric"><dt>Net cash</dt><dd>{rs(report.cash)}</dd><dd>Collected less refunds</dd></div>
        <div className="owner-card owner-metric"><dt>Unpaid</dt><dd className={report.due ? 'owner-amber' : undefined}>{rs(report.due)}</dd><dd>{report.unpaidBills} bills</dd></div>
        <div className="owner-card owner-metric"><dt>Tables running now</dt><dd>{report.running} of {report.tables}</dd><dd>{report.clubTotals.filter(club => club.online).length} clubs online</dd></div>
      </dl>
      <div className="admin-grid-wide">
        <section className="owner-card" aria-labelledby="vo-bills"><div className="owner-card-heading"><h2 id="vo-bills">Latest bills</h2><span>{report.bills.length} in the period</span></div>
          {report.bills.length ? <div className="owner-table-scroll"><table className="owner-table"><thead><tr><th>When</th><th>Club</th><th>Table and game</th><th>Logged by</th><th className="owner-align-end">Amount</th><th>Status</th></tr></thead>
            <tbody>{report.bills.slice(0, 15).map(bill => <tr key={bill.clubId + bill.id}><td>{when.format(new Date(bill.timestamp))}</td><td>{bill.clubName}</td><td>{bill.table} · {bill.game}</td><td>{bill.actor ?? 'n/a'}</td><td className="owner-align-end">{rs(bill.sales)}</td><td>{bill.status}</td></tr>)}</tbody></table></div>
            : <p className="owner-empty">No bills in the last 7 days.</p>}</section>
        <section className="owner-card" aria-labelledby="vo-clubs"><div className="owner-card-heading"><h2 id="vo-clubs">By club</h2></div>
          <ul className="admin-attention">{report.clubTotals.map(club => <li key={club.id}><span><strong>{club.name}</strong><small>{rs(club.sales)} · {club.online ? 'Online' : 'Offline'}</small></span></li>)}</ul></section>
      </div></>}
  </>;
}
