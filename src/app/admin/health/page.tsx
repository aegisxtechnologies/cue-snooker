import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminHealth } from '@/lib/admin-health';
import HealthControls from '@/components/admin/HealthControls';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · App health' };

export default async function AdminHealthPage() {
  if (!(await checkSuperAdmin())) redirect('/login');
  const now = Date.now();
  let data: Awaited<ReturnType<typeof adminHealth>>;
  try { data = await adminHealth(now); } catch (error) {
    console.error('[Admin health]', error);
    return <><header className="owner-heading"><div><h1>App health</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">App health is unavailable. Check the database connection and try again.</section></>;
  }
  const { usage } = data;
  return <>
    <header className="owner-heading"><div><h1>App health</h1><p>Versions, sync and problems</p></div></header>
    <dl className="owner-metrics">
      <div className="owner-card owner-metric"><dt>Newest version in use</dt><dd>{usage.newest ? usage.newestShare + '%' : 'n/a'}</dd><dd>{usage.newest ? 'Version ' + usage.newest : 'No device has reported a version'}</dd></div>
      <div className="owner-card owner-metric"><dt>Offline over 24 hours</dt><dd>{data.offline24h} {data.offline24h === 1 ? 'club' : 'clubs'}</dd><dd>Pro and trial clubs only</dd></div>
      <div className="owner-card owner-metric"><dt>Below the oldest allowed</dt><dd>{data.minVersion ? data.clubsBelowFloor : 'Not set'}</dd><dd>{data.minVersion ? 'Older than ' + data.minVersion : 'No version is blocked'}</dd></div>
      <div className="owner-card owner-metric"><dt>Database</dt><dd className={data.database === 'ok' ? undefined : 'owner-amber'}>{data.database === 'ok' ? 'Healthy' : 'Down'}</dd><dd>{data.latencyMs} ms</dd></div>
    </dl>
    <div className="admin-grid-wide">
      <div className="admin-stack">
        <section className="owner-card" aria-labelledby="hv-title"><div className="owner-card-heading"><h2 id="hv-title">App versions in use</h2><span>{usage.total} {usage.total === 1 ? 'club' : 'clubs'}</span></div>
          {usage.rows.length ? <ul className="admin-bars" aria-label="Share of clubs by app version">{usage.rows.map(row => <li key={row.version}>
            <span title={row.version}>{row.version}</span><span className="admin-track">{row.share > 0 && <i style={{ width: row.share + '%' }}/>}</span><span>{row.share}%</span></li>)}</ul>
            : <p className="owner-empty">No device has reported its app version yet.</p>}
          <p className="admin-more">Sync failures and edit conflicts are not recorded yet, so they are not shown.</p></section>
        <section className="owner-card" aria-labelledby="hp-title"><div className="owner-card-heading"><h2 id="hp-title">Recent problems</h2><span>{data.problems.length}</span></div>
          {data.problems.length ? <div className="owner-table-scroll"><table className="owner-table"><thead><tr><th>Club</th><th>Problem</th><th>Status</th></tr></thead>
            <tbody>{data.problems.map((problem, i) => <tr key={i}><td><a className="admin-link" href={'/admin/clubs/' + problem.clubId}>{problem.club}</a></td><td>{problem.text}</td>
              <td><span className={'owner-status ' + (problem.level === 'open' ? 'owner-status-due' : 'owner-status-good')}>{problem.level === 'open' ? 'At risk' : 'Watch'}</span></td></tr>)}</tbody></table></div>
            : <p className="owner-empty">No club needs attention.</p>}</section>
      </div>
      <div className="admin-stack"><HealthControls minVersion={data.minVersion} announcements={data.announcements} cities={data.cities} now={now}/></div>
    </div>
  </>;
}
