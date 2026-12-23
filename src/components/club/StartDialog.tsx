'use client';

import { useState } from 'react';
import DialogFrame from './DialogFrame';
import { GameType, GAME_TYPES } from '@/lib/constants';
import type { BoardTable } from './board-types';

interface StartModalProps {
  start: (tableId: string, gameType: GameType) => Promise<unknown>;
  table: BoardTable;
  onClose: (newSession?: unknown) => void;
}

export default function StartModal({ table, onClose, start }: StartModalProps) {
  const [selType, setSelType] = useState<GameType | null>(null);
  const [loading, setLoading] = useState(false);

  const handleStart = async () => {
    if (!selType) {
      alert('Please select a game type.');
      return;
    }

    setLoading(true);
    try {
      const session = await start(table.id, selType);
      onClose(session);
    } catch (e) {
      console.error(e);
      alert('Error starting session.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <DialogFrame title="Start timer" onClose={() => onClose()}>
      <div className="dialog-card bg-primary rounded-xl p-5 w-[300px] border-0.5 border-border">
        <div className="text-[14px] font-medium mb-[3px]">Start — {table.name}</div>
        <div className="text-[12px] text-textTertiary mb-[14px]">Select game type to start timer</div>

        <div className="dlg-options grid grid-cols-2 gap-[7px] mb-[14px]">
          {GAME_TYPES.map(tp => {
            const isSel = selType === tp;
            const tableRates = (table.rates || {}) as Record<string, number>;
            return (
              <button type="button"
                key={tp}
                onClick={() => setSelType(tp)}
                className={`dlg-option py-[11px] px-2 rounded-md border-0.5 cursor-pointer text-center transition-colors duration-100 ${
                  isSel ? 'border-[1.5px] border-green bg-greenLight' : 'border-border bg-secondary hover:border-[#888]'
                }`}
              >
                <div className="text-[12px] font-medium text-textPrimary">{tp}</div>
                <div className={`text-[11px] mt-[2px] ${isSel ? 'text-greenDark' : 'text-textTertiary'}`}>
                  PKR {tableRates[tp] || 0}
                </div>
              </button>
            );
          })}
        </div>

        <button
          onClick={handleStart}
          disabled={loading}
          className="dlg-primary w-full p-[10px] rounded-md border-none bg-textPrimary text-white text-[13px] font-medium cursor-pointer hover:opacity-90 font-sans disabled:opacity-50"
        >
          {loading ? 'Starting timer...' : 'Start timer'}
        </button>
        <button
          onClick={() => onClose()}
          disabled={loading}
          className="dlg-secondary w-full p-[7px] rounded-md border-0.5 border-border bg-transparent text-[12px] text-textSecondary cursor-pointer hover:bg-secondary font-sans mt-[5px]"
        >
          Cancel
        </button>
      </div>
    </DialogFrame>
  );
}
