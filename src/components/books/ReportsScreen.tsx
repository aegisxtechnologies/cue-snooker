'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { accountingReport, clubDay, clubTimeZone, dayStart, reportCsv } from '@/core/accounting';
import { PICKS, addDays, csvName, customRangeProblem, dayLabel, groupSales, rangeText, reportText, resolvePick, rupees, whatsAppLink, type PeriodPick } from '@/core/web-books';
import ProPausedNotice from '@/components/club/ProPausedNotice';
import Sheet from './Sheet';
import { useBooks } from './useBooks';

const GREEN = '#2FCB5E', DEEP = '#1D7A3C';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: clubTimeZone });
const shortMonth = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const dayCount = (first: string, last: string) => Math.round((Date.parse(last + 'T12:00:00Z') - Date.parse(first + 'T12:00:00Z')) / 86400000) + 1;

type Row = ReturnType<typeof accountingReport>['rows'][number];
interface Bucket { label: string; value: number }

/** Sales per time block for the chart: 4-hour blocks for one day, otherwise one bar per day (or per few days for long ranges). */
function buckets(rows: Row[], first: string, last: string) {
  const origin = dayStart(first);
  if (first === last) {
    const items: Bucket[] = ['12am', '4am', '8am', '12pm', '4pm', '8pm'].map(label => ({ label, value: 0 }));
    for (const r of rows) { const i = Math.floor((Date.parse(r.timestamp) - origin) / (4 * 3600000)); if (items[i]) items[i].value += r.sales; }
    return { title: 'Sales by time of day (Rs)', what: 'by time of day', items };
  }
  const count = dayCount(first, last), size = Math.ceil(count / 7);
  const items: Bucket[] = Array.from({ length: Math.ceil(count / size) }, (_, i) => {
    const day = addDays(first, i * size);
    return { label: size === 1 ? dayLabel(day).slice(0, 3) : `${Number(day.slice(8))} ${shortMonth(day)}`, value: 0 };
  });
  for (const r of rows) {
    const i = Math.floor(Math.round((dayStart(clubDay(r.timestamp)) - origin) / 86400000) / size);
    if (items[i]) items[i].value += r.sales;
  }
  return { title: size === 1 ? 'Sales by day (Rs)' : 'Sales over time (Rs)', what: size === 1 ? 'by day' : 'over time', items };
}

const NICE = [1, 1.2, 1.6, 2, 2.5, 3, 4, 5, 6, 8, 10];
function niceCeil(value: number) {
  if (value <= 0) return 1000;
  const mag = Math.pow(10, Math.floor(Math.log10(value)));
  return (NICE.find(n => n * mag >= value) ?? 10) * mag;
}
const short = (n: number) => n >= 1000 ? (Math.round(n / 100) / 10).toString().replace(/\.0$/, '') + 'k' : String(Math.round(n));

function Chart({ title, what, items, period }: { title: string; what: string; items: Bucket[]; period: string }) {
  const W = 342, base = 150, bar = 26;
  const max = Math.max(0, ...items.map(i => i.value)), top = niceCeil(max * 1.25);
  const slot = items.length > 1 ? (W - bar) / (items.length - 1) : 0;
  const best = items.findIndex(i => i.value === max && max > 0);
  const aria = `Sales ${period.toLowerCase()} ${what}: ` + items.map(i => `${i.label} ${rupees(i.value)}`).join('; ');
  return (
    <div className="bg-primary border border-border rounded-2xl p-3.5">
      <div className="text-[14px] font-semibold mb-2.5">{title}</div>
      <svg className="w-full max-w-[440px] mx-auto h-auto block" viewBox="-18 0 378 184" role="img" aria-label={aria}>
        {[150, 75, 0].map(y => <line key={y} x1="-18" x2={W + 18} y1={y} y2={y} stroke="#2C2C2C" strokeWidth="1" />)}
        {items.map((item, i) => {
          const h = item.value > 0 ? Math.max(5, (item.value / top) * base) : 0, x = items.length > 1 ? i * slot : (W - bar) / 2;
          return (
            <g key={i}>
              {h > 0 && <path d={`M${x.toFixed(1)} ${base} v${-(h - 4)} a4 4 0 0 1 4 -4 h${bar - 8} a4 4 0 0 1 4 4 v${h - 4} z`} fill={i === best ? GREEN : DEEP} />}
              <text x={(x + bar / 2).toFixed(1)} y="170" textAnchor="middle" fontSize="12" fill="#A0A0A0">{item.label}</text>
              {i === best && <text x={(x + bar / 2).toFixed(1)} y={(base - h - 8).toFixed(1)} textAnchor="middle" fontSize="12" fontWeight="600" fill="#FFFFFF">{short(item.value)}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const Track = ({ percent }: { percent: number }) => <div className="flex-1 h-2 rounded-full bg-secondary"><div className="h-2 rounded-full bg-green" style={{ width: Math.max(0, percent) + '%' }} /></div>;
const Total = ({ label, value, tone }: { label: string; value: string; tone?: string }) =>
  <div className="px-3 py-2.5"><div className="text-[12px] text-textSecondary">{label}</div><div className={`text-[16px] font-semibold tabular-nums ${tone ?? ''}`}>{value}</div></div>;

/** Reports, as on the phone: a period, the totals, a chart, sales by table and game type, a WhatsApp share and a CSV export. */
export default function ReportsScreen() {
  const { books, state, reload } = useBooks();
  const [now, setNow] = useState(() => Date.now());
  const [pick, setPick] = useState<PeriodPick>('week');
  // A typed-in range: `draft` is what the two date boxes show, `custom` is the range that has been applied.
  const [custom, setCustom] = useState(() => { const day = clubDay(Date.now()); return { from: day, to: day }; });
  const [draft, setDraft] = useState(custom);
  const [customOpen, setCustomOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [note, setNote] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(id); }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const range = useMemo(() => resolvePick(pick, books?.logs ?? [], now, custom), [pick, books, now, custom]);
  const report = useMemo(() => books ? accountingReport(books, range.start, range.end, now) : null, [books, range, now]);

  if (state === 'paused') return <ProPausedNotice />;
  if (state === 'error') return <div className="bg-primary rounded-lg border border-border p-8 text-center text-[13px] text-textSecondary" role="alert">Could not load your reports. <button className="underline" onClick={() => void reload()}>Try again</button></div>;
  if (!books || !report) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading your reports…</div>;

  const periodName = pick === 'custom' ? 'Custom range' : PICKS.find(p => p.id === pick)!.name;
  const today = clubDay(now);
  const draftProblem = customRangeProblem(draft, now);
  const label = pick === 'all' ? 'All time' : rangeText(range.first, range.last);
  const nameOf = (r: Row) => books.tables.find(t => t.id === r.tableId)?.name ?? r.tableName;
  const byTable = groupSales(report.rows, r => r.tableId, nameOf);
  const byType = groupSales(report.rows, r => r.gameType, r => r.gameType);
  const text = reportText({ clubName: books.clubName, label: pick === 'all' ? 'All time' : `${label} ${range.last.slice(0, 4)}`, games: report.games, sales: report.sales, cash: report.cash, due: report.due, byTable, byType });
  const chart = buckets(report.rows, range.first, range.last);
  const maxTable = Math.max(1, ...byTable.map(t => t.sales)), maxType = Math.max(1, ...byType.map(t => t.sales));

  const tell = (message: string) => { setNote(message); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setNote(''), 6000); };
  const exportCsv = () => {
    try {
      const name = csvName(pick, range.first, range.last);
      const url = URL.createObjectURL(new Blob([reportCsv(books, range.start, range.end, now)], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      tell(`Saved ${name}`);
    } catch { tell('Could not save the report. Try again.'); }
  };
  const refresh = async () => { setRefreshing(true); await reload(); setTimeout(() => setRefreshing(false), 400); };

  const LIMIT = 200;
  const lines: { key: string; title: string; sub: string; amount: string; tone?: string }[] = [];
  for (const m of [...report.rows].reverse()) {
    const when = `${dayLabel(clubDay(m.timestamp))}, ${clock(m.timestamp)}`, title = `${m.tableName} · ${m.gameType}`;
    const signed = (n: number) => n < 0 ? '− ' + rupees(-n) : rupees(n);
    if (m.kind === 'charge') {
      lines.push({ key: m.id, title, sub: `${when} · Games logged`, amount: rupees(m.sales) });
      if (m.collected > 0) lines.push({ key: m.id + 'p', title, sub: `${when} · Paid up front`, amount: '+ ' + rupees(m.collected), tone: 'text-green' });
    } else if (m.kind === 'collect') lines.push({ key: m.id, title, sub: `${when} · ${m.reason ? 'Collected: ' + m.reason : 'Collected later'}`, amount: '+ ' + rupees(m.collected), tone: 'text-green' });
    else if (m.kind === 'refund') lines.push({ key: m.id, title, sub: `${when} · Refund: ${m.reason}`, amount: '− ' + rupees(m.refunded), tone: 'text-red' });
    else if (m.kind === 'discount') lines.push({ key: m.id, title, sub: `${when} · Discount: ${m.reason}`, amount: signed(m.sales), tone: 'text-textSecondary' });
    else lines.push({ key: m.id, title, sub: `${when} · Games corrected: ${m.reason}`, amount: signed(m.sales) });
  }

  return (
    <div className="flex flex-col gap-3 max-w-[760px]">
      <div className="flex items-center justify-between gap-3 min-h-[48px]">
        <h1 className="text-[22px] font-bold tracking-tight">Reports</h1>
        <div className="flex items-center gap-3">
          <span className="text-[12px] text-textSecondary">{label}</span>
          <button onClick={() => void refresh()} disabled={refreshing} className="text-[12px] px-3 py-1.5 rounded-md border border-border text-textSecondary hover:bg-secondary disabled:opacity-50">{refreshing ? 'Refreshing…' : 'Refresh'}</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
        {PICKS.map(p => (
          <button key={p.id} aria-pressed={pick === p.id} onClick={() => setPick(p.id)}
            className={`h-9 px-4 rounded-full text-[13px] border cursor-pointer ${pick === p.id ? 'bg-green text-onAccent border-green font-semibold' : 'border-border text-textSecondary hover:bg-secondary'}`}>{p.label}</button>
        ))}
        <button aria-pressed={pick === 'custom'} aria-expanded={customOpen} onClick={() => { setDraft(pick === 'custom' ? custom : { from: range.first, to: range.last < today ? range.last : today }); setCustomOpen(open => !open); }}
          className={`h-9 px-4 rounded-full text-[13px] border cursor-pointer ${pick === 'custom' ? 'bg-green text-onAccent border-green font-semibold' : 'border-border text-textSecondary hover:bg-secondary'}`}>Custom</button>
      </div>

      {customOpen && (
        <div className="flex flex-wrap items-end gap-3 bg-primary border border-border rounded-2xl p-3.5" role="group" aria-label="Custom range">
          <label className="flex flex-col gap-1 text-[12px] text-textSecondary">From
            <input type="date" max={today} value={draft.from} onChange={event => setDraft({ ...draft, from: event.target.value })} className="h-10 px-3 rounded-md border border-border bg-secondary text-[14px] text-textPrimary outline-none focus:border-green" /></label>
          <label className="flex flex-col gap-1 text-[12px] text-textSecondary">To
            <input type="date" max={today} value={draft.to} onChange={event => setDraft({ ...draft, to: event.target.value })} className="h-10 px-3 rounded-md border border-border bg-secondary text-[14px] text-textPrimary outline-none focus:border-green" /></label>
          <button disabled={!!draftProblem} onClick={() => { setCustom(draft); setPick('custom'); setCustomOpen(false); }} className="h-10 px-4 rounded-md bg-green text-onAccent text-[13px] font-semibold disabled:opacity-50">Show this range</button>
          {draftProblem && <p role="status" className="basis-full text-[12px] text-textSecondary">{draftProblem}</p>}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 bg-primary border border-border rounded-[14px]" aria-label={`Totals for ${label}`}>
        <Total label="Net sales" value={rupees(report.sales)} />
        <Total label="Net cash" value={rupees(report.cash)} />
        <Total label="Unpaid" value={rupees(report.due)} tone={report.due ? 'text-amber' : undefined} />
        <Total label="Refund credit" value={rupees(report.credit)} />
      </div>

      <Chart title={chart.title} what={chart.what} items={chart.items} period={periodName} />

      <div className="grid md:grid-cols-2 gap-3">
        <div className="bg-primary border border-border rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="text-[14px] font-semibold">By table</div>
          {byTable.length === 0 && <div className="text-[12px] text-textSecondary">No games or payments in this period.</div>}
          {byTable.map(t => (
            <div key={t.name} className="flex items-center gap-2.5 text-[14px]">
              <span className="w-[84px] truncate">{t.name}</span><Track percent={Math.round(t.sales / maxTable * 100)} />
              <span className="w-[88px] text-right font-semibold tabular-nums whitespace-nowrap">{rupees(t.sales)}</span>
            </div>
          ))}
        </div>
        <div className="bg-primary border border-border rounded-2xl p-3.5 flex flex-col gap-3">
          <div className="text-[14px] font-semibold">By game type</div>
          {byType.length === 0 && <div className="text-[12px] text-textSecondary">No games in this period.</div>}
          {byType.map(t => (
            <div key={t.name} className="flex flex-col gap-1.5">
              <div className="flex justify-between gap-2 text-[14px]"><span className="font-medium">{t.name}</span><span className="text-textSecondary">{plural(t.games, 'game')} · <b className="text-textPrimary tabular-nums">{rupees(t.sales)}</b></span></div>
              <Track percent={Math.round(t.sales / maxType * 100)} />
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-2.5">
        <button onClick={() => setPreview(true)} className="flex-1 h-12 rounded-xl border-0 bg-[#25D366] text-[#0A0A0A] text-[14px] font-semibold cursor-pointer">Share on WhatsApp</button>
        <button onClick={exportCsv} className="flex-1 h-12 rounded-xl border border-border bg-primary text-textPrimary text-[14px] font-medium cursor-pointer hover:bg-secondary">Export CSV</button>
      </div>

      <div className="bg-primary border border-border rounded-2xl p-3.5">
        <div className="text-[16px] font-bold mb-1">Period ledger</div>
        {lines.length === 0 && <div className="text-[12px] text-textSecondary py-3.5">Nothing was logged in this period.</div>}
        <ul>
          {lines.slice(0, LIMIT).map(l => (
            <li key={l.key} className="flex items-center gap-3 min-h-[52px] border-b border-border last:border-b-0">
              <div className="flex-1 min-w-0"><div className="text-[13px] font-medium">{l.title}</div><div className="text-[12px] text-textSecondary break-words">{l.sub}</div></div>
              <div className={`font-semibold tabular-nums whitespace-nowrap ${l.tone ?? ''}`}>{l.amount}</div>
            </li>
          ))}
        </ul>
        {lines.length > LIMIT && <div className="text-[12px] text-textSecondary py-3.5">Showing the latest {LIMIT} entries. Export CSV for all of them.</div>}
      </div>

      {note && <div role="status" className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[110] bg-secondary border border-border rounded-lg px-4 py-2.5 text-[13px] shadow-lg">{note}</div>}
      {preview && <ShareSheet text={text} onClose={() => setPreview(false)} onNote={tell} />}
    </div>
  );
}

/** WhatsApp bubble: *text* renders bold, exactly as WhatsApp shows it. The preview shows exactly what is sent. */
function ShareSheet({ text, onClose, onNote }: { text: string; onClose: () => void; onNote: (message: string) => void }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); onNote('Report copied'); onClose(); }
    catch { onNote('Could not copy. Select the text and copy it yourself.'); }
  };
  return (
    <Sheet label="Share this report" onClose={onClose}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div><div className="text-[18px] font-bold">Share this report</div><div className="text-[12px] text-textSecondary">Opens WhatsApp with this message written for you.</div></div>
        <button onClick={onClose} className="text-[13px] text-textSecondary hover:text-textPrimary">Cancel</button>
      </div>
      <div className="rounded-xl bg-[#0B3B2A] text-white p-3.5 text-[14px] leading-snug mb-3 max-h-[300px] overflow-y-auto" aria-label="Message preview">
        {text.split('\n').map((line, i) => <div key={i}>{/^\*.*\*$/.test(line) ? <b>{line.slice(1, -1)}</b> : line || <br />}</div>)}
      </div>
      <a href={whatsAppLink(text)} target="_blank" rel="noopener noreferrer" onClick={onClose} className="flex items-center justify-center w-full h-12 rounded-xl bg-[#25D366] text-[#0A0A0A] text-[15px] font-semibold mb-2">Share on WhatsApp</a>
      <button onClick={() => void copy()} className="w-full h-11 rounded-md border border-border text-[13px] text-textPrimary hover:bg-secondary">Copy text</button>
    </Sheet>
  );
}
