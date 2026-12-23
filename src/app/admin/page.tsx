import { redirect } from 'next/navigation';
import { IconAlertTriangle, IconCash, IconClock } from '@tabler/icons-react';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminOverview } from '@/lib/admin-overview';
import { rs, type AdminOverview, type AttentionItem } from '@/core/admin-overview';
import { clubTimeZone } from '@/core/accounting';

export const dynamic = 'force-dynamic';

const updated = new Intl.DateTimeFormat('en-GB', { timeZone: clubTimeZone, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');

function PaymentsChart({ payments }: { payments: AdminOverview['payments'] }) {
  const high = Math.max(1, ...payments.map(row => row.amountRs));
  const left = 52, top = 14, width = 574, height = 150, band = width / payments.length, bar = Math.min(46, band * 0.62);
  const compact = (value: number) => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
  return <svg viewBox="0 0 646 205" role="img" className="owner-sales"
    aria-label={'Payments received by month. ' + payments.map(row => row.label + ' ' + rs(row.amountRs)).join(', ')}>
    {[0, 1, 2].map(i => {
      const y = top + height - (height * i) / 2;
      return <g key={i}><line x1={left} y1={y} x2={left + width} y2={y}/><text x={left - 8} y={y + 4} textAnchor="end">{compact((high * i) / 2)}</text></g>;
    })}
    {payments.map((row, i) => {
      const h = (row.amountRs / high) * height, x = left + i * band + band / 2;
      return <g key={row.label + i}>
        <rect x={x - bar / 2} y={top + height - h} width={bar} height={h} rx={3} className={i === payments.length - 1 ? 'owner-bar-peak' : undefined}>
          <title>{`${row.label}: ${rs(row.amountRs)}`}</title>
        </rect>
        <text x={x} y={top + height + 24} textAnchor="middle">{row.label}</text>
      </g>;
    })}
  </svg>;
}

const attentionIcon = (item: AttentionItem) => item.kind === 'late_payment'
  ? <IconCash size={20} stroke={1.8} aria-hidden="true"/> : item.kind === 'stale_sync'
    ? <IconAlertTriangle size={20} stroke={1.8} aria-hidden="true"/> : <IconClock size={20} stroke={1.8} aria-hidden="true"/>;

function Bars({ rows, label }: { rows: { key: string; name: string; value: number; tone?: 'trial' | 'free' }[]; label: string }) {
  const high = Math.max(1, ...rows.map(row => row.value));
  return <ul className="admin-bars" aria-label={label}>{rows.map(row => <li key={row.key}>
    <span title={row.name}>{row.name}</span>
    <span className="admin-track">{row.value > 0 && <i className={row.tone ? 'is-' + row.tone : undefined} style={{ width: (row.value / high) * 100 + '%' }}/>}</span>
    <span>{row.value}</span>
  </li>)}</ul>;
}

export default async function AdminOverviewPage() {
  if (!(await checkSuperAdmin())) redirect('/login');
  const now = Date.now();
  let data: AdminOverview;
  try { data = await adminOverview(now); } catch (error) {
    console.error('[Admin overview]', error);
    return <><header className="owner-heading"><div><h1>Overview</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">The overview is unavailable. Check the database connection and try again.</section></>;
  }
  const { clubs, mrrRs, payingOwners, trialsEnding, cancelledThisMonth, cancelledShare } = data;
  return <>
    <header className="owner-heading"><div><h1>Overview</h1><p>Whole platform · updated {updated.format(now)} Karachi time</p></div></header>
    <dl className="owner-metrics">
      <div className="owner-card owner-metric"><dt>MRR</dt><dd>{rs(mrrRs)}</dd><dd>{plural(payingOwners, 'paying owner')}</dd></div>
      <div className="owner-card owner-metric"><dt>Active clubs</dt><dd>{clubs.total}</dd><dd>{clubs.pro} Pro · {clubs.trial} trial · {clubs.free} Free</dd></div>
      <div className="owner-card owner-metric"><dt>Trials ending in 7 days</dt><dd className={trialsEnding ? 'owner-amber' : undefined}>{trialsEnding}</dd><dd>{trialsEnding ? 'Follow up this week' : 'None to follow up'}</dd></div>
      <div className="owner-card owner-metric"><dt>Cancelled this month</dt><dd>{cancelledThisMonth}</dd>
        <dd>{cancelledShare === null ? 'No paid owners yet' : cancelledThisMonth ? cancelledShare + '% of owners who paid or cancelled' : 'None this month'}</dd></div>
    </dl>
    <div className="admin-grid-wide">
      <section className="owner-card owner-chart" aria-labelledby="admin-payments"><div className="owner-card-heading"><h2 id="admin-payments">Payments received (Rs)</h2><span>Last 6 months</span></div>
        {data.payments.some(row => row.amountRs) ? <PaymentsChart payments={data.payments}/> : <p className="owner-chart-empty">No payments recorded yet.</p>}
      </section>
      <section className="owner-card" aria-labelledby="admin-attention"><div className="owner-card-heading"><h2 id="admin-attention">Needs attention</h2>
        <span>{plural(data.attentionTotal, 'item')}</span></div>
        {data.attention.length ? <ul className="admin-attention">{data.attention.map((item, i) => <li key={item.kind + (item.clubId ?? item.ownerId ?? i)} className={item.kind === 'late_payment' ? 'is-late' : 'is-warn'}>
          {attentionIcon(item)}<span><strong>{item.title}</strong><small>{item.detail}</small></span></li>)}</ul>
          : <p className="owner-empty">Nothing needs attention.</p>}
        {data.attentionTotal > data.attention.length && <p className="admin-more">and {data.attentionTotal - data.attention.length} more</p>}
      </section>
    </div>
    <div className="admin-grid-wide">
      <section className="owner-card" aria-labelledby="admin-cities"><div className="owner-card-heading"><h2 id="admin-cities">Clubs by city</h2>
        <span>{data.cities.length < data.cityCount ? 'Top ' + data.cities.length + ' of ' + data.cityCount + ' cities' : data.cityCount === 1 ? '1 city' : data.cityCount + ' cities'}</span></div>
        {data.cities.length ? <Bars label="Clubs by city" rows={data.cities.map(row => ({ key: row.name, name: row.name, value: row.clubs }))}/> : <p className="owner-empty">No clubs yet.</p>}
      </section>
      <section className="owner-card" aria-labelledby="admin-mix"><div className="owner-card-heading"><h2 id="admin-mix">Plan mix</h2><span>Clubs</span></div>
        <Bars label="Clubs by plan" rows={data.planMix.map(row => ({ key: row.category, name: row.label, value: row.clubs, tone: row.category === 'trial' ? 'trial' : row.category === 'free' ? 'free' : undefined }))}/>
      </section>
    </div>
  </>;
}
