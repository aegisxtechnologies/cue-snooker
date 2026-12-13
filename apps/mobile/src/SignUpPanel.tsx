import { useState, type FormEvent } from 'react';
import { MIN_PASSWORD, signUpClub, signUpConfigured, validateSignUp, type ClubSignUp } from './club-signup';

const empty: ClubSignUp = { clubName: '', city: '', fullName: '', phone: '', email: '', password: '' };

export default function SignUpPanel({ onBack }: { onBack: () => void }) {
  const [form, setForm] = useState<ClubSignUp>(empty);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const set = (key: keyof ClubSignUp) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value }));

  if (!signUpConfigured()) return <section className="staff-panel staff-signin signup-panel" aria-label="Create club account">
    <h2>Create a club account</h2>
    <p>Sign-up isn’t set up in this build. Register your club on the CueCloud website, then pair this device.</p>
    <button type="button" onClick={onBack}>Back to sign-in</button>
  </section>;

  if (sentTo) return <section className="staff-panel staff-signin signup-panel" aria-label="Check your inbox">
    <div className="signup-done" aria-hidden>✓</div>
    <h2>Check your inbox</h2>
    <p>We sent a confirmation link to <strong>{sentTo}</strong>. Open it to activate <strong>{form.clubName.trim()}</strong>.</p>
    <p>After confirming, sign in on the CueCloud website with this email to set up your tables. If nothing arrives in a few minutes, check spam.</p>
    <button type="button" className="staff-primary" onClick={onBack}>Back to sign-in</button>
  </section>;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const invalid = validateSignUp(form) ?? (confirm !== form.password ? 'Passwords don’t match.' : null);
    if (invalid) { setError(invalid); return; }
    setBusy(true);
    try {
      const result = await signUpClub(form);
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
    <p className="signup-switch">Already have staff access? <button type="button" className="link-button" onClick={onBack}>Sign in</button></p>
  </section>;
}
