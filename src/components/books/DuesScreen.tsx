'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { clubDay, clubTimeZone } from '@/core/accounting';
import { customerKey, whatsappDigits, type Customer } from '@/core/customer';
import { duesList, knownCustomers, reminderText, type DueBill, type DuePerson } from '@/core/dues';
import { dayLabel, rupees } from '@/core/web-books';
import ProPausedNotice from '@/components/club/ProPausedNotice';
import BillDialog, { CustomerForm, saveCustomer } from './BillDialog';
import Sheet from './Sheet';
import { useBooks } from './useBooks';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const peopleText = (n: number) => (n === 1 ? '1 person' : `${n} people`);
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';
const when = (iso: string, now: number) => {
  const day = clubDay(iso);
  const time = new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: clubTimeZone });
  return (day === clubDay(now) ? 'Today' : day === clubDay(now - 86400000) ? 'Yesterday' : dayLabel(day)) + ', ' + time;
};
const ROW = 'flex items-center gap-3 w-full text-left px-4 py-3 hover:bg-secondary cursor-pointer';

/**
 * Dues, as on the phone: everyone who still owes money, from the club's own unpaid bills. Open a person to call or remind them,
 * collect everything they owe, or open one bill. Collecting is the bill's own "Collect", so History and Reports stay in step.
 */
export default function DuesScreen() {
  const { books, state, reload } = useBooks();
  const [now, setNow] = useState(() => Date.now());
  const [search, setSearch] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [billId, setBillId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(id); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const dues = useMemo(() => books ? duesList(books) : null, [books]);

  if (state === 'paused') return <ProPausedNotice />;
  if (state === 'error') return <div className="bg-primary rounded-lg border border-border p-8 text-center text-[13px] text-textSecondary" role="alert">Could not load your dues. <button className="underline" onClick={() => void reload()}>Try again</button></div>;
  if (!books || !dues) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading your dues…</div>;

  const notify = (message: string) => { setToast(message); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(''), 5000); };
  const query = search.trim().toLowerCase();
  const people = query ? dues.people.filter(p => p.name.toLowerCase().includes(query) || (p.phone ?? '').includes(query.replace(/\s/g, ''))) : dues.people;
  const person = openKey ? dues.people.find(p => p.key === openKey) ?? null : null;

  return (
    <div className="flex flex-col gap-3 max-w-[760px]">
      <Link href="/log" className="md:hidden text-[13px] text-textSecondary hover:text-textPrimary self-start">‹ History</Link>
      <div className="flex items-center justify-between gap-3 min-h-[48px]">
        <h1 className="text-[22px] font-bold tracking-tight">Dues</h1>
        <button onClick={() => void reload()} className="text-[12px] px-3 py-1.5 rounded-md border border-border text-textSecondary hover:bg-secondary">Refresh</button>
      </div>

      {books.mode === 'legacy' ? (
        <div className="bg-primary border border-border rounded-2xl p-4 text-[13px] text-textSecondary">
          These bills are read only, so there are no dues to show.
        </div>
      ) : <>
        <div className="bg-primary border border-border rounded-2xl p-4">
          <div className="text-[12px] text-textSecondary">Still to be paid</div>
          <div className="text-[28px] font-bold tabular-nums text-amber">{rupees(dues.total)}</div>
          <div className="text-[12px] text-textSecondary">{dues.total ? [dues.people.length ? peopleText(dues.people.length) : '', dues.unnamed.bills.length ? `${plural(dues.unnamed.bills.length, 'bill')} with no name` : ''].filter(Boolean).join(' · ') : 'Nobody owes anything right now.'}</div>
        </div>

        {dues.people.length > 6 && (
          <input aria-label="Search by name or phone" placeholder="Search by name or phone" autoComplete="off" value={search} onChange={e => setSearch(e.target.value)}
            className="h-11 px-3 rounded-md border border-border bg-secondary text-[14px] outline-none focus:border-green" />
        )}
        {people.length > 0 && (
          <div className="bg-primary border border-border rounded-2xl overflow-hidden divide-y divide-border">
            {people.map(p => (
              <button key={p.key} onClick={() => setOpenKey(p.key)} className={ROW}>
                <span className="w-9 h-9 rounded-full bg-secondary border border-border grid place-items-center text-[12px] font-semibold shrink-0" aria-hidden>{initials(p.name)}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[14px] font-medium truncate">{p.name}</span>
                  <span className="block text-[12px] text-textSecondary truncate">{[p.phone, plural(p.bills.length, 'bill'), 'since ' + dayLabel(clubDay(p.since))].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="text-[15px] font-bold tabular-nums text-amber">{rupees(p.due)}</span>
                <span aria-hidden className="text-textSecondary">›</span>
              </button>
            ))}
          </div>
        )}
        {query && !people.length && <p className="text-[13px] text-textSecondary">No one on the list matches “{search.trim()}”.</p>}
        {!dues.total && (
          <div className="flex flex-col items-center gap-2 text-center px-6 py-10">
            <h2 className="text-[18px] font-bold">No dues</h2>
            <p className="text-[14px] text-textSecondary max-w-[44ch]">When a bill is logged with less paid than the bill, enter the customer&apos;s name. They show up here until they pay.</p>
          </div>
        )}
        {dues.unnamed.bills.length > 0 && <>
          <div className="text-[14px] font-semibold mt-2">No name yet</div>
          <div className="text-[12px] text-textSecondary -mt-2">Unpaid bills logged without a name. Open one to add who owes it.</div>
          <div className="bg-primary border border-border rounded-2xl overflow-hidden divide-y divide-border">
            {dues.unnamed.bills.map(row => <BillLine key={row.logId} row={row} now={now} onOpen={() => setBillId(row.logId)} />)}
          </div>
        </>}
      </>}

      {person && !billId && (
        <PersonSheet person={person} now={now} clubName={books.clubName} known={knownCustomers(books.logs)} onMoved={setOpenKey} onClose={() => setOpenKey(null)} onOpenBill={setBillId}
          onChanged={async (message, closed) => { await reload(); notify(message); if (closed) setOpenKey(null); }} />
      )}
      {billId && <BillDialog books={books} logId={billId} now={now} onClose={() => setBillId(null)} onChanged={async message => { await reload(); notify(message); }} />}
      {toast && <div role="status" className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[110] bg-secondary border border-border rounded-lg px-4 py-2.5 text-[13px] shadow-lg">{toast}</div>}
    </div>
  );
}

function BillLine({ row, now, onOpen }: { row: DueBill; now: number; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className={ROW}>
      <span className="flex-1 min-w-0">
        <span className="block text-[14px] font-medium truncate">{row.tableName} · {row.gameType}</span>
        <span className="block text-[12px] text-textSecondary">{when(row.timestamp, now)}{row.billed !== row.due ? ` · bill ${rupees(row.billed)}` : ''}</span>
      </span>
      <span className="text-[14px] font-semibold tabular-nums text-amber">{rupees(row.due)}</span>
      <span aria-hidden className="text-textSecondary">›</span>
    </button>
  );
}

/** One person: what they owe, a way to call or remind them, collect everything, change their details, or open one bill. */
function PersonSheet({ person, now, clubName, known, onMoved, onClose, onOpenBill, onChanged }: {
  person: DuePerson; now: number; clubName: string; known: readonly Customer[]; onMoved: (key: string) => void; onClose: () => void; onOpenBill: (logId: string) => void;
  onChanged: (message: string, closed?: boolean) => Promise<void>;
}) {
  const [mode, setMode] = useState<'view' | 'collect' | 'edit'>('view');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const wa = whatsappDigits(person.phone);

  // Renaming changes the name on every unpaid bill of this person, so they stay one row on the list.
  const rename = async (customer: Customer | null) => {
    for (const row of person.bills) await saveCustomer(row.logId, customer);
    // A person is known by phone (or name), so new details can mean a new key: keep the sheet on them.
    if (customer) onMoved(customerKey(customer));
    await onChanged(customer ? 'Customer details saved' : 'Name taken off their bills', !customer);
    setMode('view');
  };
  if (mode === 'edit') {
    return <CustomerForm title="Edit customer" initial={{ name: person.name, ...(person.phone ? { phone: person.phone } : {}) }} known={known} onClose={onClose} onBack={() => setMode('view')} onSave={rename} />;
  }

  // One Collect on each unpaid bill, oldest first. A refusal part way says how far it got.
  const collectAll = async () => {
    setBusy(true); setError('');
    let done = 0;
    try {
      for (const row of person.bills) {
        const response = await fetch('/api/club/finance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ logId: row.logId, action: 'collect', amount: row.due, reason: 'Dues cleared' }) });
        const json = await response.json().catch(() => ({})) as { error?: string };
        if (!response.ok) throw new Error(json.error || 'Could not save. Try again.');
        done++;
      }
      await onChanged(`${rupees(person.due)} collected from ${person.name}`, true);
    } catch (cause) {
      const message = cause instanceof Error && cause.message ? cause.message : 'Could not save. Try again.';
      setError(done ? `${plural(done, 'bill')} collected, then: ${message}` : message);
      if (done) await onChanged(`${plural(done, 'bill')} collected`);
      setBusy(false);
    }
  };

  return (
    <Sheet label={'Dues of ' + person.name} onClose={busy ? () => {} : onClose} wide>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <div className="text-[18px] font-bold truncate">{person.name}</div>
          <div className="text-[12px] text-textSecondary">{person.phone || 'No phone number'}</div>
        </div>
        <button disabled={busy} onClick={() => setMode('edit')} className="text-[13px] text-textSecondary hover:text-textPrimary">Edit</button>
      </div>
      <div className="grid grid-cols-3 gap-2 bg-secondary border border-border rounded-lg p-3 mb-3">
        <div><div className="text-[11px] text-textSecondary">Owes</div><div className="text-[16px] font-semibold tabular-nums text-amber">{rupees(person.due)}</div></div>
        <div><div className="text-[11px] text-textSecondary">Bills</div><div className="text-[16px] font-semibold tabular-nums">{person.bills.length}</div></div>
        <div><div className="text-[11px] text-textSecondary">Since</div><div className="text-[14px] font-semibold">{dayLabel(clubDay(person.since))}</div></div>
      </div>

      {mode === 'collect' ? (
        <div className="rounded-lg border border-border p-3 mb-3">
          <div className="text-[14px] font-semibold mb-1">Collect {rupees(person.due)} from {person.name}?</div>
          <p className="text-[12px] text-textSecondary mb-3">Each of the {plural(person.bills.length, 'bill')} is marked paid in full. Each bill&apos;s ledger shows the payment.</p>
          {error && <p role="alert" className="mb-3 rounded-md bg-red/10 text-red text-[13px] px-3 py-2">{error}</p>}
          <button disabled={busy} onClick={() => void collectAll()} className="w-full h-11 rounded-md bg-green text-onAccent text-[14px] font-semibold disabled:opacity-60 mb-2">{busy ? 'Saving…' : `Record ${rupees(person.due)} collected`}</button>
          <button disabled={busy} onClick={() => { setMode('view'); setError(''); }} className="w-full h-10 rounded-md border border-border text-[13px] text-textSecondary hover:bg-secondary">Not now</button>
        </div>
      ) : (
        <button onClick={() => setMode('collect')} className="w-full h-11 rounded-md bg-green text-onAccent text-[14px] font-semibold mb-3">Collect all {rupees(person.due)}</button>
      )}

      {(person.phone || wa) && (
        <div className="flex gap-2 mb-3">
          {person.phone && <a href={'tel:' + person.phone} className="flex-1 h-10 rounded-md border border-border text-[13px] flex items-center justify-center hover:bg-secondary">Call</a>}
          {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(reminderText(person, clubName))}`} target="_blank" rel="noopener noreferrer" className="flex-1 h-10 rounded-md border border-border text-[13px] flex items-center justify-center hover:bg-secondary">Remind on WhatsApp</a>}
        </div>
      )}

      <div className="text-[14px] font-semibold mb-1">Unpaid bills</div>
      <div className="rounded-lg border border-border overflow-hidden divide-y divide-border mb-3">
        {person.bills.map(row => <BillLine key={row.logId} row={row} now={now} onOpen={() => onOpenBill(row.logId)} />)}
      </div>
      <button disabled={busy} onClick={onClose} className="w-full h-10 rounded-md border border-border text-[13px] text-textSecondary hover:bg-secondary">Close</button>
    </Sheet>
  );
}
