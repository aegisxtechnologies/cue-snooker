'use client';

import { useState } from 'react';
import DialogFrame from './DialogFrame';

interface LogModalProps {
  log: (sessionId: string, gamesCount: number) => Promise<unknown>;
  table: any;
  onClose: () => void;
  onLogged: (msg: string, logData?: any) => void;
}

export default function LogModal({ table, onClose, onLogged, log }: LogModalProps) {
  const [logCount, setLogCount] = useState(1);
  const [loading, setLoading] = useState(false);

  const rates = (table.rates || {}) as Record<string, number>;
  const gameType = table.type || '6 Ball';
  const rate = rates[gameType] || 100;

  const changeGames = (d: number) => {
    setLogCount(prev => Math.max(1, prev + d));
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      const logData = await log(table.sessionId, logCount);
      onLogged(`${table.name} · ${logCount} demo game(s) · PKR ${Math.round(rate * logCount).toLocaleString()}`, logData);
      onClose();
    } catch (e) {
      console.error(e);
      alert('Error logging games.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <DialogFrame title="Log demo game" onClose={() => onClose()}>
      <div className="bg-primary rounded-xl p-5 w-[300px] border-0.5 border-border">
        <div className="text-[14px] font-medium mb-[3px]">Log game — {table.name}</div>
        <div className="text-[12px] text-textTertiary mb-[14px]">
          {gameType} · PKR {rate}/game
        </div>

        <div className="flex items-center gap-[10px] mb-[5px]">
          <button
            onClick={() => changeGames(-1)}
            disabled={loading}
            className="w-[36px] h-[36px] rounded-md border-0.5 border-border bg-transparent text-[20px] cursor-pointer font-sans text-textPrimary flex items-center justify-center hover:bg-secondary disabled:opacity-50"
          >−</button>
          <div className="text-[28px] font-medium flex-1 text-center">{logCount}</div>
          <button
            onClick={() => changeGames(1)}
            disabled={loading}
            className="w-[36px] h-[36px] rounded-md border-0.5 border-border bg-transparent text-[20px] cursor-pointer font-sans text-textPrimary flex items-center justify-center hover:bg-secondary disabled:opacity-50"
          >+</button>
        </div>

        <div className="text-[11px] text-textTertiary text-center mb-[10px]">games to log</div>

        <div className="bg-secondary rounded-md py-[9px] px-3 text-[12px] text-textSecondary mb-[12px]">
          PKR {rate} × {logCount} = PKR {Math.round(rate * logCount).toLocaleString()}
        </div>

        <button
          onClick={handleSave}
          disabled={loading}
          className="w-full p-[10px] rounded-md border-none bg-textPrimary text-white text-[13px] font-medium cursor-pointer hover:opacity-90 font-sans disabled:opacity-50"
        >
          {loading ? 'Logging games...' : 'Save to log'}
        </button>
        <button
          onClick={onClose}
          disabled={loading}
          className="w-full p-[7px] rounded-md border-0.5 border-border bg-transparent text-[12px] text-textSecondary cursor-pointer hover:bg-secondary font-sans mt-[5px]"
        >
          Cancel
        </button>
      </div>
    </DialogFrame>
  );
}
