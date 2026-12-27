import { useState, type ReactNode } from 'react';
import DialogFrame from '../../../src/components/club/DialogFrame';
import { GAME_TYPES, type GameType } from '../../../src/lib/constants';
import { formatTimer } from '../../../src/core/timer';
import { cleanCustomer, customerKey, type Customer } from '../../../src/core/customer';
import { rupees, sessionRate, tableClock, type BoardTable } from './TableBoard';

const MAX_GAMES = 99;
const errorText = (cause: unknown, fallback: string) => cause instanceof Error && cause.message ? cause.message : fallback;

export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return <DialogFrame title={label} onClose={onClose}><div className="cc-sheet"><span className="cc-handle" aria-hidden/>{children}</div></DialogFrame>;
}
const Play = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>;
export const Minus = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/></svg>;
export const Plus = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>;

/** Start a table: pick a game type, the timer starts at once. */
export function StartSheet({ table, durations, start, onClose }: {
  table: BoardTable; durations: Record<string, number>;
  start: (tableId: string, gameType: GameType) => Promise<unknown>; onClose: (started?: boolean) => void;
}) {
  const [picked, setPicked] = useState<GameType>(GAME_TYPES.includes('Full Frame' as GameType) ? 'Full Frame' as GameType : GAME_TYPES[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true); setError('');
    try { await start(table.id, picked); onClose(true); }
    catch (cause) { setError(errorText(cause, 'Could not start the table. Try again.')); setBusy(false); }
  };
  return <Sheet label={`Start ${table.name}`} onClose={() => onClose()}>
    <div className="cc-row mid"><h2>Start {table.name}</h2><button className="cc-cancel" disabled={busy} onClick={() => onClose()}>Cancel</button></div>
    <p className="cc-help">Choose a game type. The timer starts at once.</p>
    <div className="cc-games" role="radiogroup" aria-label="Game type">
      {GAME_TYPES.map(name => {
        const on = picked === name;
        return <button key={name} role="radio" aria-checked={on} className={'cc-game' + (on ? ' on' : '')} disabled={busy} onClick={() => setPicked(name)}>
          <span className="cc-radio" aria-hidden>{on && <span/>}</span>
          <span className="cc-game-main"><b>{name}</b><small>{Math.round((durations[name] ?? 600) / 60)} min</small></span>
          <span className="cc-game-rate">{rupees(table.rates?.[name] ?? 0)}</span>
        </button>;
      })}
    </div>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy} onClick={() => { void go(); }}><Play/>{busy ? 'Starting…' : `Start ${picked}`}</button>
  </Sheet>;
}

/**
 * Who owes a bill: name (needed) and phone (optional). Typing a name someone was written down as before offers it, and picking it
 * fills in their phone, so the same person is not split in two on the Dues list.
 */
export function CustomerFields({ name, phone, onName, onPhone, known = [], disabled, idPrefix }: {
  name: string; phone: string; onName: (value: string) => void; onPhone: (value: string) => void;
  known?: readonly Customer[]; disabled?: boolean; idPrefix: string;
}) {
  const pick = (value: string) => {
    onName(value);
    const match = known.find(c => c.name.toLowerCase() === value.trim().toLowerCase());
    if (match?.phone && !phone) onPhone(match.phone);
  };
  return <>
    <label className="cc-field"><span>Customer name (needed)</span>
      <span className="cc-field-box"><input aria-label="Customer name" list={known.length ? idPrefix + '-known' : undefined} autoComplete="off" autoCapitalize="words" maxLength={60} value={name} disabled={disabled} onChange={e => pick(e.target.value)}/></span></label>
    {known.length > 0 && <datalist id={idPrefix + '-known'}>{known.map(c => <option key={customerKey(c)} value={c.name}>{c.phone ?? ''}</option>)}</datalist>}
    <label className="cc-field"><span>Phone number (optional)</span>
      <span className="cc-field-box"><input aria-label="Customer phone number" type="tel" inputMode="tel" autoComplete="off" maxLength={20} placeholder="03XX XXXXXXX" value={phone} disabled={disabled} onChange={e => onPhone(e.target.value)}/></span></label>
  </>;
}

/** Bill the games played, record paid-in-full or pay-later, and close the table (or go straight on to another game type on it). */
export function LogSheet({ table, durations, now, log, startNext, discount: saveDiscount, customers, onClose, onLogged, onStop }: {
  table: BoardTable; durations: Record<string, number>; now: number;
  log: (sessionId: string, gamesCount: number, paidAmount?: number, customer?: Customer) => Promise<{ id: string }>;
  /** Saves a discount on the bill just logged. Only passed to people who may discount (owner and manager). */
  discount?: (logId: string, amount: number, reason: string) => Promise<unknown>;
  /** Starts the next game on this table once these games are billed, so a customer can play 10 Ball, then 6 Ball, without a gap. */
  startNext?: (gameType: GameType) => Promise<unknown>;
  /** People already on the club's bills, offered while typing a name. */
  customers?: readonly Customer[];
  onClose: () => void; onLogged: (customer?: Customer, next?: { gameType: GameType; started: boolean }, discountMissed?: boolean) => void; onStop: () => void;
}) {
  const [next, setNext] = useState<GameType | null>(null);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountText, setDiscountText] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [games, setGames] = useState(1);
  const [paidNow, setPaidNow] = useState(true);
  // Pay later can still take part of the bill now (as on the website); left empty, nothing is paid now.
  const [partText, setPartText] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rate = sessionRate(table);
  const charge = rate * games;
  const off = saveDiscount && discountOpen ? Math.min(Number(discountText || '0'), charge) : 0;
  // What the customer pays: the charge less any discount. "Paid in full" means this amount.
  const bill = charge - off;
  const clock = tableClock(table, durations, now);
  // Money left to pay goes on the Dues list under a person's name, so a name is needed for Pay later (nothing is owed on a free game).
  const part = paidNow ? bill : Math.min(Number(partText || '0'), bill);
  const owes = !paidNow && bill - part > 0;
  const save = async () => {
    if (!table.sessionId) return;
    if (off > 0 && discountReason.trim().length < 3) { setError('Enter a reason for the discount (at least 3 characters).'); return; }
    if (discountOpen && Number(discountText || '0') > charge) { setError(`The discount can't be more than the bill (${rupees(charge)}).`); return; }
    if (!paidNow && Number(partText || '0') > bill) { setError(`Paid now can't be more than the bill (${rupees(bill)}).`); return; }
    let customer: Customer | undefined;
    if (owes) {
      try { customer = cleanCustomer({ name: customerName, phone: customerPhone }); }
      catch (cause) { setError(errorText(cause, 'Enter the customer’s name.')); return; }
    }
    setBusy(true); setError('');
    let logId: string;
    try { logId = (await log(table.sessionId, games, part, customer)).id; }
    catch (cause) { setError(errorText(cause, 'Could not record games. Try again.')); setBusy(false); return; }
    // The discount is the bill's own Discount, saved straight after it. If it fails the bill stays; it can be added from History.
    const discountMissed = off > 0 && !!saveDiscount && !(await saveDiscount(logId, off, discountReason.trim()).then(() => true, () => false));
    // The bill is saved either way; if the next game cannot start, the table is simply free to start by hand.
    let started: { gameType: GameType; started: boolean } | undefined;
    if (next && startNext) started = { gameType: next, started: await startNext(next).then(() => true, () => false) };
    onLogged(customer, started, discountMissed); onClose();
  };
  return <Sheet label={`Log games for ${table.name}`} onClose={onClose}>
    <div className="cc-row mid">
      <div><h2>{table.name} · {table.type}</h2>
        {clock?.isOvertime ? <div className="cc-note amber">Over time by {formatTimer(clock.remaining)}</div>
          : clock ? <div className="cc-note">{formatTimer(clock.remaining)} left</div> : null}</div>
      <button className="cc-cancel" disabled={busy} onClick={onClose}>Cancel</button>
    </div>
    <div className="cc-stepper-card">
      <div><b>Games played</b><small>{rupees(rate)} per game</small></div>
      <div className="cc-stepper">
        <button aria-label="Fewer games" disabled={busy || games <= 1} onClick={() => setGames(g => Math.max(1, g - 1))}><Minus/></button>
        <span aria-live="polite">{games}</span>
        <button aria-label="More games" disabled={busy || games >= MAX_GAMES} onClick={() => setGames(g => Math.min(MAX_GAMES, g + 1))}><Plus/></button>
      </div>
    </div>
    {saveDiscount && (!discountOpen
      ? <button className="cc-link" disabled={busy} onClick={() => setDiscountOpen(true)}>+ Add a discount</button>
      : <div className="cc-paid">
        <div className="cc-row mid"><div className="cc-help">Discount</div><button className="cc-cancel" disabled={busy} onClick={() => { setDiscountOpen(false); setDiscountText(''); setDiscountReason(''); setError(''); }}>Remove</button></div>
        <label className="cc-field"><span className="sr-only">Discount amount</span>
          <span className="cc-field-box"><span>Rs</span><input aria-label="Discount amount" inputMode="numeric" autoComplete="off" placeholder="0" value={discountText} disabled={busy} onChange={e => { setDiscountText(e.target.value.replace(/\D/g, '').slice(0, 7)); setError(''); }}/></span></label>
        <label className="cc-field"><span className="sr-only">Discount reason</span>
          <span className="cc-field-box"><input aria-label="Discount reason" placeholder="Reason" maxLength={300} value={discountReason} disabled={busy} onChange={e => { setDiscountReason(e.target.value); setError(''); }}/></span></label>
        <div className="cc-chips">{['Regular customer', 'Owner approved', 'Table fault'].map(chip => <button key={chip} disabled={busy} onClick={() => { setDiscountReason(chip); setError(''); }}><span>{chip}</span></button>)}</div>
      </div>)}
    <div className="cc-bill"><span>{off > 0 ? `Bill (${rupees(charge)} − ${rupees(off)})` : 'Bill'}</span><b>{rupees(bill)}</b></div>
    <div className="cc-paid">
      <div className="cc-help">Paid now</div>
      <div className="cc-paid-row" role="radiogroup" aria-label="Paid now">
        <button role="radio" aria-checked={paidNow} className={paidNow ? 'on-full' : ''} disabled={busy} onClick={() => setPaidNow(true)}>Paid in full</button>
        <button role="radio" aria-checked={!paidNow} className={!paidNow ? 'on-later' : ''} disabled={busy} onClick={() => setPaidNow(false)}>Pay later</button>
      </div>
      {!paidNow && <label className="cc-field"><span>Paid now, if any</span>
        <span className="cc-field-box"><span>Rs</span><input aria-label="Paid now, if any" inputMode="numeric" autoComplete="off" placeholder="0" value={partText} disabled={busy} onChange={e => { setPartText(e.target.value.replace(/\D/g, '').slice(0, 7)); setError(''); }}/></span></label>}
      <div className="cc-help">{paidNow ? 'Nothing left unpaid' : owes ? `${rupees(bill - part)} goes on the Dues list under this name` : 'Nothing to pay for this bill'}</div>
    </div>
    {owes && <CustomerFields idPrefix="log" name={customerName} phone={customerPhone} known={customers} disabled={busy}
      onName={value => { setCustomerName(value); setError(''); }} onPhone={value => { setCustomerPhone(value); setError(''); }}/>}
    {startNext && <div className="cc-paid">
      <div className="cc-help">Next game on this table</div>
      <div className="cc-chips" role="radiogroup" aria-label="Next game on this table">
        {([null, ...GAME_TYPES] as (GameType | null)[]).map(type => <button key={type ?? 'none'} role="radio" aria-checked={next === type} disabled={busy} onClick={() => setNext(type)}><span>{type ?? 'None'}</span></button>)}
      </div>
      <div className="cc-help">{next ? `The table keeps running: ${next} starts with its own timer (${rupees(table.rates?.[next] ?? 0)} per game).` : 'The table becomes free.'}</div>
    </div>}
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy} onClick={() => { void save(); }}>{busy ? 'Saving…' : next ? `Log games and start ${next}` : 'Log games and bill'}</button>
    <button className="cc-link" disabled={busy} onClick={onStop}>Stop without a bill</button>
  </Sheet>;
}

/** Last check before a table is closed with no games and no charge. */
export function StopSheet({ table, onClose, onBack, onConfirm }: {
  table: BoardTable; onClose: () => void; onBack: () => void; onConfirm: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return <Sheet label={`Stop ${table.name} without a bill`} onClose={onClose}>
    <div>
      <h2>Stop {table.name} without a bill?</h2>
      <p className="cc-body">The {table.type} game ends now and no charge is recorded. You can’t log games for it afterwards.</p>
    </div>
    <button className="cc-danger" disabled={busy} onClick={() => { setBusy(true); onConfirm(); }}>{busy ? 'Stopping…' : 'Stop table, no bill'}</button>
    <button className="cc-outline" disabled={busy} onClick={onBack}>Go back and log games</button>
  </Sheet>;
}

/** What a running table shows when tapped: live clock, bill it, or close it. */
export function RunSheet({ table, durations, now, onClose, onLog, onStop }: {
  table: BoardTable; durations: Record<string, number>; now: number; onClose: () => void; onLog: () => void; onStop: () => void;
}) {
  const clock = tableClock(table, durations, now);
  const started = table.startedAt ? new Date(table.startedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
  const over = !!clock?.isOvertime;
  return <Sheet label={`${table.name} running`} onClose={onClose}>
    <div className="cc-row">
      <div><h2>{table.name} · {table.type}</h2><div className="cc-sub">{rupees(sessionRate(table))} per game{started && ` · started ${started}`}{table.startedBy && ` by ${table.startedBy}`}</div></div>
      <button className="cc-cancel" onClick={onClose}>Cancel</button>
    </div>
    {clock && <div className="cc-clock">
      <div className="cc-clock-top"><span>{over ? 'Over time' : 'Time left'}</span><span>{Math.round(clock.duration / 60)} min game</span></div>
      <div className={'cc-clock-time' + (over ? ' over' : '')}>{over ? '+' : ''}{formatTimer(clock.remaining)}</div>
      <div className={'tb-bar' + (over ? ' over' : '')} aria-hidden><span style={{ width: `${over ? 100 : Math.round(clock.elapsedShare * 100)}%` }}/></div>
    </div>}
    <button className="cc-primary" onClick={onLog}>Log games and bill</button>
    <button className="cc-outline" onClick={onStop}>Stop without a bill</button>
  </Sheet>;
}
