import { useState } from 'react';
import { Sheet } from './TableSheets';

/** "Mon 7 Dec" for a club day such as "2026-12-07". Days are plain calendar dates, so UTC noon avoids any shift. */
export const dayLabel = (day: string) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n: number) => String(n).padStart(2, '0');
const Chevron = ({ flip }: { flip?: boolean }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={flip ? { transform: 'scaleX(-1)' } : undefined}><path d="M9 6l6 6-6 6"/></svg>;

/**
 * Month calendar in a bottom sheet. `range` picks From and To (Reports); `day` picks one date (History).
 * Days after `maxDay` can't be chosen, because nothing can be logged in the future.
 */
export default function Calendar({ mode, title, initialFrom, initialTo, maxDay, applyLabel, onApply, onClose }: {
  mode: 'day' | 'range'; title: string; initialFrom: string; initialTo: string; maxDay: string; applyLabel: string;
  onApply: (from: string, to: string) => void; onClose: () => void;
}) {
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(mode === 'range' ? initialTo : initialFrom);
  const [editing, setEditing] = useState<'from' | 'to'>('from');
  const [month, setMonth] = useState(() => { const [y, m] = initialFrom.split('-').map(Number); return { y, m: m - 1 }; });
  const first = new Date(Date.UTC(month.y, month.m, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(month.y, month.m + 1, 0)).getUTCDate();
  const monthName = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const key = (d: number) => `${month.y}-${pad(month.m + 1)}-${pad(d)}`;
  const step = (by: number) => setMonth(({ y, m }) => { const next = new Date(Date.UTC(y, m + by, 1)); return { y: next.getUTCFullYear(), m: next.getUTCMonth() }; });
  const atMax = `${month.y}-${pad(month.m + 1)}` >= maxDay.slice(0, 7);

  const pick = (day: string) => {
    if (mode === 'day') { setFrom(day); setTo(day); return; }
    if (editing === 'from') { setFrom(day); setTo(day); setEditing('to'); return; }
    if (day < from) { setTo(from); setFrom(day); } else setTo(day);
    setEditing('from');
  };

  return <Sheet label={title} onClose={onClose}>
    <div className="cc-row">
      <div><h2>{title}</h2><div className="cc-sub" aria-live="polite">{monthName}</div></div>
      <div className="cal-nav">
        <button aria-label="Previous month" onClick={() => step(-1)}><Chevron flip/></button>
        <button aria-label="Next month" disabled={atMax} onClick={() => step(1)}><Chevron/></button>
        <button className="cc-cancel" onClick={onClose}>Cancel</button>
      </div>
    </div>
    <div className="cal-boxes">
      {mode === 'range'
        ? <>
          <button className={'cal-box' + (editing === 'from' ? ' on' : '')} onClick={() => setEditing('from')}><span>From</span><b>{dayLabel(from)}</b></button>
          <button className={'cal-box' + (editing === 'to' ? ' on' : '')} onClick={() => setEditing('to')}><span>To</span><b>{dayLabel(to)}</b></button>
        </>
        : <div className="cal-box on"><span>Date</span><b>{dayLabel(from)}</b></div>}
    </div>
    <div className="cal-grid" role="grid" aria-label={monthName}>
      {WEEK.map(w => <span key={w} className="cal-week">{w}</span>)}
      {Array.from({ length: lead }, (_, i) => <span key={'b' + i}/>)}
      {Array.from({ length: count }, (_, i) => {
        const day = key(i + 1), future = day > maxDay;
        const end = day === from || day === to, between = mode === 'range' && day > from && day < to;
        return <button key={day} className={'cal-day' + (end ? ' end' : between ? ' between' : '') + (future ? ' future' : '')}
          disabled={future} aria-pressed={end} aria-label={dayLabel(day)} onClick={() => pick(day)}>{i + 1}</button>;
      })}
    </div>
    <button className="cc-primary" onClick={() => onApply(from, to)}>{applyLabel}</button>
  </Sheet>;
}
