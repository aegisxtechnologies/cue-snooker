import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { accountingReport, clubDay, clubTimeZone, dayStart, periodRange, reportCsv, type Period } from '../../../src/core/accounting';
import type { ClubSnapshot } from './club-repository';
import Calendar, { dayLabel } from './Calendar';
import { saveCsv, shareSavedCsv } from './secure-secrets';
import { shareReport } from './share-report';
import { rupees } from './TableBoard';
import { Sheet } from './TableSheets';

type Pick = 'today' | 'week' | 'month' | 'all' | 'custom';
const PICKS: { id: Exclude<Pick, 'custom'>; label: string; period: Period }[] = [
  { id: 'today', label: 'Today', period: 'daily' }, { id: 'week', label: 'This week', period: 'weekly' },
  { id: 'month', label: 'Month', period: 'monthly' }, { id: 'all', label: 'All', period: 'all' },
];
const pickName: Record<Pick, string> = { today: 'Today', week: 'This week', month: 'This month', all: 'All time', custom: 'Custom range' };
const GREEN = '#2FCB5E', DEEP = '#1D7A3C';

const Icon = ({ size = 20, color, children }: { size?: number; color?: string; children: ReactNode }) =>
  <svg style={{ flex: 'none' }} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const WhatsApp = ({ size = 20 }: { size?: number }) => <Icon size={size} color="#0A0A0A"><path d="M3 21l1.6-5A8.5 8.5 0 1 1 8 19.4z"/><path d="M9 9c0 3 3 6 6 6l1.5-1.5-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z"/></Icon>;

const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const dayCount = (first: string, last: string) => Math.round((Date.parse(last + 'T12:00:00Z') - Date.parse(first + 'T12:00:00Z')) / 86400000) + 1;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: clubTimeZone });
const shortMonth = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "Mon 7 – Sun 13 Dec": the month is only written once when both ends fall in the same month. */
export const rangeText = (first: string, last: string) =>
  first === last ? dayLabel(first)
    : first.slice(0, 7) === last.slice(0, 7) ? dayLabel(first).replace(/ [A-Za-z]+$/, '') + ' – ' + dayLabel(last)
      : dayLabel(first) + ' – ' + dayLabel(last);

function resolve(pick: Pick, custom: { from: string; to: string }, now: number, data: ClubSnapshot) {
  const today = clubDay(now);
  if (pick === 'custom') return { first: custom.from, last: custom.to, start: dayStart(custom.from), end: dayStart(custom.to) + 86400000 };
  if (pick === 'all') {
    const days = data.logs.map(l => clubDay(l.timestamp)).sort();
    return { first: days[0] ?? today, last: today, start: -Infinity, end: Infinity };
  }
  const p = periodRange(PICKS.find(x => x.id === pick)!.period, now);
  return { first: p.first, last: addDays(p.last, -1), start: p.start, end: p.end };
}

/** File name such as cuecloud-7-13-dec.csv. */
function csvName(pick: Pick, first: string, last: string) {
  if (pick === 'all') return 'cuecloud-all-time.csv';
  const d = (day: string) => String(Number(day.slice(8)));
  const m = (day: string) => shortMonth(day).toLowerCase();
  if (first === last) return `cuecloud-${d(first)}-${m(first)}.csv`;
  return first.slice(0, 7) === last.slice(0, 7) ? `cuecloud-${d(first)}-${d(last)}-${m(last)}.csv` : `cuecloud-${d(first)}-${m(first)}-${d(last)}-${m(last)}.csv`;
}

type Row = ReturnType<typeof accountingReport>['rows'][number];
function groupSales(rows: Row[], keyOf: (r: Row) => string, nameOf: (r: Row) => string) {
  const map = new Map<string, { name: string; games: number; sales: number }>();
  for (const r of rows) {
    const key = keyOf(r), entry = map.get(key) ?? { name: nameOf(r), games: 0, sales: 0 };
    entry.games += r.games; entry.sales += r.sales; map.set(key, entry);
  }
  return Array.from(map.values()).filter(e => e.games || e.sales).sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
}

/** Plain text for the WhatsApp message. The preview shows exactly this, so what you see is what is sent. */
export function reportText(input: {
  clubName: string; label: string; games: number; sales: number; cash: number; due: number;
  byTable: { name: string; sales: number }[]; byType: { name: string; games: number; sales: number }[];
}) {
  const lines = ['*CueCloud report*', input.clubName.trim() || 'My club', input.label, '',
    `Games: ${input.games}`, `Sales: ${rupees(input.sales)}`, `Cash collected: ${rupees(input.cash)}`, `Unpaid: ${rupees(input.due)}`];
  if (input.byTable.length) { lines.push('', '*By table*'); for (const t of input.byTable) lines.push(`${t.name}: ${rupees(t.sales)}`); }
  if (input.byType.length) { lines.push('', '*By game type*'); for (const t of input.byType) lines.push(`${t.name}: ${plural(t.games, 'game')}, ${rupees(t.sales)}`); }
  return lines.join('\n');
}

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
  return <div className="rp-card rp-chart">
    <div className="rp-card-t">{title}</div>
    <svg className="rp-svg" viewBox="0 0 342 184" role="img" aria-label={aria}>
      {[150, 75, 0].map(y => <line key={y} x1="0" x2={W} y1={y} y2={y} stroke="#2C2C2C" strokeWidth="1"/>)}
      {items.map((item, i) => {
        const h = item.value > 0 ? Math.max(5, (item.value / top) * base) : 0, x = items.length > 1 ? i * slot : (W - bar) / 2;
        return <g key={i}>
          {h > 0 && <path d={`M${x.toFixed(1)} ${base} v${-(h - 4)} a4 4 0 0 1 4 -4 h${bar - 8} a4 4 0 0 1 4 4 v${h - 4} z`} fill={i === best ? GREEN : DEEP}/>}
          <text x={(x + bar / 2).toFixed(1)} y="170" textAnchor="middle" fontSize="12" fill="#A0A0A0">{item.label}</text>
          {i === best && <text x={(x + bar / 2).toFixed(1)} y={(base - h - 8).toFixed(1)} textAnchor="middle" fontSize="12" fontWeight="600" fill="#FFFFFF">{short(item.value)}</text>}
        </g>;
      })}
    </svg>
  </div>;
}

/** Reports tab and its "Full breakdown" page. Both read the same range, so they stay in step. */
export default function ReportsScreen({ data, now, clubName, details, onNavigate }: {
  data: ClubSnapshot; now: number; clubName: string; details: boolean; onNavigate: (path: string) => void;
}) {
  const today = clubDay(now);
  const [pick, setPick] = useState<Pick>('week');
  const [custom, setCustom] = useState({ from: today, to: today });
  const [calendar, setCalendar] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; share?: boolean } | null>(null);
  useEffect(() => { if (!note) return; const id = window.setTimeout(() => setNote(null), 8000); return () => window.clearTimeout(id); }, [note]);

  const range = resolve(pick, custom, now, data);
  const report = useMemo(() => accountingReport(data, range.start, range.end, now), [data, range.start, range.end, now]);
  const label = pick === 'all' ? 'All time' : rangeText(range.first, range.last);
  const nameOf = (r: Row) => data.tables.find(t => t.id === r.tableId)?.name ?? r.tableName;
  const byTable = groupSales(report.rows, r => r.tableId, nameOf);
  const byType = groupSales(report.rows, r => r.gameType, r => r.gameType);
  const text = reportText({
    clubName, label: pick === 'all' ? 'All time' : `${label} ${range.last.slice(0, 4)}`, games: report.games, sales: report.sales, cash: report.cash, due: report.due,
    byTable, byType,
  });

  const exportCsv = async () => {
    if (busy) return;
    setBusy(true); setNote(null);
    try {
      const name = csvName(pick, range.first, range.last);
      if (await saveCsv(name, reportCsv(data, range.start, range.end, now))) setNote({ text: `Saved ${name}`, share: true });
    } catch { setNote({ text: 'Could not save the report. Try again.' }); }
    setBusy(false);
  };
  const shareFile = async () => { try { await shareSavedCsv(); } catch { setNote({ text: 'Could not open sharing. Try again.' }); } };

  const toast = note && <div className="rp-toast" role="status"><span>{note.text}</span>{note.share && <button onClick={() => void shareFile()}>Share</button>}</div>;

  if (details) return <Details report={report} byType={byType} label={label} period={pickName[pick]} onBack={() => onNavigate('/reports')}/>;

  const chart = buckets(report.rows, range.first, range.last);
  const maxTable = Math.max(1, ...byTable.map(t => t.sales));
  return <div className="pg" role="region" aria-label="Reports">
    <div className="pg-head"><h1>Reports</h1><span className="pg-meta">{label}</span></div>
    <div className="chips sm" role="group" aria-label="Period">
      {PICKS.map(p => <button key={p.id} className={'chip' + (pick === p.id ? ' on' : '')} aria-pressed={pick === p.id} onClick={() => setPick(p.id)}><span>{p.label}</span></button>)}
      <button className={'chip' + (pick === 'custom' ? ' on' : '')} aria-pressed={pick === 'custom'} onClick={() => setCalendar(true)}>
        <span><Icon size={14}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></Icon>Custom</span>
      </button>
    </div>
    <div className="sum" aria-label={`Totals for ${label}`}>
      <div><div className="sum-l">Net sales</div><div className="sum-v">{rupees(report.sales)}</div></div>
      <div><div className="sum-l">Net cash</div><div className="sum-v">{rupees(report.cash)}</div></div>
      <div><div className="sum-l">Unpaid</div><div className={'sum-v' + (report.due ? ' amber' : '')}>{rupees(report.due)}</div></div>
      <div><div className="sum-l">Refund credit</div><div className="sum-v">{rupees(report.credit)}</div></div>
    </div>
    <Chart title={chart.title} what={chart.what} items={chart.items} period={pickName[pick]}/>
    <div className="rp-card rp-tables">
      <div className="rp-card-top"><span className="rp-card-t">By table</span><button className="rp-link" onClick={() => onNavigate('/reports/details')}>Full breakdown</button></div>
      {byTable.length === 0 && <div className="pg-meta">No games or payments in this period.</div>}
      {byTable.slice(0, 4).map(t => <div className="rp-bar-row" key={t.name}>
        <span className="rp-bar-name">{t.name}</span>
        <div className="rp-track"><div style={{ width: Math.max(0, Math.round(t.sales / maxTable * 100)) + '%' }}/></div>
        <span className="rp-bar-val">{rupees(t.sales)}</span>
      </div>)}
    </div>
    <div className="rp-actions">
      <button className="rp-wa" onClick={() => setPreview(true)}><WhatsApp/>Share on WhatsApp</button>
      <button className="rp-csv" disabled={busy} onClick={() => void exportCsv()}><Icon color={GREEN}><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></Icon>Export CSV</button>
    </div>
    {toast}
    {calendar && <Calendar mode="range" title="Custom range" initialFrom={range.first} initialTo={range.last < today ? range.last : today} maxDay={today} applyLabel="Show this range"
      onClose={() => setCalendar(false)} onApply={(from, to) => { setCustom({ from, to }); setPick('custom'); setCalendar(false); }}/>}
    {preview && <ShareSheet text={text} onClose={() => setPreview(false)}/>}
  </div>;
}

/** WhatsApp bubble: *text* renders bold, exactly as WhatsApp shows it. */
function ShareSheet({ text, onClose }: { text: string; onClose: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true); setError('');
    try { await shareReport(text); onClose(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open sharing. Try again.'); setBusy(false); }
  };
  return <Sheet label="Share this report" onClose={onClose}>
    <div className="cc-row">
      <div><h2>Share this report</h2><div className="cc-sub">Opens the Android share sheet. Works offline.</div></div>
      <button className="cc-cancel" onClick={onClose}>Cancel</button>
    </div>
    <div className="wa-bubble" aria-label="Message preview">
      {text.split('\n').map((line, i) => <div key={i}>{/^\*.*\*$/.test(line) ? <b>{line.slice(1, -1)}</b> : line || <br/>}</div>)}
    </div>
    {error && <div role="alert" className="cc-error">{error}</div>}
    <button className="wa-send" disabled={busy} onClick={() => void send()}><WhatsApp size={22}/>Share on WhatsApp</button>
  </Sheet>;
}

function Details({ report, byType, label, period, onBack }: {
  report: ReturnType<typeof accountingReport>; byType: { name: string; games: number; sales: number }[]; label: string; period: string; onBack: () => void;
}) {
  const maxType = Math.max(1, ...byType.map(t => t.sales));
  const LIMIT = 200;
  const lines: { key: string; title: string; sub: string; amount: string; tone?: string }[] = [];
  for (const m of [...report.rows].reverse()) {
    const when = `${dayLabel(clubDay(m.timestamp))}, ${clock(m.timestamp)}`, title = `${m.tableName} · ${m.gameType}`;
    const signed = (n: number) => n < 0 ? '- ' + rupees(-n) : rupees(n);
    if (m.kind === 'charge') {
      lines.push({ key: m.id, title, sub: `${when} · Games logged`, amount: rupees(m.sales) });
      if (m.collected > 0) lines.push({ key: m.id + 'p', title, sub: `${when} · Paid up front`, amount: rupees(m.collected), tone: 'green' });
    } else if (m.kind === 'collect') lines.push({ key: m.id, title, sub: `${when} · ${m.reason ? 'Collected: ' + m.reason : 'Collected later'}`, amount: rupees(m.collected), tone: 'green' });
    else if (m.kind === 'refund') lines.push({ key: m.id, title, sub: `${when} · Refund: ${m.reason}`, amount: '- ' + rupees(m.refunded), tone: 'coral' });
    else if (m.kind === 'discount') lines.push({ key: m.id, title, sub: `${when} · Discount: ${m.reason}`, amount: signed(m.sales), tone: 'muted' });
    else lines.push({ key: m.id, title, sub: `${when} · Games corrected: ${m.reason}`, amount: signed(m.sales) });
  }
  return <div className="pg g14" role="region" aria-label="Report breakdown">
    <div className="bill-bar">
      <button className="bill-back" aria-label="Back" onClick={onBack}><Icon size={24}><path d="M15 6l-6 6 6 6"/></Icon></button>
      <div className="bill-bar-title">Report breakdown</div>
    </div>
    <div className="pg-meta">{label} · {period}</div>
    <div className="rp-card rp-types">
      <h2>By game type</h2>
      {byType.length === 0 && <div className="pg-meta">No games in this period.</div>}
      {byType.map(t => <div className="rp-type" key={t.name}>
        <div className="rp-type-top"><span>{t.name}</span><span>{plural(t.games, 'game')} · <b>{rupees(t.sales)}</b></span></div>
        <div className="rp-track"><div style={{ width: Math.max(0, Math.round(t.sales / maxType * 100)) + '%' }}/></div>
      </div>)}
    </div>
    <div className="rp-ledger">
      <h2>Period ledger</h2>
      {lines.length === 0 && <div className="pg-meta rp-none">Nothing was logged in this period.</div>}
      {lines.slice(0, LIMIT).map(l => <div className="rp-led" key={l.key}>
        <div className="led-main"><div className="led-t">{l.title}</div><div className="led-s">{l.sub}</div></div>
        <div className={'led-amt' + (l.tone ? ' ' + l.tone : '')}>{l.amount}</div>
      </div>)}
      {lines.length > LIMIT && <div className="pg-meta rp-none">Showing the latest {LIMIT} entries. Export CSV for all of them.</div>}
    </div>
  </div>;
}
