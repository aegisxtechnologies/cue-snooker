import { useState, type FormEvent, type ReactNode } from 'react';
import type { DurableClubRepository } from './durable-club';
import { DEFAULT_SERVER_URL, ownerAccessToken, signUpConfigured } from './club-signup';

export default function OwnerSignIn({ repository, footer }: { repository: DurableClubRepository; footer?: ReactNode }) {
  const status = repository.status();
  const [email, setEmail] = useState(status.account?.email ?? '');
  const [password, setPassword] = useState('');
  const [server, setServer] = useState(DEFAULT_SERVER_URL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!server.trim()) { setError('Enter the CueCloud server address.'); return; }
    if (status.paired && status.pending > 0 && !confirm('This device has changes waiting to upload. Signing in to a different club keeps them in the local archive. Continue?')) return;
    setBusy(true);
    try {
      const token = await ownerAccessToken(email, password, undefined, status.account?.userId);
      await repository.ownerSignIn(server.trim(), token, { deviceName: status.deviceName });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign-in failed. Try again.');
    } finally {
      setBusy(false);
      setPassword('');
    }
  };

  if (!signUpConfigured()) return <section className="staff-panel staff-signin" aria-label="Owner sign-in">
    <p>Owner sign-in isn’t set up in this build.</p>{footer}
  </section>;

  return <section className="staff-panel staff-signin signup-panel" aria-label="Owner sign-in">
    <h2>Sign in to your club</h2>
    <p>Use the email and password you registered with. This device joins your club automatically.</p>
    <form className="staff-form" onSubmit={submit} noValidate>
      <label>Email<input aria-label="Owner email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={e => setEmail(e.target.value)} required maxLength={254}/></label>
      <label>Password<input aria-label="Owner password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required maxLength={72}/></label>
      {DEFAULT_SERVER_URL
        ? <details className="owner-server"><summary>Server</summary><label>CueCloud server<input aria-label="CueCloud server" type="url" autoCapitalize="none" spellCheck={false} value={server} onChange={e => setServer(e.target.value)}/></label></details>
        : <label>CueCloud server<input aria-label="CueCloud server" type="url" inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://your-cuecloud-server" value={server} onChange={e => setServer(e.target.value)}/></label>}
      {error && <p role="alert" className="text-redDark">{error}</p>}
      <button className="staff-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    {footer}
  </section>;
}
