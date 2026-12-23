import Link from 'next/link';
import { redirect } from 'next/navigation';
import { checkSuperAdmin, superAdminEmail } from '@/lib/adminAuth';
import { adminSettings } from '@/lib/admin-settings';
import { whenLabel } from '@/core/admin-settings';
import SettingsSwitches from '@/components/admin/SettingsSwitches';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Settings' };

export default async function AdminSettingsPage() {
  if (!(await checkSuperAdmin())) redirect('/login');
  let data: Awaited<ReturnType<typeof adminSettings>>;
  try { data = await adminSettings(); } catch (error) {
    console.error('[Admin settings]', error);
    return <><header className="owner-heading"><div><h1>Settings</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">Settings are unavailable. Check the database connection and try again.</section></>;
  }
  const now = Date.now(), email = superAdminEmail() ?? '';
  return <>
    <header className="owner-heading"><div><h1>Settings</h1><p>Team, audit log and switches</p></div></header>
    <div className="admin-grid-wide">
      <div className="admin-stack">
        <section className="owner-card" aria-labelledby="set-team"><div className="owner-card-heading"><h2 id="set-team">Admin team</h2><span>1 person</span></div>
          <div className="owner-table-scroll"><table className="owner-table"><thead><tr><th>Person</th><th>Role</th><th>Access</th></tr></thead>
            <tbody><tr><td>{email || 'Super admin'}</td><td>Owner</td><td>Everything</td></tr></tbody></table></div>
          <div className="admin-more admin-more-row"><span>This console has a single super admin, so inviting others is off.</span>
            <button type="button" className="owner-button" disabled aria-disabled="true" title="This console has a single super admin">Invite admin</button></div>
        </section>
        <section className="owner-card" aria-labelledby="set-audit"><div className="owner-card-heading"><h2 id="set-audit">Audit log</h2><span>Every admin action</span></div>
          {data.audit.length ? <div className="owner-table-scroll"><table className="owner-table admin-audit"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
            <tbody>{data.audit.map(row => <tr key={row.id}><td>{whenLabel(row.at, now)}</td><td>{row.who}</td><td>{row.what}</td></tr>)}</tbody></table></div>
            : <p className="owner-empty">No admin actions recorded yet.</p>}
          <p className="admin-more"><Link className="admin-link" href="/admin/audit">See the full audit log</Link></p>
        </section>
      </div>
      <section className="owner-card" aria-labelledby="set-switches"><div className="owner-card-heading"><h2 id="set-switches">Switches</h2></div>
        <SettingsSwitches initial={data.switches}/>
      </section>
    </div>
  </>;
}
