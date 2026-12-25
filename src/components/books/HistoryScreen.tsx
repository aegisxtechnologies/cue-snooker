'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { accountingReport, bill, clubDay, clubTimeZone, dayStart } from '@/core/accounting';
import { dayLabel, rupees } from '@/core/web-books';
import { duesList } from '@/core/dues';
import ProPausedNotice from '@/components/club/ProPausedNotice';
import BillDialog, { billStatus, TONE } from './BillDialog';
import { useBooks } from './useBooks';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: clubTimeZone });

const chip = (on: boolean) => `h-9 px-4 rounded-full text-[13px] border cursor-pointer ${on ? 'bg-green text-onAccent border-green font-semibold' : 'border-border text-textSecondary hover:bg-secondary'}`;

/** Log history, as on the phone: one day at a time, that day's totals, and one row per bill. Tap a bill to manage it. */
export default function HistoryScreen() {
  const { books, state, reload } = useBooks();
  const [now, setNow] = useState(() => Date.now());
  const [pick, setPick] = useState<'today' | 'yesterday' | 'date'>('today');
  const [picked, setPicked] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(id); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const today = clubDay(now), yesterday = clubDay(now - 86400000);
  const day = pick === 'today' ? today : pick === 'yesterday' ? yesterday : picked || today;
  const label = pick === 'today' ? 'Today' : pick === 'yesterday' ? 'Yesterday' : dayLabel(day);

  const bills = useMemo(() => books ? books.logs.filter(log => clubDay(log.timestamp) === day).map(log => ({ log, b: bill(log, books.ledger) })) : [], [books, day]);
  const report = useMemo(() => books ? accountingReport(books, dayStart(day), dayStart(day) + 86400000, now) : null, [books, day, now]);
  const dues = useMemo(() => books ? duesList(books) : null, [books]);

  if (state === 'paused') return <ProPausedNotice />;
  if (state === 'error') return <div className="bg-primary rounded-lg border border-border p-8 text-center text-[13px] text-textSecondary" role="alert">Could not load your bills. <button className="underline" onClick={() => void reload()}>Try again</button></div>;
  if (!books || !report) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading your bills…</div>;

  const refresh = async () => { setRefreshing(true); await reload(); setTimeout(() => setRefreshing(false), 400); };
  const notify = (message: string) => { setToast(message); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(''), 5000); };

  return (
    <div className="flex flex-col gap-3 max-w-[760px]">
      <div className="flex items-center justify-between gap-3 min-h-[48px]">
        <h1 className="text-[22px] font-bold tracking-tight">History</h1>
        <div className="flex items-center gap-3">
          <span className="text-[12px] text-textSecondary">{label} · {plural(bills.length, 'bill')}</span>
          <button onClick={() => void refresh()} disabled={refreshing} className="text-[12px] px-3 py-1.5 rounded-md border border-border text-textSecondary hover:bg-secondary disabled:opacity-50">{refreshing ? 'Refreshing…' : 'Refresh'}</button>
        </div>
      </div>

      {books.mode === 'synced' && dues && (
        <Link href="/dues" className="flex items-center gap-3 p-3.5 bg-primary border border-border rounded-2xl hover:bg-secondary">
          <span className="flex-1 min-w-0">
            <span className="block font-semibold text-[16px]">Dues</span>
            <span className="block text-[12px] text-textSecondary">{dues.total ? [dues.people.length ? (dues.people.length === 1 ? '1 person' : `${dues.people.length} people`) : '', dues.unnamed.bills.length ? `${plural(dues.unnamed.bills.length, 'bill')} with no name` : ''].filter(Boolean).join(' · ') : 'Nobody owes anything'}</span>
          </span>
          {dues.total > 0 && <span className="text-[18px] font-bold tabular-nums text-amber">{rupees(dues.total)}</span>}
          <span aria-hidden className="text-textSecondary">›</span>
        </Link>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Day">
        <button className={chip(pick === 'today')} aria-pressed={pick === 'today'} onClick={() => setPick('today')}>Today</button>
        <button className={chip(pick === 'yesterday')} aria-pressed={pick === 'yesterday'} onClick={() => setPick('yesterday')}>Yesterday</button>
        <input
          type="date" max={today} value={picked} aria-label="Pick a date"
          onChange={event => { const value = event.target.value; if (!value) return; setPicked(value); setPick(value === today ? 'today' : value === yesterday ? 'yesterday' : 'date'); }}
          className={`h-9 px-3 rounded-full text-[13px] border [color-scheme:dark] ${pick === 'date' ? 'bg-green text-onAccent border-green font-semibold' : 'bg-transparent border-border text-textSecondary'}`}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 bg-primary border border-border rounded-[14px]" aria-label={`Totals for ${label}`}>
        <Total label="Net sales" value={rupees(report.sales)} />
        <Total label="Net cash" value={rupees(report.cash)} />
        <Total label="Unpaid" value={rupees(report.due)} tone={report.due ? 'text-amber' : undefined} />
        <Total label="Refund credit" value={rupees(report.credit)} />
      </div>

      {bills.length === 0 ? (
        <div className="flex flex-col items-center gap-3 text-center px-6 py-12">
          <h2 className="text-[18px] font-bold">{pick === 'today' ? 'No bills yet today' : pick === 'yesterday' ? 'No bills yesterday' : `No bills on ${label}`}</h2>
          <p className="text-[14px] text-textSecondary">{pick === 'today' ? 'When you log games on a table, the bill shows up here. You can fix payments and counts from each bill.' : 'Nothing was logged on this day. Try another date.'}</p>
          {pick === 'today' && <Link href="/tables" className="h-11 px-5 rounded-md bg-green text-onAccent text-[14px] font-semibold flex items-center">Go to Live tables</Link>}
        </div>
      ) : bills.map(({ log, b }) => {
        const s = billStatus(b);
        return (
          <button key={log.id} onClick={() => setOpenId(log.id)} className="flex items-center gap-3 w-full text-left p-3.5 bg-primary border border-border rounded-2xl cursor-pointer hover:bg-secondary">
            <span className="flex-1 min-w-0">
              <span className="block font-semibold text-[16px]">{log.tableName} · {log.gameType}</span>
              <span className="block text-[12px] text-textSecondary mt-0.5 mb-1.5">{plural(b.games, 'game')} · {clock(log.timestamp)}{log.loggedBy ? ` · ${log.loggedBy.name}` : ''}{log.customer ? ` · for ${log.customer.name}` : ''}</span>
              <span className={`text-[12px] font-semibold ${TONE[s.tone]}`}>● {s.text}</span>
            </span>
            <span className="text-[18px] font-bold tabular-nums">{rupees(b.sales)}</span>
            <span aria-hidden className="text-textSecondary">›</span>
          </button>
        );
      })}

      {books.mode === 'legacy' && <p className="text-[12px] text-textSecondary">Payments, refunds, discounts and corrections on a bill are part of CueCloud Pro. Club time: Asia/Karachi.</p>}
      {toast && <div role="status" className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[110] bg-secondary border border-border rounded-lg px-4 py-2.5 text-[13px] shadow-lg">{toast}</div>}
      {openId && <BillDialog books={books} logId={openId} now={now} onClose={() => setOpenId(null)} onChanged={async message => { await reload(); notify(message); }} />}
    </div>
  );
}

const Total = ({ label, value, tone }: { label: string; value: string; tone?: string }) =>
  <div className="px-3 py-2.5"><div className="text-[12px] text-textSecondary">{label}</div><div className={`text-[16px] font-semibold tabular-nums ${tone ?? ''}`}>{value}</div></div>;
