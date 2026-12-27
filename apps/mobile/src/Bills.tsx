import { useState, type ReactNode } from 'react';
import { accountingReport, bill, clubDay, clubTimeZone, dayStart, type Bill } from '../../../src/core/accounting';
import type { ClubLog, ClubRepository, ClubSnapshot } from './club-repository';
import Calendar, { dayLabel } from './Calendar';
import { rupees } from './TableBoard';
import { CustomerFields, Minus, Plus, Sheet } from './TableSheets';
import { cleanCustomer, type Customer } from '../../../src/core/customer';
import { duesList, knownCustomers } from '../../../src/core/dues';
import { discountSteps } from '../../../src/core/ledger-view';

const Icon = ({ size = 22, color, children }: { size?: number; color?: string; children: ReactNode }) =>
  <svg style={{ flex: 'none' }} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const GREEN = '#2FCB5E';
const CashIcon = ({ size }: { size?: number }) => <Icon size={size} color={GREEN}><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></Icon>;
const UndoIcon = ({ size }: { size?: number }) => <Icon size={size} color={GREEN}><path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/></Icon>;
const TagIcon = ({ size }: { size?: number }) => <Icon size={size} color={GREEN}><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1"/></Icon>;
const PencilIcon = ({ size }: { size?: number }) => <Icon size={size} color={GREEN}><path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/></Icon>;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const peopleText = (n: number) => n === 1 ? '1 person' : `${n} people`;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: clubTimeZone });
// Same wording as the owner report on the website: a bill with some money paid and some still owed is "Part paid".
const status = (b: Bill) => b.due > 0
  ? b.cash > 0 ? { cls: 'unpaid', text: `Part paid · ${rupees(b.due)} unpaid`, short: 'Part paid' } : { cls: 'unpaid', text: `${rupees(b.due)} unpaid`, short: 'Unpaid' }
  : b.refunded > 0 ? { cls: 'refunded', text: 'Refunded', short: 'Refunded' } : { cls: 'paid', text: 'Paid', short: 'Paid' };
const Status = ({ cls, children }: { cls: string; children: ReactNode }) => <span className={'st ' + cls}><i/>{children}</span>;
const errorText = (cause: unknown) => cause instanceof Error && cause.message ? cause.message : 'Could not save. Try again.';

/** Log history: one day at a time, with that day's totals and one row per bill. */
export function HistoryScreen({ data, now, onOpenBill, onGoTables, onOpenDues }: {
  data: ClubSnapshot; now: number; onOpenBill: (logId: string) => void; onGoTables: () => void; onOpenDues: () => void;
}) {
  const dues = duesList(data);
  const owing = dues.people.length + (dues.unnamed.bills.length ? 1 : 0);
  const [pick, setPick] = useState<'today' | 'yesterday' | 'date'>('today');
  const [picked, setPicked] = useState('');
  const [calendar, setCalendar] = useState(false);
  const today = clubDay(now), yesterday = clubDay(now - 86400000);
  const day = pick === 'today' ? today : pick === 'yesterday' ? yesterday : picked;
  const bills = data.logs.filter(log => clubDay(log.timestamp) === day).map(log => ({ log, b: bill(log, data.ledger) }));
  const report = accountingReport(data, dayStart(day), dayStart(day) + 86400000, now);
  const label = pick === 'today' ? 'Today' : pick === 'yesterday' ? 'Yesterday' : dayLabel(day);
  return <div className="pg" role="region" aria-label="Log history">
    <div className="pg-head"><h1>Log history</h1><span className="pg-meta">{label} · {plural(bills.length, 'bill')}</span></div>
    <button className="bill-row" onClick={onOpenDues} aria-label={dues.total ? `Dues: ${rupees(dues.total)} still to be paid` : 'Dues: nobody owes anything'}>
      <span className="bill-main">
        <span className="bill-title">Dues</span>
        <span className="bill-sub">{dues.total ? [dues.people.length ? peopleText(dues.people.length) : '', dues.unnamed.bills.length ? `${plural(dues.unnamed.bills.length, 'bill')} with no name` : ''].filter(Boolean).join(' · ') : 'Nobody owes anything'}</span>
      </span>
      <span className={'bill-amt' + (dues.total ? ' amber' : '')}>{owing ? rupees(dues.total) : ''}</span>
      <Icon size={18} color="#A0A0A0"><path d="M9 6l6 6-6 6"/></Icon>
    </button>
    <div className="chips" role="group" aria-label="Day">
      <button className={'chip' + (pick === 'today' ? ' on' : '')} aria-pressed={pick === 'today'} onClick={() => setPick('today')}><span>Today</span></button>
      <button className={'chip' + (pick === 'yesterday' ? ' on' : '')} aria-pressed={pick === 'yesterday'} onClick={() => setPick('yesterday')}><span>Yesterday</span></button>
      <button className={'chip' + (pick === 'date' ? ' on' : '')} aria-pressed={pick === 'date'} onClick={() => setCalendar(true)}>
        <span><Icon size={16}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></Icon>{pick === 'date' ? dayLabel(picked) : 'Pick date'}</span>
      </button>
    </div>
    <div className="sum" aria-label={`Totals for ${label}`}>
      <div><div className="sum-l">Net sales</div><div className="sum-v">{rupees(report.sales)}</div></div>
      <div><div className="sum-l">Net cash</div><div className="sum-v">{rupees(report.cash)}</div></div>
      <div><div className="sum-l">Unpaid</div><div className={'sum-v' + (report.due ? ' amber' : '')}>{rupees(report.due)}</div></div>
      <div><div className="sum-l">Refund credit</div><div className="sum-v">{rupees(report.credit)}</div></div>
    </div>
    {bills.length === 0
      ? <div className="empty-hist">
        <span className="empty-hist-mark"><Icon size={30} color="#A0A0A0"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></Icon></span>
        <h2>{pick === 'today' ? 'No bills yet today' : `No bills on ${label}`}</h2>
        <p>{pick === 'today' ? 'When you log games on a table, the bill shows up here. You can fix payments and counts from each bill.' : 'Nothing was logged on this day. Try another date.'}</p>
        {pick === 'today' && <button className="cc-primary" onClick={onGoTables}>Go to Live tables</button>}
      </div>
      : bills.map(({ log, b }) => {
        const s = status(b);
        return <button key={log.id} className="bill-row" onClick={() => onOpenBill(log.id)}>
          <span className="bill-main">
            <span className="bill-title">{log.tableName} · {log.gameType}</span>
            <span className="bill-sub">{plural(b.games, 'game')} · {clock(log.timestamp)}{log.loggedBy ? ` · ${log.loggedBy.name}` : ''}{log.customer ? ` · for ${log.customer.name}` : ''}</span>
            <Status cls={s.cls}>{s.text}</Status>
          </span>
          <span className="bill-amt">{rupees(b.sales)}</span>
          <Icon size={18} color="#A0A0A0"><path d="M9 6l6 6-6 6"/></Icon>
        </button>;
      })}
    {calendar && <Calendar mode="day" title="Pick a date" initialFrom={picked || today} initialTo={picked || today} maxDay={today} applyLabel="Show this day"
      onClose={() => setCalendar(false)}
      onApply={from => { setPicked(from); setPick(from === today ? 'today' : from === yesterday ? 'yesterday' : 'date'); setCalendar(false); }}/>}
  </div>;
}

type Kind = 'collect' | 'refund' | 'discount' | 'correct';
const reasonChips: Record<Kind, string[]> = {
  collect: ['Customer paid later', 'Paid at the counter'],
  refund: ['Game ended early', 'Wrong game count', 'Table fault'],
  discount: ['Regular customer', 'Owner approved', 'Table fault'],
  correct: ['Miscounted games', 'Logged by mistake'],
};

/** Manage bill: what was billed and paid, four ledger actions, and the ledger itself. Nothing is overwritten. */
export function BillScreen({ data, logId, canAdjust, repository, now, onBack, onSaved, onToast }: {
  data: ClubSnapshot; logId: string; canAdjust: boolean; repository: ClubRepository; now: number;
  onBack: () => void; onSaved: () => Promise<void>; onToast: (message: string) => void;
}) {
  const [sheet, setSheet] = useState<Kind | null>(null);
  const [naming, setNaming] = useState(false);
  const log = data.logs.find(l => l.id === logId);
  if (!log) return <div className="pg g14"><div className="bill-bar"><BackButton onBack={onBack}/><div className="bill-bar-title">Manage bill</div></div><p className="pg-meta">This bill no longer exists.</p></div>;
  const b = bill(log, data.ledger);
  const s = status(b);
  const entries = (data.ledger ?? []).filter(e => e.logId === log.id);
  // Each discount row shows what it added, not the running total the ledger stores.
  const steps = discountSteps(entries);
  const dayName = clubDay(log.timestamp) === clubDay(now) ? 'Today' : clubDay(log.timestamp) === clubDay(now - 86400000) ? 'Yesterday' : dayLabel(clubDay(log.timestamp));
  const initialPaid = log.initialPaid ?? log.cashAmount;
  const actions: { kind: Kind; label: string; icon: ReactNode; enabled: boolean }[] = [
    { kind: 'collect', label: 'Collect', icon: <CashIcon/>, enabled: b.due > 0 },
    { kind: 'refund', label: 'Refund', icon: <UndoIcon/>, enabled: canAdjust && b.cash > 0 },
    { kind: 'discount', label: 'Discount', icon: <TagIcon/>, enabled: canAdjust && b.sales > 0 },
    { kind: 'correct', label: 'Correct', icon: <PencilIcon/>, enabled: canAdjust },
  ];
  return <div className="pg g14" role="region" aria-label="Manage bill">
    <div className="bill-bar"><BackButton onBack={onBack}/><div className="bill-bar-title">Manage bill</div></div>
    <div className="bill-card">
      <div className="bill-card-top">
        <div><div className="bill-title">{log.tableName} · {log.gameType}</div><div className="pg-meta">{dayName}, {clock(log.timestamp)} · {plural(b.games, 'game')} × {rupees(b.rate)}</div></div>
        <Status cls={s.cls}>{s.short}</Status>
      </div>
      <div className="bill-nums">
        <div><div className="pg-meta">Billed</div><div className="bn-v">{rupees(b.sales)}</div></div>
        <div><div className="pg-meta">Paid</div><div className="bn-v">{rupees(b.cash)}</div></div>
        <div><div className="pg-meta">Unpaid</div><div className={'bn-v' + (b.due ? ' amber' : '')}>{rupees(b.due)}</div></div>
      </div>
      {b.credit > 0 && <div className="pg-meta">{rupees(b.credit)} paid beyond the bill is owed back to the customer.</div>}
    </div>
    <div className="set-list">
      <button className="set-row" onClick={() => setNaming(true)}>
        <Icon color="#A0A0A0"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></Icon>
        <span className="set-row-t"><span>{log.customer ? log.customer.name : 'No customer name'}</span>
          <small>{log.customer ? (log.customer.phone || 'No phone number') : b.due > 0 ? 'Add a name to put this on the Dues list' : 'Optional'}</small></span>
        <Icon size={18} color="#A0A0A0"><path d="M9 6l6 6-6 6"/></Icon>
      </button>
    </div>
    <div className="bill-acts">
      {actions.map(a => <button key={a.kind} className="bill-act" disabled={!a.enabled} onClick={() => setSheet(a.kind)}>{a.icon}{a.label}</button>)}
    </div>
    <div className="ledger">
      <h2>Ledger</h2>
      <div className="pg-meta ledger-note">Nothing is overwritten. Every change keeps the original log.</div>
      <LedgerRow icon={<Icon size={18}><path d="M12 5v14M5 12h14"/></Icon>} title="Games logged" sub={`${plural(log.gamesCount, 'game')} × ${rupees(b.rate)} · ${clock(log.timestamp)}`} amount={rupees(log.cashAmount)}/>
      {initialPaid > 0 && <LedgerRow icon={<CashIcon size={18}/>} title="Paid up front" sub={`Cash · ${clock(log.timestamp)}`} amount={rupees(initialPaid)} tone="green"/>}
      {entries.map(e => e.action === 'collect' ? <LedgerRow key={e.id} icon={<CashIcon size={18}/>} title="Payment collected" sub={`${e.reason || 'Cash'} · ${clock(e.timestamp)}`} amount={rupees(e.amount ?? 0)} tone="green"/>
        : e.action === 'refund' ? <LedgerRow key={e.id} icon={<UndoIcon size={18}/>} title="Refund" sub={`${e.reason} · ${clock(e.timestamp)}`} amount={'− ' + rupees(e.amount ?? 0)} tone="coral"/>
        : e.action === 'discount' ? <LedgerRow key={e.id} icon={<TagIcon size={18}/>} title="Discount" sub={`${e.reason} · ${clock(e.timestamp)}`} amount={(steps.get(e.id) ?? 0) < 0 ? '+ ' + rupees(-(steps.get(e.id) ?? 0)) : '− ' + rupees(steps.get(e.id) ?? e.amount ?? 0)} tone="coral"/>
        : <LedgerRow key={e.id} icon={<PencilIcon size={18}/>} title="Games corrected" sub={`${e.reason} · ${clock(e.timestamp)}`} amount={plural(e.gamesCount ?? 0, 'game')}/>)}
    </div>
    {sheet && <LedgerSheet kind={sheet} log={log} b={b} repository={repository} onClose={() => setSheet(null)}
      onSaved={async message => { await onSaved(); setSheet(null); onToast(message); }}/>}
    {naming && <CustomerSheet initial={log.customer} known={knownCustomers(data.logs)} onClose={() => setNaming(false)}
      onSave={async customer => { await repository.setCustomer(log.id, customer); await onSaved(); setNaming(false); onToast(customer ? `${customer.name} saved on this bill` : 'Name taken off this bill'); }}/>}
  </div>;
}

/** Put a customer's name (and phone) on a bill, change it, or take it off. */
export function CustomerSheet({ initial, known, title, onSave, onClose }: {
  initial?: Customer; known: readonly Customer[]; title?: string; onSave: (customer: Customer | null) => Promise<void>; onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (customer: Customer | null) => {
    setBusy(true); setError('');
    try { await onSave(customer); } catch (cause) { setError(errorText(cause)); setBusy(false); }
  };
  const save = () => {
    let customer: Customer;
    try { customer = cleanCustomer({ name, phone }); } catch (cause) { setError(errorText(cause)); return; }
    void run(customer);
  };
  const heading = title ?? (initial ? 'Change customer' : 'Who owes this?');
  return <Sheet label={heading} onClose={busy ? () => {} : onClose}>
    <div className="cc-row"><div><h2>{heading}</h2><div className="cc-sub">The name shows on the Dues list until the bill is paid.</div></div><button className="cc-cancel" disabled={busy} onClick={onClose}>Cancel</button></div>
    <CustomerFields idPrefix="bill" name={name} phone={phone} known={known} disabled={busy} onName={v => { setName(v); setError(''); }} onPhone={v => { setPhone(v); setError(''); }}/>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
    {initial && <button className="cc-outline" disabled={busy} onClick={() => void run(null)}>Take the name off</button>}
  </Sheet>;
}

const BackButton = ({ onBack }: { onBack: () => void }) =>
  <button className="bill-back" aria-label="Back" onClick={onBack}><Icon size={24}><path d="M15 6l-6 6 6 6"/></Icon></button>;

function LedgerRow({ icon, title, sub, amount, tone }: { icon: ReactNode; title: string; sub: string; amount: string; tone?: 'green' | 'coral' }) {
  return <div className="led-row"><span className="led-ic">{icon}</span><div className="led-main"><div className="led-t">{title}</div><div className="led-s">{sub}</div></div><div className={'led-amt' + (tone ? ' ' + tone : '')}>{amount}</div></div>;
}

/** One sheet for all four ledger actions. Every action needs a reason and is saved as a new ledger entry. */
function LedgerSheet({ kind, log, b, repository, onClose, onSaved }: {
  kind: Kind; log: ClubLog; b: Bill; repository: ClubRepository; onClose: () => void; onSaved: (message: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState(kind === 'collect' ? String(b.due) : kind === 'refund' ? String(b.cash) : '');
  const [games, setGames] = useState(b.games);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const n = Number(amount.replace(/\D/g, '')) || 0;
  const name = `${log.tableName} · ${log.gameType}`;
  const newBill = kind === 'correct' ? games * b.rate - b.discount : b.sales - n;
  const copy = {
    collect: { title: 'Collect payment', sub: `${name} · ${rupees(b.due)} unpaid`, label: 'Amount collected', hint: n === b.due ? 'Full unpaid amount' : `Up to ${rupees(b.due)}`, cta: `Record ${rupees(n)} collected`, done: 'Payment recorded' },
    refund: { title: 'Refund', sub: `${name} · ${rupees(b.cash)} paid so far`, label: 'Refund amount', hint: `Up to ${rupees(b.cash)}`, cta: `Record ${rupees(n)} refund`, done: 'Refund recorded' },
    discount: { title: 'Apply discount', sub: `Bill is ${rupees(b.sales)} · ${rupees(b.due)} unpaid`, label: 'Discount amount', hint: `New bill: ${rupees(Math.max(0, b.sales - n))}`, cta: `Apply ${rupees(n)} discount`, done: 'Discount applied' },
    correct: { title: 'Correct games count', sub: `Logged as ${plural(log.gamesCount, 'game')} × ${rupees(b.rate)}`, label: '', hint: '', cta: 'Save correction', done: 'Game count corrected' },
  }[kind];

  const save = async () => {
    const why = reason.trim();
    if (why.length < 3) { setError('Enter a reason of at least 3 characters.'); return; }
    if (kind !== 'correct') {
      if (n < 1) { setError('Enter an amount greater than zero.'); return; }
      if (kind === 'collect' && n > b.due) { setError(`You can collect at most ${rupees(b.due)}.`); return; }
      if (kind === 'refund' && n > b.cash) { setError(`You can refund at most ${rupees(b.cash)}.`); return; }
      if (kind === 'discount' && n > b.sales) { setError(`The discount can't be more than the bill (${rupees(b.sales)}).`); return; }
    } else if (games === b.games) { setError('Change the number of games first.'); return; }
    setBusy(true); setError('');
    try {
      // The ledger stores the total discount, so a new discount is added to any earlier one.
      await repository.finance(log.id, kind, kind === 'correct' ? games : kind === 'discount' ? b.discount + n : n, why);
      await onSaved(copy.done);
    } catch (cause) { setError(errorText(cause)); setBusy(false); }
  };

  return <Sheet label={copy.title} onClose={onClose}>
    <div className="cc-row"><div><h2>{copy.title}</h2><div className="cc-sub">{copy.sub}</div></div><button className="cc-cancel" disabled={busy} onClick={onClose}>Cancel</button></div>
    {kind === 'correct'
      ? <div className="cc-stepper-card">
        <div><b>Games played</b><small>Bill changes from {rupees(b.sales)} to {rupees(Math.max(0, newBill))}</small></div>
        <div className="cc-stepper">
          <button aria-label="Fewer games" disabled={busy || games <= 0} onClick={() => { setGames(g => Math.max(0, g - 1)); setError(''); }}><Minus/></button>
          <span aria-live="polite">{games}</span>
          <button aria-label="More games" disabled={busy || games >= 999} onClick={() => { setGames(g => Math.min(999, g + 1)); setError(''); }}><Plus/></button>
        </div>
      </div>
      : <label className="cc-field"><span>{copy.label}</span>
        <span className="cc-field-box"><span>Rs</span><input aria-label={copy.label} inputMode="numeric" autoComplete="off" value={amount} placeholder="0" disabled={busy} onChange={e => { setAmount(e.target.value.replace(/\D/g, '').slice(0, 7)); setError(''); }}/></span>
        <span>{copy.hint}</span></label>}
    <label className="cc-field"><span>Reason (required)</span>
      <span className="cc-field-box"><input aria-label="Reason" autoComplete="off" maxLength={300} value={reason} disabled={busy} onChange={e => { setReason(e.target.value); setError(''); }}/></span></label>
    <div className="cc-chips">{reasonChips[kind].map(chip => <button key={chip} disabled={busy} onClick={() => { setReason(chip); setError(''); }}><span>{chip}</span></button>)}</div>
    <div className="cc-help">Saved as a new ledger entry. The original log is kept.</div>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy} onClick={() => { void save(); }}>{busy ? 'Saving…' : copy.cta}</button>
  </Sheet>;
}
