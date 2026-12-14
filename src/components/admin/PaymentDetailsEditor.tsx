'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconCheck } from '@tabler/icons-react';
import { MESSAGE_TEMPLATE_MAX, templateProblem, type PaymentSettings } from '@/core/pro-payments';

type Wallet = 'easypaisa' | 'jazzcash';
const WALLETS: { key: Wallet; label: string }[] = [{ key: 'easypaisa', label: 'Easypaisa' }, { key: 'jazzcash', label: 'JazzCash' }];

/** Payment details clubs see on How to pay. The server checks every field again and writes the audit row. */
export default function PaymentDetailsEditor({ initial, exampleAmountRs }: { initial: PaymentSettings; exampleAmountRs: number }) {
  const router = useRouter();
  const [draft, setDraft] = useState<PaymentSettings>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  const problem = templateProblem(draft.messageTemplate);

  const edit = (patch: (current: PaymentSettings) => PaymentSettings) => { setSaved(''); setDraft(patch); };
  const wallet = (key: Wallet, patch: Partial<PaymentSettings[Wallet]>) => edit(current => ({ ...current, [key]: { ...current[key], ...patch } }));
  const bank = (patch: Partial<PaymentSettings['bank']>) => edit(current => ({ ...current, bank: { ...current.bank, ...patch } }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(''); setSaved('');
    try {
      const response = await fetch('/api/admin/payment-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) });
      const result = (await response.json().catch(() => null)) as { error?: string; changed?: number } | null;
      if (!response.ok) throw new Error(result?.error ?? 'The payment details were not saved.');
      setSaved(result?.changed ? 'Saved. Clubs see the new details straight away.' : 'Nothing changed.');
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The payment details were not saved.'); } finally { setBusy(false); }
  };

  const shown = [
    ...WALLETS.filter(item => draft[item.key].enabled).map(item => `${item.label} · ${draft[item.key].number || 'number not set'}`),
    ...(draft.bank.enabled ? [`Bank · ${draft.bank.iban || 'account number not set'}`] : []),
  ];

  return <form onSubmit={save} noValidate>
    <header className="owner-heading"><div><h1>Payment details</h1><p>Shown to clubs on the How to pay screen</p></div>
      <div className="owner-actions">
        <Link className="owner-button" href="/admin/settings">Cancel</Link>
        <button type="submit" className="owner-button owner-primary" disabled={busy || !changed || !!problem}><IconCheck size={18} aria-hidden="true"/>{busy ? 'Saving…' : 'Save changes'}</button>
      </div></header>
    {(error || saved) && <p role={error ? 'alert' : 'status'} className={error ? 'admin-error' : 'admin-preview'}>{error || saved}</p>}
    <div className="admin-grid-wide">
      <div className="admin-stack">
        {WALLETS.map(item => <section key={item.key} className="owner-card admin-form" aria-labelledby={'pay-' + item.key}>
          <div className="owner-card-heading"><h2 id={'pay-' + item.key}>{item.label}</h2>
            <label className="admin-inline"><span>Show to clubs</span><input type="checkbox" role="switch" className="admin-switch" checked={draft[item.key].enabled} onChange={event => wallet(item.key, { enabled: event.target.checked })}/></label></div>
          <div className="admin-pair">
            <label>Account number<input type="text" inputMode="tel" autoComplete="off" placeholder="03XX XXXXXXX" value={draft[item.key].number} onChange={event => wallet(item.key, { number: event.target.value })}/></label>
            <label>Account title<input type="text" autoComplete="off" maxLength={60} placeholder="Name on the account" value={draft[item.key].title} onChange={event => wallet(item.key, { title: event.target.value })}/></label>
          </div>
        </section>)}
        <section className="owner-card admin-form" aria-labelledby="pay-bank">
          <div className="owner-card-heading"><h2 id="pay-bank">Bank transfer</h2>
            <label className="admin-inline"><span>Show to clubs</span><input type="checkbox" role="switch" className="admin-switch" checked={draft.bank.enabled} onChange={event => bank({ enabled: event.target.checked })}/></label></div>
          <div className="admin-pair">
            <label>Bank<input type="text" autoComplete="off" maxLength={60} placeholder="Bank name" value={draft.bank.bank} onChange={event => bank({ bank: event.target.value })}/></label>
            <label>Account title<input type="text" autoComplete="off" maxLength={60} placeholder="Name on the account" value={draft.bank.title} onChange={event => bank({ title: event.target.value })}/></label>
          </div>
          <label>IBAN<input type="text" autoComplete="off" placeholder="PK00 XXXX 0000 0000 0000 0000" value={draft.bank.iban} onChange={event => bank({ iban: event.target.value })}/></label>
        </section>
        <section className="owner-card admin-form" aria-labelledby="pay-messages">
          <div className="owner-card-heading"><h2 id="pay-messages">Messages</h2></div>
          <label>WhatsApp number that receives screenshots<input type="text" inputMode="tel" autoComplete="off" placeholder="03XX XXXXXXX" value={draft.whatsappNumber} onChange={event => edit(current => ({ ...current, whatsappNumber: event.target.value }))}/></label>
          <label>Message the club sends
            <textarea rows={3} maxLength={MESSAGE_TEMPLATE_MAX} value={draft.messageTemplate} aria-invalid={!!problem} onChange={event => edit(current => ({ ...current, messageTemplate: event.target.value }))}/>
            <small className={problem ? 'admin-error' : 'owner-muted'}>{problem ?? 'Use {amount}, {club} and {code}. Each club gets its own payment code, CC- and 4 digits.'}</small></label>
        </section>
      </div>
      <section className="owner-card admin-form" aria-labelledby="pay-preview"><div className="owner-card-heading"><h2 id="pay-preview">What clubs see</h2><span>Preview</span></div>
        <dl className="admin-facts">
          <div><dt>Amount to pay</dt><dd>Rs {exampleAmountRs.toLocaleString('en-US')}</dd></div>
          {shown.length ? shown.map(line => <div key={line}><dt>{line.split(' · ')[0]}</dt><dd>{line.split(' · ')[1]}</dd></div>) : <div><dt>Methods</dt><dd>None switched on</dd></div>}
          <div><dt>Payment code</dt><dd>CC- and 4 digits, one per owner</dd></div>
        </dl>
        <p className="admin-more">Changing a number is written to the audit log with only its last 4 digits. Clubs see the new details straight away. They see nothing at all while “Accept manual payments” is off in Settings.</p>
      </section>
    </div>
  </form>;
}
