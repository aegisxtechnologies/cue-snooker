import { useEffect, useState } from 'react';
import { activityLabel, activitySummary } from '../../../../src/core/club-activity';
import type { DurableClubRepository } from '../durable-club';
import { TopBar } from '../Settings';
import { messageOf } from './ProUi';

interface AuditRow { id: string; createdAt: string; action: string; actorId: string | null; targetId: string | null; details: Record<string, unknown> }
const when = (iso: string) => new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * The club's activity trail for the owner, as on the website: sign-ins, staff changes, phones added or signed out, shifts and
 * conflict reviews, in plain words, newest first. Read only.
 */
export default function Activity({ repository, onNavigate }: { repository: DurableClubRepository; onNavigate: (path: string) => void }) {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = repository.status();
  const owner = status.paired && status.currentStaff?.role === 'owner';
  const load = async (before?: string) => {
    setBusy(true); setError('');
    try {
      const page = await repository.accountAction({ action: 'audit', ...(before ? { beforeId: before } : {}) }) as { audit: AuditRow[]; hasMore: boolean };
      if (!before) {
        const team = await repository.accountAction({ action: 'team-list' }).catch(() => ({ staff: [] })) as { staff: { id: string; name: string }[] };
        setNames(new Map(team.staff.map(person => [person.id, person.name])));
      }
      setRows(current => (before && current ? [...current, ...page.audit] : page.audit));
      setMore(page.hasMore);
    } catch (cause) { setError(messageOf(cause)); }
    setBusy(false);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (owner) void load(); }, [owner]);

  if (!owner) return <div className="pg g16 has-bar">
    <TopBar title="Activity" onBack={() => onNavigate('/settings')}/>
    <p className="pg-meta">Connect this club and sign in as the owner to see its activity.</p>
    <button className="cc-primary" onClick={() => onNavigate('/settings/pro/sync')}>Devices and sync</button>
  </div>;

  const person = (id: string | null) => (id && names.get(id)) || (id ? 'Someone who has since left' : 'Not signed in');
  return <div className="pg g16 has-bar">
    <TopBar title="Activity" onBack={() => onNavigate('/settings')}/>
    <p className="pg-meta">Sign-ins, staff changes, phones, shifts and conflict reviews for this club.</p>
    {rows && rows.length === 0 && <p className="pg-meta">Nothing has been recorded yet.</p>}
    {!!rows?.length && <div className="set-list">{rows.map(row => {
      const subject = row.targetId ? names.get(row.targetId) : undefined, summary = activitySummary(row.details);
      return <div className="set-row static" key={row.id}>
        <span className="set-row-t"><span>{activityLabel(row.action)}{subject ? ` · ${subject}` : ''}</span>
          <small>{when(row.createdAt)} · By {person(row.actorId)}{summary ? ` · ${summary}` : ''}</small></span>
      </div>;
    })}</div>}
    {error && <p role="alert" className="cc-error">{error}</p>}
    {more && <button className="cc-outline" disabled={busy} onClick={() => void load(rows?.[rows.length - 1]?.id)}>{busy ? 'Loading…' : 'Load older activity'}</button>}
    <button className="cc-outline" disabled={busy} onClick={() => void load()}>{busy && !more ? 'Loading…' : 'Refresh'}</button>
  </div>;
}
