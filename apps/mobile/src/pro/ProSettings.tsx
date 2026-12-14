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
      <button className="set-row" onClick={() => onNavigate('/settings/clubs')}>
        <Icon color="#A0A0A0"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 8h2M14 8h2M8 12h2M14 12h2"/></Icon>
        <span className="set-row-t"><span>My clubs</span><small>{clubCount} club{clubCount === 1 ? '' : 's'} · switch from Live tables</small></span><Chevron/>
      </button>
      <button className="set-row" onClick={() => onNavigate('/settings/club')}>
        <Icon color="#A0A0A0"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></Icon>
        <span className="set-row-t"><span>Club settings</span><small>Profile, tables, rates, durations</small></span><Chevron/>
      </button>
    </div>
  </div>;
}
