import { useEffect, useState, type FormEvent } from 'react';
import { mayConfigureClub, mayManageStaff, mayViewReports, staffRoles, type StaffRole } from '../../../../src/core/staff-access';
import type { TeamMember } from '../../../../src/core/staff-shifts';
import type { DurableClubRepository } from '../durable-club';
import { Chevron, Field, TopBar } from '../Settings';
import { Sheet } from '../TableSheets';
import { initialsOf, messageOf } from './ProUi';

const ROOT = '/settings/pro/staff';
const roleName = (role: StaffRole) => role[0].toUpperCase() + role.slice(1);

export default function Team({ repository, clubName, area, onNavigate, onToast }: {
  repository: DurableClubRepository; clubName: string; area?: string;
  onNavigate: (path: string) => void; onToast: (message: string) => void;
}) {
  const [staff, setStaff] = useState<TeamMember[] | null>(null);
  const [clubs, setClubs] = useState<{ id: string; name: string }[]>([]);
  const [clubId, setClubId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const viewer = repository.status().currentStaff;
  const manager = viewer?.role === 'owner';
  const load = async () => {
    setBusy(true); setError('');
    try {
      const result = await repository.accountAction({ action: 'team-list' });
      setStaff(result.staff); setClubs(result.clubs); setClubId(result.clubId);
    }
    catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (manager && repository.status().paired) void load(); }, [repository, manager]);
  const member = staff?.find(row => row.id === area);
  const back = () => onNavigate(ROOT);

  if (area === 'roles') return <div className="pg g16 has-bar">
    <TopBar title="Roles" onBack={back}/>
    <div className="bill-card pro-role-card"><table className="pro-role-table">
      <colgroup><col className="pro-role-permission"/><col/><col/><col/></colgroup>
      <thead><tr><th scope="col">Permission</th>{staffRoles.map(role => <th key={role} scope="col">{roleName(role)}</th>)}</tr></thead>
      <tbody>{[
        ['Run tables and take payments', () => true],
        ['Refund, discount and correct bills', mayConfigureClub],
        ['See club reports', mayViewReports],
        ['Change tables and rates', mayConfigureClub],
        ['Manage staff, clubs and billing', mayManageStaff],
      ].map(([label, allowed]) => <tr key={label as string}><th scope="row">{label as string}</th>{staffRoles.map(role => <td key={role}>{(allowed as (role: StaffRole) => boolean)(role) ? 'Yes' : '—'}</td>)}</tr>)}</tbody>
    </table></div>
    <p className="pg-meta">Staff can use a PIN on a registered phone. Bills and cash movements record who made them.</p>
  </div>;

  if (!manager) return <div className="pg g16 has-bar"><TopBar title="Staff and roles" onBack={() => onNavigate('/settings')}/>
    <p className="pg-meta">{repository.status().paired ? 'Sign in as the owner to manage staff.' : 'Connect this club before adding staff.'}</p>
    {!repository.status().paired && <button className="cc-primary" onClick={() => onNavigate('/settings/pro/sync')}>Devices and sync</button>}
    <button className="cc-outline" onClick={() => onNavigate(ROOT + '/roles')}>What can each role do?</button>
  </div>;

  if (area === 'new' || member) {
    const save = async (fields: Record<string, unknown>) => {
      const result = await repository.accountAction({ ...fields, action: member ? 'team-update' : 'team-create', staffId: member?.id });
      const saved = result.staff as TeamMember;
      setStaff(rows => [...(rows ?? []).filter(row => row.id !== saved.id), { ...saved, clubs: saved.clubs ?? member?.clubs }]);
      onToast(member ? 'Staff details saved' : 'Staff member added');
      back();
    };
    const remove = async () => {
      if (!member) return;
      setBusy(true); setError('');
      try {
        await repository.accountAction({ action: 'team-remove', staffId: member.id });
        setStaff(rows => rows?.map(row => row.id === member.id ? { ...row, disabled: true } : row) ?? null);
        setConfirm(false);
        onToast('Staff member removed');
        back();
      } catch (cause) { setError(messageOf(cause)); }
      finally { setBusy(false); }
    };
    return <div className="pg g16 has-bar">
      <TopBar title={member?.name ?? 'Add staff'} onBack={back}/>
      {member && <div className="bill-card set-who">
        <span className="set-avatar" aria-hidden>{initialsOf(member.name)}</span>
        <span className="set-who-t"><span className="set-name">{member.name}</span><span className="pg-meta">{member.phone || member.username} · {clubName}</span></span>
        <span className="set-pill">{member.disabled ? 'Removed' : roleName(member.role)}</span>
      </div>}
      {member?.role === 'owner' || member?.disabled
        ? <p className="pg-meta">{member.disabled ? 'Bills and payments stay under this staff member’s name.' : 'The owner signs in with the club account.'}</p>
        : <TeamForm key={member?.id ?? 'new'} member={member} clubName={clubName} otherClubs={clubs.filter(row => row.id !== clubId)} onSave={save} onRemove={member ? () => { setError(''); setConfirm(true); } : undefined}/>}
      {member && member.role !== 'owner' && !member.disabled && <SignedInPhones repository={repository} staffId={member.id} onToast={onToast}/>}
      {confirm && member && <Sheet label="Remove staff" onClose={() => { if (!busy) setConfirm(false); }}>
        <h2>Remove {member.name} from {clubName}?</h2>
        <p className="cc-help">Their access ends. Bills and payments stay under their name.</p>
        {error && <p role="alert" className="cc-error">{error}</p>}
        <button className="cc-danger" disabled={busy} onClick={() => void remove()}>Remove staff member</button>
        <button className="cc-outline" disabled={busy} onClick={() => setConfirm(false)}>Keep staff member</button>
      </Sheet>}
    </div>;
  }

  return <div className="pg g16 has-bar">
    <TopBar title="Staff and roles" onBack={() => onNavigate('/settings')}/>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <div className="set-list">
      {(staff ?? []).map(row => <button key={row.id} className="set-row" onClick={() => onNavigate(ROOT + '/' + row.id)}>
        <span className="cs-ava" aria-hidden>{initialsOf(row.name)}</span>
        <span className="set-row-t"><span>{row.id === viewer?.id ? 'You' : row.name}</span><small>{row.disabled ? 'Removed' : row.hasPin ? 'PIN sign-in' : 'Account sign-in'}</small></span>
        <span className="set-pill">{roleName(row.role)}</span><Chevron/>
      </button>)}
      <button className="set-row" onClick={() => onNavigate(ROOT + '/roles')}><span className="set-row-t">What can each role do?</span><Chevron/></button>
      <button className="set-row" onClick={() => onNavigate('/shift')}><span className="set-row-t"><span>Shift report</span><small>Cash and sales by person</small></span><Chevron/></button>
    </div>
    <button className="cc-primary" disabled={busy || !staff} onClick={() => onNavigate(ROOT + '/new')}>Add staff</button>
    <button className="cc-outline" disabled={busy} onClick={() => void load()}>{busy ? 'Loading…' : 'Refresh staff'}</button>
    <button className="cc-outline" disabled={busy} onClick={async () => {
      try { await repository.signOut(); onNavigate('/tables'); }
      catch (cause) { setError(messageOf(cause)); }
    }}>Switch to staff sign-in</button>
  </div>;
}

type PhoneSession = { id: string; deviceId: string; deviceName?: string; createdAt: string };

/** The phones a staff member is signed in on, each with a way to sign them out of just that phone (as on the website). */
function SignedInPhones({ repository, staffId, onToast }: { repository: DurableClubRepository; staffId: string; onToast: (message: string) => void }) {
  const [rows, setRows] = useState<PhoneSession[] | null>(null);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const load = async () => {
    setError('');
    try { setRows((await repository.accountAction({ action: 'sessions', staffId })).sessions as PhoneSession[]); }
    catch (cause) { setError(messageOf(cause)); setRows([]); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [staffId]);
  const name = (row: PhoneSession) => row.deviceName || 'Phone …' + row.deviceId.slice(-4);
  const signOut = async (row: PhoneSession) => {
    setBusyId(row.id); setError('');
    try { await repository.accountAction({ action: 'revoke-session', sessionId: row.id }); onToast('Signed out of ' + name(row)); await load(); }
    catch (cause) { setError(messageOf(cause)); }
    setBusyId('');
  };
  return <section aria-label="Signed in on">
    <h2 className="set-h2">Signed in on</h2>
    {!rows && <p className="pg-meta">Checking phones…</p>}
    {rows && rows.length === 0 && !error && <p className="pg-meta">Not signed in on any phone right now.</p>}
    {!!rows?.length && <div className="set-list">{rows.map(row => <div className="set-row static" key={row.id}>
      <span className="set-row-t"><span>{name(row)}</span><small>Since {new Date(row.createdAt).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small></span>
      <button className="set-link danger" disabled={busyId === row.id} onClick={() => void signOut(row)}>{busyId === row.id ? 'Signing out…' : 'Sign out'}</button>
    </div>)}</div>}
    {error && <p role="alert" className="cc-error">{error}</p>}
  </section>;
}

function TeamForm({ member, clubName, otherClubs, onSave, onRemove }: {
  member?: TeamMember; clubName: string; otherClubs: { id: string; name: string }[]; onSave: (fields: Record<string, unknown>) => Promise<void>; onRemove?: () => void;
}) {
  const [name, setName] = useState(member?.name ?? '');
  const [username, setUsername] = useState(member?.username ?? '');
  const [phone, setPhone] = useState(member?.phone ?? '');
  const [role, setRole] = useState<'manager' | 'staff'>(member?.role === 'manager' ? 'manager' : 'staff');
  const [passwordOnly, setPasswordOnly] = useState(member?.role === 'manager' && !member.hasPin);
  const [pin, setPin] = useState('');
  const [clubIds, setClubIds] = useState<string[]>([]);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const usesPassword = role === 'manager' && passwordOnly;
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    if (name.trim().length < 2) { setError('Enter the staff member’s name.'); return; }
    if (!usesPassword && (!member?.hasPin || pin) && !/^\d{4}$/.test(pin)) { setError('Enter exactly four PIN digits.'); return; }
    if (usesPassword && (password || !member || member.hasPin) && password.length < 12) { setError('Use a password of at least 12 characters.'); return; }
    setBusy(true);
    try {
      await onSave({
        name, username, phone, role,
        ...(!member ? { clubIds } : {}),
        ...(usesPassword && password ? { password, passwordOnly: true } : {}),
        ...(!usesPassword && pin ? { pin } : {}),
      });
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); setPin(''); setPassword(''); }
  };
  return <form className="pg g16" onSubmit={event => void submit(event)}>
    <Field label="Name" value={name} onChange={setName} maxLength={80}/>
    <Field label="Username" value={username} onChange={setUsername} readOnly={!!member} maxLength={40} autoComplete="off"/>
    <Field label="Phone number" value={phone} onChange={setPhone} maxLength={20} inputMode="tel"/>
    <fieldset className="set-list pro-sync-card">
      <legend>Role</legend>
      {(['manager', 'staff'] as const).map(option => <label key={option}><input type="radio" name="staff-role" checked={role === option} onChange={() => setRole(option)}/> {roleName(option)}</label>)}
    </fieldset>
    {role === 'manager' && <label><input type="checkbox" checked={passwordOnly} onChange={event => setPasswordOnly(event.target.checked)}/> Require password at sign-in</label>}
    {usesPassword
      ? <Field label="Password" type="password" value={password} onChange={setPassword} maxLength={128} autoComplete="new-password"/>
      : <Field label={member?.hasPin ? 'Reset PIN' : '4-digit PIN'} type="password" value={pin} onChange={value => setPin(value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" maxLength={4} autoComplete="off" hint={member?.hasPin ? 'Leave blank to keep the current PIN.' : 'Staff use this PIN on a registered phone.'}/>}
    {member || !otherClubs.length ? <Field label="Works at" value={member?.clubs?.join(', ') || clubName} readOnly/>
      : <fieldset className="set-list pro-sync-card">
        <legend>Works at</legend><label><input type="checkbox" checked disabled/> {clubName}</label>
        {otherClubs.map(club => <label key={club.id}><input type="checkbox" checked={clubIds.includes(club.id)} onChange={event => setClubIds(ids => event.target.checked ? [...ids, club.id] : ids.filter(id => id !== club.id))}/> {club.name}</label>)}
      </fieldset>}
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy}>{busy ? 'Saving…' : member ? 'Save staff details' : 'Add staff'}</button>
    {onRemove && <button className="cc-danger" type="button" disabled={busy} onClick={onRemove}>Remove from club</button>}
  </form>;
}
