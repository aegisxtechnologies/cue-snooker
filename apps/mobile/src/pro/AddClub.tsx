import { useRef, useState } from 'react';
import { GAME_TYPES } from '../../../../src/lib/constants';
import type { ClubSnapshot } from '../club-repository';
import { Field, Icon, TopBar } from '../Settings';
import { setActiveClub } from '../pro-gate';
import { createClubDb } from './club-db';
import { addClub, cleanName, dbNameFor, visibleClubs, type RegistryClub } from './club-registry';
import { registerClub, usingFake, type ProAuth } from './pro-api';
import { messageOf, PasswordSheet } from './ProUi';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Adds another club: its own database, so nothing from the current club is shared. The owner can copy the
 * tables and rates of the club in use, or start empty. Bills and history are never copied.
 */
export default function AddClub({ account, clubs, openDb, openData, limit, now, onNavigate }: {
  account: { userId: string; email: string };
  clubs: RegistryClub[]; openDb: string; openData: ClubSnapshot; limit: number; now: number; onNavigate: (path: string) => void;
}) {
  const current = clubs.find(c => c.dbName === openDb);
  const canCopy = openData.tables.length > 0;
  const [name, setName] = useState(''), [city, setCity] = useState('');
  const [mode, setMode] = useState<'copy' | 'empty'>(canCopy ? 'copy' : 'empty');
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  // One id per visit: if a step fails and the owner taps again, the server sees the same club, not a second one.
  const clubId = useRef(crypto.randomUUID());
  const shown = visibleClubs(clubs);

  const create = async (auth: ProAuth) => {
    const club = { id: clubId.current, name: cleanName(name), city: city.trim().slice(0, 60), address: '' };
    // The server is the authority on the plan limit. Clubs already on this phone are registered first (harmless if repeated).
    for (const existing of shown) await registerClub(auth, { id: existing.id, name: existing.name, city: existing.city, address: existing.address });
    await registerClub(auth, club);
    await createClubDb(dbNameFor(club.id), {
      account: { userId: account.userId, email: account.email, clubName: club.name, city: club.city, address: '', signedInAt: new Date(now).toISOString() },
      copyFrom: mode === 'copy' ? openData : undefined,
    });
    const added = addClub(account.userId, club, limit, now);
    setActiveClub(account.userId, added.dbName);
    location.hash = '/tables';
    location.reload();
  };
  const begin = async () => {
    setError('');
    try { cleanName(name); } catch (cause) { setError(messageOf(cause)); return; }
    if (shown.length >= limit) { setError(`Your plan allows ${plural(limit, 'club')}. Archive one to add another.`); return; }
    if (!usingFake()) { setAsking(true); return; }
    setBusy(true);
    try { await create({ token: 'dev-fake', ownerId: account.userId }); } catch (cause) { setError(messageOf(cause)); setBusy(false); }
  };
  const option = (id: 'copy' | 'empty', title: string, sub: string, show = true) => show && <button key={id} role="radio" aria-checked={mode === id} className={'ad-opt' + (mode === id ? ' on' : '')} onClick={() => setMode(id)}>
    <span className="cc-radio">{mode === id && <span/>}</span><span className="ad-opt-t"><span>{title}</span><small>{sub}</small></span></button>;
  return <div className="pg g16 has-bar" role="region" aria-label="Add a club">
    <TopBar title="Add a club" onBack={() => onNavigate('/settings/clubs')}/>
    <Field label="Club name" value={name} onChange={setName} maxLength={80} placeholder="Break Point Club"/>
    <Field label="City" value={city} onChange={setCity} maxLength={60} placeholder="Lahore"/>
    <Field label="Currency" value="PKR (Rs)" readOnly/>
    <div className="ad-group" role="radiogroup" aria-label="Start with">
      <h2 className="set-h2">Start with</h2>
      {option('copy', `Copy tables and rates from ${current?.name ?? 'this club'}`, `${plural(openData.tables.length, 'table')} · ${plural(GAME_TYPES.length, 'game type')}`, canCopy)}
      {option('empty', 'Start empty', 'Add tables and rates yourself')}
    </div>
    <div className="cs-note"><Icon size={20} color="#A0A0A0"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 8h2M14 8h2M8 12h2M14 12h2"/></Icon><span>Bills and history are never copied. Each club keeps its own records.</span></div>
    <div className="set-savebar">
      {error && <p role="alert" className="cc-error">{error}</p>}
      <button className="cc-primary" disabled={busy} onClick={() => void begin()}>{busy ? 'Adding…' : 'Add club'}</button>
    </div>
    {asking && <PasswordSheet email={account.email} ownerId={account.userId} title="Confirm it’s you" body="Enter your password to add a club to your CueCloud Pro account." cta="Add club"
      onClose={() => setAsking(false)} onDone={create}/>}
  </div>;
}
