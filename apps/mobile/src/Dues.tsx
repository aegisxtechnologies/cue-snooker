import { useState, type ReactNode } from 'react';
import { clubDay, clubTimeZone } from '../../../src/core/accounting';
import { customerKey, whatsappDigits, type Customer } from '../../../src/core/customer';
import { duesList, knownCustomers, reminderText, type DueBill, type DuePerson } from '../../../src/core/dues';
import type { ClubRepository, ClubSnapshot } from './club-repository';
import { dayLabel } from './Calendar';
import { CustomerSheet, peopleText } from './Bills';
import { TopBar } from './Settings';
import { rupees } from './TableBoard';
import { Sheet } from './TableSheets';

const ROOT = '/log/dues';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';
const when = (iso: string, now: number) => {
  const day = clubDay(iso);
  const time = new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: clubTimeZone });
  return (day === clubDay(now) ? 'Today' : day === clubDay(now - 86400000) ? 'Yesterday' : dayLabel(day)) + ', ' + time;
};
const errorText = (cause: unknown) => cause instanceof Error && cause.message ? cause.message : 'Could not save. Try again.';
const Icon = ({ size = 20, color, children }: { size?: number; color?: string; children: ReactNode }) =>
  <svg style={{ flex: 'none' }} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const Chevron = () => <Icon size={18} color="#A0A0A0"><path d="M9 6l6 6-6 6"/></Icon>;

/**
 * Dues: who still owes money, from the club's own unpaid bills. Each person opens to their bills, with a way to call or remind them
 * and to record that they paid everything. Collecting is the same "Collect" a bill has, so History and Reports stay in step.
 */
export default function DuesScreen({ data, now, clubName, personKey, repository, onNavigate, onSaved, onToast }: {
  data: ClubSnapshot; now: number; clubName: string; personKey?: string; repository: ClubRepository;
  onNavigate: (path: string) => void; onSaved: () => Promise<void>; onToast: (message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const dues = duesList(data);
  const openBill = (logId: string, from = '') => onNavigate(`/log/bill/${logId}/dues${from ? '/' + encodeURIComponent(from) : ''}`);

  if (personKey) {
    const person = dues.people.find(p => p.key === personKey);
    if (!person) return <div className="pg g14"><TopBar title="Dues" onBack={() => onNavigate(ROOT)}/>
      <div className="bill-card"><b>Nothing left to pay</b><div className="pg-meta">Everything this person owed has been collected.</div></div></div>;
    return <PersonScreen person={person} data={data} now={now} clubName={clubName} repository={repository} onNavigate={onNavigate} onOpenBill={id => openBill(id, person.key)} onSaved={onSaved} onToast={onToast}/>;
  }

  const query = search.trim().toLowerCase();
  const people = query ? dues.people.filter(p => p.name.toLowerCase().includes(query) || (p.phone ?? '').includes(query.replace(/\s/g, ''))) : dues.people;
  return <div className="pg g14" role="region" aria-label="Dues">
    <TopBar title="Dues" onBack={() => onNavigate('/log')}/>
    <div className="bill-card">
      <div className="pg-meta">Still to be paid</div>
      <div className="bn-v amber" style={{ fontSize: 28 }}>{rupees(dues.total)}</div>
      <div className="pg-meta">{dues.total ? [dues.people.length ? peopleText(dues.people.length) : '', dues.unnamed.bills.length ? `${plural(dues.unnamed.bills.length, 'bill')} with no name` : ''].filter(Boolean).join(' · ') : 'Nobody owes anything right now.'}</div>
    </div>
    {dues.people.length > 6 && <label className="cc-field"><span className="sr-only">Search dues</span>
      <span className="cc-field-box"><input aria-label="Search by name or phone" placeholder="Search by name or phone" autoComplete="off" value={search} onChange={e => setSearch(e.target.value)}/></span></label>}
    {people.length > 0 && <div className="set-list">{people.map(person => <button key={person.key} className="set-row" onClick={() => onNavigate(ROOT + '/' + encodeURIComponent(person.key))}>
      <span className="cs-ava" aria-hidden>{initials(person.name)}</span>
      <span className="set-row-t"><span>{person.name}</span><small>{[person.phone, plural(person.bills.length, 'bill'), 'since ' + dayLabel(clubDay(person.since))].filter(Boolean).join(' · ')}</small></span>
      <b className="bill-amt amber">{rupees(person.due)}</b><Chevron/>
    </button>)}</div>}
    {query && !people.length && <p className="pg-meta">No one on the list matches “{search.trim()}”.</p>}
    {!dues.total && <div className="empty-hist"><h2>No dues</h2><p>When a bill is logged as Pay later, enter the customer’s name. They show up here until they pay.</p></div>}
    {dues.unnamed.bills.length > 0 && <>
      <h2 className="set-h2">No name yet</h2>
      <div className="pg-meta">Unpaid bills logged without a name. Open one to add who owes it.</div>
      <div className="set-list">{dues.unnamed.bills.map(row => <BillLine key={row.logId} row={row} now={now} onOpen={() => openBill(row.logId)}/>)}</div>
    </>}
  </div>;
}

function BillLine({ row, now, onOpen }: { row: DueBill; now: number; onOpen: () => void }) {
  return <button className="set-row" onClick={onOpen}>
    <span className="set-row-t"><span>{row.tableName} · {row.gameType}</span><small>{when(row.timestamp, now)}{row.billed !== row.due ? ` · bill ${rupees(row.billed)}` : ''}</small></span>
    <b className="bill-amt amber">{rupees(row.due)}</b><Chevron/>
  </button>;
}

function PersonScreen({ person, data, now, clubName, repository, onNavigate, onOpenBill, onSaved, onToast }: {
  person: DuePerson; data: ClubSnapshot; now: number; clubName: string; repository: ClubRepository;
  onNavigate: (path: string) => void; onOpenBill: (logId: string) => void; onSaved: () => Promise<void>; onToast: (message: string) => void;
}) {
  const [collecting, setCollecting] = useState(false);
  const [editing, setEditing] = useState(false);
  const wa = whatsappDigits(person.phone);
  const reminder = reminderText(person, clubName);
  // Renaming changes the name on every unpaid bill of this person, so they stay one row on the list.
  const rename = async (customer: Customer | null) => {
    for (const row of person.bills) await repository.setCustomer(row.logId, customer);
    await onSaved();
    setEditing(false);
    onToast(customer ? 'Customer details saved' : 'Name taken off their bills');
    // A person is known by phone (or name), so new details can mean a new address for their page: follow them there.
    onNavigate(customer ? ROOT + '/' + encodeURIComponent(customerKey(customer)) : ROOT);
  };
  return <div className="pg g14" role="region" aria-label={'Dues of ' + person.name}>
    <TopBar title={person.name} onBack={() => onNavigate(ROOT)}/>
    <div className="bill-card">
      <div className="bill-card-top">
        <div><div className="bill-title">{person.name}</div><div className="pg-meta">{person.phone || 'No phone number'}</div></div>
        <button className="cc-cancel" onClick={() => setEditing(true)}>Edit</button>
      </div>
      <div className="bill-nums">
        <div><div className="pg-meta">Owes</div><div className="bn-v amber">{rupees(person.due)}</div></div>
        <div><div className="pg-meta">Bills</div><div className="bn-v">{person.bills.length}</div></div>
        <div><div className="pg-meta">Since</div><div className="bn-v" style={{ fontSize: 15 }}>{dayLabel(clubDay(person.since))}</div></div>
      </div>
    </div>
    <button className="cc-primary" onClick={() => setCollecting(true)}>Collect all {rupees(person.due)}</button>
    {(person.phone || wa) && <div className="bill-acts" style={{ gridTemplateColumns: wa && person.phone ? '1fr 1fr' : '1fr' }}>
      {person.phone && <a className="bill-act" href={'tel:' + person.phone}><Icon color="#2FCB5E"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></Icon>Call</a>}
      {wa && <a className="bill-act" href={`https://wa.me/${wa}?text=${encodeURIComponent(reminder)}`} target="_blank" rel="noopener noreferrer"><Icon color="#2FCB5E"><path d="M3 21l1.6-5A8.5 8.5 0 1 1 8 19.4z"/></Icon>Remind on WhatsApp</a>}
    </div>}
    <h2 className="set-h2">Unpaid bills</h2>
    <div className="pg-meta">Tap a bill to collect part of it, discount it or see its ledger.</div>
    <div className="set-list">{person.bills.map(row => <BillLine key={row.logId} row={row} now={now} onOpen={() => onOpenBill(row.logId)}/>)}</div>
    {collecting && <CollectAllSheet person={person} repository={repository} onClose={() => setCollecting(false)}
      onDone={async message => { await onSaved(); setCollecting(false); onToast(message); onNavigate(ROOT); }}/>}
    {editing && <CustomerSheet title="Edit customer" initial={{ name: person.name, ...(person.phone ? { phone: person.phone } : {}) }} known={knownCustomers(data.logs)} onClose={() => setEditing(false)} onSave={rename}/>}
  </div>;
}

/** Records that the person paid everything: one Collect on each unpaid bill, oldest first. */
function CollectAllSheet({ person, repository, onClose, onDone }: {
  person: DuePerson; repository: ClubRepository; onClose: () => void; onDone: (message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const collect = async () => {
    setBusy(true); setError('');
    let done = 0;
    try {
      for (const row of person.bills) { await repository.finance(row.logId, 'collect', row.due, 'Dues cleared'); done++; }
      await onDone(`${rupees(person.due)} collected from ${person.name}`);
    } catch (cause) {
      setError(done ? `${plural(done, 'bill')} collected, then: ${errorText(cause)}` : errorText(cause));
      setBusy(false);
    }
  };
  return <Sheet label="Collect all" onClose={busy ? () => {} : onClose}>
    <div className="cc-row"><div><h2>Collect {rupees(person.due)} from {person.name}?</h2>
      <div className="cc-sub">Each of the {plural(person.bills.length, 'bill')} is marked paid in full. Each bill’s ledger shows the payment.</div></div>
      <button className="cc-cancel" disabled={busy} onClick={onClose}>Cancel</button></div>
    {error && <p role="alert" className="cc-error">{error}</p>}
    <button className="cc-primary" disabled={busy} onClick={() => void collect()}>{busy ? 'Saving…' : `Record ${rupees(person.due)} collected`}</button>
    <button className="cc-outline" disabled={busy} onClick={onClose}>Not now</button>
  </Sheet>;
}
