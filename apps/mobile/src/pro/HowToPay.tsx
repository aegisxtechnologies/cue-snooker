// P37 How to pay. Loaded lazily and only in builds made with VITE_PAYMENT_UI="manual" (see ProRoutes). The payment accounts
// come from the server (GET /api/pro/payment-info) and are cached on this phone so the screen opens offline; nothing
// here, and nothing in the app bundle, is a real payment number.
import { useEffect, useRef, useState } from 'react';
import type { Entitlement } from '../../../../src/core/entitlements';
import { fillTemplate, groupAccount, groupMobile, waDigits, wholeRupees } from '../../../../src/core/pro-payment-format';
import type { PaymentMethodDto } from '../../../../src/core/pro-payments';
import { Field, Icon, TopBar } from '../Settings';
import { writeProCache } from '../pro-gate';
import { readPaymentCache } from './payment-cache';
import { refreshBilling } from './payment-refresh';
import { redeemCode, usingFake, type ProAuth } from './pro-api';
import { longDate, messageOf, PasswordSheet, rs } from './ProUi';

const COPY = <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></>;
const LABELS: Record<string, string> = { easypaisa: 'Easypaisa', jazzcash: 'JazzCash', bank: 'Bank' };
const FALLBACK_TEMPLATE = 'Hi, I paid Rs {amount} for {club}. Code {code}.';

/** navigator.clipboard where the WebView allows it, the old selection copy otherwise. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the fallback */ }
  try {
    const area = document.createElement('textarea');
    area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
    document.body.appendChild(area); area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch { return false; }
}

function CopyRow({ label, value, shown, onCopy, big }: { label: string; value: string; shown?: string; onCopy: (value: string, label: string) => void; big?: boolean }) {
  return <div className="pay-copy">
    <div className="pay-copy-t"><small>{label}</small><span className={big ? 'big' : undefined}>{shown ?? value}</span></div>
    <button className="pay-copy-btn" aria-label={`Copy ${label}`} onClick={() => onCopy(value, label)}><Icon size={20} color="#FFFFFF">{COPY}</Icon></button>
  </div>;
}

export default function HowToPay({ account, entitlement, onBack, onEntitlement, onToast }: {
  account: { userId: string; email: string; clubName: string }; entitlement: Entitlement;
  onBack: () => void; onEntitlement: (entitlement: Entitlement) => void; onToast: (message: string) => void;
}) {
  const [cache, setCache] = useState(() => readPaymentCache(account.userId));
  const [tab, setTab] = useState('');
  const [ask, setAsk] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeText, setCodeText] = useState('');
  const [askCode, setAskCode] = useState(false);
  const info = cache?.info ?? null;
  const started = useRef(false);

  const load = async (auth: ProAuth) => {
    const result = await refreshBilling(auth, cache);
    writeProCache(account.userId, result.entitlement);
    onEntitlement(result.entitlement);
    setCache(result.cache); setAsk(false);
    const next = result.cache.info;
    if (!next || !next.manualPayments || next.methods.length === 0) { onToast('Payment details are not available right now.'); onBack(); }
  };
  // Nothing cached yet: load it once (a password is asked, like every other Pro request, unless this is the offline dev preview).
  useEffect(() => {
    if (started.current || info) return;
    started.current = true;
    if (usingFake()) void load({ token: 'dev-fake', ownerId: account.userId }).catch(cause => { onToast(messageOf(cause)); onBack(); });
    else setAsk(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = async (value: string, label: string) => onToast(await copyText(value) ? `${label} copied` : 'Could not copy. Select it and copy by hand.');
  const methods: PaymentMethodDto[] = info?.methods ?? [];
  const current = methods.find(m => m.key === tab) ?? methods[0];
  const code = info?.code ?? '';
  const amount = info?.amountRs ?? entitlement.priceRs;
  const digits = waDigits(info?.whatsappNumber);
  const message = info ? fillTemplate(info.messageTemplate || FALLBACK_TEMPLATE, { amount: wholeRupees(amount), club: account.clubName, code }) : '';
  const href = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : '';

  return <div className="pg g14 has-bar" role="region" aria-label="How to pay">
    <TopBar title="How to pay" onBack={onBack}/>
    {info && current && <>
      <div className="bill-card">
        <div className="pay-amount">
          <div><small>Amount to pay</small><div className="pay-big">{rs(amount)}</div></div>
          <div className="pay-due"><small>Due</small><div>{longDate(info.dueDate)}</div></div>
        </div>
        {info.discount && <div className="pay-hint" role="status">Discount applied: {info.discount}</div>}
        {!info.discount && !usingFake() && (codeOpen
          ? <div className="pay-code"><Field label="Discount code" value={codeText} onChange={value => setCodeText(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20))} autoComplete="off" maxLength={20}/>
            <button className="cc-outline" disabled={codeText.length < 3} onClick={() => setAskCode(true)}>Apply code</button></div>
          : <button className="cc-outline" onClick={() => setCodeOpen(true)}>Have a discount code?</button>)}
        <div className="pay-rule"/>
        <CopyRow label="Your payment code" value={code} onCopy={copy} big/>
        <div className="pay-hint">Write this code in the payment message so we can match it to your club.</div>
      </div>
      <div className="ov-seg" role="tablist" aria-label="Payment method">
        {methods.map(m => <button key={m.key} role="tab" aria-selected={m.key === current.key} className={m.key === current.key ? 'on' : ''} onClick={() => setTab(m.key)}>{LABELS[m.key] ?? String(m.key)}</button>)}
      </div>
      <div className="bill-card pay-account">
        <div className="pay-account-h"><Icon color="#2FCB5E"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></Icon>{current.key === 'bank' ? 'Pay to this bank account' : `Pay to this ${LABELS[current.key] ?? ''} account`}</div>
        <div className="pay-rule"/>
        {current.key === 'bank' ? <>
          <CopyRow label="Bank" value={current.bank} onCopy={copy}/>
          <div className="pay-rule"/>
          <CopyRow label="Account title" value={current.title} onCopy={copy}/>
          <div className="pay-rule"/>
          <CopyRow label="IBAN" value={current.iban} shown={groupAccount(current.iban)} onCopy={copy}/>
        </> : <>
          <CopyRow label="Account number" value={current.number} shown={groupMobile(current.number)} onCopy={copy}/>
          <div className="pay-rule"/>
          <CopyRow label="Account title" value={current.title} onCopy={copy}/>
        </>}
      </div>
      <ol className="pay-steps">
        <li><span>1</span><span>Send <b>{rs(amount)}</b> to the account above.</span></li>
        <li><span>2</span><span>Put your payment code in the message.</span></li>
        <li><span>3</span><span>Tap the button below and send us the screenshot on WhatsApp.</span></li>
      </ol>
      <div className="set-savebar">
        {href
          ? <a className="cc-primary pay-link" href={href} target="_blank" rel="noopener noreferrer">I have paid, send screenshot</a>
          : <button className="cc-primary" disabled>I have paid, send screenshot</button>}
      </div>
    </>}
    {askCode && <PasswordSheet email={account.email} ownerId={account.userId} title="Apply discount code" body="Enter your password to apply the code to your plan."
      cta="Apply code" onClose={() => setAskCode(false)} onDone={async auth => {
        const done = await redeemCode(auth, codeText);
        // The code is applied on the server from here on. Close first and refresh the amount separately, so a dropped connection
        // while reloading never looks like the code failed (and a retry would only be refused as already used).
        setAskCode(false); setCodeOpen(false); setCodeText(''); onToast(done.description + ' applied');
        try { await load(auth); } catch { onToast('Code applied. Reopen this screen to see the new amount.'); }
      }}/>}
    {ask && <PasswordSheet email={account.email} ownerId={account.userId} title="Confirm it’s you" body="Enter your password to load the payment details."
      cta="Load payment details" onClose={() => { setAsk(false); onBack(); }} onDone={load}/>}
  </div>;
}
