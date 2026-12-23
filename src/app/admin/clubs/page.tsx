import Link from 'next/link';
import { redirect } from 'next/navigation';
import { IconDownload, IconPlus } from '@tabler/icons-react';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminClubRows } from '@/lib/admin-clubs';
import { agoShort, CATEGORY_LABEL, CLUB_TABS, HEALTH_LABEL, listClubs, parseClubQuery, type ClubTab } from '@/core/admin-clubs';
import { rs } from '@/core/admin-overview';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Clubs' };

const TAB_LABEL: Record<ClubTab, string> = { all: 'All', pro: 'Pro', trial: 'Trial', free: 'Free', at_risk: 'At risk' };
const href = (params: Record<string, string | number>) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value && !(key === 'tab' && value === 'all') && !(key === 'page' && value === 1)) query.set(key, String(value));
  return '/admin/clubs' + (query.size ? '?' + query : '');
};
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase() || '?';

export default async function AdminClubsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await checkSuperAdmin())) redirect('/login');
  const raw = await searchParams;
  const query = parseClubQuery(new URLSearchParams(Object.entries(raw).flatMap(([key, value]) => typeof value === 'string' ? [[key, value]] : [])));
  const now = Date.now();
  let list: ReturnType<typeof listClubs>;
  try { list = listClubs(await adminClubRows(now), query); } catch (error) {
    console.error('[Admin clubs]', error);
    return <><header className="owner-heading"><div><h1>Clubs</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">The club list is unavailable. Check the database connection and try again.</section></>;
  }
  const totalAll = list.counts.all;
  const shown = list.rows.length;
  // Only a city that really has clubs is used. Anything else in the address is ignored.
  const city = list.city;
  const filtered = query.tab !== 'all' || !!city;
  return <>
    <header className="owner-heading"><div><h1>Clubs</h1><p>{totalAll} {totalAll === 1 ? 'club' : 'clubs'} on the platform{city ? ' in ' + city : ''}</p></div>
      <div className="owner-actions">
        <a className="owner-button" href={'/api/admin/clubs/export' + href({ tab: query.tab, city }).replace('/admin/clubs', '')}><IconDownload size={18} aria-hidden="true"/>Export CSV</a>
        <Link className="owner-button owner-primary" href="/admin/onboard"><IconPlus size={18} aria-hidden="true"/>Add club</Link>
      </div>
    </header>
    <div className="owner-toolbar">
      <nav className="admin-tabs" aria-label="Filter clubs">{CLUB_TABS.map(tab => <Link key={tab} href={href({ tab, city })}
        aria-current={tab === query.tab ? 'page' : undefined}>{TAB_LABEL[tab]} <span>{list.counts[tab]}</span></Link>)}</nav>
      <form className="owner-filters" action="/admin/clubs">
        {query.tab !== 'all' && <input type="hidden" name="tab" value={query.tab}/>}
        <label className="owner-select"><span className="sr-only">City</span>
          <select name="city" defaultValue={city}><option value="">City: All</option>{list.cities.map(city => <option key={city} value={city}>{city}</option>)}</select></label>
        <button type="submit" className="owner-button owner-apply">Apply</button>
      </form>
    </div>
    <section className="owner-card owner-club-summary" aria-label="Clubs">
      {shown ? <div className="owner-table-scroll"><table className="owner-table admin-clubs">
        <thead><tr><th>Club</th><th>City</th><th>Plan</th><th>Health</th><th>Last sync</th><th className="owner-align-end">Tables</th><th className="owner-align-end">Sales today</th><th>Owner</th></tr></thead>
        <tbody>{list.rows.map(row => <tr key={row.id}>
          <td><Link href={'/admin/clubs/' + row.id} className="admin-club-link"><span className="owner-avatar" aria-hidden="true">{initials(row.name)}</span>{row.name}</Link></td>
          <td>{row.city || 'Not set'}</td>
          <td><span className={'owner-status' + (row.category === 'trial' ? ' owner-status-due' : row.category === 'free' ? '' : ' owner-status-good')}>{CATEGORY_LABEL[row.category]}</span></td>
          <td>{row.suspended ? <span className="owner-status admin-risk">Suspended</span> : row.health
            ? <span className={'owner-status ' + (row.health.status === 'healthy' ? 'owner-status-good' : row.health.status === 'watch' ? 'owner-status-due' : 'admin-risk')} title={row.health.reasons.join('. ')}>{HEALTH_LABEL[row.health.status]}</span>
            : <span className="owner-muted">Not tracked</span>}</td>
          <td>{row.lastSync ? agoShort(row.lastSync, now) : row.category === 'free' ? 'Offline plan' : 'Never'}</td>
          <td className="owner-align-end">{row.tables}</td>
          <td className="owner-align-end">{row.salesToday === null ? 'n/a' : rs(row.salesToday)}</td>
          <td>{row.ownerName || 'No owner'}</td>
        </tr>)}</tbody>
      </table></div> : filtered ? <p className="owner-empty">No clubs match these filters.</p>
        : <div className="owner-empty"><p>No clubs yet. Clubs appear here when an owner signs up in the app or you onboard one.</p><Link className="admin-link" href="/admin/onboard">Onboard a club</Link></div>}
      <div className="owner-pagination"><span>Showing {shown} of {list.total}</span>
        <span>{list.page} / {list.pages}</span>
        {list.page > 1 && <Link className="owner-button" href={href({ tab: query.tab, city, page: list.page - 1 })}>Previous</Link>}
        {list.page < list.pages && <Link className="owner-button" href={href({ tab: query.tab, city, page: list.page + 1 })}>Next</Link>}
      </div>
    </section>
  </>;
}
