'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MANUAL_METHODS, METHOD_LABEL, nextPeriodEnd, receivedAtFor, type ManualMethod } from '@/core/admin-revenue';

export interface PaymentChoice { ownerId: string; club: string; city: string; planKey: string; amountRs: number; currentPeriodEnd: string | null }
export interface PaymentPlan { key: string; name: string; period: 'month' | 'year'; priceRs: number }

const until = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric' });

/** Record a manual payment. Opens as a modal; closing it returns to `closeHref`. The server checks everything again. */
export default function RecordPaymentDialog({ choices, plans, today, ownerId, closeHref }: { choices: PaymentChoice[]; plans: PaymentPlan[]; today: string; ownerId: string | null; closeHref: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const first = choices.find(choice => choice.ownerId === ownerId) ?? choices[0];
  const [owner, setOwner] = useState(first?.ownerId ?? '');
  const choice = choices.find(c => c.ownerId === owner);
  const [planKey, setPlanKey] = useState(first?.planKey ?? plans[0]?.key ?? 'pro_monthly');
  const [method, setMethod] = useState<ManualMethod>('jazzcash');
  const [amount, setAmount] = useState(String(first?.amountRs ?? ''));
  const [day, setDay] = useState(today);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const plan = plans.find(p => p.key === planKey);

  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); }, []);
  const close = () => router.replace(closeHref);

  const pickOwner = (id: string) => {
    const next = choices.find(c => c.ownerId === id);
    setOwner(id);
    if (next) { setPlanKey(next.planKey); setAmount(String(next.amountRs)); }
  };
  const pickPlan = (key: string) => {
    setPlanKey(key);
    // Keep the price the club signed up at when the plan is unchanged, otherwise offer the plan's current price.
    setAmount(String(choice && choice.planKey === key ? choice.amountRs : plans.find(p => p.key === key)?.priceRs ?? ''));
  };
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today;
  const runsUntil = plan && valid ? until.format(new Date(nextPeriodEnd(choice?.currentPeriodEnd ?? null, plan.period, receivedAtFor(day, Date.now())))) : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/admin/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerId: owner, planKey, method, amountRs: Number(amount), receivedDay: day, reference: reference.trim() || undefined }) });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? 'The payment was not saved.');
      router.replace(closeHref);
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The payment was not saved.'); setBusy(false); }
  };

  return <dialog ref={dialog} className="admin-dialog" aria-labelledby="record-title" onCancel={event => { event.preventDefault(); close(); }}>
    <form onSubmit={submit}>
      <header><h2 id="record-title">Record a payment</h2><button type="button" className="owner-button" onClick={close}>Cancel</button></header>
      {!choices.length ? <p className="owner-empty">No club owners to record a payment for yet.</p> : <>
        <label>Club<select value={owner} onChange={event => pickOwner(event.target.value)} required>
          {choices.map(c => <option key={c.ownerId} value={c.ownerId}>{c.club}{c.city ? ' · ' + c.city : ''}</option>)}</select></label>
        <label>Plan<select value={planKey} onChange={event => pickPlan(event.target.value)} required>
          {plans.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
        <fieldset><legend>Method</legend><div className="admin-segments">{MANUAL_METHODS.map(m => <label key={m} className={m === method ? 'is-on' : undefined}>
          <input type="radio" name="method" value={m} checked={m === method} onChange={() => setMethod(m)}/>{METHOD_LABEL[m]}</label>)}</div></fieldset>
        <div className="admin-two">
          <label>Amount (Rs)<input type="number" inputMode="numeric" min={1} max={1000000} step={1} value={amount} onChange={event => setAmount(event.target.value)} required/></label>
          <label>Date received<input type="date" max={today} value={day} onChange={event => setDay(event.target.value)} required/></label>
        </div>
        <label>Reference number <span className="owner-muted">(optional)</span><input type="text" maxLength={60} value={reference} onChange={event => setReference(event.target.value)} autoComplete="off" placeholder="For example JC-48271936"/></label>
        {runsUntil && <p className="admin-preview">Pro will run until <strong>{runsUntil}</strong>. The club sees it the next time it opens Billing.</p>}
        {error && <p role="alert" className="admin-error">{error}</p>}
        <button type="submit" className="owner-button owner-primary admin-submit" disabled={busy || !valid || !Number(amount)}>{busy ? 'Saving…' : 'Record payment'}</button>
      </>}
    </form>
  </dialog>;
}
