import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { overview } from '@/lib/device-sync';
import { stats, type State } from '@/core/club-sync';
import { clubTimeZone } from '@/core/accounting';
import DeviceSyncReports from '@/components/club/DeviceSyncReports';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Devices and stats' };

const seen = new Intl.DateTimeFormat('en-GB', { timeZone: clubTimeZone, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default async function DevicesPage() {
  // Same verified check as every admin route: confirmed email, case-insensitive match.
  if (!(await checkSuperAdmin())) redirect('/login');
  const clubs = await overview();
  const online = clubs.flatMap(club => club.devices).filter(device => device.online).length;
  const clubsOnline = clubs.filter(club => club.devices.some(device => device.online)).length;
  return <>
    <header className="owner-heading"><div><h1>Devices and stats</h1>
      <p>{clubsOnline} {clubsOnline === 1 ? 'club' : 'clubs'} online · {online} {online === 1 ? 'device' : 'devices'} online</p></div></header>
    <p className="owner-note">Online means the device checked in within the last 90 seconds. An offline club may still be working. Reload the page for the latest status. These figures are reported by the devices and are not audited accounts.</p>
    {!clubs.length && <section className="owner-card"><p className="owner-empty">No devices have connected yet. A club&apos;s phone appears here after it signs in to a Pro account and syncs.</p></section>}
    {clubs.map(club => {
      const state = club.state as unknown as State, s = stats(state);
      return <section key={club.id} className="owner-card" aria-labelledby={'dev-' + club.id}>
        <div className="owner-card-heading"><h2 id={'dev-' + club.id}>{club.name}</h2><span>Revision {club.revision}</span></div>
        <p className="admin-pad owner-muted">{s.tables} tables · {s.running} running · {s.games} games · Rs {s.revenue.toLocaleString('en-US')} recorded</p>
        <ul className="admin-device-list" aria-label={'Devices of ' + club.name}>{club.devices.map(device => <li key={device.id}>
          <span className="admin-mono">{device.id}</span>
          <span><span className={'owner-status ' + (device.online ? 'owner-status-good' : device.revoked ? 'admin-risk' : '')}>{device.online ? 'Online' : device.revoked ? 'Revoked' : 'Offline'}</span>
            {' '}<span className="owner-muted">Last seen {device.lastSeen ? seen.format(device.lastSeen) : 'never'}</span></span></li>)}</ul>
        <div className="owner-table-scroll"><table className="owner-table"><thead><tr><th>Table</th><th>Status</th><th>Device in charge</th><th className="owner-align-end">Recorded (Rs)</th></tr></thead>
          <tbody>{state.tables.map(table => <tr key={table.id}><td>{table.name}</td><td>{state.sessions.some(session => session.tableId === table.id) ? 'Running' : 'Idle'}</td>
            <td className="admin-mono">{table.ownerDeviceId}</td><td className="owner-align-end">{state.logs.filter(log => log.tableId === table.id).reduce((sum, log) => sum + log.cashAmount, 0).toLocaleString('en-US')}</td></tr>)}</tbody></table></div>
        <div className="admin-pad-card"><div className="admin-light-island"><DeviceSyncReports state={state}/></div></div>
      </section>;
    })}
  </>;
}
