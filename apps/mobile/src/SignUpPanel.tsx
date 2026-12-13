import { useState, type FormEvent } from 'react';
import { MIN_PASSWORD, cleanCode, resendSignUpCode, signUpClub, signUpConfigured, validateSignUp, verifySignUpCode, type AccountProfile, type ClubSignUp } from './club-signup';

const empty: ClubSignUp = { clubName: '', city: '', fullName: '', phone: '', email: '', password: '' };

export default function SignUpPanel({ onBack, onSignedIn, backLabel = 'Sign in' }: { onBack: () => void; onSignedIn?: (profile: AccountProfile) => Promise<void> | void; backLabel?: string }) {
  const [form, setForm] = useState<ClubSignUp>(empty);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const set = (key: keyof ClubSignUp) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value }));

  if (!signUpConfigured()) return <section className="staff-panel staff-signin signup-panel" aria-label="Create club account">
    <h2>Create a club account</h2>
    <p>Sign-up isn’t set up in this build. Register your club on the CueCloud website, then pair this device.</p>
    <button type="button" onClick={onBack}>Back to sign-in</button>
  </section>;

  if (confirmed) return <section className="staff-panel staff-signin signup-panel" aria-label="Account confirmed">
    <div className="signup-done" aria-hidden>✓</div>
    <h2>Account confirmed</h2>
    <p><strong>{form.clubName.trim()}</strong> is registered to <strong>{sentTo}</strong>.</p>
    <p>Sign in with this email and your password to open your club on this device.</p>
    <button type="button" className="staff-primary" onClick={onBack}>Sign in now</button>
  </section>;

  if (sentTo) {
    const verify = async (event: FormEvent) => {
      event.preventDefault();
      setError(''); setNotice(''); setBusy(true);
      try {
        const profile = await verifySignUpCode(sentTo, code);
        if (onSignedIn) await onSignedIn({ ...profile, clubName: profile.clubName || form.clubName.trim(), city: profile.city || form.city.trim() });
        else setConfirmed(true);
      }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'Couldn’t confirm. Try again.'); }
      finally { setBusy(false); }
    };
    const resend = async () => {
      setError(''); setNotice(''); setBusy(true);
      try { await resendSignUpCode(sentTo); setCode(''); setNotice('A new code is on its way.'); }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'Couldn’t send a new code.'); }
      finally { setBusy(false); }
    };
    return <section className="staff-panel staff-signin signup-panel" aria-label="Enter confirmation code">
      <h2>Enter your code</h2>
      <p>We sent a code to <strong>{sentTo}</strong>. Enter it to confirm <strong>{form.clubName.trim()}</strong>. Check spam if it isn’t in your inbox.</p>
      <form className="staff-form" onSubmit={verify} noValidate>
        <label>Confirmation code<input className="otp-input" aria-label="Confirmation code" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" value={code} onChange={e => setCode(cleanCode(e.target.value))} autoFocus/></label>
        {error && <p role="alert" className="text-redDark">{error}</p>}
        {notice && <p role="status" className="signup-notice">{notice}</p>}
        <button className="staff-primary" disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Confirm account'}</button>
      </form>
      <p className="signup-switch">No code? <button type="button" className="link-button" disabled={busy} onClick={() => void resend()}>Send a new one</button></p>
      <p className="signup-switch"><button type="button" className="link-button" disabled={busy} onClick={() => { setSentTo(''); setCode(''); setError(''); setNotice(''); }}>Use a different email</button></p>
    </section>;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const invalid = validateSignUp(form) ?? (confirm !== form.password ? 'Passwords don’t match.' : null);
    if (invalid) { setError(invalid); return; }
    setBusy(true);
    try {
      const result = await signUpClub(form);
      if (result.status === 'already_registered') { setError('This email already has a CueCloud account. Sign in on the website, or use a different email.'); return; }
      setSentTo(result.email);
      setForm(f => ({ ...f, password: '' }));
      setConfirm('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign-up failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return <section className="staff-panel staff-signin signup-panel" aria-label="Create club account">
    <h2>Create a club account</h2>
    <p>For club owners. You’ll get an email to confirm, then you can add tables and staff.</p>
    <form className="staff-form" onSubmit={submit} noValidate>
      <label>Club name<input aria-label="Club name" autoComplete="organization" value={form.clubName} onChange={set('clubName')} required minLength={2} maxLength={80}/></label>
      <label>City<input aria-label="City" autoComplete="address-level2" value={form.city} onChange={set('city')} maxLength={60}/></label>
      <label>Your name<input aria-label="Your name" autoComplete="name" value={form.fullName} onChange={set('fullName')} required minLength={2} maxLength={80}/></label>
      <label>Phone<input aria-label="Phone" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} maxLength={20}/></label>
      <label>Email<input aria-label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={form.email} onChange={set('email')} required maxLength={254}/></label>
      <label>Password<input aria-label="Password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} required minLength={MIN_PASSWORD} maxLength={72}/><span>At least {MIN_PASSWORD} characters.</span></label>
      <label>Confirm password<input aria-label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} required maxLength={72}/></label>
      {error && <p role="alert" className="text-redDark">{error}</p>}
      <button className="staff-primary" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
    </form>
    <p className="signup-switch">Already have an account? <button type="button" className="link-button" onClick={onBack}>{backLabel}</button></p>
  </section>;
}
