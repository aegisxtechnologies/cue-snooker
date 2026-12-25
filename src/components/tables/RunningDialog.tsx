'use client';

import { useState } from 'react';
import { formatTimer, timerSnapshot } from '@/core/timer';
import { useDialog } from '@/lib/useDialog';
import type { BoardTable } from '@/components/club/board-types';

interface Props {
  table: BoardTable;
  durations: Record<string, number>;
  now: number;
  onLog: () => void;
  onStop: () => void;
  onClose: () => void;
}

/** What opens when a running table is tapped, as on the phone: the game, its timer, then Log games or Stop. */
export default function RunningDialog({ table, durations, now, onLog, onStop, onClose }: Props) {
  const box = useDialog(onClose);
  // Stopping without logging throws the game away, so it asks once more here instead of in a browser popup.
  const [confirming, setConfirming] = useState(false);
  const rate = table.rate ?? (table.type ? table.rates?.[table.type] : undefined) ?? 0;
  const duration = (table.type && durations[table.type]) || 600;
  const clock = table.startedAt ? timerSnapshot(table.startedAt, duration, now) : null;
  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-[100]" onClick={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={`${table.name} running`} tabIndex={-1} className="bg-primary w-full sm:w-[340px] rounded-t-xl sm:rounded-xl p-5 border border-border outline-none" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <div className="text-[18px] font-bold">{table.name}</div>
          <span className="text-[12px] font-semibold text-green">● Running</span>
        </div>
        <div className="text-[12px] text-textSecondary mb-3">{table.type} · Rs {rate}{table.startedBy ? ` · started by ${table.startedBy}` : ''}</div>
        <div className="text-[40px] font-bold text-green tabular-nums leading-none mb-4">{clock ? (clock.isOvertime ? '+' : '') + formatTimer(clock.remaining) : '--:--'}</div>
        {confirming ? (
          <>
            <div className="text-[14px] font-semibold mb-1">Stop without logging?</div>
            <div className="text-[12px] text-textSecondary mb-4">The table goes back to free. This game won&apos;t be billed or added to History.</div>
            <button onClick={onStop} autoFocus className="w-full h-12 rounded-md bg-red text-white text-[14px] font-semibold cursor-pointer hover:opacity-90 mb-2">Yes, stop it</button>
            <button onClick={() => setConfirming(false)} className="w-full h-10 rounded-md bg-transparent text-textSecondary text-[13px] cursor-pointer hover:bg-secondary">Go back</button>
          </>
        ) : (
          <>
            <button onClick={onLog} className="w-full h-12 rounded-md bg-textPrimary text-onInk text-[14px] font-semibold cursor-pointer hover:opacity-90 mb-2">Log games</button>
            <button onClick={() => setConfirming(true)} className="w-full h-12 rounded-md border border-border bg-transparent text-red text-[14px] font-medium cursor-pointer hover:bg-secondary mb-2">Stop without logging</button>
            <button onClick={onClose} className="w-full h-10 rounded-md bg-transparent text-textSecondary text-[13px] cursor-pointer hover:bg-secondary">Close</button>
          </>
        )}
      </div>
    </div>
  );
}
