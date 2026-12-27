'use client';

import { useState } from 'react';
import { bill, clubDay, clubTimeZone, type Bill, type FinanceAction } from '@/core/accounting';
import { dayLabel, rupees, type WebBooks } from '@/core/web-books';
import { cleanCustomer, type Customer } from '@/core/customer';
import { knownCustomers } from '@/core/dues';
import { discountSteps } from '@/core/ledger-view';
import Sheet from './Sheet';

/** Saves who owes a bill (or takes the name off with null). Throws the server's message when it is refused. */
export async function saveCustomer(logId: string, customer: Customer | null) {
  const response = await fetch('/api/club/customer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ logId, customer }) });
  const json = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(json.error || 'Could not save. Try again.');
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: clubTimeZone });

/** The same wording the phone uses: a bill with some money paid and some still owed is "Part paid". */
export const billStatus = (b: Bill) => b.due > 0
  ? b.cash > 0 ? { tone: 'amber', text: `Part paid · ${rupees(b.due)} unpaid`, short: 'Part paid' } : { tone: 'amber', text: `${rupees(b.due)} unpaid`, short: 'Unpaid' }
  : b.refunded > 0 ? { tone: 'coral', text: 'Refunded', short: 'Refunded' } : { tone: 'green', text: 'Paid', short: 'Paid' };

export const TONE: Record<string, string> = { green: 'text-green', amber: 'text-amber', coral: 'text-red' };

const REASONS: Record<FinanceAction, string[]> = {
  collect: ['Customer paid later', 'Paid at the counter'],
  refund: ['Game ended early', 'Wrong game count', 'Table fault'],
  discount: ['Regular customer', 'Owner approved', 'Table fault'],
  correct: ['Miscounted games', 'Logged by mistake'],
};

const ACTIONS: { kind: FinanceAction; label: string }[] = [
  { kind: 'collect', label: 'Collect' }, { kind: 'refund', label: 'Refund' }, { kind: 'discount', label: 'Discount' }, { kind: 'correct', label: 'Correct' },
];

interface Props { books: WebBooks; logId: string; now: number; onClose: () => void; onChanged: (message: string) => Promise<void> }

/** Manage bill, as on the phone: what was billed and paid, four ledger actions, and the ledger itself. Nothing is overwritten. */
export default function BillDialog({ books, logId, now, onClose, onChanged }: Props) {
  const [action, setAction] = useState<FinanceAction | null>(null);
  const [naming, setNaming] = useState(false);
  const log = books.logs.find(l => l.id === logId);
  if (!log) {
    return <Sheet label="Manage bill" onClose={onClose}><p className="text-[13px] text-textSecondary mb-4">This bill no longer exists.</p><button className="w-full h-11 rounded-md border border-border text-[13px]" onClick={onClose}>Close</button></Sheet>;
  }
  const b = bill(log, books.ledger);
  const status = billStatus(b);
  const entries = books.ledger.filter(e => e.logId === log.id);
  // Each discount row shows what it added, not the running total the ledger stores.
  const steps = discountSteps(entries);
  const day = clubDay(log.timestamp);
  const dayName = day === clubDay(now) ? 'Today' : day === clubDay(now - 86400000) ? 'Yesterday' : dayLabel(day);
  const initialPaid = log.initialPaid ?? log.cashAmount;
  // A Pro club's bills can be adjusted, as on the phone. The website's own (Free) copy is read only.
  const synced = books.mode !== 'legacy';
  const payLater = synced;
  const enabled: Record<FinanceAction, boolean> = { collect: synced && b.due > 0, refund: synced && b.cash > 0, discount: synced && b.sales > 0, correct: synced };

  if (naming) {
    return <CustomerForm initial={log.customer} known={knownCustomers(books.logs)} onClose={onClose} onBack={() => setNaming(false)}
      onSave={async customer => { await saveCustomer(log.id, customer); await onChanged(customer ? `${customer.name} saved on this bill` : 'Name taken off this bill'); setNaming(false); }} />;
  }

  if (action) {
    return <AdjustForm kind={action} log={log} b={b} onClose={onClose} onBack={() => setAction(null)} onSaved={async message => { await onChanged(message); setAction(null); }} />;
  }

  return (
    <Sheet label="Manage bill" onClose={onClose} wide>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <div className="text-[18px] font-bold">{log.tableName} · {log.gameType}</div>
          <div className="text-[12px] text-textSecondary">{dayName}, {clock(log.timestamp)} · {plural(b.games, 'game')} × {rupees(b.rate)}</div>
        </div>
        <span className={`text-[12px] font-semibold ${TONE[status.tone]}`}>● {status.short}</span>
      </div>
      <div className="grid grid-cols-3 gap-2 bg-secondary border border-border rounded-lg p-3 mb-3">
        <Figure label="Billed" value={rupees(b.sales)} />
        <Figure label="Paid" value={rupees(b.cash)} />
        <Figure label="Unpaid" value={rupees(b.due)} tone={b.due ? 'text-amber' : undefined} />
      </div>
      {b.credit > 0 && <p className="text-[12px] text-textSecondary mb-3">{rupees(b.credit)} paid beyond the bill is owed back to the customer.</p>}
      {payLater && (
        <button onClick={() => setNaming(true)} className="w-full flex items-center justify-between gap-3 p-3 mb-3 rounded-lg border border-border text-left hover:bg-secondary cursor-pointer">
          <span className="min-w-0">
            <span className="block text-[14px] font-medium truncate">{log.customer ? log.customer.name : 'No customer name'}</span>
            <span className="block text-[12px] text-textSecondary">{log.customer ? (log.customer.phone || 'No phone number') : b.due > 0 ? 'Add a name to put this on the Dues list' : 'Optional'}</span>
          </span>
          <span className="text-[12px] text-textSecondary whitespace-nowrap">{log.customer ? 'Change' : 'Add name'} ›</span>
        </button>
      )}
      <div className="grid grid-cols-4 gap-2 mb-3">
        {ACTIONS.map(a => (
          <button key={a.kind} disabled={!enabled[a.kind]} onClick={() => setAction(a.kind)} className="h-11 rounded-md border border-border bg-transparent text-[13px] font-medium text-textPrimary hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed">{a.label}</button>
        ))}
      </div>
      {!synced && <p className="text-[12px] text-textSecondary mb-3">This bill is read only.</p>}

      <div className="text-[14px] font-semibold mb-0.5">Ledger</div>
      <div className="text-[12px] text-textSecondary mb-1">Nothing is overwritten. Every change keeps the original log.</div>
      <ul>
        <LedgerLine title="Games logged" sub={`${plural(log.gamesCount, 'game')} × ${rupees(b.rate)} · ${clock(log.timestamp)}`} amount={rupees(log.cashAmount)} />
        {initialPaid > 0 && <LedgerLine title="Paid up front" sub={`Cash · ${clock(log.timestamp)}`} amount={rupees(initialPaid)} tone="text-green" />}
        {entries.map(e => e.action === 'collect' ? <LedgerLine key={e.id} title="Payment collected" sub={`${e.reason || 'Cash'} · ${clock(e.timestamp)}`} amount={rupees(e.amount ?? 0)} tone="text-green" />
          : e.action === 'refund' ? <LedgerLine key={e.id} title="Refund" sub={`${e.reason} · ${clock(e.timestamp)}`} amount={'− ' + rupees(e.amount ?? 0)} tone="text-red" />
          : e.action === 'discount' ? <LedgerLine key={e.id} title="Discount" sub={`${e.reason} · ${clock(e.timestamp)}`} amount={(steps.get(e.id) ?? 0) < 0 ? '+ ' + rupees(-(steps.get(e.id) ?? 0)) : '− ' + rupees(steps.get(e.id) ?? e.amount ?? 0)} tone="text-red" />
          : <LedgerLine key={e.id} title="Games corrected" sub={`${e.reason} · ${clock(e.timestamp)}`} amount={plural(e.gamesCount ?? 0, 'game')} />)}
      </ul>
      <button onClick={onClose} className="w-full h-11 mt-4 rounded-md border border-border bg-transparent text-[13px] text-textSecondary hover:bg-secondary">Close</button>
    </Sheet>
  );
}

const Figure = ({ label, value, tone }: { label: string; value: string; tone?: string }) =>
  <div><div className="text-[11px] text-textSecondary">{label}</div><div className={`text-[16px] font-semibold tabular-nums ${tone ?? ''}`}>{value}</div></div>;

const LedgerLine = ({ title, sub, amount, tone }: { title: string; sub: string; amount: string; tone?: string }) => (
  <li className="flex items-center gap-3 py-2.5 border-b border-border last:border-b-0">
    <div className="flex-1 min-w-0"><div className="text-[13px] font-medium">{title}</div><div className="text-[12px] text-textSecondary break-words">{sub}</div></div>
    <div className={`font-semibold tabular-nums whitespace-nowrap ${tone ?? ''}`}>{amount}</div>
  </li>
);

/** Who owes a bill: name (needed) and phone (optional). Also used on the Dues page to change a person's details. */
export function CustomerForm({ initial, title, known = [], onClose, onBack, onSave }: {
  initial?: Customer; title?: string; known?: readonly Customer[]; onClose: () => void; onBack: () => void; onSave: (customer: Customer | null) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (customer: Customer | null) => {
    setBusy(true); setError('');
    try { await onSave(customer); } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : 'Could not save. Try again.'); setBusy(false); }
  };
  const save = () => {
    let customer: Customer;
    try { customer = cleanCustomer({ name, phone }); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Enter the customer’s name.'); return; }
    void run(customer);
  };
  const heading = title ?? (initial ? 'Change customer' : 'Who owes this?');
  const field = 'w-full h-11 px-3 rounded-md border border-border bg-secondary outline-none focus:border-green text-[14px]';
  return (
    <Sheet label={heading} onClose={busy ? () => {} : onClose}>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div><div className="text-[18px] font-bold">{heading}</div><div className="text-[12px] text-textSecondary">The name shows on the Dues list until the bill is paid.</div></div>
        <button disabled={busy} onClick={onBack} className="text-[13px] text-textSecondary hover:text-textPrimary">Back</button>
      </div>
      <form onSubmit={event => { event.preventDefault(); save(); }}>
        <label className="block mb-3"><span className="block text-[12px] text-textSecondary mb-1">Customer name (needed)</span>
          <input aria-label="Customer name" list={known.length ? 'bill-known-customers' : undefined} autoComplete="off" maxLength={60} value={name} disabled={busy} className={field}
            onChange={e => { const value = e.target.value; setName(value); setError(''); const match = known.find(c => c.name.toLowerCase() === value.trim().toLowerCase()); if (match?.phone && !phone) setPhone(match.phone); }} /></label>
        {known.length > 0 && <datalist id="bill-known-customers">{known.map(c => <option key={(c.phone ?? '') + c.name} value={c.name}>{c.phone ?? ''}</option>)}</datalist>}
        <label className="block mb-3"><span className="block text-[12px] text-textSecondary mb-1">Phone number (optional)</span>
          <input aria-label="Customer phone number" type="tel" inputMode="tel" autoComplete="off" maxLength={20} placeholder="03XX XXXXXXX" value={phone} disabled={busy} onChange={e => { setPhone(e.target.value); setError(''); }} className={field} /></label>
        {error && <p role="alert" className="mb-3 rounded-md bg-red/10 text-red text-[13px] px-3 py-2">{error}</p>}
        <button disabled={busy} className="w-full h-12 rounded-md bg-green text-onAccent text-[14px] font-semibold disabled:opacity-60 mb-2">{busy ? 'Saving…' : 'Save'}</button>
      </form>
      {initial && <button disabled={busy} onClick={() => void run(null)} className="w-full h-10 rounded-md border border-border text-[13px] text-textSecondary hover:bg-secondary">Take the name off</button>}
    </Sheet>
  );
}

/** One form for all four ledger actions. Every action but Collect needs a reason, and each is saved as a new ledger entry. */
function AdjustForm({ kind, log, b, onClose, onBack, onSaved }: {
  kind: FinanceAction; log: WebBooks['logs'][number]; b: Bill; onClose: () => void; onBack: () => void; onSaved: (message: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState(kind === 'collect' ? String(b.due) : kind === 'refund' ? String(b.cash) : '');
  const [games, setGames] = useState(b.games);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const n = Number(amount.replace(/\D/g, '')) || 0;
  const name = `${log.tableName} · ${log.gameType}`;
  const copy = {
    collect: { title: 'Collect payment', sub: `${name} · ${rupees(b.due)} unpaid`, label: 'Amount collected', hint: n === b.due ? 'Full unpaid amount' : `Up to ${rupees(b.due)}`, cta: `Record ${rupees(n)} collected`, done: 'Payment recorded' },
    refund: { title: 'Refund', sub: `${name} · ${rupees(b.cash)} paid so far`, label: 'Refund amount', hint: `Up to ${rupees(b.cash)}`, cta: `Record ${rupees(n)} refund`, done: 'Refund recorded' },
    discount: { title: 'Apply discount', sub: `Bill is ${rupees(b.sales)} · ${rupees(b.due)} unpaid`, label: 'Discount amount', hint: `New bill: ${rupees(Math.max(0, b.sales - n))}`, cta: `Apply ${rupees(n)} discount`, done: 'Discount applied' },
    correct: { title: 'Correct games count', sub: `Logged as ${plural(log.gamesCount, 'game')} × ${rupees(b.rate)}`, label: '', hint: '', cta: 'Save correction', done: 'Game count corrected' },
  }[kind];

  const save = async () => {
    const why = reason.trim();
    if (kind !== 'collect' && why.length < 3) { setError('Enter a reason of at least 3 characters.'); return; }
    if (kind !== 'correct') {
      if (n < 1) { setError('Enter an amount greater than zero.'); return; }
      if (kind === 'collect' && n > b.due) { setError(`You can collect at most ${rupees(b.due)}.`); return; }
      if (kind === 'refund' && n > b.cash) { setError(`You can refund at most ${rupees(b.cash)}.`); return; }
      if (kind === 'discount' && n > b.sales) { setError(`The discount can't be more than the bill (${rupees(b.sales)}).`); return; }
    } else if (games === b.games) { setError('Change the number of games first.'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/club/finance', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // The ledger stores the total discount, so a new discount is added to any earlier one.
        body: JSON.stringify({ logId: log.id, action: kind, reason: why, ...(kind === 'correct' ? { gamesCount: games } : { amount: kind === 'discount' ? b.discount + n : n }) }),
      });
      const json = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(json.error || 'Could not save. Try again.');
      await onSaved(copy.done);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : 'Could not save. Try again.');
      setBusy(false);
    }
  };

  return (
    <Sheet label={copy.title} onClose={busy ? () => {} : onClose}>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div><div className="text-[18px] font-bold">{copy.title}</div><div className="text-[12px] text-textSecondary">{copy.sub}</div></div>
        <button disabled={busy} onClick={onBack} className="text-[13px] text-textSecondary hover:text-textPrimary">Back</button>
      </div>
      {kind === 'correct' ? (
        <div className="flex items-center justify-between bg-secondary border border-border rounded-lg p-3 mb-3">
          <div><div className="text-[14px] font-semibold">Games played</div><div className="text-[12px] text-textSecondary">Bill changes from {rupees(b.sales)} to {rupees(Math.max(0, games * b.rate - b.discount))}</div></div>
          <div className="flex items-center gap-3">
            <button aria-label="Fewer games" disabled={busy || games <= 0} onClick={() => { setGames(g => Math.max(0, g - 1)); setError(''); }} className="w-9 h-9 rounded-md border border-border text-[20px] disabled:opacity-40">−</button>
            <span aria-live="polite" className="min-w-[28px] text-center text-[22px] font-bold tabular-nums">{games}</span>
            <button aria-label="More games" disabled={busy || games >= 1000} onClick={() => { setGames(g => Math.min(1000, g + 1)); setError(''); }} className="w-9 h-9 rounded-md border border-border text-[20px] disabled:opacity-40">+</button>
          </div>
        </div>
      ) : (
        <label className="block mb-3">
          <span className="block text-[12px] text-textSecondary mb-1">{copy.label}</span>
          <span className="flex items-center gap-2 h-11 px-3 rounded-md border border-border bg-secondary focus-within:border-green">
            <span className="text-textSecondary text-[13px]">Rs</span>
            <input aria-label={copy.label} inputMode="numeric" autoComplete="off" value={amount} placeholder="0" disabled={busy} onChange={e => { setAmount(e.target.value.replace(/\D/g, '').slice(0, 7)); setError(''); }} className="flex-1 bg-transparent outline-none text-[15px]" />
          </span>
          <span className="block text-[12px] text-textSecondary mt-1">{copy.hint}</span>
        </label>
      )}
      <label className="block mb-2">
        <span className="block text-[12px] text-textSecondary mb-1">{kind === 'collect' ? 'Note (optional)' : 'Reason (required)'}</span>
        <input aria-label="Reason" autoComplete="off" maxLength={300} value={reason} disabled={busy} onChange={e => { setReason(e.target.value); setError(''); }} className="w-full h-11 px-3 rounded-md border border-border bg-secondary outline-none focus:border-green text-[14px]" />
      </label>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {REASONS[kind].map(chip => <button key={chip} disabled={busy} onClick={() => { setReason(chip); setError(''); }} className="h-8 px-3 rounded-full border border-border text-[12px] text-textPrimary hover:bg-secondary">{chip}</button>)}
      </div>
      <p className="text-[12px] text-textSecondary mb-3">Saved as a new ledger entry. The original log is kept.</p>
      {error && <p role="alert" className="mb-3 rounded-md bg-red/10 text-red text-[13px] px-3 py-2">{error}</p>}
      <button disabled={busy} onClick={() => { void save(); }} className="w-full h-12 rounded-md bg-green text-onAccent text-[14px] font-semibold disabled:opacity-60">{busy ? 'Saving…' : copy.cta}</button>
    </Sheet>
  );
}
