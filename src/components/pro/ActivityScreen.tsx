'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ActivityEntry, ClubActivity } from '@/core/club-activity';
import { proApi } from '@/lib/pro-client';
import { CARD, clock, LoadError, Locked, lockedReason, longDate, messageOf, OUTLINE, PageHeader } from './ProUi';

/** The club's activity trail, as on the phone's "Account audit trail": sign-ins, staff changes, phones and conflict reviews. */
export default function ActivityScreen() {
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [more, setMore] = useState<{ has: boolean; last: string | null }>({ has: false, last: null });
  const [loadError, setLoadError] = useState('');
  const [locked, setLocked] = useState<'pro' | 'connect' | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (before?: string | null) => {
    setBusy(true); setLoadError('');
    try {
      const page = await proApi<ClubActivity>('/api/owner/activity' + (before ? '?before=' + encodeURIComponent(before) : ''));
      setEntries(current => (before && current ? [...current, ...page.entries] : page.entries));
      setMore({ has: page.hasMore, last: page.last });
      setLocked(null);
    } catch (cause) { const reason = lockedReason(cause); if (reason) setLocked(reason); else setLoadError(messageOf(cause)); }
    setBusy(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const header = <PageHeader title="Activity" note="Sign-ins, staff changes, phones and conflict reviews for this club."/>;
  if (locked) return <div className="flex flex-col gap-3 max-w-[640px]">{header}<Locked reason={locked} feature="Activity"/></div>;
  if (loadError && !entries) return <LoadError message={loadError} onRetry={() => void load()}/>;
  if (!entries) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading activity…</div>;

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      {header}
      <div className={`${CARD} p-0 overflow-hidden`}>
        {entries.length === 0 && <p className="p-4 text-[13px] text-textSecondary">Nothing has been recorded yet.</p>}
        {entries.map((entry, index) => (
          <div key={entry.id} className={`px-4 py-3 ${index ? 'border-t border-border' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <span className="text-[14px] font-medium">{entry.label}{entry.subject ? <span className="font-normal text-textSecondary"> · {entry.subject}</span> : null}</span>
              <span className="text-[12px] text-textSecondary whitespace-nowrap">{longDate(entry.at)}, {clock(entry.at)}</span>
            </div>
            <div className="text-[12px] text-textSecondary break-words">By {entry.by}{entry.phone ? ` on ${entry.phone}` : ''}</div>
            {entry.summary && <div className="text-[12px] text-textSecondary break-words">{entry.summary}</div>}
          </div>
        ))}
      </div>
      {loadError && <p role="alert" className="text-[13px] text-red">{loadError}</p>}
      {more.has && <button disabled={busy} onClick={() => void load(more.last)} className={OUTLINE}>{busy ? 'Loading…' : 'Load older activity'}</button>}
      <button disabled={busy} onClick={() => void load()} className={OUTLINE}>{busy && !more.has ? 'Refreshing…' : 'Refresh'}</button>
    </div>
  );
}
