import { useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { paymentLateness, type Entitlement } from '../../../../src/core/entitlements';
import { waDigits } from '../../../../src/core/pro-payment-format';
import { Chevron, Icon } from '../Settings';
import { PAYMENT_MANUAL } from '../pro-gate';
import { staleSince, type PaymentCache } from './payment-cache';
import { longDate, planLabel, rs } from './ProUi';

const WALLET = <><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></>;
const WHATSAPP = <><path d="M3 21l1.6-5A8.5 8.5 0 1 1 8 19.4z"/><path d="M9 9c0 3 3 6 6 6l1.5-1.5-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z"/></>;
const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const stamp = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Pull down from the top of the page to refresh. Fires after a 64 px pull; shows a one-line hint while pulling. */
export function usePullToRefresh(onRefresh: () => void, enabled: boolean) {
  const [pull, setPull] = useState(0);
  const start = useRef<number | null>(null);
  const bind = {
    onTouchStart: (event: TouchEvent) => { start.current = enabled && window.scrollY <= 0 ? event.touches[0].clientY : null; },
    onTouchMove: (event: TouchEvent) => {
      if (start.current === null) return;
      const dy = event.touches[0].clientY - start.current;
      if (dy < 0) { start.current = null; setPull(0); return; }
      setPull(Math.min(dy, 96));
    },
    onTouchEnd: () => { const go = pull >= 64; start.current = null; setPull(0); if (go) onRefresh(); },
  };
  return { bind, pull };
}

/**
 * Plan and billing for an account billed by manual payment. Active (P35) and late (P36) are drawn as designed.
 * A trial, a scheduled cancel and a paused account reuse the same components with the closest wording.
 * With VITE_PAYMENT_UI="off" the How to pay button, "Last paid with", "Already paid?" and the support link are left out.
 */
export default function ManualBilling({ entitlement: e, now, cache, onHowToPay, keepPro }: {
  entitlement: Entitlement; now: number; cache: PaymentCache | null; onHowToPay: () => void; keepPro?: ReactNode;
}) {
  const late = paymentLateness(e, now);
  const paused = !!late && now >= Date.parse(late.pausesAt);
  const ending = e.cancelScheduled;
  const info = cache?.info ?? null;
  // Until payment details have been loaded once we cannot know, so the button is offered and loads them. Once the server has said
  // "no methods" (switch off or none enabled) it is hidden.
  const canPay = PAYMENT_MANUAL && !ending && (!info || (info.manualPayments && info.methods.length > 0));
  const supportDigits = PAYMENT_MANUAL ? waDigits(info?.whatsappNumber) : null;
  const payments = cache?.payments ?? e.history;
  const lastPaid = payments[0]?.label ?? (e.billedBy && e.billedBy !== 'Manual payment' ? e.billedBy : null);
  const stale = staleSince(cache, now);
  const badge = paused ? 'Paused' : late ? 'Past due' : ending ? 'Ending' : e.trial ? 'Trial' : 'Active';
  const warn = !!late || ending;
  const supportHref = supportDigits ? 'https://wa.me/' + supportDigits : '';

  const alertTitle = paused ? 'Pro is paused.' : !late ? '' : late.daysLate === 0 ? 'Your payment is due today.' : `Your payment is ${late.daysLate} ${late.daysLate === 1 ? 'day' : 'days'} late.`;
  const alertBody = paused ? ' We did not receive your payment. Your data stays safe.' : late ? ` Pro pauses on ${dayMonth(late.pausesAt)} if we do not receive it. Your data stays safe.` : '';

  return <>
    {late && <div className="bill-alert" role="alert">
      <Icon color="#F2A24E"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></Icon>
      <div><b>{alertTitle}</b>{alertBody}</div>
    </div>}
    <div className="bill-card pro-plan-card">
      <div className="bill-card-top"><span className="pro-plan-name">CueCloud Pro</span><span className={'pro-status' + (warn ? ' warn' : '')}>{badge}</span></div>
      <div className="pro-kv"><span>Plan</span><span>{planLabel(e)}</span></div>
      {late
        ? <><div className="pro-kv"><span>Payment was due</span><span className="pay-amber">{longDate(e.periodEnd)}</span></div><div className="pro-kv"><span>Amount due</span><span>{rs(e.priceRs)}</span></div></>
        : e.periodLabel && <div className="pro-kv"><span>{e.periodLabel}</span><span>{longDate(e.periodEnd)}</span></div>}
      {PAYMENT_MANUAL && !late && lastPaid && <div className="pro-kv"><span>Last paid with</span><span>{lastPaid}</span></div>}
    </div>
    {ending && <div className="set-lock" role="note">Pro ends on {longDate(e.periodEnd)}. Nothing is deleted when it does.</div>}
    {canPay && (late
      ? <button className="cc-primary" onClick={onHowToPay}><Icon size={20} color="#0A0A0A">{WALLET}</Icon>How to pay</button>
      : <button className="cc-outline pay-btn" onClick={onHowToPay}><Icon size={20} color="#FFFFFF">{WALLET}</Icon>How to pay</button>)}
    {PAYMENT_MANUAL && late && supportHref && <a className="cc-outline pay-support" href={supportHref} target="_blank" rel="noopener noreferrer"><Icon size={20} color="#2FCB5E">{WHATSAPP}</Icon>Message CueCloud support</a>}
    {PAYMENT_MANUAL && late && <div className="cs-note"><Icon size={20} color="#A0A0A0"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></Icon><span>Already paid? Send us the screenshot from the How to pay screen and we will update your plan.</span></div>}
    {!late && !ending && <div className="cs-note"><Icon size={20} color="#2FCB5E"><path d="M5 12l5 5 9-10"/></Icon><span>CueCloud records each payment when it arrives. You will see it below.</span></div>}
    {PAYMENT_MANUAL && !late && supportHref && <a className="set-row" href={supportHref} target="_blank" rel="noopener noreferrer">
      <Icon color="#2FCB5E">{WHATSAPP}</Icon><span className="set-row-t"><span>Message CueCloud support</span><small>Questions about a payment</small></span><Chevron/>
    </a>}
    {keepPro}
    <div className="set-h2 pro-h">Payments</div>
    {stale && <div className="pg-meta">Last updated {stamp(stale)}</div>}
    {payments.length === 0
      ? <div className="set-note">No payments recorded yet.</div>
      : <div className="pro-hist">{payments.map(p => <div key={p.id} className="pay-row">
        <span className="pay-t"><span>{longDate(p.date)}</span><small>{p.label} · recorded by CueCloud</small></span>
        <span className="pay-amt"><b>{rs(p.amountRs)}</b><small>Received</small></span>
      </div>)}</div>}
  </>;
}
