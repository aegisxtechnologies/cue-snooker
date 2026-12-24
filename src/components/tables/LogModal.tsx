'use client';

import { useState } from 'react';
import type { BoardLog, BoardTable } from '@/components/club/board-types';
import { paidNowFrom } from '@/core/web-books';
import { useDialog } from '@/lib/useDialog';

interface LogModalProps {
  table: BoardTable;
  /** A synced club keeps part payments, so the bill can be saved with only some of it paid now. */
  partPay?: boolean;
  onClose: () => void;
  onLogged: (msg: string, logData?: BoardLog) => void;
}

export default function LogModal({ table, partPay = false, onClose, onLogged }: LogModalProps) {
  const [logCount, setLogCount] = useState(1);
  const [loading, setLoading] = useState(false);
  const [paidText, setPaidText] = useState('');
  const [error, setError] = useState('');
  const box = useDialog(() => { if (!loading) onClose(); });

  const rates = (table.rates || {}) as Record<string, number>;
  const gameType = table.type || '6 Ball';
  // A running game keeps the price it started at, even if the table's rate was edited since.
  const rate = table.rate ?? (rates[gameType] || 100);

  const changeGames = (d: number) => {
    setLogCount(prev => Math.max(1, prev + d));
  };

  const handleSave = async () => {
    const paid = partPay ? paidNowFrom(paidText, Math.round(rate * logCount)) : { ok: true as const, paid: undefined };
    if (!paid.ok) { setError(paid.message); return; }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/game-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: table.sessionId,
          gamesCount: logCount,
          ...(paid.paid === undefined ? {} : { paidAmount: paid.paid })
        })
      });

      if (res.ok) {
        const logData = await res.json();
        onLogged(
          `${table.name} · ${logCount} game${logCount > 1 ? 's' : ''} · Rs ${Math.round(rate * logCount).toLocaleString()}`,
          logData
        );
        onClose();
      } else {
        const err = await res.json().catch(() => ({}));
        setError(err.error || 'Failed to log games.');
      }
    } catch (e) {
      console.error(e);
      setError('Error logging games.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 flex items-center justify-center z-[100]" onClick={() => { if (!loading) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="log-title" tabIndex={-1} className="bg-primary rounded-xl p-5 w-[300px] border-0.5 border-border outline-none" onClick={event => event.stopPropagation()}>
        <div id="log-title" className="text-[14px] font-medium mb-[3px]">Log game — {table.name}</div>
        <div className="text-[12px] text-textTertiary mb-[14px]">
          {gameType} · Rs {rate}/game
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
          Rs {rate} × {logCount} = Rs {Math.round(rate * logCount).toLocaleString()}
        </div>
        
        {partPay && (
          <div className="mb-[12px]">
            <label className="block text-[12px] text-textSecondary mb-1" htmlFor="paid-now">Paid now</label>
            <div className="flex gap-2">
              <input
                id="paid-now" inputMode="numeric" autoComplete="off" placeholder="Full amount" value={paidText} disabled={loading}
                onChange={event => { setPaidText(event.target.value.replace(/\D/g, '').slice(0, 9)); setError(''); }}
                className="flex-1 min-w-0 h-10 px-3 rounded-md border-0.5 border-border bg-secondary text-[14px] text-textPrimary outline-none focus:border-green"
              />
              <button type="button" disabled={loading} onClick={() => { setPaidText(''); setError(''); }} className="h-10 px-3 rounded-md border-0.5 border-border text-[12px] text-textSecondary hover:bg-secondary">In full</button>
              <button type="button" disabled={loading} onClick={() => { setPaidText('0'); setError(''); }} className="h-10 px-3 rounded-md border-0.5 border-border text-[12px] text-textSecondary hover:bg-secondary">Later</button>
            </div>
            <div className="text-[11px] text-textTertiary mt-1">Leave blank if paid in full. Anything unpaid can be collected later from History.</div>
          </div>
        )}
        {error && <p role="alert" className="mb-[10px] rounded-md bg-red/10 text-red text-[12px] px-3 py-2">{error}</p>}
        <button
          onClick={handleSave}
          disabled={loading}
          className="w-full p-[10px] rounded-md border-none bg-textPrimary text-onInk text-[13px] font-medium cursor-pointer hover:opacity-90 font-sans disabled:opacity-50"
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
