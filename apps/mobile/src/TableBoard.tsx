import { useEffect, useRef } from 'react';
import { formatTimer, timerSnapshot } from '../../../src/core/timer';
import { playBuzzer } from './buzzer';

/** A table as the board needs it: the repository table plus its open session, if any. */
export interface BoardTable {
  id: string;
  name: string;
  rates?: Record<string, number>;
  state: string;
  type: string | null;
  startedAt: string | null;
  sessionId?: string;
  rate?: number;
  games: number;
  /** Who started the running game, when the club knows (staff sign-in). */
  startedBy?: string;
}

export const rupees = (amount: number) => 'Rs ' + new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 }).format(Math.round(amount));
export const sessionRate = (table: BoardTable) => table.rate ?? (table.type ? table.rates?.[table.type] : undefined) ?? 0;

/** Remaining/overtime seconds for a running table; null when idle. */
export function tableClock(table: BoardTable, durations: Record<string, number>, now: number) {
  if (table.state !== 'running' || !table.startedAt || !table.type) return null;
  const duration = durations[table.type] || 600;
  const { remaining, isOvertime } = timerSnapshot(table.startedAt, duration, now);
  return { duration, remaining, isOvertime, elapsedShare: Math.min(1, Math.max(0, 1 - remaining / duration)) };
}

interface BoardProps {
  tables: BoardTable[];
  durations: Record<string, number>;
  now: number;
  dateLabel: string;
  clubLabel: string;
  offlineNote: boolean;
  canConfigure: boolean;
  runningCount: number;
  gamesToday: number;
  salesToday: number;
  onStart: (tableId: string) => void;
  onOpenRunning: (tableId: string) => void;
  onLog: (tableId: string) => void;
  /** Nothing has been played yet: show the three-step intro instead of the day's totals. */
  firstRun?: boolean;
  /** The two tables on the board were added automatically when the owner first signed in. */
  starterNote?: boolean;
  onSetRates?: () => void;
  /** Pro with several clubs: the club name under the title opens the club switcher, and a chip says where the data lives. */
  clubSwitch?: { label: string; chip: string; onOpen: () => void };
}

const WifiOff = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18M2 9a15 15 0 0 1 5-3M22 9a15 15 0 0 0-8-4M5 12.5a10 10 0 0 1 3-2M19 12.5a10 10 0 0 0-3-2M8.5 16a5 5 0 0 1 7 0"/></svg>;
const ChevronDown = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2FCB5E" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>;
const Cloud = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2FCB5E" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/></svg>;
const Warning = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></svg>;
const Play = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>;

export default function TableBoard({ tables, durations, now, dateLabel, clubLabel, offlineNote, canConfigure, runningCount, gamesToday, salesToday, onStart, onOpenRunning, onLog, firstRun, starterNote, onSetRates, clubSwitch }: BoardProps) {
  const clocks = new Map(tables.map(t => [t.id, tableClock(t, durations, now)] as const));
  const overtime = tables
    .filter(t => clocks.get(t.id)?.isOvertime)
    .sort((a, b) => (clocks.get(a.id)!.remaining) - (clocks.get(b.id)!.remaining));

  // Beep once per session when it crosses into overtime (the shared card did this per card).
  const buzzed = useRef(new Set<string>());
  const overtimeKey = overtime.map(t => t.sessionId).join(',');
  useEffect(() => {
    for (const table of overtime) {
      if (table.sessionId && !buzzed.current.has(table.sessionId)) { buzzed.current.add(table.sessionId); playBuzzer(); }
    }
    // overtimeKey changes exactly when the set of overdue sessions changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overtimeKey]);

  const worst = overtime[0];
  const worstClock = worst && clocks.get(worst.id)!;
  // Starter tables begin with every rate at 0, so the nudge only stays until each table has a price.
  const ratesMissing = tables.some(t => !Object.values(t.rates ?? {}).some(rate => rate > 0));

  return <section className="tb" aria-label="Live tables">
    <div className="tb-head">
      {clubSwitch
        ? <button className="tb-switch" onClick={clubSwitch.onOpen} aria-label={`Switch club. Now showing ${clubSwitch.label}`}><div><h1>Live tables</h1><div className="tb-sub tb-sub-row">{clubSwitch.label}<ChevronDown/></div></div></button>
        : <div><h1>Live tables</h1><div className="tb-sub">{dateLabel} · {clubLabel}</div></div>}
      {clubSwitch ? <span className="tb-offline"><Cloud/>{clubSwitch.chip}</span> : offlineNote && <span className="tb-offline"><WifiOff/>Offline OK</span>}
    </div>
    {!!tables.length && !firstRun && <div className="tb-stats" role="group" aria-label="Today at this club">
      <div><div className="tb-stat-label">Running</div><div className="tb-stat-value">{runningCount} of {tables.length}</div></div>
      <i aria-hidden/>
      <div><div className="tb-stat-label">Games today</div><div className="tb-stat-value">{gamesToday}</div></div>
      <i aria-hidden/>
      <div><div className="tb-stat-label">Sales today</div><div className="tb-stat-value">{rupees(salesToday)}</div></div>
    </div>}
    {worst && worstClock && <button className="tb-alert" onClick={() => onLog(worst.id)}>
      <Warning/>
      <span className="tb-alert-text">{overtime.length === 1
        ? <><b>{worst.name} is over time</b> by {formatTimer(worstClock.remaining)}</>
        : <><b>{overtime.length} tables are over time</b> · {worst.name} by {formatTimer(worstClock.remaining)}</>}</span>
      <span className="tb-alert-act">Log it</span>
    </button>}
    {firstRun && !!tables.length && <div className="tb-first" role="region" aria-label="Getting started">
      <div className="tb-first-title">Start your first game</div>
      <ol><li>1. Tap Start on a table and pick a game type.</li><li>2. When the game ends, log the games to make the bill.</li><li>3. Check your totals under Reports.</li></ol>
      {canConfigure && onSetRates && ratesMissing && <button className="tb-first-btn" onClick={onSetRates}>Set your rates first</button>}
    </div>}
    {tables.length ? <div className="tb-grid">{tables.map(table => {
      const clock = clocks.get(table.id);
      if (!clock) return <button key={table.id} className="tb-card" onClick={() => onStart(table.id)} aria-label={`${table.name}, idle. Start a game`}>
        <div className="tb-card-top"><span className="tb-name">{table.name}</span><span className="tb-status tb-idle"><span className="tb-dot"/>Idle</span></div>
        <div className="tb-meta">Ready for the next game</div>
        <div className="tb-start"><Play/>Start</div>
      </button>;
      const over = clock.isOvertime;
      return <button key={table.id} className={'tb-card ' + (over ? 'tb-over' : 'tb-run')} onClick={() => over ? onLog(table.id) : onOpenRunning(table.id)}
        aria-label={over ? `${table.name}, over time by ${formatTimer(clock.remaining)}. Log games` : `${table.name}, ${table.type}, ${formatTimer(clock.remaining)} left. Open`}>
        <div className="tb-card-top"><span className="tb-name">{table.name}</span><span className="tb-status"><span className="tb-dot"/>{over ? 'Overtime' : 'Running'}</span></div>
        <div className="tb-meta">{table.type} · {rupees(sessionRate(table))}</div>
        <div className="tb-timer">{over ? '+' : ''}{formatTimer(clock.remaining)}</div>
        <div className="tb-bar" aria-hidden><span style={{ width: `${over ? 100 : Math.round(clock.elapsedShare * 100)}%` }}/></div>
        {table.startedBy && <div className="tb-meta">Started by {table.startedBy}</div>}
      </button>;
    })}</div> : <div className="empty-state"><span className="empty-mark" aria-hidden/><h2>Your board is empty</h2><p>No tables configured. Add a table in Settings.</p>{canConfigure && <a className="empty-cta" href="#/settings">Add your first table</a>}</div>}
    {firstRun && starterNote && !!tables.length && <div className="tb-first-note">We added two tables to get you going. Add more in Settings.</div>}
  </section>;
}
