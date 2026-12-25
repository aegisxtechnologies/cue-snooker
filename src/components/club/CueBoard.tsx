'use client';

import { useEffect, useRef } from 'react';
import { formatTimer, timerSnapshot } from '@/core/timer';
import { playBuzzer } from '@/lib/buzzer';
import type { BoardTable } from './board-types';

/**
 * The Live tables board, the same layout as the phone app's (apps/mobile/src/TableBoard.tsx): a title with the day and club,
 * a Running / Games today / Sales today strip, an overtime alert, then one card per table with a timer and progress bar.
 * It only draws; the page owns the data and what each tap does.
 */
export const rupees = (amount: number) => 'Rs ' + new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 }).format(Math.round(amount));
const sessionRate = (table: BoardTable) => table.rate ?? (table.type ? table.rates?.[table.type] : undefined) ?? 0;

function tableClock(table: BoardTable, durations: Record<string, number>, now: number) {
  if (table.state !== 'running' || !table.startedAt || !table.type) return null;
  const duration = durations[table.type] || 600;
  const { remaining, isOvertime } = timerSnapshot(table.startedAt, duration, now);
  return { duration, remaining, isOvertime, elapsedShare: Math.min(1, Math.max(0, 1 - remaining / duration)) };
}

const Play = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>;
const Warning = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h.01" /></svg>;
const Cloud = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z" /></svg>;

interface Props {
  tables: BoardTable[];
  durations: Record<string, number>;
  now: number;
  dateLabel: string;
  clubLabel: string;
  /** Small pill at the top right, for example "Synced". */
  chip?: { text: string; ok: boolean };
  gamesToday: number;
  salesToday: number;
  onStart: (tableId: string) => void;
  onOpenRunning: (tableId: string) => void;
  onLog: (tableId: string) => void;
}

export default function CueBoard({ tables, durations, now, dateLabel, clubLabel, chip, gamesToday, salesToday, onStart, onOpenRunning, onLog }: Props) {
  const clocks = new Map(tables.map(t => [t.id, tableClock(t, durations, now)] as const));
  const overtime = tables.filter(t => clocks.get(t.id)?.isOvertime).sort((a, b) => clocks.get(a.id)!.remaining - clocks.get(b.id)!.remaining);
  const runningCount = tables.filter(t => t.state === 'running').length;

  // Beep once per session when it crosses into overtime.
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
  // As on the phone: until a table has a price its bills add up to nothing, so the board says where to set the rates.
  const ratesMissing = tables.some(t => !Object.values(t.rates ?? {}).some(rate => rate > 0));
  const firstRun = ratesMissing && !runningCount && !gamesToday;

  return (
    <section className="tb" aria-label="Live tables">
      <div className="tb-head">
        <div><h1>Live tables</h1><div className="tb-sub">{dateLabel}{clubLabel ? ' · ' + clubLabel : ''}</div></div>
        {chip && <span className={'tb-offline' + (chip.ok ? ' tb-ok' : '')} data-testid="board-chip"><Cloud />{chip.text}</span>}
      </div>
      {!!tables.length && (
        <div className="tb-stats" role="group" aria-label="Today at this club">
          <div><div className="tb-stat-label">Running</div><div className="tb-stat-value">{runningCount} of {tables.length}</div></div>
          <i aria-hidden />
          <div><div className="tb-stat-label">Games today</div><div className="tb-stat-value">{gamesToday}</div></div>
          <i aria-hidden />
          <div><div className="tb-stat-label">Net sales today</div><div className="tb-stat-value">{rupees(salesToday)}</div></div>
        </div>
      )}
      {worst && worstClock && (
        <button className="tb-alert" onClick={() => onLog(worst.id)}>
          <Warning />
          <span className="tb-alert-text">{overtime.length === 1
            ? <><b>{worst.name} is over time</b> by {formatTimer(worstClock.remaining)}</>
            : <><b>{overtime.length} tables are over time</b> · {worst.name} by {formatTimer(worstClock.remaining)}</>}</span>
          <span className="tb-alert-act">Log it</span>
        </button>
      )}
      {firstRun && !!tables.length && (
        <div className="tb-first" role="region" aria-label="Getting started">
          <div className="tb-first-title">Start your first game</div>
          <ol><li>1. Set a price for each game type under Settings.</li><li>2. Tap Start on a table and pick a game type.</li><li>3. When the game ends, log the games to make the bill.</li></ol>
          <a className="tb-first-btn" href="/settings">Set your rates first</a>
        </div>
      )}
      {tables.length ? (
        <div className="tb-grid">{tables.map(table => {
          const clock = clocks.get(table.id);
          if (!clock) return (
            <button key={table.id} className="tb-card" onClick={() => onStart(table.id)} aria-label={`${table.name}, idle. Start a game`}>
              <div className="tb-card-top"><span className="tb-name">{table.name}</span><span className="tb-status tb-idle"><span className="tb-dot" />Idle</span></div>
              <div className="tb-meta">Ready for the next game</div>
              <div className="tb-start"><Play />Start</div>
            </button>
          );
          const over = clock.isOvertime;
          return (
            <button key={table.id} className={'tb-card ' + (over ? 'tb-over' : 'tb-run')} onClick={() => over ? onLog(table.id) : onOpenRunning(table.id)}
              aria-label={over ? `${table.name}, over time by ${formatTimer(clock.remaining)}. Log games` : `${table.name}, ${table.type}, ${formatTimer(clock.remaining)} left. Open`}>
              <div className="tb-card-top"><span className="tb-name">{table.name}</span><span className="tb-status"><span className="tb-dot" />{over ? 'Overtime' : 'Running'}</span></div>
              <div className="tb-meta">{table.type} · {rupees(sessionRate(table))}</div>
              <div className="tb-timer">{over ? '+' : ''}{formatTimer(clock.remaining)}</div>
              <div className="tb-bar" aria-hidden><span style={{ width: `${over ? 100 : Math.round(clock.elapsedShare * 100)}%` }} /></div>
              {table.startedBy && <div className="tb-by">Started by {table.startedBy}</div>}
            </button>
          );
        })}</div>
      ) : (
        <div className="empty-state"><h2>Your board is empty</h2><p>No tables configured. Add a table in Settings.</p><a className="empty-cta" href="/settings">Add your first table</a></div>
      )}
    </section>
  );
}
