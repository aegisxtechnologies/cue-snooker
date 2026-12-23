'use client';

import { useState, useEffect, useRef } from 'react';
import { GameType } from '@/lib/constants';
import { timerSnapshot, formatTimer as formatSeconds } from '@/core/timer';
import { IconPlayerPlay, IconCheck } from '@tabler/icons-react';
import type { BoardTable } from './board-types';

interface TableCardProps {
  durations: Record<string, number>;
  table: BoardTable; // Enriched table containing active session startedAt, sessionId, type
  onStartClick: (id: string) => void;
  onLogClick: (id: string) => void;
  onStopClick: (sessionId: string) => void;
}

const playBuzzer = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();

    // Play 3 short, crisp high-pitch beeps
    const beep = (delayMs: number) => {
      setTimeout(() => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime); // 880Hz (A5 note)

        gain.gain.setValueAtTime(0, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.3, ctx.currentTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start();
        osc.stop(ctx.currentTime + 0.1);
      }, delayMs);
    };

    beep(0);
    beep(200);
    beep(400);
  } catch (e) {
    console.error('Audio buzzer failed to play:', e);
  }
};

export default function TableCard({ table, durations, onStartClick, onLogClick, onStopClick }: TableCardProps) {
  const [, setTick] = useState(0);
  const buzzerPlayed = useRef(false);

  const startedAt = table.startedAt ?? null;
  const sessionId = table.sessionId ?? null;
  const isActive = table.state === 'running' && startedAt !== null;

  // 1-second interval to tick the timer
  useEffect(() => {
    if (!isActive) return;

    const timer = setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [isActive]);

  // Reset buzzer flag whenever session changes
  useEffect(() => {
    buzzerPlayed.current = false;
  }, [table.sessionId]);

  // Calculate elapsed & remaining time dynamically
  let remaining = 0;
  let isOT = false;
  let duration = 600;

  if (isActive && startedAt && table.type) {
    duration = durations[table.type as GameType] || 600;
    const snapshot = timerSnapshot(startedAt, duration, Date.now());
    remaining = snapshot.remaining;
    isOT = snapshot.isOvertime;

    // Trigger buzzer once on transition to overtime
    if (isOT && !buzzerPlayed.current) {
      buzzerPlayed.current = true;
      playBuzzer();
    }
  }

  const isRun = isActive && !isOT;
  const isOvertime = isActive && isOT;
  const isIdle = table.state === 'idle';

  const rates = (table.rates || {}) as Record<string, number>;
  const elapsedShare = isActive ? Math.min(1, Math.max(0, 1 - remaining / duration)) : 0;
  const endsAt = isActive && table.startedAt ? new Date(Date.parse(table.startedAt) + duration * 1000) : null;
  const endsLabel = endsAt ? endsAt.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }) : '';

  return (
    <div className={`table-card bg-primary border-0.5 border-border rounded-lg p-3 transition-colors duration-200 ${
      isRun ? 'tc-running border-[1.5px] border-green' : isOvertime ? 'tc-overtime border-[1.5px] border-red animate-pulse-slow' : 'tc-idle'
    }`}>
      <span className="tc-rail" aria-hidden />
      <div className="tc-head flex justify-between items-start mb-[7px]">
        <div className="tc-id">
          <div className="tc-name text-[13px] font-medium">{table.name}</div>
          {table.startedBy&&<p className="tc-meta text-[11px] text-textSecondary">Started by {table.startedBy}</p>}
        </div>
        <span className={`tc-chip text-[10px] px-2 py-[2px] rounded-full inline-block capitalize ${
          table.type ? 'bg-greenLight text-greenDark font-medium' : 'bg-secondary text-textTertiary'
        }`}>
          <span aria-hidden className={`tc-dot ${isRun ? 'bg-green' : isOvertime ? 'bg-red' : 'bg-border'}`} />
          {table.type || 'idle'}
        </span>
      </div>

      {isIdle ? (
        <div className="tc-timer-block tc-ready">
          <div className="tc-timer text-[22px] font-medium text-border my-[6px] mb-[2px]" aria-label="No active session">Ready</div>
          <div className="tc-caption text-[10px] text-textTertiary mb-[7px]">Free now · tap Start to open the table</div>
        </div>
      ) : (
        <div className="tc-timer-block">
          <div className={`tc-timer text-[24px] font-medium my-[6px] mb-[1px] ${
            isOvertime ? 'text-red animate-pulse-fast font-semibold' : 'text-textPrimary'
          }`}>
            {isOvertime ? '+' : ''}{formatSeconds(remaining)}
          </div>
          <div className="tc-caption text-[10px] text-textTertiary mb-[7px]">
            {isOvertime ? 'overtime · frame ran over' : endsLabel ? `remaining · ends ${endsLabel}` : 'remaining'}
          </div>
          <div className="tc-bar" aria-hidden><span style={{ width: `${isOvertime ? 100 : Math.round(elapsedShare * 100)}%` }} /></div>
        </div>
      )}

      <div className="tc-stats">
        <span className="tc-games text-[11px] text-textSecondary">{table.games ?? 0} {table.games === 1 ? 'game' : 'games'} today</span>
        {table.type && <span className="tc-rate text-[10px] text-textTertiary">PKR {(table.rate ?? rates[table.type] ?? 0)}/game</span>}
      </div>

      <div className="tc-actions">
      {isIdle ? (
        <button
          onClick={() => onStartClick(table.id)}
          className="tc-btn tc-btn-start w-full p-[7px] rounded-md text-[12px] font-medium border-0.5 border-green bg-greenLight text-greenDark hover:bg-[#9FE1CB] flex items-center justify-center gap-1 font-sans cursor-pointer transition-colors"
        >
          <IconPlayerPlay size={11} /> Start
        </button>
      ) : isOvertime ? (
        <>
          <button
            onClick={() => onLogClick(table.id)}
            className="tc-btn tc-btn-log w-full p-[7px] rounded-md text-[12px] font-medium border border-red bg-redLight text-redDark hover:bg-[#F7C1C1] flex items-center justify-center gap-1 font-sans mb-1 cursor-pointer transition-colors"
          >
            <IconCheck size={11} /> Log game
          </button>
          <button
            onClick={() => sessionId && onStopClick(sessionId)}
            className="tc-btn tc-btn-ghost w-full p-[6px] rounded-md text-[11px] border-0.5 border-border bg-transparent text-textSecondary hover:bg-secondary font-sans mt-[3px] cursor-pointer transition-colors"
          >
            Stop without logging
          </button>
        </>
      ) : (
        <>
          <button
            onClick={() => onLogClick(table.id)}
            className="tc-btn tc-btn-log w-full p-[7px] rounded-md text-[12px] font-medium border border-border bg-primary text-textPrimary hover:bg-secondary flex items-center justify-center gap-1 font-sans mb-1 cursor-pointer transition-colors"
          >
            Log early
          </button>
          <button
            onClick={() => sessionId && onStopClick(sessionId)}
            className="tc-btn tc-btn-ghost w-full p-[6px] rounded-md text-[11px] border-0.5 border-border bg-transparent text-textSecondary hover:bg-secondary font-sans mt-[3px] cursor-pointer transition-colors"
          >
            Stop
          </button>
        </>
      )}
      </div>
    </div>
  );
}
