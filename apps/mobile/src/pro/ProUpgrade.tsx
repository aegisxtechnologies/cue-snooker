import { useEffect, useState, type ReactNode } from 'react';
import { isProPlan, type Entitlement, type PlanConfig } from '../../../../src/core/entitlements';
import { Icon, TopBar } from '../Settings';
import { DEV_TOOLS, writeProCache } from '../pro-gate';
import { fetchPlans, requestPro, restorePro, subscribePlan, usingFake, type ProAuth } from './pro-api';
import { readClubs, visibleClubs } from './club-registry';
import { initialsOf, messageOf, PasswordSheet, rs } from './ProUi';

const FEATURES: { icon: ReactNode; title: string; sub: string }[] = [
  { icon: <><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 8h2M14 8h2M8 12h2M14 12h2"/></>, title: 'Several clubs', sub: ' · one account' },
  { icon: <path d="M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4"/>, title: 'Sync', sub: ' · phones and tablets' },
  { icon: <><circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 20a7 7 0 0 0-3-5.7"/></>, title: 'Staff accounts', sub: ' · roles and PINs' },
  { icon: <path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/>, title: 'Cloud backup', sub: ' · and a web dashboard' },
  { icon: <><path d="M3 21l1.6-5A8.5 8.5 0 1 1 8 19.4z"/><path d="M9 9c0 3 3 6 6 6l1.5-1.5-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z"/></>, title: 'WhatsApp summary', sub: ' · today’s totals, ready to send' },
];

/**
 * Upgrade screen. Prices and trial length come from /api/pro/plans (owner console configuration).
 * The server decides how Pro starts. Where it starts a trial the phone goes straight to the welcome screen; where CueCloud
 * activates Pro after a payment (the manual provider) the phone sends that request to CueCloud instead. The free-trial wording
 * and the in-memory fake exist only in development builds.
 */
export default function ProUpgrade({ account, paused, keptClubId, onNavigate, onEntitlement }: {
  account: { userId: string; email: string }; paused: boolean; keptClubId?: string | null;
  onNavigate: (path: string) => void; onEntitlement: (entitlement: Entitlement) => void;
}) {
  const [plans, setPlans] = useState<PlanConfig[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [picked, setPicked] = useState<string>('pro_yearly');
  const [ask, setAsk] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    fetchPlans().then(list => { if (live) setPlans(list.filter(p => isProPlan(p.key))); }).catch(cause => { if (live) setLoadError(messageOf(cause, 'Prices are unavailable right now.')); });
    return () => { live = false; };
  }, []);
  // After Pro ends one club keeps running; the others stay on the phone, untouched, and wait here.
  const clubs = paused ? visibleClubs(readClubs(account.userId)) : [];
  const kept = clubs.find(c => c.id === keptClubId) ?? clubs[0];
  const waiting = clubs.filter(c => c !== kept);
  const monthly = plans?.find(p => p.key === 'pro_monthly'), yearly = plans?.find(p => p.key === 'pro_yearly');
  const saved = monthly && yearly ? Math.floor(12 - yearly.priceRs / monthly.priceRs) : 0;
  const plan = plans?.find(p => p.key === picked) ?? plans?.[0];
  const trialDays = plan?.trialDays ?? 0;
  const subscribe = async (auth: ProAuth) => {
    let entitlement: Entitlement;
    try { entitlement = await subscribePlan(auth, plan!.key); }
    catch (cause) {
      // Pro is paid to CueCloud directly: ask them to switch it on (they reply in Help and support with how to pay).
      if ((cause as { code?: string }).code === 'BILLING_MANUAL') {
        const period = plan!.key === 'pro_yearly' ? 'yearly' : 'monthly';
        await requestPro(auth, paused ? 'Restart CueCloud Pro' : 'Start CueCloud Pro', `Please ${paused ? 'restart' : 'start'} CueCloud Pro on the ${period} plan (${rs(plan!.priceRs)}). Sent from the phone app.`);
        setAsk(false); setSent(true);
        return;
      }
      // The server already has this owner on Pro (a new phone, or a cleared cache): adopt its answer instead of failing.
      if ((cause as { code?: string }).code !== 'ALREADY_PRO') throw cause;
      entitlement = await restorePro(auth);
      writeProCache(account.userId, entitlement); onEntitlement(entitlement); onNavigate('/settings/pro/billing');
      return;
    }
    writeProCache(account.userId, entitlement);
    onEntitlement(entitlement);
    onNavigate('/settings/pro/welcome');
  };
  const start = async () => {
    if (!plan) return;
    if (usingFake()) { setBusy(true); setError(''); try { await subscribe({ token: 'dev-fake', ownerId: account.userId }); } catch (cause) { setError(messageOf(cause)); setBusy(false); } }
    else setAsk(true);
  };
  const tile = (p: PlanConfig | undefined, label: string, per: string, extra: string) => p && <button key={p.key} role="radio" aria-checked={picked === p.key}
    className={'pro-plan' + (picked === p.key ? ' on' : '')} onClick={() => setPicked(p.key)}>
    <span className="pro-plan-top"><b>{label}</b><span className="cc-radio">{picked === p.key && <span/>}</span></span>
    <span className="pro-plan-price">{rs(p.priceRs)}</span><span className="pro-plan-per">{per}</span><span className="pro-plan-extra">{extra}</span>
  </button>;
  return <div className="pg g16 has-bar" role="region" aria-label="Upgrade to Pro">
    <TopBar title="CueCloud Pro" onBack={() => onNavigate('/settings')}/>
    <div className="pro-hero">
      <div className="pro-hero-t">{paused ? 'Pro is paused' : 'Run every club from one account'}</div>
      <div className="pro-hero-s">{paused ? 'Nothing was deleted. Subscribe again to bring everything back.' : 'Everything in Free stays. Pro adds the cloud, your team and more clubs.'}</div>
    </div>
    {!!waiting.length && <div className="set-list">{waiting.map(c => <div key={c.id} className="set-row static">
      <span className="cs-ava" aria-hidden>{initialsOf(c.name)}</span>
      <span className="set-row-t"><span>{c.name}</span><small>Paused. Upgrade to resume</small></span></div>)}</div>}
    {loadError && !plans && <p role="alert" className="cc-error">{loadError}</p>}
    {plans && <div className="pro-plans" role="radiogroup" aria-label="Plan">
      {tile(monthly, 'Monthly', 'per month', '')}
      {tile(yearly, 'Yearly', 'per year', saved > 0 ? `Save ${saved} months` : '')}
    </div>}
    <div className="pro-feats">{FEATURES.map(f => <div key={f.title} className="pro-feat">
      <span className="pro-feat-ic"><Icon size={20} color="#2FCB5E">{f.icon}</Icon></span><span><b>{f.title}</b><span className="pro-feat-sub">{f.sub}</span></span></div>)}</div>
    <div className="pg-meta">Your tables, rates and history move up with you. Nothing is lost.{DEV_TOOLS ? ' Development build: no payment is taken.' : ''}</div>
    <div className="set-savebar">
      {error && <p role="alert" className="cc-error">{error}</p>}
      {sent
        ? <p role="status" className="pg-meta">Request sent. CueCloud replies in Help and support with how to pay, and turns Pro on once your payment arrives.</p>
        : <button className="cc-primary" disabled={!plan || busy} onClick={() => void start()}>{busy ? 'Starting…' : DEV_TOOLS ? (trialDays ? `Start ${trialDays}-day trial` : 'Start free trial') : paused ? 'Restart Pro' : 'Start Pro'}</button>}
    </div>
    {ask && plan && <PasswordSheet email={account.email} ownerId={account.userId} title="Confirm it’s you" body={DEV_TOOLS ? 'Enter your CueCloud password to start your Pro trial.' : 'Enter your CueCloud password to start Pro.'} cta={DEV_TOOLS ? 'Start trial' : 'Continue'}
      onClose={() => setAsk(false)} onDone={async auth => { await subscribe(auth); }}/>}
  </div>;
}
