import { useEffect, useState, type FormEvent } from 'react';
import type { DurableClubRepository } from './durable-club';

type Member = Awaited<ReturnType<DurableClubRepository['listPinStaff']>>[number];

export default function StaffPinSignIn({ repository, onBack }: { repository: DurableClubRepository; onBack: () => void }) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [picked, setPicked] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Sign-in failed.'); }
    finally { setBusy(false); setPin(''); }
  };
  const load = () => void run(async () => {
    const list = await repository.listPinStaff();
    setMembers(list);
    setPicked(list.length === 1 ? list[0].id : '');
  });
  useEffect(load, [repository]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (picked && /^\d{4}$/.test(pin)) void run(() => repository.signInWithPin(picked, pin));
  };
  return <section className="staff-panel staff-signin" aria-label="Staff PIN sign-in">
    <h2>Staff sign-in</h2>
    {!members && <button className="staff-primary" disabled={busy} onClick={load}>{busy ? 'Loading…' : 'Load staff list'}</button>}
    {members?.length === 0 && <p>No staff PINs are set up for this club.</p>}
    {!!members?.length && <form className="staff-form" onSubmit={submit}>
      <label>Staff member<select value={picked} onChange={event => { setPicked(event.target.value); setPin(''); }}>
        <option value="">Choose your name</option>{members.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>
      <label>4-digit PIN<input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))}/></label>
      <button className="staff-primary" disabled={!picked || pin.length !== 4 || busy}>{busy ? 'Signing in…' : 'Start or resume shift'}</button>
    </form>}
    {error && <p role="alert" className="text-redDark">{error}</p>}
    <button className="link-button" disabled={busy} onClick={onBack}>Use a password or sign in as owner</button>
  </section>;
}
