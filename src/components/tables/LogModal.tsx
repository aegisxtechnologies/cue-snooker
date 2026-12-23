'use client';

import { useState } from 'react';
import type { BoardLog, BoardTable } from '@/components/club/board-types';

interface LogModalProps {
  table: BoardTable;
  onClose: () => void;
  onLogged: (msg: string, logData?: BoardLog) => void;
}

export default function LogModal({ table, onClose, onLogged }: LogModalProps) {
  const [logCount, setLogCount] = useState(1);
  const [loading, setLoading] = useState(false);
  
  const rates = (table.rates || {}) as Record<string, number>;
  const gameType = table.type || '6 Ball';
  // A running game keeps the price it started at, even if the table's rate was edited since.
  const rate = table.rate ?? (rates[gameType] || 100);

  const changeGames = (d: number) => {
    setLogCount(prev => Math.max(1, prev + d));
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/game-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: table.sessionId,
          gamesCount: logCount
        })
      });

      if (res.ok) {
        const logData = await res.json();
        onLogged(
          `${table.name} · ${logCount} game${logCount > 1 ? 's' : ''} · PKR ${Math.round(rate * logCount).toLocaleString()}`,
          logData
        );
        onClose();
      } else {
        const err = await res.json();
        alert(err.error || 'Failed to log games.');
      }
    } catch (e) {
      console.error(e);
      alert('Error logging games.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 flex items-center justify-center z-[100]">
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
    </div>
  );
}
