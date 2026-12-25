'use client';

import { useState } from 'react';
import Link from 'next/link';
import Sheet from '@/components/books/Sheet';
import PasswordInput from '@/components/PasswordInput';
import { paymentLateness, type Entitlement, type PaymentDto, type PlanConfig } from '@/core/entitlements';
import { fillTemplate, groupAccount, groupMobile, waDigits, wholeRupees } from '@/core/pro-payment-format';
import type { PaymentInfoDto, PaymentMethodDto } from '@/core/pro-payments';
import { proApi, ProClientError } from '@/lib/pro-client';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import { CARD, DANGER, ErrorText, FIELD, Field, longDate, messageOf, OUTLINE, PageHeader, PRIMARY, rs, useToast } from './ProUi';

const PLAY_SUBSCRIPTIONS = 'https://play.google.com/store/account/subscriptions';
const METHOD_NAMES: Record<string, string> = { easypaisa: 'Easypaisa', jazzcash: 'JazzCash', bank: 'Bank' };
const FALLBACK_TEMPLATE = 'Hi, I paid Rs {amount} for {club}. Code {code}.';
const planLabel = (e: Entitlement) => `${e.period === 'year' ? 'Yearly' : e.period === 'month' ? 'Monthly' : e.planName} · ${rs(e.priceRs)}`;
type Ask = 'cancel' | 'resume';
/** How Pro starts on this server: a free trial (development), a request to CueCloud (manual payment), or not yet. */
export type StartMode = 'trial' | 'request' | 'unavailable';
/** A club that can keep running after Pro ends. `id` null is the main club. */
export interface KeepChoice { id: string | null; name: string; city: string }

/** Plan and billing, as on the phone. Starting, cancelling and keeping Pro ask for the password again, as the phone does. */
export default function BillingScreen({ initial, email, clubName, plans, startMode, keepChoices }: {
  initial: Entitlement; email: string; clubName: string; plans: PlanConfig[]; startMode: StartMode; keepChoices: KeepChoice[];
}) {
  const [e, setE] = useState(initial);
  // With several clubs on the cloud, the owner picks the one that keeps running after Pro ends (the main club unless they choose).
  const [keep, setKeep] = useState<string | null>(() => keepChoices.some(club => club.id === initial.activeClubId) ? initial.activeClubId ?? null : null);
  const several = keepChoices.length > 1;
  const kept = keepChoices.find(club => club.id === (keepChoices.some(c => c.id === e.activeClubId) ? e.activeClubId ?? null : null)) ?? keepChoices[0];
  const [payments, setPayments] = useState<PaymentDto[]>(initial.history);
  const [info, setInfo] = useState<PaymentInfoDto | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { show, toast } = useToast();
  const now = Date.now();
  const manual = e.provider === 'manual';
  const play = e.provider === 'google_play';
  const late = paymentLateness(e, now);
  const paused = e.state === 'paused' || (!!late && now >= Date.parse(late.pausesAt));
  const badge = e.state === 'free' ? 'Free' : paused ? 'Paused' : late ? 'Past due' : e.cancelScheduled ? 'Ending' : e.trial ? 'Trial' : 'Active';
  const warn = paused || !!late || e.cancelScheduled;

  const refresh = async () => {
    setBusy(true); setError('');
    try {
      if (manual) setPayments((await proApi<{ payments: PaymentDto[] }>('/api/pro/payments')).payments);
      show('Payments updated');
    } catch (cause) { setError(messageOf(cause)); }
    setBusy(false);
  };
  const openHowToPay = async () => {
    setBusy(true); setError('');
    try {
      const result = (await proApi<{ info: PaymentInfoDto }>('/api/pro/payment-info')).info;
      if (!result.manualPayments || result.methods.length === 0) { setError('Payment details are not available right now. Message CueCloud from Help and support.'); }
      else { setInfo(result); setPayOpen(true); }
    } catch (cause) { setError(messageOf(cause)); }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      <PageHeader title="Plan and billing"/>
      {late && (
        <div role="alert" className="rounded-xl border border-amber/40 bg-amber/10 px-4 py-3 text-[13px]">
          <b>{paused ? 'Pro is paused.' : late.daysLate === 0 ? 'Your payment is due today.' : `Your payment is ${late.daysLate} ${late.daysLate === 1 ? 'day' : 'days'} late.`}</b>
          {paused ? ' We did not receive your payment. Your data stays safe.' : ` Pro pauses on ${longDate(late.pausesAt)} if we do not receive it. Your data stays safe.`}
        </div>
      )}
      <div className={CARD}>
        <div className="flex items-center justify-between gap-3 mb-3">
          <span className="text-[16px] font-bold">{e.state === 'free' ? 'CueCloud Free' : 'CueCloud Pro'}</span>
          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${warn ? 'border-amber/50 text-amber' : 'border-green/50 text-green'}`}>{badge}</span>
        </div>
        <dl className="divide-y divide-border text-[14px]">
          <div className="flex justify-between py-2"><dt className="text-textSecondary">Plan</dt><dd>{planLabel(e)}</dd></div>
          {late
            ? <><div className="flex justify-between py-2"><dt className="text-textSecondary">Payment was due</dt><dd className="text-amber">{longDate(e.periodEnd)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-textSecondary">Amount due</dt><dd>{rs(e.priceRs)}</dd></div></>
            : e.periodLabel && <div className="flex justify-between py-2"><dt className="text-textSecondary">{e.periodLabel}</dt><dd>{longDate(e.periodEnd)}</dd></div>}
          {e.billedBy && <div className="flex justify-between py-2"><dt className="text-textSecondary">Billed by</dt><dd>{e.billedBy}</dd></div>}
        </dl>
      </div>
      {e.cancelScheduled && <div role="note" className="rounded-xl border border-border bg-secondary px-4 py-3 text-[13px]">Pro ends on {longDate(e.periodEnd)}. Nothing is deleted when it does.{several && kept ? ` ${kept.name} keeps running after that.` : ''}</div>}
      {(e.state === 'free' || (e.state === 'paused' && !manual)) && <StartPro plans={plans} mode={startMode} paused={e.state === 'paused'} email={email} clubName={clubName}/>}
      {error && <ErrorText>{error}</ErrorText>}

      {manual && !e.cancelScheduled && <button disabled={busy} onClick={() => void openHowToPay()} className={late ? PRIMARY : OUTLINE}>{busy ? 'Loading…' : 'How to pay'}</button>}
      {e.cancelScheduled && <button disabled={busy} onClick={() => setAsk('resume')} className={PRIMARY}>Keep Pro</button>}
      {play && <a href={PLAY_SUBSCRIPTIONS} target="_blank" rel="noopener noreferrer" className={`${OUTLINE} inline-flex items-center justify-center`}>Manage in Google Play</a>}

      <div className="flex items-center justify-between mt-2">
        <span className="text-[13px] font-semibold">Payments</span>
        {manual && <button disabled={busy} onClick={() => void refresh()} className="text-[12px] text-textSecondary hover:text-textPrimary underline cursor-pointer">Refresh</button>}
      </div>
      <div className={`${CARD} p-0 overflow-hidden`}>
        {payments.length === 0 && <p className="p-4 text-[13px] text-textSecondary">{e.trial ? 'No payments yet. You are on a free trial.' : 'No payments recorded yet.'}</p>}
        {payments.map((payment, index) => (
          <div key={payment.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${index ? 'border-t border-border' : ''}`}>
            <span><span className="block text-[14px]">{longDate(payment.date)}</span><span className="block text-[12px] text-textSecondary">{payment.label}{manual ? ' · recorded by CueCloud' : ''}</span></span>
            <b className="text-[14px] tabular-nums">{rs(payment.amountRs)}</b>
          </div>
        ))}
      </div>
      {manual && !late && !e.cancelScheduled && <p className="text-[12px] text-textSecondary">CueCloud records each payment when it arrives. Questions about a payment? <Link href="/support" className="underline">Message support</Link>.</p>}

      {e.pro && !e.cancelScheduled && !late && <button disabled={busy} onClick={() => setCancelOpen(true)} className="mt-4 text-[13px] text-red hover:underline cursor-pointer self-center">Cancel Pro</button>}

      {cancelOpen && (
        <Sheet label="Cancel CueCloud Pro" onClose={() => setCancelOpen(false)}>
          <div className="text-[18px] font-bold mb-1">Cancel CueCloud Pro?</div>
          <p className="text-[13px] text-textSecondary mb-3">You keep Pro until {longDate(e.periodEnd)}. After that:</p>
          <ul className="text-[13px] flex flex-col gap-2 mb-4">
            <li>✓ Your club keeps running on one phone, offline.</li>
            <li>! Extra clubs, other phones, staff sign-ins, cloud backup and this website&apos;s Pro pages pause.</li>
            <li>✓ Nothing is deleted. You can export your data any time.</li>
          </ul>
          {several && (
            <fieldset className="mb-4">
              <legend className="text-[14px] font-semibold mb-2">Which club keeps running?</legend>
              <div className="flex flex-col gap-2">
                {keepChoices.map(club => (
                  <label key={club.id ?? 'main'} className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 cursor-pointer ${keep === club.id ? 'border-green bg-green/5' : 'border-border'}`}>
                    <input type="radio" name="keep-club" checked={keep === club.id} onChange={() => setKeep(club.id)} className="accent-green"/>
                    <span className="min-w-0"><span className="block text-[14px]">{club.name}</span><span className="block text-[12px] text-textSecondary">{club.id === null ? 'Main club' : 'Extra club'}{club.city ? ` · ${club.city}` : ''}</span></span>
                  </label>
                ))}
              </div>
              <p className="text-[12px] text-textSecondary mt-2">The other clubs pause until Pro is back. Nothing in them is deleted.</p>
            </fieldset>
          )}
          <button onClick={() => setCancelOpen(false)} className={`${PRIMARY} mb-2`}>Keep Pro</button>
          {play
            ? <a href={PLAY_SUBSCRIPTIONS} target="_blank" rel="noopener noreferrer" className={`${OUTLINE} inline-flex items-center justify-center !text-red`}>Cancel in Google Play</a>
            : <button onClick={() => { setCancelOpen(false); setAsk('cancel'); }} className={`${OUTLINE} !text-red`}>Cancel Pro</button>}
        </Sheet>
      )}
      {ask && <PasswordSheet email={email} danger={ask === 'cancel'}
        body={ask === 'cancel' ? 'Enter your password to cancel CueCloud Pro.' : 'Enter your password to keep CueCloud Pro.'}
        cta={ask === 'cancel' ? 'Cancel Pro' : 'Keep Pro'}
        onClose={() => setAsk(null)}
        onDone={async () => {
          const result = await proApi<{ entitlement: Entitlement }>(ask === 'cancel' ? '/api/pro/cancel' : '/api/pro/resume', 'POST', ask === 'cancel' && several ? { activeClubId: keep } : {});
          setE(result.entitlement); setPayments(result.entitlement.history); setAsk(null);
          show(ask === 'cancel' ? `Pro will end on ${longDate(result.entitlement.periodEnd)}` : 'Pro will keep running');
        }}/>}
      {payOpen && info && <HowToPay info={info} entitlement={e} clubName={clubName} email={email} onClose={() => setPayOpen(false)} onChanged={setInfo} onToast={show}/>}
      {toast}
    </div>
  );
}

const FEATURES: [string, string][] = [
  ['Several clubs', 'one account'],
  ['Sync', 'phones, tablets and this website'],
  ['Staff accounts', 'roles and PINs'],
  ['Cloud backup', 'and the shift report'],
  ['WhatsApp summary', 'today’s totals, ready to send'],
];

/**
 * Upgrade, as on the phone's Pro screen. Prices and trial length come from the plans set in the owner console. The server decides
 * how Pro starts: a free trial where that is switched on, otherwise a request to CueCloud, who activates Pro once you have paid.
 */
function StartPro({ plans, mode, paused, email, clubName }: { plans: PlanConfig[]; mode: StartMode; paused: boolean; email: string; clubName: string }) {
  const [picked, setPicked] = useState('pro_yearly');
  const [ask, setAsk] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const monthly = plans.find(p => p.key === 'pro_monthly'), yearly = plans.find(p => p.key === 'pro_yearly');
  const plan = plans.find(p => p.key === picked) ?? plans[0];
  const saved = monthly && yearly ? Math.floor(12 - yearly.priceRs / monthly.priceRs) : 0;
  const label = (p: PlanConfig) => p.key === 'pro_yearly' ? 'Yearly' : 'Monthly';
  const request = async () => {
    if (!plan) return;
    setBusy(true); setError('');
    try {
      await proApi('/api/owner/support', 'POST', {
        subject: paused ? 'Restart CueCloud Pro' : 'Start CueCloud Pro',
        body: `Please ${paused ? 'restart' : 'start'} CueCloud Pro for ${clubName} on the ${label(plan).toLowerCase()} plan (${rs(plan.priceRs)}). Sent from the website.`,
      });
      setSent(true);
    } catch (cause) { setError(messageOf(cause)); }
    setBusy(false);
  };
  const tile = (p: PlanConfig | undefined, per: string, extra: string) => p && (
    <label key={p.key} className={`flex-1 rounded-xl border p-3 cursor-pointer ${picked === p.key ? 'border-green bg-green/5' : 'border-border'}`}>
      <span className="flex items-center justify-between mb-1">
        <b className="text-[14px]">{label(p)}</b>
        <input type="radio" name="pro-plan" checked={picked === p.key} onChange={() => setPicked(p.key)} className="accent-green"/>
      </span>
      <span className="block text-[20px] font-bold">{rs(p.priceRs)}</span>
      <span className="block text-[12px] text-textSecondary">{per}</span>
      {extra && <span className="block text-[12px] text-green mt-1">{extra}</span>}
    </label>
  );
  const trialDays = plan?.trialDays ?? 0;
  return (
    <div className={CARD}>
      <div className="text-[16px] font-bold mb-1">{paused ? 'Pro is paused' : 'Run every club from one account'}</div>
      <p className="text-[13px] text-textSecondary mb-3">{paused ? 'Nothing was deleted. Start Pro again to bring everything back.' : 'Everything in Free stays. Pro adds the cloud, your team and more clubs.'}</p>
      {plans.length === 0
        ? <p className="text-[13px] text-textSecondary mb-3">Prices are not available right now.</p>
        : <fieldset className="mb-3"><legend className="sr-only">Plan</legend><div className="flex gap-2">
            {tile(monthly, 'per month', '')}
            {tile(yearly, 'per year', saved > 0 ? `Save ${saved} months` : '')}
          </div></fieldset>}
      <ul className="text-[13px] flex flex-col gap-1.5 mb-3">
        {FEATURES.map(([title, sub]) => <li key={title}>✓ <b>{title}</b> <span className="text-textSecondary">· {sub}</span></li>)}
      </ul>
      <p className="text-[12px] text-textSecondary mb-3">Your tables, rates and history move up with you. Nothing is lost.</p>
      {error && <ErrorText>{error}</ErrorText>}
      {mode === 'trial' && <button disabled={!plan || busy} onClick={() => setAsk(true)} className={PRIMARY}>{trialDays ? `Start ${trialDays}-day free trial` : 'Start Pro'}</button>}
      {mode === 'request' && (sent
        ? <p role="status" className="rounded-md bg-green/10 text-[13px] px-3 py-2">Request sent. CueCloud replies in <Link href="/support" className="underline">Help and support</Link> with how to pay, and turns Pro on once the payment arrives.</p>
        : <>
          <button disabled={!plan || busy} onClick={() => void request()} className={PRIMARY}>{busy ? 'Sending…' : paused ? 'Ask CueCloud to restart Pro' : 'Ask CueCloud to start Pro'}</button>
          <p className="text-[12px] text-textSecondary mt-2">Pro is paid to CueCloud directly. They send you the payment details and turn Pro on when your payment arrives.</p>
        </>)}
      {mode === 'unavailable' && <>
        <button disabled className={PRIMARY}>Coming soon</button>
        <p className="text-[12px] text-textSecondary mt-2">Buying Pro is not open yet. <Link href="/support" className="underline">Message CueCloud</Link> if you would like it now.</p>
      </>}
      {ask && plan && <PasswordSheet email={email} body="Enter your CueCloud password to start Pro." cta={trialDays ? 'Start trial' : 'Start Pro'}
        onClose={() => setAsk(false)}
        onDone={async () => {
          try { await proApi('/api/pro/subscribe', 'POST', { planKey: plan.key }); }
          // Already on Pro (started on a phone a moment ago): show the current plan instead of failing.
          catch (cause) { if (!(cause instanceof ProClientError && cause.code === 'ALREADY_PRO')) throw cause; }
          // Sidebar, Pro pages and the club all change with the plan, so load the site again.
          window.location.reload();
        }}/>}
    </div>
  );
}

/** Asks for the owner's password again before a plan change, so an unattended signed-in browser can't cancel Pro. */
function PasswordSheet({ email, body, cta, danger, onClose, onDone }: {
  email: string; body: string; cta: string; danger?: boolean; onClose: () => void; onDone: () => Promise<void>;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!password) { setError('Enter your password.'); return; }
    setBusy(true); setError('');
    const { error: rejected } = await createSupabaseBrowserClient().auth.signInWithPassword({ email, password });
    if (rejected) { setError('That password was not accepted.'); setBusy(false); return; }
    try { await onDone(); } catch (cause) { setError(messageOf(cause)); setBusy(false); }
  };
  return (
    <Sheet label="Confirm it’s you" onClose={busy ? () => {} : onClose}>
      <form onSubmit={event => { event.preventDefault(); void submit(); }}>
        <div className="text-[18px] font-bold mb-1">Confirm it&apos;s you</div>
        <p className="text-[13px] text-textSecondary mb-3">{body}</p>
        <Field id="confirm-password" label="Password" hint={`Signed in as ${email}`}>
          <PasswordInput id="confirm-password" autoFocus value={password} maxLength={72} onChange={event => setPassword(event.target.value)} className={FIELD} autoComplete="current-password"/>
        </Field>
        {error && <ErrorText>{error}</ErrorText>}
        <button disabled={busy} className={`${danger ? DANGER : PRIMARY} mb-2`}>{busy ? 'Please wait…' : cta}</button>
        <button type="button" disabled={busy} onClick={onClose} className={OUTLINE}>Go back</button>
      </form>
    </Sheet>
  );
}

function CopyRow({ label, value, shown, onToast, big }: { label: string; value: string; shown?: string; onToast: (message: string) => void; big?: boolean }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); onToast(`${label} copied`); }
    catch { onToast('Could not copy. Select it and copy by hand.'); }
  };
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0"><span className="block text-[11px] text-textSecondary">{label}</span><span className={`block break-all ${big ? 'text-[20px] font-bold tracking-wide' : 'text-[14px]'}`}>{shown ?? value}</span></span>
      <button onClick={() => void copy()} className="h-9 px-3 rounded-md border border-border text-[12px] hover:bg-secondary cursor-pointer shrink-0">Copy</button>
    </div>
  );
}

function HowToPay({ info, entitlement, clubName, email, onClose, onChanged, onToast }: {
  info: PaymentInfoDto; entitlement: Entitlement; clubName: string; email: string;
  onClose: () => void; onChanged: (info: PaymentInfoDto) => void; onToast: (message: string) => void;
}) {
  const [tab, setTab] = useState(info.methods[0]?.key ?? '');
  const [code, setCode] = useState('');
  const [codeOpen, setCodeOpen] = useState(false);
  const [askCode, setAskCode] = useState(false);
  const current: PaymentMethodDto | undefined = info.methods.find(method => method.key === tab) ?? info.methods[0];
  const amount = info.amountRs || entitlement.priceRs;
  const digits = waDigits(info.whatsappNumber);
  const message = fillTemplate(info.messageTemplate || FALLBACK_TEMPLATE, { amount: wholeRupees(amount), club: clubName, code: info.code ?? '' });
  const whatsapp = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : '';
  if (askCode) return <PasswordSheet email={email} body="Enter your password to apply the code to your plan." cta="Apply code" onClose={() => setAskCode(false)}
    onDone={async () => {
      const done = await proApi<{ description: string }>('/api/pro/discount', 'POST', { code });
      setAskCode(false); setCodeOpen(false); setCode(''); onToast(done.description + ' applied');
      try { onChanged((await proApi<{ info: PaymentInfoDto }>('/api/pro/payment-info')).info); }
      catch { onToast('Code applied. Reopen How to pay to see the new amount.'); }
    }}/>;
  return (
    <Sheet label="How to pay" wide onClose={onClose}>
      <div className="text-[18px] font-bold mb-3">How to pay</div>
      <div className="flex justify-between gap-3 mb-2">
        <span><span className="block text-[11px] text-textSecondary">Amount to pay</span><span className="block text-[24px] font-bold">{rs(amount)}</span></span>
        <span className="text-right"><span className="block text-[11px] text-textSecondary">Due</span><span className="block text-[14px]">{longDate(info.dueDate)}</span></span>
      </div>
      {info.discount
        ? <p className="text-[12px] text-green mb-2" role="status">Discount applied: {info.discount}</p>
        : codeOpen
          ? <div className="flex gap-2 mb-2">
              <label htmlFor="discount-code" className="sr-only">Discount code</label>
              <input id="discount-code" value={code} maxLength={20} placeholder="Discount code" onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20))} className={FIELD} autoComplete="off"/>
              <button disabled={code.length < 3} onClick={() => setAskCode(true)} className="h-11 px-4 rounded-md border border-border text-[13px] hover:bg-secondary cursor-pointer disabled:opacity-50 shrink-0">Apply</button>
            </div>
          : <button onClick={() => setCodeOpen(true)} className="text-[12px] text-textSecondary underline mb-2 cursor-pointer">Have a discount code?</button>}
      <div className="border-t border-border my-2"/>
      {info.code && <CopyRow label="Your payment code" value={info.code} big onToast={onToast}/>}
      <p className="text-[12px] text-textSecondary mb-3">Write this code in the payment message so we can match it to your club.</p>
      {info.methods.length > 1 && (
        <div role="tablist" aria-label="Payment method" className="flex gap-1 p-1 rounded-lg bg-secondary mb-2">
          {info.methods.map(method => <button key={method.key} role="tab" aria-selected={method.key === current?.key} onClick={() => setTab(method.key)}
            className={`flex-1 h-9 rounded-md text-[13px] cursor-pointer ${method.key === current?.key ? 'bg-primary font-semibold' : 'text-textSecondary'}`}>{METHOD_NAMES[method.key] ?? method.key}</button>)}
        </div>
      )}
      {current && <div className="rounded-lg border border-border px-3 py-1 mb-3">
        {current.key === 'bank' ? <>
          <CopyRow label="Bank" value={current.bank} onToast={onToast}/>
          <CopyRow label="Account title" value={current.title} onToast={onToast}/>
          <CopyRow label="IBAN" value={current.iban} shown={groupAccount(current.iban)} onToast={onToast}/>
        </> : <>
          <CopyRow label={`${METHOD_NAMES[current.key]} number`} value={current.number} shown={groupMobile(current.number)} onToast={onToast}/>
          <CopyRow label="Account title" value={current.title} onToast={onToast}/>
        </>}
      </div>}
      <ol className="text-[13px] flex flex-col gap-1.5 mb-4 list-decimal pl-5">
        <li>Send <b>{rs(amount)}</b> to the account above.</li>
        <li>Put your payment code in the message.</li>
        <li>Send us the screenshot on WhatsApp.</li>
      </ol>
      {whatsapp
        ? <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={`${PRIMARY} inline-flex items-center justify-center mb-2`}>I have paid, send screenshot</a>
        : <p className="text-[12px] text-textSecondary mb-2">Send the screenshot through <Link href="/support" className="underline">Help and support</Link>.</p>}
      <button onClick={onClose} className={OUTLINE}>Close</button>
    </Sheet>
  );
}
