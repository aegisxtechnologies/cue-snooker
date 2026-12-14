import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { IconChevronLeft } from '@tabler/icons-react';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminClubDetail } from '@/lib/admin-clubs';
import { agoShort, CATEGORY_LABEL, HEALTH_LABEL, whatsappLink } from '@/core/admin-clubs';
import { clubTimeZone } from '@/core/accounting';
import ClubActions from '@/components/admin/ClubActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Club' };

const longDate = new Intl.DateTimeFormat('en-GB', { timeZone: clubTimeZone, day: 'numeric', month: 'short', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: clubTimeZone, day: 'numeric', month: 'short' });
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase() || '?';

function BillsChart({ series }: { series: { date: string; bills: number }[] }) {
  const high = Math.max(1, ...series.map(row => row.bills));
  const left = 36, top = 12, width = 590, height = 150, band = width / series.length, bar = Math.min(26, band * 0.62);
  return <svg viewBox="0 0 646 200" role="img" className="owner-sales"
    aria-label={'Bills per day, last 14 days. ' + series.map(row => row.date + ': ' + row.bills).join(', ')}>
    {[0, 1, 2].map(i => { const y = top + height - (height * i) / 2; return <g key={i}><line x1={left} y1={y} x2={left + width} y2={y}/><text x={left - 8} y={y + 4} textAnchor="end">{Math.round((high * i) / 2)}</text></g>; })}
    {series.map((row, i) => {
      const h = (row.bills / high) * height, x = left + i * band + band / 2;
      return <g key={row.date}>
        <rect x={x - bar / 2} y={top + height - h} width={bar} height={h} rx={3} className={i === series.length - 1 ? 'owner-bar-peak' : undefined}><title>{`${row.date}: ${row.bills} bills`}</title></rect>
        {i % 2 === 1 && <text x={x} y={top + height + 22} textAnchor="middle">{shortDate.format(new Date(row.date + 'T12:00:00+05:00'))}</text>}
      </g>;
    })}
  </svg>;
}

export default async function AdminClubDetailPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await checkSuperAdmin())) redirect('/login');
  const { id } = await params;
  const now = Date.now();
  let detail: Awaited<ReturnType<typeof adminClubDetail>>;
  try { detail = await adminClubDetail(id, now); } catch (error) {
    console.error('[Admin club detail]', error);
    return <><Link href="/admin/clubs" className="admin-back"><IconChevronLeft size={18} aria-hidden="true"/>Back to all clubs</Link>
      <section className="owner-card admin-unavailable" role="alert">This club is unavailable. Check the database connection and try again.</section></>;
  }
  if (!detail) notFound();
  const { row, plan, series, bills7, previous7, latestDevice, owner } = detail;
  const health = row.health;
  return <>
    <Link href="/admin/clubs" className="admin-back"><IconChevronLeft size={18} aria-hidden="true"/>Back to all clubs</Link>
    <header className="owner-heading admin-club-head">
      <div className="admin-club-title"><span className="owner-avatar admin-avatar-large" aria-hidden="true">{initials(row.name)}</span>
        <div><h1>{row.name} <span className={'owner-status' + (row.category === 'trial' ? ' owner-status-due' : row.category === 'free' ? '' : ' owner-status-good')}>{CATEGORY_LABEL[row.category]}</span>{' '}
          {row.suspended ? <span className="owner-status admin-risk">Suspended</span> : health && <span className={'owner-status ' + (health.status === 'healthy' ? 'owner-status-good' : health.status === 'watch' ? 'owner-status-due' : 'admin-risk')}>{HEALTH_LABEL[health.status]}</span>}</h1>
          <p>{row.city || 'City not set'} · joined {longDate.format(new Date(row.joinedAt))}</p></div></div>
      <ClubActions clubId={row.id} suspended={row.suspended} canSuspend={row.source === 'website'} whatsapp={whatsappLink(owner.phone)}/>
    </header>
    <dl className="owner-metrics">
      <div className="owner-card owner-metric"><dt>Health score</dt>
        <dd className={health ? (health.status === 'healthy' ? 'owner-green' : health.status === 'watch' ? 'owner-amber' : 'admin-red') : undefined}>{health ? health.score + ' / 100' : 'Not tracked'}</dd>
        <dd>{health ? (health.reasons.join('. ') || 'Syncing and billing normally') : 'Free clubs work offline'}</dd></div>
      <div className="owner-card owner-metric"><dt>Bills per day</dt><dd>{(bills7 / 7).toFixed(1).replace(/\.0$/, '')}</dd><dd>Last 7 days{previous7 || bills7 ? ' · ' + (previous7 / 7).toFixed(1).replace(/\.0$/, '') + ' the week before' : ''}</dd></div>
      <div className="owner-card owner-metric"><dt>Last sync</dt><dd>{row.lastSync ? agoShort(row.lastSync, now) : row.category === 'free' ? 'Offline plan' : 'Never'}</dd><dd>{latestDevice?.name ?? 'No device has checked in'}</dd></div>
      <div className="owner-card owner-metric"><dt>Plan</dt><dd>{plan ? plan.name : CATEGORY_LABEL[row.category]}</dd>
        <dd>{plan ? plan.price + (plan.end ? ' · ' + (plan.label ?? 'Ends').toLowerCase() + ' ' + shortDate.format(new Date(plan.end)) : '') : 'No paid plan'}</dd></div>
    </dl>
    <div className="admin-grid-wide">
      <section className="owner-card owner-chart" aria-labelledby="club-bills"><div className="owner-card-heading"><h2 id="club-bills">Bills per day</h2><span>Last 14 days</span></div>
        {series.some(day => day.bills) ? <BillsChart series={series}/> : <p className="owner-chart-empty">{detail.row.lastSync ? 'No bills in the last 14 days.' : 'No synced bills yet.'}</p>}
      </section>
      <section className="owner-card" aria-labelledby="club-owner"><div className="owner-card-heading"><h2 id="club-owner">Owner and devices</h2></div>
        <dl className="admin-facts">
          <div><dt>Owner</dt><dd>{owner.name || 'No owner linked'}</dd></div>
          <div><dt>Phone</dt><dd>{owner.phone || 'Not set'}</dd></div>
          {detail.devices.map((device, i) => <div key={i}><dt>{device.name}</dt><dd>{agoShort(device.lastSeen, now)}</dd></div>)}
          {!detail.devices.length && <div><dt>Devices</dt><dd>None connected</dd></div>}
          <div><dt>App version</dt><dd>{latestDevice?.appVersion || 'Unknown'}</dd></div>
          <div><dt>Staff accounts</dt><dd>{detail.staffAccounts}</dd></div>
        </dl>
      </section>
    </div>
    <section className="owner-card" aria-labelledby="club-activity"><div className="owner-card-heading"><h2 id="club-activity">Recent activity</h2></div>
      {detail.activity.length ? <ul className="admin-attention">{detail.activity.map((item, i) => <li key={i}><span><strong>{item.text}</strong></span><small>{agoShort(item.at, now)}</small></li>)}</ul>
        : <p className="owner-empty">Nothing recorded yet.</p>}
    </section>
  </>;
}
