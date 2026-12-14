import { useEffect, useRef, useState } from 'react';
import type { Entitlement } from '../../../../src/core/entitlements';
import { Field } from '../Settings';
import { Sheet } from '../TableSheets';
import { authorize, type ProAuth } from './pro-api';

export const rs = (amount: number) => 'Rs ' + amount.toLocaleString('en-US');
export const longDate = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const initialsOf = (name: string) => (name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || 'C').toUpperCase();
export const planLabel = (e: Entitlement) => `${e.period === 'year' ? 'Yearly' : e.period === 'month' ? 'Monthly' : e.planName} · ${rs(e.priceRs)}`;
export const messageOf = (cause: unknown, fallback = 'Something went wrong. Try again.') => cause instanceof Error && cause.message ? cause.message : fallback;

/**
 * Asks for the owner's password again. Pro actions (subscribe, cancel, restore) never reuse a stored
 * login: the password is traded for a short-lived token, used for one request and dropped.
 */
export function PasswordSheet({ email, ownerId, title, body, cta, danger, onClose, onDone }: {
  email: string; ownerId: string; title: string; body: string; cta: string; danger?: boolean;
  onClose: () => void; onDone: (auth: ProAuth) => Promise<void>;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const submit = async () => {
    if (!password) { setError('Enter your password.'); return; }
    setBusy(true); setError('');
    try { await onDone(await authorize(email, password, ownerId)); }
    catch (cause) { if (alive.current) { setError(messageOf(cause)); setBusy(false); } }
  };
  return <Sheet label={title} onClose={onClose}>
    <div className="cc-row"><div><h2>{title}</h2><div className="cc-sub">{body}</div></div><button className="cc-cancel" onClick={onClose}>Cancel</button></div>
    <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" maxLength={72} hint={`Signed in as ${email}`}/>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className={danger ? 'cc-danger' : 'cc-primary'} disabled={busy} onClick={() => void submit()}>{busy ? 'Please wait…' : cta}</button>
  </Sheet>;
}
