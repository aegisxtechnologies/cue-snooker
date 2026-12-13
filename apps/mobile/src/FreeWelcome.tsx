import { useState, type FormEvent, type ReactNode } from 'react';
import type { DurableClubRepository } from './durable-club';
import SignUpPanel from './SignUpPanel';
import { signInAccount, signUpConfigured, type AccountProfile } from './club-signup';

/**
 * First screen on a Free phone: the owner signs in (or creates an account) once.
 * After that the club runs entirely on this device, with no server needed.
 */
export default function FreeWelcome({ repository }: { repository: DurableClubRepository }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsName, setNeedsName] = useState<AccountProfile | null>(null);
  const [clubName, setClubName] = useState('');
  const [city, setCity] = useState('');

  const finish = async (profile: AccountProfile) => {
    if (!profile.clubName) { setNeedsName(profile); setCity(profile.city); return; }
    await repository.setAccount({ ...profile, signedInAt: new Date().toISOString() });
  };

  if (needsName) return <WelcomeFrame>
    <section className="staff-panel staff-signin signup-panel" aria-label="Name your club">
      <h2>Name your club</h2>
      <p>This appears on your reports and shared messages.</p>
      <form className="staff-form" noValidate onSubmit={async (event: FormEvent) => {
        event.preventDefault();
        if (clubName.trim().length < 2) { setError('Enter your club name.'); return; }
        setBusy(true); setError('');
        try { await repository.setAccount({ ...needsName, clubName: clubName.trim(), city: city.trim(), signedInAt: new Date().toISOString() }); }
        catch { setError('Couldn’t save. Try again.'); setBusy(false); }
      }}>
        <label>Club name<input aria-label="Club name" autoComplete="organization" value={clubName} onChange={e => setClubName(e.target.value)} maxLength={80} autoFocus/></label>
        <label>City<input aria-label="City" autoComplete="address-level2" value={city} onChange={e => setCity(e.target.value)} maxLength={60}/></label>
        {error && <p role="alert" className="text-redDark">{error}</p>}
        <button className="staff-primary" disabled={busy}>{busy ? 'Saving…' : 'Continue'}</button>
      </form>
    </section>
  </WelcomeFrame>;

  if (mode === 'signup') return <WelcomeFrame><SignUpPanel onBack={() => setMode('signin')} onSignedIn={finish}/></WelcomeFrame>;

  return <WelcomeFrame>
    <section className="staff-panel staff-signin signup-panel" aria-label="Sign in">
      <h2>Sign in to CueCloud</h2>
      <p>Run your club’s tables, games and payments from this phone. Your data stays on the device and works offline.</p>
      {!signUpConfigured() ? <p role="alert" className="text-redDark">Sign-in isn’t set up in this build.</p> :
      <form className="staff-form" noValidate onSubmit={async (event: FormEvent) => {
        event.preventDefault();
        setBusy(true); setError('');
        try { await finish(await signInAccount(email, password)); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Sign-in failed. Try again.'); }
        finally { setBusy(false); setPassword(''); }
      }}>
        <label>Email<input aria-label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={e => setEmail(e.target.value)} maxLength={254}/></label>
        <label>Password<input aria-label="Password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} maxLength={72}/></label>
        {error && <p role="alert" className="text-redDark">{error}</p>}
        <button className="staff-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>}
      <p className="signup-switch">New to CueCloud? <button type="button" className="link-button" onClick={() => { setError(''); setMode('signup'); }}>Create an account</button></p>
    </section>
  </WelcomeFrame>;
}

/** Settings card on a Free phone: who is signed in, sign-out, and what Pro adds. */
export function FreeAccountCard({ repository }: { repository: DurableClubRepository }) {
  const account = repository.status().account;
  const [busy, setBusy] = useState(false);
  if (!account) return null;
  return <section className="staff-panel account-card" aria-label="Your account">
    <div className="staff-session">
      <div><strong>{account.clubName}</strong><span className="demo-tag">Free</span><p>{account.email}{account.city ? ' · ' + account.city : ''}</p></div>
      <button disabled={busy} onClick={async () => {
        if (!confirm('Sign out of this phone? Your club data stays saved here and comes back when you sign in again.')) return;
        setBusy(true); try { await repository.clearAccount(); } finally { setBusy(false); }
      }}>Sign out</button>
    </div>
    <p className="pro-note"><strong>CueCloud Pro</strong> (coming soon): manage several clubs, use more than one phone, and add staff accounts.</p>
  </section>;
}

function WelcomeFrame({ children }: { children: ReactNode }) {
  return <div className="club-app welcome-screen">
    <header className="club-header">
      <div className="brand"><span className="brand-mark" aria-hidden/><div className="brand-text"><strong>CueCloud</strong><p>Snooker club manager</p></div></div>
    </header>
    <main className="club-content">{children}</main>
  </div>;
}
