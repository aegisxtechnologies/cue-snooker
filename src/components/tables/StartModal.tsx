'use client';

import { useState } from 'react';
import { GameType, GAME_TYPES } from '@/lib/constants';
import { useDialog } from '@/lib/useDialog';
import { useTableStore } from '@/stores/useTableStore';
import type { BoardSession, BoardTable } from '@/components/club/board-types';

interface StartModalProps {
  table: BoardTable;
  onClose: (newSession?: BoardSession) => void;
}

export default function StartModal({ table, onClose }: StartModalProps) {
  // As on the phone: Full Frame is picked to begin with, and each type shows its minutes and price.
  const [selType, setSelType] = useState<GameType | null>(GAME_TYPES.includes('Full Frame' as GameType) ? 'Full Frame' as GameType : null);
  const durations = useTableStore(s => s.durations) as Record<string, number>;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const box = useDialog(() => { if (!loading) onClose(); });

  const handleStart = async () => {
    if (!selType) {
      setError('Pick a game type first.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId: table.id,
          gameType: selType
        })
      });

      if (res.ok) {
        const session = await res.json();
        onClose(session); // Pass back session for optimistic UI update
      } else {
        const err = await res.json().catch(() => ({}));
        setError(err.error || 'Failed to start session.');
      }
    } catch (e) {
      console.error(e);
      setError('Error starting session.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 flex items-center justify-center z-[100]" onClick={() => { if (!loading) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="start-title" tabIndex={-1} className="bg-primary rounded-xl p-5 w-[300px] border-0.5 border-border outline-none" onClick={event => event.stopPropagation()}>
        <div id="start-title" className="text-[14px] font-medium mb-[3px]">Start — {table.name}</div>
        <div className="text-[12px] text-textTertiary mb-[14px]">Pick a game type to start the timer</div>

        <div className="grid grid-cols-2 gap-[7px] mb-[14px]" role="group" aria-label="Game type">
          {GAME_TYPES.map(tp => {
            const isSel = selType === tp;
            const tableRates = (table.rates || {}) as Record<string, number>;
            return (
              <button
                type="button"
                key={tp}
                aria-pressed={isSel}
                onClick={() => { setSelType(tp); setError(''); }}
                className={`py-[11px] px-2 rounded-md border-0.5 cursor-pointer text-center transition-colors duration-100 ${
                  isSel ? 'border-[1.5px] border-green bg-greenLight' : 'border-border bg-secondary hover:border-[#888]'
                }`}
              >
                <div className="text-[12px] font-medium text-textPrimary">{tp}</div>
                <div className={`text-[11px] mt-[2px] ${isSel ? 'text-greenDark' : 'text-textTertiary'}`}>
                  {Math.round((durations[tp] || 600) / 60)} min · Rs {tableRates[tp] || 0}
                </div>
              </button>
            );
          })}
        </div>

        {error && <p role="alert" className="mb-[10px] rounded-md bg-red/10 text-red text-[12px] px-3 py-2">{error}</p>}
        <button
          onClick={handleStart}
          disabled={loading || !selType}
          className="w-full p-[10px] rounded-md border-none bg-textPrimary text-onInk text-[13px] font-medium cursor-pointer hover:opacity-90 font-sans disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Starting timer...' : 'Start timer'}
        </button>
        <button
          onClick={() => onClose()}
          disabled={loading}
          className="w-full p-[7px] rounded-md border-0.5 border-border bg-transparent text-[12px] text-textSecondary cursor-pointer hover:bg-secondary font-sans mt-[5px]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
