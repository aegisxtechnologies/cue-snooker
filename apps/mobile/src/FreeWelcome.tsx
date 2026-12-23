import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { DurableClubRepository } from './durable-club';
import {
  DEFAULT_SERVER_URL, MIN_PASSWORD, WRONG_CODE, WRONG_SIGN_IN, cleanCode, requestPasswordReset, resendSignUpCode, setRecoveredPassword, signInAccount,
  signUpClub, signUpConfigured, validateSignUp, verifyRecoveryCode, verifySignUp, type AccountProfile,
} from './club-signup';
import { shareAtSignUp } from './share-usage';
import { addStarterTables } from './starter-tables';

/** What the sign-in gate needs from the phone's club store. */
export type WelcomeRepository = Pick<DurableClubRepository, 'setAccount' | 'read' | 'saveSettings'>;

type View = 'signin' | 'register' | 'verify' | 'name' | 'forgot' | 'recover-code' | 'recover-new';
const RESEND_SECONDS = 60;
/** The share choice is only shown when this build has a CueCloud server to send it to. */
const SHARE_OFFERED = !!DEFAULT_SERVER_URL;

const Icon = ({ size = 20, color, children }: { size?: number; color?: string; children: ReactNode }) =>
  <svg style={{ flex: 'none' }} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const MailIcon = ({ size, color = '#A0A0A0' }: { size?: number; color?: string }) => <Icon size={size} color={color}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></Icon>;
const LockIcon = () => <Icon color="#A0A0A0"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></Icon>;
const ClubIcon = () => <Icon color="#A0A0A0"><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 8h2M14 8h2M8 12h2M14 12h2"/></Icon>;
const PersonIcon = () => <Icon color="#A0A0A0"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></Icon>;
const PinIcon = () => <Icon color="#A0A0A0"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></Icon>;
const WarnIcon = ({ size = 20 }: { size?: number }) => <Icon size={size} color="#F0846C"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></Icon>;
const CheckIcon = () => <Icon color="#2FCB5E"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/></Icon>;

/** The pool table from the sign-in mockups. The small one is used while an error banner takes the space. */
function PoolTable({ small }: { small?: boolean }) {
  return <div className="wl-table" aria-hidden>{small
    ? <svg width="150" height="88" viewBox="0 0 150 88"><rect width="150" height="88" rx="12.3" fill="#4A3320"/><rect x="8.8" y="8.8" width="132.4" height="70.4" rx="5.3" fill="#25A85C"/>
      {[[8.7, 8.7], [75, 5.5], [141.3, 8.7], [8.7, 79.3], [75, 82.5], [141.3, 79.3]].map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r="7.9" fill="#050805"/>)}
      {[[94.5, 29.6, '#F2C14E'], [89.5, 28.7, '#E8604C'], [51.6, 56.8, '#86B7F2'], [53, 45.2, '#FFFFFF'], [79.5, 27.9, '#6FD6A0'], [53.2, 36.7, '#B58AE8']].map(([x, y, c]) => <circle key={String(x)} cx={x} cy={y} r="4" fill={String(c)}/>)}</svg>
    : <svg width="210" height="123" viewBox="0 0 210 123"><rect width="210" height="123" rx="17.2" fill="#4A3320"/><rect x="12.3" y="12.3" width="185.4" height="98.4" rx="7.4" fill="#25A85C"/>
      {[[12.2, 12.2], [105, 7.7], [197.8, 12.2], [12.2, 110.8], [105, 115.3], [197.8, 110.8]].map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r="11.1" fill="#050805"/>)}
      {[[110.1, 54.3, '#F2C14E'], [149.6, 40.9, '#E8604C'], [108.5, 53.7, '#86B7F2'], [82.1, 84.1, '#FFFFFF'], [89.3, 76.1, '#6FD6A0'], [140.3, 41.5, '#B58AE8']].map(([x, y, c]) => <circle key={String(x)} cx={x} cy={y} r="5.5" fill={String(c)}/>)}</svg>}</div>;
}

function WField({ label, icon, value, onChange, type = 'text', placeholder, autoComplete, inputMode, maxLength, autoFocus }: {
  label: string; icon: ReactNode; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; autoComplete?: string;
  inputMode?: 'email' | 'text' | 'numeric'; maxLength?: number; autoFocus?: boolean;
}) {
  return <label className="wl-field">{label}
    <span className="wl-box">{icon}
      <input aria-label={label} type={type} value={value} placeholder={placeholder} autoComplete={autoComplete ?? 'off'} inputMode={inputMode} maxLength={maxLength} autoFocus={autoFocus}
        autoCapitalize={type === 'email' || type === 'password' ? 'none' : undefined} spellCheck={false} onChange={e => onChange(e.target.value)}/>
    </span>
  </label>;
}

function TopBar({ title, onBack }: { title: string; onBack: () => void }) {
  return <div className="bill-bar">
    <button className="bill-back" aria-label="Back" type="button" onClick={onBack}><Icon size={24} color="currentColor"><path d="M15 6l-6 6 6 6"/></Icon></button>
    <div className="bill-bar-title">{title}</div>
  </div>;
}

/** Six boxes over one real input, so paste, autofill and the number keypad all work. */
function CodeBoxes({ value, onChange, invalid }: { value: string; onChange: (v: string) => void; invalid?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  return <div className="wl-code" onClick={() => ref.current?.focus()}>
    <input ref={ref} className="wl-code-in" aria-label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={value}
      onChange={e => onChange(cleanCode(e.target.value).slice(0, 6))} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}/>
    {Array.from({ length: 6 }, (_, i) => <div key={i} aria-hidden className={'wl-cell' + (invalid ? ' bad' : focused && i === Math.min(value.length, 5) ? ' on' : '')}>{value[i] ?? ''}</div>)}
  </div>;
}

function useCountdown(seconds: number) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => { if (left <= 0) return; const id = window.setTimeout(() => setLeft(l => l - 1), 1000); return () => window.clearTimeout(id); }, [left]);
  return [left, () => setLeft(seconds)] as const;
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const Banner = ({ tone = 'bad', children }: { tone?: 'bad' | 'ok'; children: ReactNode }) =>
  <div className={'wl-banner ' + tone} role={tone === 'bad' ? 'alert' : 'status'}>{tone === 'bad' ? <WarnIcon/> : <CheckIcon/>}<span>{children}</span></div>;

/**
 * First screen on a Free phone: the owner signs in (or creates an account) once.
 * After that the club runs entirely on this device, with no server needed.
 */
export default function FreeWelcome({ repository }: { repository: WelcomeRepository }) {
  const [view, setView] = useState<View>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [clubName, setClubName] = useState('');
  const [city, setCity] = useState('');
  // Ticked to begin with; the line says what is shared and that Settings turns it off. Only offered when this build knows a server.
  const [share, setShare] = useState(true);
  const [area, setArea] = useState('');
  const [fullName, setFullName] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<AccountProfile | null>(null);
  const [recoveryToken, setRecoveryToken] = useState('');
  const [left, restart] = useCountdown(RESEND_SECONDS);

  const go = (next: View) => { setView(next); setError(''); setNotice(''); setCode(''); };
  const run = async (task: () => Promise<void>, fallback: string) => {
    setBusy(true); setError('');
    try { await task(); } catch (cause) { setError(cause instanceof Error ? cause.message : fallback); } finally { setBusy(false); }
  };

  // `token` is only passed straight after the email code of a new sign-up. It makes the one "share" request the owner left ticked, then is dropped.
  const finish = async (profile: AccountProfile, token?: string) => {
    if (!profile.clubName) { setPending(profile); setClubName(''); go('name'); return; }
    await repository.setAccount({ ...profile, signedInAt: new Date().toISOString() });
    await addStarterTables(repository, profile.userId);
    // In the background: it never throws, and a slow network must not keep the owner out of their club.
    if (token && share && SHARE_OFFERED) void shareAtSignUp(token, { clubName: profile.clubName, city: profile.city, data: repository.read() }, area);
  };

  const submitSignIn = (event: FormEvent) => { event.preventDefault(); void run(async () => { await finish(await signInAccount(email, password)); }, 'Sign-in failed. Try again.'); };

  if (!signUpConfigured() && view === 'signin') return <Screen><div className="wl-page"><h1>Sign in to CueCloud</h1><Banner>Sign-in isn’t set up in this build.</Banner></div></Screen>;

  if (view === 'signin') return <Screen main>
    <div className="wl-glow" aria-hidden/>
    <form className="wl-main" noValidate onSubmit={submitSignIn}>
      <div className="wl-brand"><span className="wl-logo"><i/></span><span>CueCloud</span></div>
      <PoolTable small={!!error}/>
      <h1>Run your club,<br/>not a paper register.</h1>
      {error ? <Banner>{error === WRONG_SIGN_IN ? <><b>Wrong email or password.</b> Check them and try again, or reset your password.</> : error}</Banner>
        : notice ? <Banner tone="ok">{notice}</Banner>
        : <p className="wl-lead">Track tables, timers, games and cash. Works fully offline.</p>}
      <div className="wl-fields">
        <WField label="Email" icon={<MailIcon/>} type="email" inputMode="email" autoComplete="email" placeholder="owner@yourclub.pk" value={email} onChange={setEmail} maxLength={254}/>
        <WField label="Password" icon={<LockIcon/>} type="password" autoComplete="current-password" placeholder="At least 8 characters" value={password} onChange={setPassword} maxLength={72}/>
      </div>
      <button type="button" className="wl-link first" onClick={() => go('forgot')}>Forgot password?</button>
      <button className="wl-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <div className="wl-switch">New club? <button type="button" className="wl-link" onClick={() => go('register')}>Create an account</button></div>
    </form>
  </Screen>;

  if (view === 'register') {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      const details = { clubName, city, fullName, phone: '', email, password };
      const invalid = validateSignUp(details, { cityRequired: true });
      if (invalid) { setError(invalid); return; }
      void run(async () => {
        const result = await signUpClub(details);
        if (result.status === 'already_registered') { setError('This email already has a CueCloud account. Sign in instead, or use a different email.'); return; }
        setEmail(result.email); setPassword(''); setCode(''); restart(); setView('verify');
      }, 'Sign-up failed. Try again.');
    };
    return <Screen><form className="wl-page" noValidate onSubmit={submit}>
      <TopBar title="Create account" onBack={() => go('signin')}/>
      <div><h1>Create your club account</h1><p className="wl-lead tight">We set up your club and two starter tables. You can change everything later.</p></div>
      <WField label="Club name" icon={<ClubIcon/>} autoComplete="organization" placeholder="Crystal Cue Club" value={clubName} onChange={setClubName} maxLength={80}/>
      <WField label="City" icon={<PinIcon/>} autoComplete="address-level2" placeholder="Rawalpindi" value={city} onChange={setCity} maxLength={60}/>
      <WField label="Your name" icon={<PersonIcon/>} autoComplete="name" placeholder="Ali Raza" value={fullName} onChange={setFullName} maxLength={80}/>
      <WField label="Email" icon={<MailIcon/>} type="email" inputMode="email" autoComplete="email" placeholder="owner@yourclub.pk" value={email} onChange={setEmail} maxLength={254}/>
      <WField label="Password" icon={<LockIcon/>} type="password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={setPassword} maxLength={72}/>
      {SHARE_OFFERED && <div className="wl-share">
        <label className="wl-check"><input type="checkbox" checked={share} onChange={e => setShare(e.target.checked)}/>
          <span><b>Share my area and basic usage with CueCloud</b>
            <small>We see your club name, city, area, how many tables you have and about how many bills you log a day. Never customer names or phone numbers. You can turn this off any time in Settings.</small></span></label>
        {share && <WField label="Area (optional)" icon={<PinIcon/>} autoComplete="off" placeholder="For example Saddar" value={area} onChange={setArea} maxLength={60}/>}
      </div>}
      <div className="wl-note">We email a 6-digit code to confirm your address.</div>
      <div className="wl-bar">{error && <p role="alert" className="wl-bar-error">{error}</p>}<button className="wl-primary" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button></div>
    </form></Screen>;
  }

  if (view === 'verify' || view === 'recover-code') {
    const recovering = view === 'recover-code';
    const wrong = error === WRONG_CODE;
    const submit = (event: FormEvent) => {
      event.preventDefault();
      void run(async () => {
        if (recovering) { setRecoveryToken(await verifyRecoveryCode(email, code)); go('recover-new'); return; }
        const { profile, token } = await verifySignUp(email, code);
        await finish({ ...profile, clubName: profile.clubName || clubName.trim(), city: profile.city || city.trim() }, token);
      }, 'Couldn’t confirm. Try again.');
    };
    const resend = () => void run(async () => {
      if (recovering) await requestPasswordReset(email); else await resendSignUpCode(email);
      setCode(''); restart();
    }, 'Couldn’t send a new code.');
    return <Screen><form className="wl-page wide" noValidate onSubmit={submit}>
      <TopBar title="Verify email" onBack={() => go(recovering ? 'forgot' : 'register')}/>
      <div className="wl-tile"><MailIcon size={28} color="#2FCB5E"/></div>
      <div><h1>Check your email</h1><p className="wl-lead tight">We sent a 6-digit code to <b>{email}</b>. Enter it to {recovering ? 'set a new password' : 'confirm your account'}.</p></div>
      <CodeBoxes value={code} onChange={v => { setCode(v); if (error) setError(''); }} invalid={wrong}/>
      {error && (wrong ? <div className="wl-inline-error" role="alert"><WarnIcon size={18}/>{error}</div> : <p role="alert" className="wl-bar-error flat">{error}</p>)}
      <button className="wl-primary" disabled={busy}>{busy ? 'Checking…' : 'Confirm and continue'}</button>
      <div className="wl-switch">Didn’t get it? {left > 0 && !wrong
        ? <span className="wl-wait">Resend code in {clock(left)}</span>
        : <button type="button" className="wl-link" disabled={busy} onClick={resend}>Send a new code</button>}</div>
    </form></Screen>;
  }

  if (view === 'name') return <Screen><form className="wl-page" noValidate onSubmit={event => {
    event.preventDefault();
    if (clubName.trim().length < 2) { setError('Enter your club name.'); return; }
    void run(() => finish({ ...pending!, clubName: clubName.trim() }), 'Couldn’t save. Try again.');
  }}>
    <TopBar title="Name your club" onBack={() => go('signin')}/>
    <div><h1>Name your club</h1><p className="wl-lead tight">This appears on your reports and shared messages.</p></div>
    <WField label="Club name" icon={<ClubIcon/>} autoComplete="organization" placeholder="Crystal Cue Club" value={clubName} onChange={setClubName} maxLength={80} autoFocus/>
    <div className="wl-bar">{error && <p role="alert" className="wl-bar-error">{error}</p>}<button className="wl-primary" disabled={busy}>{busy ? 'Saving…' : 'Continue'}</button></div>
  </form></Screen>;

  if (view === 'forgot') return <Screen><form className="wl-page" noValidate onSubmit={event => {
    event.preventDefault();
    void run(async () => { await requestPasswordReset(email); setCode(''); restart(); setView('recover-code'); }, 'Couldn’t send a code. Try again.');
  }}>
    <TopBar title="Forgot password" onBack={() => go('signin')}/>
    <div><h1>Reset your password</h1><p className="wl-lead tight">Enter the email you signed up with. We will send a 6-digit code to set a new password.</p></div>
    <WField label="Email" icon={<MailIcon/>} type="email" inputMode="email" autoComplete="email" placeholder="owner@yourclub.pk" value={email} onChange={setEmail} maxLength={254} autoFocus/>
    <div className="wl-bar">{error && <p role="alert" className="wl-bar-error">{error}</p>}<button className="wl-primary" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button></div>
  </form></Screen>;

  // recover-new: the code was accepted; pick the new password.
  return <Screen><form className="wl-page" noValidate onSubmit={event => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD) { setError(`New password must be at least ${MIN_PASSWORD} characters.`); return; }
    void run(async () => {
      await setRecoveredPassword(recoveryToken, password);
      setRecoveryToken(''); setPassword(''); setError('');
      setView('signin'); setNotice('Password updated. Sign in with your new password.');
    }, 'Couldn’t set the new password.');
  }}>
    <TopBar title="New password" onBack={() => go('signin')}/>
    <div><h1>Choose a new password</h1><p className="wl-lead tight">Use at least {MIN_PASSWORD} characters. You’ll sign in with it next.</p></div>
    <WField label="New password" icon={<LockIcon/>} type="password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={setPassword} maxLength={72} autoFocus/>
    <div className="wl-bar">{error && <p role="alert" className="wl-bar-error">{error}</p>}<button className="wl-primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button></div>
  </form></Screen>;
}

function Screen({ children, main }: { children: ReactNode; main?: boolean }) {
  return <div className={'club-app wl-root' + (main ? ' wl-home' : '')}>{children}</div>;
}
