import type { Entitlement } from '../../../../src/core/entitlements';
import { Chevron, Icon } from '../Settings';
import { initialsOf } from './ProUi';

/** Settings for a Pro account. Phase 1 holds the plan card and Club settings; the other rows arrive with their phases. */
export default function ProSettings({ clubName, email, entitlement, clubCount, cloud, onNavigate }: {
  clubName: string; email: string; entitlement: Entitlement; clubCount: number; cloud: boolean; onNavigate: (path: string) => void;
}) {
  return <div className="pg g14" role="region" aria-label="Settings">
    <h1 className="set-h1">Settings</h1>
    <button className="bill-card set-who pro-who" onClick={() => onNavigate('/settings/pro/billing')}>
      <span className="set-avatar pro-ring" aria-hidden>{initialsOf(clubName)}</span>
      <div className="set-who-t"><div className="set-name">{clubName}</div><div className="pg-meta">{email} · Pro</div></div>
      <span className="set-pill pro">Pro</span><Chevron/>
    </button>
    <div className="set-list">
      {cloud && <button className="set-row" onClick={() => onNavigate('/settings/pro/sync')}>
        <Icon color="#2FCB5E"><path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/></Icon>
        <span className="set-row-t"><span>Devices and sync</span><small>Manage phones and waiting changes</small></span><Chevron/>
      </button>}
      <button className="set-row" onClick={() => onNavigate('/settings/pro/staff')}>
        <Icon color="#A0A0A0"><circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 20a7 7 0 0 0-3-5.7"/></Icon>
        <span className="set-row-t"><span>Staff and roles</span><small>Manage team access and shifts</small></span><Chevron/>
      </button>
      {cloud && <>
        <button className="set-row" onClick={() => onNavigate('/settings/pro/backups')}>
          <Icon color="#A0A0A0"><path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1 .5 9M12 19v-8m-3 3 3-3 3 3"/></Icon>
          <span className="set-row-t"><span>Cloud backup</span><small>Back up, restore or export club records</small></span><Chevron/>
        </button>
        <button className="set-row" onClick={() => onNavigate('/settings/pro/activity')}>
          <Icon color="#A0A0A0"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></Icon>
          <span className="set-row-t"><span>Activity</span><small>Sign-ins, staff changes, phones and shifts</small></span><Chevron/>
        </button>
        <button className="set-row" onClick={() => onNavigate('/settings/pro/summary')}>
          <Icon color="#A0A0A0"><path d="M3 21l1.6-5A8.5 8.5 0 1 1 8 19.4zM8 9h8m-8 4h5"/></Icon>
          <span className="set-row-t"><span>WhatsApp summary</span><small>Send today’s totals on WhatsApp</small></span><Chevron/>
        </button>
      </>}
      <button className="set-row" onClick={() => onNavigate('/settings/clubs')}>
        <Icon color="#A0A0A0"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 8h2M14 8h2M8 12h2M14 12h2"/></Icon>
        <span className="set-row-t"><span>My clubs</span><small>{clubCount} club{clubCount === 1 ? '' : 's'} · switch from Live tables</small></span><Chevron/>
      </button>
      <button className="set-row" onClick={() => onNavigate('/settings/account/support')}>
        <Icon color="#A0A0A0"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H4zM17 14h3v5h-3z"/></Icon>
        <span className="set-row-t"><span>Help and support</span><small>Ask a question and read our replies</small></span><Chevron/>
      </button>
      <button className="set-row" onClick={() => onNavigate('/settings/club')}>
        <Icon color="#A0A0A0"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></Icon>
        <span className="set-row-t"><span>Club settings</span><small>Profile, tables, rates, durations</small></span><Chevron/>
      </button>
    </div>
  </div>;
}
