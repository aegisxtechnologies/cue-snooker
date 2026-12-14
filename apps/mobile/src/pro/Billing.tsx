import { useState } from 'react';
import type { Entitlement } from '../../../../src/core/entitlements';
import { Chevron, Icon, TopBar } from '../Settings';
import { Sheet } from '../TableSheets';
import { clearProCache, DEV_TOOLS, writeProCache } from '../pro-gate';
import { cancelPro, resumePro, restorePro, usingFake, type ProAuth } from './pro-api';
import { readClubs, visibleClubs } from './club-registry';
import { longDate, messageOf, PasswordSheet, planLabel, rs } from './ProUi';

const PLAY_SUBSCRIPTIONS = 'https://play.google.com/store/account/subscriptions';
type Action = 'cancel' | 'resume' | 'restore';

/**
 * Plan and billing. What it shows depends on who bills: Google Play shows "Renews", a manually billed
 * account shows "Next payment due", and a free trial shows "Trial ends". The app never shows manual
 * payment instructions; those stay between the owner and CueCloud support.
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
  const status = e.cancelScheduled ? 'Ending' : e.trial ? 'Trial' : 'Active';
  const apply = (next: Entitlement, message: string) => { writeProCache(account.userId, next); onEntitlement(next); onToast(message); };
  const run = async (action: Action, auth: ProAuth) => {
    if (action === 'cancel') { apply(await cancelPro(auth, keepId), 'Pro will end on ' + longDate(e.periodEnd)); onNavigate('/settings/pro/billing'); }
    else if (action === 'resume') apply(await resumePro(auth), 'Pro will keep renewing');
    else apply(await restorePro(auth), 'Purchase checked');
    setAsk(null); setStep('info');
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
  return <div className="pg g16" role="region" aria-label="Plan and billing">
    <TopBar title="Plan and billing" onBack={() => onNavigate('/settings')}/>
    <div className="bill-card pro-plan-card">
      <div className="bill-card-top"><span className="pro-plan-name">CueCloud Pro</span><span className={'pro-status' + (e.cancelScheduled ? ' warn' : '')}>{status}</span></div>
      <div className="pro-kv"><span>Plan</span><span>{planLabel(e)}</span></div>
      {e.periodLabel && <div className="pro-kv"><span>{e.periodLabel}</span><span>{longDate(e.periodEnd)}</span></div>}
      <div className="pro-kv"><span>Billed by</span><span>{e.billedBy ?? '—'}</span></div>
    </div>
    {e.cancelScheduled && <div className="set-lock" role="note">Pro ends on {longDate(e.periodEnd)}. Nothing is deleted when it does.</div>}
    {error && <p role="alert" className="cc-error">{error}</p>}
    <div className="set-list">
      {play && row(<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>, 'Manage in Google Play', 'Change plan or payment method', () => undefined, PLAY_SUBSCRIPTIONS)}
      {play && row(<path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/>, 'Restore purchase', 'Use this if Pro is missing on a new phone', () => void begin('restore'))}
      {e.cancelScheduled && row(<path d="M5 12l5 5 9-10"/>, 'Keep Pro', 'Stop the cancellation', () => void begin('resume'))}
    </div>
    <div className="set-h2 pro-h">History</div>
    {e.history.length === 0
      ? <div className="set-note">{e.trial ? 'No payments yet. You are on a free trial.' : 'No payments yet.'}</div>
      : <div className="pro-hist">{e.history.map(p => <div key={p.id} className="set-row static pro-pay">
        <Icon color="#A0A0A0"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></Icon>
        <span className="set-row-t"><span>{longDate(p.date)}</span><small>{p.label}</small></span><b>{rs(p.amountRs)}</b></div>)}</div>}
    {!e.cancelScheduled && <button className="pro-cancel" disabled={busy} onClick={() => { setStep('info'); onNavigate('/settings/pro/cancel'); }}>Cancel Pro</button>}
    {DEV_TOOLS && <button className="set-link" onClick={() => { try { localStorage.removeItem('cue.pro.devfake.sub.v1.' + account.userId); localStorage.removeItem('cue.pro.devfake.clubs.v1.' + account.userId); } catch { /* nothing stored */ } clearProCache(account.userId); onEntitlement(e); onNavigate('/settings'); }}>Reset Pro on this phone (dev build only)</button>}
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
