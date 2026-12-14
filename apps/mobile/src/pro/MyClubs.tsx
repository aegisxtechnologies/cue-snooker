import { useEffect, useState } from 'react';
import type { State } from '../../../../src/core/club-sync';
import { Chevron, Field, Icon, TopBar } from '../Settings';
import { Sheet } from '../TableSheets';
import { loadClubStates, renameClubDb } from './club-db';
import { editClub, setArchived, visibleClubs, type RegistryClub } from './club-registry';
import { initialsOf, messageOf } from './ProUi';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The owner's clubs. The club in use opens its normal Club settings; any other club is edited here.
 * Archiving hides a club and keeps every record. There is no delete.
 */
export default function MyClubs({ ownerId, clubs, openDb, openState, limit, now, onChanged, onNavigate, onToast }: {
  ownerId: string; clubs: RegistryClub[]; openDb: string; openState: State; limit: number; now: number;
  onChanged: () => void; onNavigate: (path: string) => void; onToast: (message: string) => void;
}) {
  const shown = visibleClubs(clubs), hidden = clubs.filter(c => c.archivedAt);
  const [states, setStates] = useState<Record<string, State | null>>({});
  const [edit, setEdit] = useState<RegistryClub | null>(null);
  const [name, setName] = useState(''), [city, setCity] = useState(''), [address, setAddress] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void loadClubStates(clubs, openDb, openState).then(next => { if (alive) setStates(next); });
    return () => { alive = false; };
    // Table counts are read once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const open = (club: RegistryClub) => {
    if (club.dbName === openDb) { onNavigate('/settings/club'); return; }
    setEdit(club); setName(club.name); setCity(club.city); setAddress(club.address); setConfirmArchive(false); setError('');
  };
  const sub = (club: RegistryClub) => [club.city || null, states[club.id] ? plural(states[club.id]!.tables.length, 'table') : null].filter(Boolean).join(' · ');
  const save = async () => {
    if (!edit) return;
    setBusy(true); setError('');
    try {
      const next = editClub(ownerId, edit.id, { name, city, address });
      await renameClubDb(edit.dbName, { clubName: next.name, city: next.city, address: next.address });
      setEdit(null); onChanged(); onToast('Club saved');
    } catch (cause) { setError(messageOf(cause)); } finally { setBusy(false); }
  };
  const archive = (club: RegistryClub, archived: boolean) => {
    try {
      setArchived(ownerId, club.id, archived, { currentId: clubs.find(c => c.dbName === openDb)?.id ?? null, limit, now });
      setEdit(null); onChanged(); onToast(archived ? `${club.name} archived. Its records are kept.` : `${club.name} is back`);
    } catch (cause) { setError(messageOf(cause)); onToast(messageOf(cause)); }
  };
  const add = () => { if (shown.length >= limit) onToast(`Your plan allows ${plural(limit, 'club')}. Archive one to add another.`); else onNavigate('/settings/clubs/add'); };
  const row = (club: RegistryClub, dim = false) => <button key={club.id} className={'set-row' + (dim ? ' dim' : '')} onClick={() => dim ? archive(club, false) : open(club)}>
    <span className={'cs-ava' + (club.dbName === openDb ? ' cur' : '')} aria-hidden>{initialsOf(club.name)}</span>
    <span className="set-row-t"><span>{club.name}</span><small>{dim ? 'Archived · tap to bring back' : sub(club)}</small></span>
    {club.dbName === openDb && <span className="set-pill">Current</span>}{!dim && <Chevron/>}
  </button>;
  return <div className="pg g16 has-fab" role="region" aria-label="My clubs">
    <TopBar title="My clubs" onBack={() => onNavigate('/settings')}/>
    <div className="set-list">{shown.map(c => row(c))}</div>
    {!!hidden.length && <><div className="set-h2">Archived</div><div className="set-list">{hidden.map(c => row(c, true))}</div></>}
    <div className="cs-note"><Icon size={20} color="#A0A0A0"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 8h2M14 8h2M8 12h2M14 12h2"/></Icon><span>Tap a club to edit its name and address. Archiving a club hides it but keeps all its records.</span></div>
    <button className="set-fab" onClick={add}><Icon color="#0A0A0A"><path d="M12 5v14M5 12h14"/></Icon>Add club</button>
    {edit && <Sheet label="Edit club" onClose={() => setEdit(null)}>
      <div className="cc-row mid"><h2>Edit club</h2><button className="cc-cancel" onClick={() => setEdit(null)}>Close</button></div>
      <Field label="Club name" value={name} onChange={setName} maxLength={80}/>
      <Field label="City" value={city} onChange={setCity} maxLength={60}/>
      <Field label="Address" value={address} onChange={setAddress} maxLength={160}/>
      {error && <p role="alert" className="cc-error">{error}</p>}
      <button className="cc-primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
      {confirmArchive
        ? <div className="bill-card pro-after"><div><Icon size={20} color="#F2A24E"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></Icon><span>This hides {edit.name}. Its tables, bills and history stay on this phone and come back if you restore it.</span></div>
          <button className="cc-outline pro-coral" onClick={() => archive(edit, true)}>Archive club</button></div>
        : <button className="cc-outline pro-coral" onClick={() => setConfirmArchive(true)}>Archive club</button>}
    </Sheet>}
  </div>;
}
