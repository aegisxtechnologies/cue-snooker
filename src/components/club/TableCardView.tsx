'use client';

import { useState, useEffect, useRef } from 'react';
import { GameType } from '@/lib/constants';
import { timerSnapshot, formatTimer as formatSeconds } from '@/core/timer';
import { IconPlayerPlay, IconCheck } from '@tabler/icons-react';

interface TableCardProps {
  durations: Record<string, number>;
  table: any; // Enriched table containing active session startedAt, sessionId, type
  onStartClick: (id: string) => void;
  onLogClick: (id: string) => void;
  onStopClick: (sessionId: string) => void;
}

const playBuzzer = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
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
  const [tick, setTick] = useState(0);
  const buzzerPlayed = useRef(false);

  const isActive = table.state === 'running' && table.startedAt !== null;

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

  if (isActive && table.type) {
    duration = durations[table.type as GameType] || 600;
    const snapshot = timerSnapshot(table.startedAt, duration, Date.now());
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

  return (
    <div className={`bg-primary border-0.5 border-border rounded-lg p-3 transition-colors duration-200 ${
      isRun ? 'border-[1.5px] border-green' : isOvertime ? 'border-[1.5px] border-red animate-pulse-slow' : ''
    }`}>
      <div className="flex justify-between items-start mb-[7px]">
        <div>
          <div className="text-[13px] font-medium">{table.name}</div>
          {table.startedBy&&<p className="text-[11px] text-textSecondary">Started by {table.startedBy}</p>}
          <span className={`text-[10px] px-2 py-[2px] rounded-full mt-[3px] inline-block capitalize ${
            table.type ? 'bg-greenLight text-greenDark font-medium' : 'bg-secondary text-textTertiary'
          }`}>
            {table.type || 'idle'}
          </span>
        </div>
        <span className={`w-[7px] h-[7px] rounded-full mt-1 shrink-0 ${
          isRun ? 'bg-green' : isOvertime ? 'bg-red animate-ping' : 'bg-border'
        }`} />
      </div>

      {isIdle ? (
        <>
          <div className="text-[22px] font-medium text-border my-[6px] mb-[2px]">—</div>
          <div className="text-[10px] text-textTertiary mb-[7px]">idle</div>
        </>
      ) : (
        <>
          <div className={`text-[24px] font-medium my-[6px] mb-[1px] ${
            isOvertime ? 'text-red animate-pulse-fast font-semibold' : 'text-textPrimary'
          }`}>
            {isOvertime ? '+' : ''}{formatSeconds(remaining)}
          </div>
          <div className="text-[10px] text-textTertiary mb-[7px]">
            {isOvertime ? 'overtime' : 'remaining'}
          </div>
        </>
      )}

      <div className="text-[11px] text-textSecondary mb-1">{table.games} games today</div>
      <div className="text-[10px] text-textTertiary mb-2">
        {table.type ? `PKR ${(table.rate ?? rates[table.type] ?? 0)}/game` : ''}
      </div>

      {isIdle ? (
        <button
          onClick={() => onStartClick(table.id)}
          className="w-full p-[7px] rounded-md text-[12px] font-medium border-0.5 border-green bg-greenLight text-greenDark hover:bg-[#9FE1CB] flex items-center justify-center gap-1 font-sans cursor-pointer transition-colors"
        >
          <IconPlayerPlay size={11} /> Start
        </button>
      ) : isOvertime ? (
        <>
          <button
            onClick={() => onLogClick(table.id)}
            className="w-full p-[7px] rounded-md text-[12px] font-medium border border-red bg-redLight text-redDark hover:bg-[#F7C1C1] flex items-center justify-center gap-1 font-sans mb-1 cursor-pointer transition-colors"
          >
            <IconCheck size={11} /> Log game
          </button>
          <button
            onClick={() => onStopClick(table.sessionId)}
            className="w-full p-[6px] rounded-md text-[11px] border-0.5 border-border bg-transparent text-textSecondary hover:bg-secondary font-sans mt-[3px] cursor-pointer transition-colors"
          >
            Stop without logging
          </button>
        </>
      ) : (
        <>
          <button
            onClick={() => onLogClick(table.id)}
            className="w-full p-[7px] rounded-md text-[12px] font-medium border border-border bg-primary text-textPrimary hover:bg-secondary flex items-center justify-center gap-1 font-sans mb-1 cursor-pointer transition-colors"
          >
            Log early
          </button>
          <button
            onClick={() => onStopClick(table.sessionId)}
            className="w-full p-[6px] rounded-md text-[11px] border-0.5 border-border bg-transparent text-textSecondary hover:bg-secondary font-sans mt-[3px] cursor-pointer transition-colors"
          >
            Stop
          </button>
        </>
      )}
    </div>
  );
}
