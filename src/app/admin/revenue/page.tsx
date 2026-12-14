import Link from 'next/link';
import { redirect } from 'next/navigation';
import { IconChevronLeft, IconChevronRight, IconDownload, IconPlus } from '@tabler/icons-react';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminRevenue } from '@/lib/admin-revenue';
import { rs } from '@/core/admin-overview';
import { clubDay, clubTimeZone } from '@/core/accounting';
import RecordPaymentDialog from '@/components/admin/RecordPaymentDialog';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Revenue' };

const day = new Intl.DateTimeFormat('en-GB', { timeZone: clubTimeZone, day: 'numeric', month: 'short' });
const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');
const one = (value: string | string[] | undefined) => typeof value === 'string' ? value : null;

export default async function AdminRevenuePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await checkSuperAdmin())) redirect('/login');
  const raw = await searchParams;
  const month = one(raw.month), record = one(raw.record);
  const now = Date.now();
  let data: Awaited<ReturnType<typeof adminRevenue>>;
  try { data = await adminRevenue(month, now); } catch (error) {
    console.error('[Admin revenue]', error);
    return <><header className="owner-heading"><div><h1>Revenue</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">Revenue is unavailable. Check the database connection and try again.</section></>;
  }
  const { revenue } = data, { window } = revenue;
  const page = (extra: Record<string, string>) => { const q = new URLSearchParams(window.current ? {} : { month: window.key }); for (const [k, v] of Object.entries(extra)) q.set(k, v); return '/admin/revenue' + (q.size ? '?' + q : ''); };
  const monthHref = (key: string | null) => key ? '/admin/revenue' + (key === clubDay(now).slice(0, 7) ? '' : '?month=' + key) : null;
  const previous = monthHref(window.previous), next = monthHref(window.next);
  return <>
    <header className="owner-heading"><div><h1>Revenue</h1>
      <p className="admin-month"><span className="owner-actions">
        {previous ? <Link href={previous} aria-label="Previous month" className="admin-icon"><IconChevronLeft size={18} aria-hidden="true"/></Link> : <span className="admin-icon is-off"><IconChevronLeft size={18} aria-hidden="true"/></span>}
        <strong>{window.label}</strong>
        {next ? <Link href={next} aria-label="Next month" className="admin-icon"><IconChevronRight size={18} aria-hidden="true"/></Link> : <span className="admin-icon is-off"><IconChevronRight size={18} aria-hidden="true"/></span>}</span></p></div>
      <div className="owner-actions">
        <a className="owner-button" href={'/api/admin/revenue/export' + (window.current ? '' : '?month=' + window.key)}><IconDownload size={18} aria-hidden="true"/>Export</a>
        <Link className="owner-button owner-primary" href={page({ record: 'new' })} scroll={false}><IconPlus size={18} aria-hidden="true"/>Record payment</Link>
      </div>
    </header>
    <dl className="owner-metrics">
      <div className="owner-card owner-metric"><dt>MRR</dt><dd>{rs(revenue.mrrRs)}</dd><dd>{revenue.monthly} monthly, {revenue.yearly} yearly</dd></div>
      <div className="owner-card owner-metric"><dt>Yearly run rate</dt><dd>{rs(revenue.runRateRs)}</dd><dd>MRR times 12</dd></div>
      <div className="owner-card owner-metric"><dt>Collected in {window.label.split(' ')[0]}</dt><dd>{rs(revenue.collectedRs)}</dd><dd>{plural(revenue.paymentCount, 'payment')}</dd></div>
      <div className="owner-card owner-metric"><dt>Overdue</dt><dd className={revenue.overdue.owners ? 'owner-amber' : undefined}>{rs(revenue.overdue.rs)}</dd><dd>{plural(revenue.overdue.owners, 'club')}</dd></div>
    </dl>
    <div className="admin-grid-wide">
      <section className="owner-card owner-club-summary" aria-labelledby="rev-payments"><div className="owner-card-heading"><h2 id="rev-payments">Payments</h2><span>{window.label}</span></div>
        {revenue.rows.length ? <div className="owner-table-scroll"><table className="owner-table admin-payments">
          <thead><tr><th>Date</th><th>Club</th><th>Method</th><th className="owner-align-end">Amount</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead>
          <tbody>{revenue.rows.map(row => <tr key={row.key}>
            <td>{day.format(new Date(row.date))}</td><td>{row.club}</td><td>{row.method}</td><td className="owner-align-end">{rs(row.amountRs)}</td>
            <td><span className={'owner-status ' + (row.kind === 'paid' ? 'owner-status-good' : 'owner-status-due')}>{row.kind === 'paid' ? 'Paid' : row.paused ? 'Overdue, paused' : 'Overdue'}</span></td>
            <td className="owner-align-end">{row.kind === 'overdue' && <Link className="admin-link" href={page({ record: row.ownerId })} scroll={false}>Record</Link>}</td>
          </tr>)}</tbody></table></div> : <p className="owner-empty">No payments recorded in {window.label}.</p>}
      </section>
      <div className="admin-stack">
        <section className="owner-card" aria-labelledby="rev-mix"><div className="owner-card-heading"><h2 id="rev-mix">How clubs pay</h2><span>{window.label.split(' ')[0]}</span></div>
          {revenue.methodMix.length ? <ul className="admin-bars" aria-label="Share of money collected by method">{revenue.methodMix.map(row => <li key={row.method}>
            <span title={row.label}>{row.label}</span><span className="admin-track"><i style={{ width: row.share + '%' }}/></span><span>{row.share}%</span></li>)}</ul> : <p className="owner-empty">Nothing collected yet.</p>}
          <p className="admin-more">Manual methods need you to record the payment. Google Play renews automatically.</p></section>
        <section className="owner-card" aria-labelledby="rev-renewing"><div className="owner-card-heading"><h2 id="rev-renewing">Renewing this week</h2><span>{plural(revenue.renewing.length, 'club')}</span></div>
          {revenue.renewing.length ? <ul className="admin-attention">{revenue.renewing.map(item => <li key={item.ownerId}>
            <span><strong>{item.club}</strong><small>{day.format(new Date(item.date))} · {rs(item.amountRs)}{item.manual ? ' · you record it' : ''}</small></span></li>)}</ul> : <p className="owner-empty">No renewals in the next 7 days.</p>}
        </section>
      </div>
    </div>
    {record && <RecordPaymentDialog choices={data.choices} plans={data.plans} today={clubDay(now)} ownerId={record === 'new' ? null : record} closeHref={page({})}/>}
  </>;
}
