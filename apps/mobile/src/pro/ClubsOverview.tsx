import { useEffect, useMemo, useState } from 'react';
import type { State } from '../../../../src/core/club-sync';
import { TopBar } from '../Settings';
import { loadClubStates, totalsOf, type OverviewRange } from './club-db';
import { visibleClubs, type RegistryClub } from './club-registry';
import { switchToClub } from './ClubSwitcher';
import { initialsOf, rs } from './ProUi';

const RANGES: { id: OverviewRange; label: string; noun: string }[] = [
  { id: 'today', label: 'Today', noun: 'today' }, { id: 'week', label: 'This week', noun: 'this week' }, { id: 'month', label: 'Month', noun: 'this month' },
];

/** Every club side by side, from what each club has saved on this phone. Read-only. */
export default function ClubsOverview({ ownerId, clubs, openDb, openState, now, onNavigate }: {
  ownerId: string; clubs: RegistryClub[]; openDb: string; openState: State; now: number; onNavigate: (path: string) => void;
}) {
  const shown = useMemo(() => visibleClubs(clubs), [clubs]);
  const [range, setRange] = useState<OverviewRange>('today');
  const [states, setStates] = useState<Record<string, State | null> | null>(null);
  useEffect(() => {
    let alive = true;
    void loadClubStates(shown, openDb, openState).then(next => { if (alive) setStates(next); });
    return () => { alive = false; };
    // Read once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const rows = shown.map(club => ({ club, totals: states?.[club.id] ? totalsOf(states[club.id]!, range, now) : null }));
  const sum = (pick: 'sales' | 'games' | 'unpaid') => rows.reduce((n, r) => n + (r.totals?.[pick] ?? 0), 0);
  const top = Math.max(1, ...rows.map(r => r.totals?.sales ?? 0));
  const noun = RANGES.find(r => r.id === range)!.noun;
  return <div className="pg g16" role="region" aria-label="All clubs overview">
    <TopBar title="All clubs" onBack={() => onNavigate('/tables')}/>
    <div className="ov-seg" role="tablist" aria-label="Period">
      {RANGES.map(r => <button key={r.id} role="tab" aria-selected={range === r.id} className={range === r.id ? 'on' : ''} onClick={() => setRange(r.id)}>{r.label}</button>)}
    </div>
    <div className="tb-stats" role="group" aria-label="All clubs together">
      <div><div className="tb-stat-label">Net sales</div><div className="tb-stat-value">{states ? rs(sum('sales')) : '…'}</div></div><i aria-hidden/>
      <div><div className="tb-stat-label">Games</div><div className="tb-stat-value">{states ? sum('games') : '…'}</div></div><i aria-hidden/>
      <div><div className="tb-stat-label">Unpaid</div><div className={'tb-stat-value' + (sum('unpaid') ? ' amber' : '')}>{states ? rs(sum('unpaid')) : '…'}</div></div>
    </div>
    {rows.map(({ club, totals }) => <button key={club.id} className="ov-card" onClick={() => club.dbName === openDb ? onNavigate('/tables') : switchToClub(ownerId, club)}>
      <div className="ov-top">
        <span className="cs-ava" aria-hidden>{initialsOf(club.name)}</span>
        <div className="cs-t"><span>{club.name}</span><small>{[club.city, totals ? `${totals.running} of ${totals.tables} tables running` : null].filter(Boolean).join(' · ')}</small></div>
        <span className="pg-meta">On this phone</span>
      </div>
      <div className="ov-line"><span>Sales {noun}</span><b>{totals ? rs(totals.sales) : '…'}</b></div>
      <div className="ov-bar" aria-hidden><span style={{ width: `${totals ? Math.round(totals.sales / top * 100) : 0}%` }}/></div>
      <div className="ov-line sm"><span>Unpaid</span><span className={totals?.unpaid ? 'amber' : ''}>{totals ? rs(totals.unpaid) : '…'}</span></div>
    </button>)}
  </div>;
}
