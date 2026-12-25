'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Sheet from '@/components/books/Sheet';
import PasswordInput from '@/components/PasswordInput';
import { mayConfigureClub, mayManageStaff, mayViewReports, staffRoles, type StaffRole } from '@/core/staff-access';
import type { TeamMember } from '@/core/staff-shifts';
import { proApi } from '@/lib/pro-client';
import type { StaffSessionRow } from '@/lib/staff-sessions';
import { CARD, clock, DANGER, ErrorText, FIELD, Field, initials, LoadError, Locked, lockedReason, longDate, messageOf, OUTLINE, PageHeader, PRIMARY, useToast } from './ProUi';

const roleName = (role: StaffRole) => role[0].toUpperCase() + role.slice(1);
type Club = { id: string; name: string };
type TeamList = { clubId: string; clubs: Club[]; staff: TeamMember[] };

const PERMISSIONS: [string, (role: StaffRole) => boolean][] = [
  ['Run tables and take payments', () => true],
  ['Refund, discount and correct bills', mayConfigureClub],
  ['See club reports', mayViewReports],
  ['Change tables and rates', mayConfigureClub],
  ['Manage staff, clubs and billing', mayManageStaff],
];

/** Staff and roles, as on the phone: who can sign in to the club on the phones, with a PIN or a password. */
export default function StaffScreen({ clubName }: { clubName: string }) {
  const [team, setTeam] = useState<TeamList | null>(null);
  const [loadError, setLoadError] = useState('');
  const [locked, setLocked] = useState<'pro' | 'connect' | null>(null);
  const [editing, setEditing] = useState<TeamMember | 'new' | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [roles, setRoles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { show, toast } = useToast();

  const load = useCallback(async () => {
    setLoadError('');
    try { setTeam(await proApi<TeamList>('/api/owner/team')); setLocked(null); }
    catch (cause) { const reason = lockedReason(cause); if (reason) setLocked(reason); else setLoadError(messageOf(cause)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (locked) return <div className="flex flex-col gap-3 max-w-[640px]"><PageHeader title="Staff and roles"/><Locked reason={locked} feature="Staff sign-in"/></div>;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()}/>;
  if (!team) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading your staff…</div>;

  const otherClubs = team.clubs.filter(club => club.id !== team.clubId);
  const remove = async (member: TeamMember) => {
    setBusy(true); setError('');
    try {
      await proApi('/api/owner/team', 'POST', { action: 'team-remove', staffId: member.id });
      setRemoving(null); setEditing(null); show(`${member.name} removed`); await load();
    } catch (cause) { setError(messageOf(cause)); }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      <PageHeader title="Staff and roles" note={`Who can sign in to ${clubName} on the phones`}>
        <button onClick={() => setEditing('new')} className="h-10 px-4 rounded-md bg-green text-onAccent text-[13px] font-semibold whitespace-nowrap cursor-pointer hover:opacity-90">Add staff</button>
      </PageHeader>

      <div className={`${CARD} p-0 overflow-hidden`}>
        {team.staff.length === 0 && <p className="p-4 text-[13px] text-textSecondary">No staff yet. Add someone to let them sign in on the club&apos;s phones.</p>}
        {team.staff.map((member, index) => (
          <button key={member.id} onClick={() => { setError(''); setEditing(member); }} className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-secondary cursor-pointer ${index ? 'border-t border-border' : ''} ${member.disabled ? 'opacity-60' : ''}`}>
            <span className="w-9 h-9 rounded-full bg-secondary border border-border grid place-items-center text-[12px] font-semibold shrink-0" aria-hidden>{initials(member.name)}</span>
            <span className="flex-1 min-w-0">
              <span className="block text-[14px] font-medium truncate">{member.name}</span>
              <span className="block text-[12px] text-textSecondary truncate">{member.disabled ? 'Removed' : member.role === 'owner' ? 'Club account sign-in' : member.hasPin ? 'PIN sign-in' : 'Password sign-in'}{member.clubs && member.clubs.length > 1 ? ` · ${member.clubs.join(', ')}` : ''}</span>
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full border border-border text-textSecondary">{member.disabled ? 'Removed' : roleName(member.role)}</span>
            <span className="text-textTertiary" aria-hidden>›</span>
          </button>
        ))}
      </div>

      <div className={`${CARD} p-0 overflow-hidden`}>
        <button onClick={() => setRoles(true)} className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-secondary cursor-pointer">
          <span className="text-[14px]">What can each role do?</span><span className="text-textTertiary" aria-hidden>›</span>
        </button>
        <Link href="/shifts" className="w-full flex items-center justify-between px-4 py-3 border-t border-border hover:bg-secondary">
          <span><span className="block text-[14px]">Shift report</span><span className="block text-[12px] text-textSecondary">Cash and sales by person</span></span><span className="text-textTertiary" aria-hidden>›</span>
        </Link>
      </div>
      <p className="text-[12px] text-textSecondary">Changing a role, PIN or password signs that person out of every phone. Bills and payments always stay under their name.</p>

      {editing && (
        <Sheet label={editing === 'new' ? 'Add staff' : editing.name} onClose={busy ? () => {} : () => setEditing(null)}>
          {editing !== 'new' && (editing.role === 'owner' || editing.disabled) ? <>
            <div className="text-[18px] font-bold mb-1">{editing.name}</div>
            <p className="text-[13px] text-textSecondary mb-4">{editing.disabled ? 'This person was removed. Bills and payments stay under their name.' : 'The owner signs in with the club account. Change your password from the sign-in page.'}</p>
            <button onClick={() => setEditing(null)} className={OUTLINE}>Close</button>
          </> : (
            <StaffForm
              key={editing === 'new' ? 'new' : editing.id}
              member={editing === 'new' ? undefined : editing}
              clubName={clubName}
              otherClubs={otherClubs}
              onSaved={async message => { setEditing(null); show(message); await load(); }}
              onRemove={editing === 'new' ? undefined : () => { setError(''); setRemoving(editing); }}
              onCancel={() => setEditing(null)}
            />
          )}
          {editing !== 'new' && editing.role !== 'owner' && !editing.disabled && <SignedInPhones staffId={editing.id} onToast={show} />}
        </Sheet>
      )}

      {removing && (
        <Sheet label="Remove staff" onClose={busy ? () => {} : () => setRemoving(null)}>
          <div className="text-[18px] font-bold mb-1">Remove {removing.name} from {clubName}?</div>
          <p className="text-[13px] text-textSecondary mb-4">They are signed out of every phone and can&apos;t sign in again. Bills and payments stay under their name.</p>
          {error && <ErrorText>{error}</ErrorText>}
          <button disabled={busy} onClick={() => void remove(removing)} className={`${DANGER} mb-2`}>{busy ? 'Removing…' : 'Remove staff member'}</button>
          <button disabled={busy} onClick={() => setRemoving(null)} className={OUTLINE}>Keep staff member</button>
        </Sheet>
      )}

      {roles && (
        <Sheet label="What each role can do" wide onClose={() => setRoles(false)}>
          <div className="text-[18px] font-bold mb-3">What each role can do</div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead><tr className="text-textSecondary"><th scope="col" className="text-left font-medium py-2 pr-2">Permission</th>{staffRoles.map(role => <th key={role} scope="col" className="font-medium py-2 px-2">{roleName(role)}</th>)}</tr></thead>
              <tbody>{PERMISSIONS.map(([label, allowed]) => (
                <tr key={label} className="border-t border-border"><th scope="row" className="text-left font-normal py-2 pr-2">{label}</th>
                  {staffRoles.map(role => <td key={role} className={`text-center py-2 px-2 ${allowed(role) ? 'text-green' : 'text-textTertiary'}`}>{allowed(role) ? 'Yes' : '—'}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
          <p className="text-[12px] text-textSecondary mt-3 mb-4">Staff use a four-digit PIN on a registered phone. Every bill and cash movement records who made it.</p>
          <button onClick={() => setRoles(false)} className={OUTLINE}>Close</button>
        </Sheet>
      )}
      {toast}
    </div>
  );
}

/** The phones this person is signed in on, each with a way to sign them out of just that phone. */
function SignedInPhones({ staffId, onToast }: { staffId: string; onToast: (message: string) => void }) {
  const [rows, setRows] = useState<StaffSessionRow[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { setRows((await proApi<{ sessions: StaffSessionRow[] }>('/api/owner/sessions?staffId=' + encodeURIComponent(staffId))).sessions); }
    catch (cause) { setError(messageOf(cause)); setRows([]); }
  }, [staffId]);
  useEffect(() => { void load(); }, [load]);
  const signOut = async (row: StaffSessionRow) => {
    setBusyId(row.id); setError('');
    try { await proApi('/api/owner/sessions', 'POST', { sessionId: row.id }); onToast('Signed out of ' + row.phone); await load(); }
    catch (cause) { setError(messageOf(cause)); }
    setBusyId('');
  };
  return (
    <section className="mt-4 pt-4 border-t border-border" aria-labelledby="signed-in-title">
      <h3 id="signed-in-title" className="text-[14px] font-semibold mb-1">Signed in on</h3>
      {!rows && <p className="text-[12px] text-textSecondary" role="status">Checking phones…</p>}
      {rows && rows.length === 0 && !error && <p className="text-[12px] text-textSecondary">Not signed in on any phone right now.</p>}
      {rows?.map(row => (
        <div key={row.id} className="flex items-center justify-between gap-3 py-2">
          <span className="min-w-0"><span className="block text-[13px] truncate">{row.phone}</span><span className="block text-[11px] text-textSecondary">Since {longDate(row.since)}, {clock(row.since)}</span></span>
          <button disabled={busyId === row.id} onClick={() => void signOut(row)} className="h-8 px-3 shrink-0 rounded-md border border-border text-[12px] text-red hover:bg-secondary disabled:opacity-50 cursor-pointer">{busyId === row.id ? 'Signing out…' : 'Sign out'}</button>
        </div>
      ))}
      {error && <ErrorText>{error}</ErrorText>}
    </section>
  );
}

function StaffForm({ member, clubName, otherClubs, onSaved, onRemove, onCancel }: {
  member?: TeamMember; clubName: string; otherClubs: Club[];
  onSaved: (message: string) => Promise<void>; onRemove?: () => void; onCancel: () => void;
}) {
  const [name, setName] = useState(member?.name ?? '');
  const [username, setUsername] = useState(member?.username ?? '');
  const [phone, setPhone] = useState(member?.phone ?? '');
  const [role, setRole] = useState<'manager' | 'staff'>(member?.role === 'manager' ? 'manager' : 'staff');
  const [passwordOnly, setPasswordOnly] = useState(member?.role === 'manager' && !member.hasPin);
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [clubIds, setClubIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const usesPassword = role === 'manager' && passwordOnly;

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    if (name.trim().length < 2) { setError('Enter the staff member’s name.'); return; }
    if (!member && !/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username.trim().toLowerCase())) { setError('Use a username of 3–40 letters, digits, dots, dashes or underscores.'); return; }
    if (!usesPassword && (!member?.hasPin || pin) && !/^\d{4}$/.test(pin)) { setError('Enter exactly four PIN digits.'); return; }
    if (usesPassword && (password || !member || member.hasPin) && password.length < 12) { setError('Use a password of at least 12 characters.'); return; }
    setBusy(true);
    try {
      await proApi('/api/owner/team', 'POST', {
        action: member ? 'team-update' : 'team-create', staffId: member?.id,
        name, username, phone, role,
        ...(!member ? { clubIds } : {}),
        ...(usesPassword && password ? { password, passwordOnly: true } : {}),
        ...(!usesPassword && pin ? { pin } : {}),
      });
      await onSaved(member ? 'Staff details saved' : `${name.trim()} added`);
    } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); setPin(''); setPassword(''); }
  };

  return (
    <form onSubmit={event => void submit(event)}>
      <div className="text-[18px] font-bold mb-3">{member ? member.name : 'Add staff'}</div>
      <Field id="staff-name" label="Name"><input id="staff-name" value={name} maxLength={80} onChange={event => setName(event.target.value)} className={FIELD} autoComplete="off"/></Field>
      <Field id="staff-username" label="Username" hint={member ? 'A username can’t be changed.' : 'They type this to sign in with a password.'}>
        <input id="staff-username" value={username} maxLength={40} readOnly={!!member} onChange={event => setUsername(event.target.value)} className={`${FIELD} ${member ? 'opacity-60' : ''}`} autoComplete="off" autoCapitalize="none"/>
      </Field>
      <Field id="staff-phone" label="Phone number"><input id="staff-phone" value={phone} maxLength={20} inputMode="tel" onChange={event => setPhone(event.target.value)} className={FIELD}/></Field>
      <fieldset className="mb-3">
        <legend className="block text-[12px] text-textSecondary mb-1.5">Role</legend>
        <div className="flex gap-2">
          {(['manager', 'staff'] as const).map(option => (
            <label key={option} className={`flex-1 h-11 flex items-center justify-center gap-2 rounded-md border text-[14px] cursor-pointer ${role === option ? 'border-green text-textPrimary' : 'border-border text-textSecondary'}`}>
              <input type="radio" name="staff-role" className="sr-only" checked={role === option} onChange={() => setRole(option)}/>{roleName(option)}
            </label>
          ))}
        </div>
      </fieldset>
      {role === 'manager' && <label className="flex items-center gap-2 text-[13px] mb-3 cursor-pointer"><input type="checkbox" checked={passwordOnly} onChange={event => setPasswordOnly(event.target.checked)}/> Require a password at sign-in instead of a PIN</label>}
      {usesPassword
        ? <Field id="staff-password" label={member && !member.hasPin ? 'New password' : 'Password'} hint={member && !member.hasPin ? 'Leave blank to keep the current password. At least 12 characters.' : 'At least 12 characters.'}>
            <PasswordInput id="staff-password" value={password} maxLength={128} onChange={event => setPassword(event.target.value)} className={FIELD} autoComplete="new-password"/>
          </Field>
        : <Field id="staff-pin" label={member?.hasPin ? 'Reset PIN' : '4-digit PIN'} hint={member?.hasPin ? 'Leave blank to keep the current PIN.' : 'They use this PIN on a registered phone.'}>
            <PasswordInput id="staff-pin" value={pin} inputMode="numeric" maxLength={4} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} className={FIELD} autoComplete="off"/>
          </Field>}
      {member || !otherClubs.length
        ? <p className="text-[12px] text-textSecondary mb-3">Works at {member?.clubs?.join(', ') || clubName}</p>
        : <fieldset className="mb-3">
            <legend className="block text-[12px] text-textSecondary mb-1.5">Works at</legend>
            <label className="flex items-center gap-2 text-[13px] mb-1"><input type="checkbox" checked disabled/> {clubName}</label>
            {otherClubs.map(club => <label key={club.id} className="flex items-center gap-2 text-[13px] mb-1 cursor-pointer"><input type="checkbox" checked={clubIds.includes(club.id)} onChange={event => setClubIds(ids => event.target.checked ? [...ids, club.id] : ids.filter(id => id !== club.id))}/> {club.name}</label>)}
          </fieldset>}
      {error && <ErrorText>{error}</ErrorText>}
      <button disabled={busy} className={`${PRIMARY} mb-2`}>{busy ? 'Saving…' : member ? 'Save staff details' : 'Add staff'}</button>
      {onRemove && <button type="button" disabled={busy} onClick={onRemove} className={`${OUTLINE} !text-red mb-2`}>Remove from club</button>}
      <button type="button" disabled={busy} onClick={onCancel} className={OUTLINE}>Cancel</button>
    </form>
  );
}
