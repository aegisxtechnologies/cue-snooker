import { useEffect, useState } from 'react';
import type { State } from '../../../../src/core/club-sync';
import { Chevron, Icon } from '../Settings';
import { Sheet } from '../TableSheets';
import { setActiveClub } from '../pro-gate';
import { loadClubStates, totalsOf } from './club-db';
import { visibleClubs, type RegistryClub } from './club-registry';
import { initialsOf, rs } from './ProUi';

/** Opens another club. Each club is its own database, so the app restarts onto it: nothing is shared or mixed. */
export function switchToClub(ownerId: string, club: RegistryClub) {
  setActiveClub(ownerId, club.dbName);
  location.hash = '/tables';
  location.reload();
}

/** The "Switch club" sheet over the Live tables board. */
export default function ClubSwitcher({ ownerId, clubs, openDb, openState, now, onClose, onNavigate }: {
  ownerId: string; clubs: RegistryClub[]; openDb: string; openState: State; now: number;
  onClose: () => void; onNavigate: (path: string) => void;
}) {
  const shown = visibleClubs(clubs);
  const [states, setStates] = useState<Record<string, State | null>>({ [shown.find(c => c.dbName === openDb)?.id ?? '']: openState });
  useEffect(() => {
    let alive = true;
    void loadClubStates(shown, openDb, openState).then(next => { if (alive) setStates(next); });
    return () => { alive = false; };
    // The list is read once when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const sub = (club: RegistryClub) => {
    const state = states[club.id];
    const parts = [club.city || null];
    if (state) { const t = totalsOf(state, 'today', now); parts.push(`${t.running} running`, rs(t.sales)); }
    return parts.filter(Boolean).join(' · ');
  };
  const go = (path: string) => { onClose(); onNavigate(path); };
  return <Sheet label="Switch club" onClose={onClose}>
    <div className="cc-row mid"><h2>Switch club</h2><button className="cc-cancel" onClick={onClose}>Close</button></div>
    <div className="cs-list">
      {shown.map(club => {
        const current = club.dbName === openDb;
        return <button key={club.id} className="cs-row" aria-current={current ? 'true' : undefined} onClick={() => current ? onClose() : switchToClub(ownerId, club)}>
          <span className={'cs-ava' + (current ? ' cur' : '')} aria-hidden>{initialsOf(club.name)}</span>
          <span className="cs-t"><span>{club.name}</span><small>{sub(club)}</small></span>
          {current && <Icon color="#2FCB5E"><path d="M5 12l5 5 9-10"/></Icon>}
        </button>;
      })}
    </div>
    <div className="cs-sep"/>
    <button className="cs-link" onClick={() => go('/tables/clubs')}>
      <Icon color="#2FCB5E"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></Icon>
      <span className="cs-t"><span>All clubs overview</span><small>Compare sales and running tables</small></span><Chevron/>
    </button>
    <button className="cs-link" onClick={() => go('/settings/clubs/add')}>
      <Icon color="#2FCB5E"><path d="M12 5v14M5 12h14"/></Icon>
      <span className="cs-t"><span>Add a club</span></span><Chevron/>
    </button>
  </Sheet>;
}
