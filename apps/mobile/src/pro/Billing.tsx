import { useState } from 'react';
import type { Entitlement } from '../../../../src/core/entitlements';
import { Chevron, Icon, TopBar } from '../Settings';
import { Sheet } from '../TableSheets';
import { paymentLateness } from '../../../../src/core/entitlements';
import { clearProCache, DEV_TOOLS, writeProCache } from '../pro-gate';
import { cancelPro, devManualBilling, resumePro, restorePro, usingFake, type ProAuth } from './pro-api';
import { readClubs, visibleClubs } from './club-registry';
import ManualBilling, { usePullToRefresh } from './ManualBilling';
import { clearPaymentCache, readPaymentCache } from './payment-cache';
import { refreshBilling } from './payment-refresh';
import { longDate, messageOf, PasswordSheet, planLabel, rs } from './ProUi';

const PLAY_SUBSCRIPTIONS = 'https://play.google.com/store/account/subscriptions';
type Action = 'cancel' | 'resume' | 'restore';

/**
 * Plan and billing. The layout depends on who bills: Google Play (P5, "Renews"), manual payment (P35 paid up, P36 late,
 * see ManualBilling) and the development-only free trial. Manual payment instructions (How to pay, the payment accounts)
 * appear only in builds made with VITE_PAYMENT_UI="manual"; a Google Play release is built with "off".
 */
export default function Billing({ account, entitlement, cancelOpen, onNavigate, onEntitlement, onToast }: {
  account: { userId: string; email: string }; entitlement: Entitlement; cancelOpen: boolean;
  onNavigate: (path: string) => void; onEntitlement: (entitlement: Entitlement) => void; onToast: (message: string) => void;
}) {
  const [ask, setAsk] = useState<Action | null>(null);
  const [step, setStep] = useState<'info' | 'password'>('info');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const e = entitlement;
  // With several clubs, the owner picks the one that keeps running after Pro ends (the first created unless they choose another).
  const clubs = visibleClubs(readClubs(account.userId));
  const [keep, setKeep] = useState<string | undefined>(undefined);
  const keepId = clubs.length > 1 ? keep ?? clubs[0].id : undefined;
  const play = e.provider === 'google_play';
  const manual = e.provider === 'manual';
  const now = Date.now();
  const [cache, setCache] = useState(() => (manual ? readPaymentCache(account.userId) : null));
  const [refreshAsk, setRefreshAsk] = useState(false);
  // Late or paused: nothing to cancel, the owner needs to pay.
  const owes = manual && !!paymentLateness(e, now);
  const status = e.cancelScheduled ? 'Ending' : e.trial ? 'Trial' : 'Active';
  const apply = (next: Entitlement, message: string) => { writeProCache(account.userId, next); onEntitlement(next); onToast(message); };
  const run = async (action: Action, auth: ProAuth) => {
    if (action === 'cancel') { apply(await cancelPro(auth, keepId), 'Pro will end on ' + longDate(e.periodEnd)); onNavigate('/settings/pro/billing'); }
    else if (action === 'resume') apply(await resumePro(auth), 'Pro will keep renewing');
    else apply(await restorePro(auth), 'Purchase checked');
    setAsk(null); setStep('info');
  };
  // Pull down to refresh: entitlement + payments (+ payment details when this build shows them) with one short-lived token.
  const doRefresh = async (auth: ProAuth) => {
    const result = await refreshBilling(auth, cache);
    writeProCache(account.userId, result.entitlement); onEntitlement(result.entitlement); setCache(result.cache); setRefreshAsk(false); onToast('Payments updated');
  };
  const refresh = async () => {
    if (!usingFake()) { setRefreshAsk(true); return; }
    setBusy(true); setError('');
    try { await doRefresh({ token: 'dev-fake', ownerId: account.userId }); } catch (cause) { setError(messageOf(cause)); } finally { setBusy(false); }
  };
  const { bind, pull } = usePullToRefresh(() => void refresh(), manual && !cancelOpen && !busy && !refreshAsk);
  const simulate = async (mode: 'active' | 'late' | 'paused') => {
    setBusy(true); setError('');
    try { const next = await devManualBilling(account.userId, mode); clearPaymentCache(account.userId); setCache(null); apply(next, 'Pretending to be billed manually'); onNavigate('/settings/pro/billing'); }
    catch (cause) { setError(messageOf(cause)); } finally { setBusy(false); }
  };
  const begin = async (action: Action) => {
    if (!usingFake()) { setAsk(action); return; }
    setBusy(true); setError('');
    try { await run(action, { token: 'dev-fake', ownerId: account.userId }); } catch (cause) { setError(messageOf(cause)); } finally { setBusy(false); }
  };
  const titles: Record<Action, [string, string, string]> = {
    cancel: ['Confirm it’s you', 'Enter your password to cancel CueCloud Pro.', 'Cancel Pro'],
    resume: ['Confirm it’s you', 'Enter your password to keep CueCloud Pro.', 'Keep Pro'],
    restore: ['Confirm it’s you', 'Enter your password to check your purchase.', 'Restore purchase'],
  };
  const row = (icon: React.ReactNode, title: string, sub: string, onClick: () => void, href?: string) => {
    const inner = <><Icon color="#A0A0A0">{icon}</Icon><span className="set-row-t"><span>{title}</span><small>{sub}</small></span><Chevron/></>;
    return href ? <a className="set-row" href={href} target="_blank" rel="noopener noreferrer">{inner}</a> : <button className="set-row" onClick={onClick}>{inner}</button>;
  };
  const keepRow = e.cancelScheduled && row(<path d="M5 12l5 5 9-10"/>, 'Keep Pro', 'Stop the cancellation', () => void begin('resume'));
  return <div className="pg g16" role="region" aria-label="Plan and billing" {...(manual ? bind : {})}>
    {pull > 0 && <div className="pay-pull" style={{ height: Math.round(pull / 2) }} aria-live="polite">{pull >= 64 ? 'Release to refresh' : 'Pull to refresh'}</div>}
    <TopBar title="Plan and billing" onBack={() => onNavigate('/settings')}/>
    {error && <p role="alert" className="cc-error">{error}</p>}
    {manual
      ? <ManualBilling entitlement={e} now={now} cache={cache} onHowToPay={() => onNavigate('/settings/pro/how-to-pay')} keepPro={keepRow ? <div className="set-list">{keepRow}</div> : undefined}/>
      : <>
        <div className="bill-card pro-plan-card">
          <div className="bill-card-top"><span className="pro-plan-name">CueCloud Pro</span><span className={'pro-status' + (e.cancelScheduled ? ' warn' : '')}>{status}</span></div>
          <div className="pro-kv"><span>Plan</span><span>{planLabel(e)}</span></div>
          {e.periodLabel && <div className="pro-kv"><span>{e.periodLabel}</span><span>{longDate(e.periodEnd)}</span></div>}
          <div className="pro-kv"><span>Billed by</span><span>{e.billedBy ?? '—'}</span></div>
        </div>
        {e.cancelScheduled && <div className="set-lock" role="note">Pro ends on {longDate(e.periodEnd)}. Nothing is deleted when it does.</div>}
        <div className="set-list">
          {play && row(<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>, 'Manage in Google Play', 'Change plan or payment method', () => undefined, PLAY_SUBSCRIPTIONS)}
          {play && row(<path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/>, 'Restore purchase', 'Use this if Pro is missing on a new phone', () => void begin('restore'))}
          {keepRow}
        </div>
        <div className="set-h2 pro-h">History</div>
        {e.history.length === 0
          ? <div className="set-note">{e.trial ? 'No payments yet. You are on a free trial.' : 'No payments yet.'}</div>
          : <div className="pro-hist">{e.history.map(p => <div key={p.id} className="set-row static pro-pay">
            <Icon color="#A0A0A0"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></Icon>
            <span className="set-row-t"><span>{longDate(p.date)}</span><small>{p.label}</small></span><b>{rs(p.amountRs)}</b></div>)}</div>}
      </>}
    {!e.cancelScheduled && !owes && <button className="pro-cancel" disabled={busy} onClick={() => { setStep('info'); onNavigate('/settings/pro/cancel'); }}>Cancel Pro</button>}
    {DEV_TOOLS && <div className="pay-dev">
      <div className="pro-h">Development build only</div>
      <button className="set-link" disabled={busy} onClick={() => void simulate('active')}>Pretend: billed manually, paid up</button>
      <button className="set-link" disabled={busy} onClick={() => void simulate('late')}>Pretend: billed manually, 3 days late</button>
      <button className="set-link" disabled={busy} onClick={() => void simulate('paused')}>Pretend: billed manually, paused</button>
      <button className="set-link" onClick={() => { try { for (const key of ['sub', 'clubs', 'pay', 'code']) localStorage.removeItem(`cue.pro.devfake.${key}.v1.` + account.userId); } catch { /* nothing stored */ } clearProCache(account.userId); clearPaymentCache(account.userId); onEntitlement(e); onNavigate('/settings'); }}>Reset Pro on this phone (dev build only)</button>
    </div>}
    {refreshAsk && <PasswordSheet email={account.email} ownerId={account.userId} title="Confirm it’s you" body="Enter your password to refresh your payments." cta="Refresh"
      onClose={() => setRefreshAsk(false)} onDone={doRefresh}/>}
    {cancelOpen && step === 'info' && <Sheet label="Cancel CueCloud Pro" onClose={() => onNavigate('/settings/pro/billing')}>
      <div><h2>Cancel CueCloud Pro?</h2><p className="cc-body">You keep Pro until {longDate(e.periodEnd)}. After that:</p></div>
      <div className="bill-card pro-after">
        <div><Icon size={20} color="#2FCB5E"><path d="M5 12l5 5 9-10"/></Icon><span>Your club keeps running on this phone, offline.</span></div>
        <div><Icon size={20} color="#F2A24E"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></Icon><span>Extra clubs, other phones, staff sign-ins and cloud backup pause. One club and one phone stay active.</span></div>
        <div><Icon size={20} color="#A0A0A0"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></Icon><span>Nothing is deleted. You can export your data any time.</span></div>
      </div>
      {clubs.length > 1 && <div className="ad-group" role="radiogroup" aria-label="Club that stays active">
        <h3 className="set-h2">Which club stays active?</h3>
        {clubs.map(club => <button key={club.id} role="radio" aria-checked={keepId === club.id} className={'ad-opt' + (keepId === club.id ? ' on' : '')} onClick={() => setKeep(club.id)}>
          <span className="cc-radio">{keepId === club.id && <span/>}</span><span className="ad-opt-t"><span>{club.name}</span><small>{club.city || 'No city'}</small></span></button>)}
        <p className="cc-note">The other clubs show “Paused. Upgrade to resume”. Nothing is deleted.</p>
      </div>}
      <button className="cc-primary" onClick={() => onNavigate('/settings/pro/billing')}>Keep Pro</button>
      {play
        ? <a className="cc-outline pro-play-cancel" href={PLAY_SUBSCRIPTIONS} target="_blank" rel="noopener noreferrer">Cancel in Google Play</a>
        : <button className="cc-outline pro-coral" onClick={() => { if (usingFake()) void begin('cancel'); else setStep('password'); }}>Cancel Pro</button>}
    </Sheet>}
    {cancelOpen && step === 'password' && <PasswordSheet email={account.email} ownerId={account.userId} {...{ title: titles.cancel[0], body: titles.cancel[1], cta: titles.cancel[2] }} danger
      onClose={() => setStep('info')} onDone={auth => run('cancel', auth)}/>}
    {ask && <PasswordSheet email={account.email} ownerId={account.userId} title={titles[ask][0]} body={titles[ask][1]} cta={titles[ask][2]}
      onClose={() => setAsk(null)} onDone={auth => run(ask, auth)}/>}
  </div>;
}
