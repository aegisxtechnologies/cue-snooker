'use client';

import { useState } from 'react';
import DialogFrame from './DialogFrame';
import type { BoardTable } from './board-types';

interface LogModalProps {
  log: (sessionId: string, gamesCount: number,paidAmount?:number) => Promise<unknown>;
  table: BoardTable;
  paymentAware?:boolean;
  onClose: () => void;
  onLogged: (msg: string, logData?: unknown) => void;
}

export default function LogModal({ table, onClose, onLogged, log,paymentAware=false }: LogModalProps) {
  const [logCount, setLogCount] = useState(1);
  const [loading, setLoading] = useState(false);
  const [paid,setPaid]=useState<string|null>(null),[error,setError]=useState('');

  const rates = (table.rates || {}) as Record<string, number>;
  const gameType = table.type || '6 Ball';
  const rate = table.rate ?? rates[gameType] ?? 0;

  const changeGames = (d: number) => {
    setLogCount(prev => Math.max(1, prev + d));
  };

  const handleSave = async () => {
    setLoading(true);setError('');
    try {
      if(paymentAware&&paid!==null&&paid.trim()==='')throw new Error('Enter cash received, including 0 for unpaid.');
      if(!table.sessionId)throw new Error('This table has no running game.');
      const logData = await log(table.sessionId, logCount,paymentAware?paid===null?rate*logCount:Number(paid):undefined);
      onLogged(`${table.name} · ${logCount} demo game(s) · PKR ${Math.round(rate * logCount).toLocaleString()}`, logData);
      onClose();
    } catch (e) {
      setError(e instanceof Error?e.message:'Could not record games. Retry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <DialogFrame title={paymentAware?"Record games and payment":"Log demo game"} onClose={() => onClose()}>
      <div className="dialog-card bg-primary rounded-xl p-5 w-[300px] border-0.5 border-border operations-panel">
        <div className="text-[14px] font-medium mb-[3px]">Log game — {table.name}</div>
        <div className="text-[12px] text-textTertiary mb-[14px]">
          {gameType} · PKR {rate}/game
        </div>

        <div className="flex items-center gap-[10px] mb-[5px]">
          <button
            onClick={() => changeGames(-1)}
            disabled={loading}
            aria-label="Fewer games"
            className="dlg-step w-[36px] h-[36px] rounded-md border-0.5 border-border bg-transparent text-[20px] cursor-pointer font-sans text-textPrimary flex items-center justify-center hover:bg-secondary disabled:opacity-50"
          >−</button>
          <div className="dlg-count text-[28px] font-medium flex-1 text-center" aria-live="polite">{logCount}</div>
          <button
            onClick={() => changeGames(1)}
            disabled={loading}
            aria-label="More games"
            className="dlg-step w-[36px] h-[36px] rounded-md border-0.5 border-border bg-transparent text-[20px] cursor-pointer font-sans text-textPrimary flex items-center justify-center hover:bg-secondary disabled:opacity-50"
          >+</button>
        </div>

        <div className="text-[11px] text-textTertiary text-center mb-[10px]">games to log</div>

        <div className="bg-secondary rounded-md py-[9px] px-3 text-[12px] text-textSecondary mb-[12px]">
          PKR {rate} × {logCount} = PKR {Math.round(rate * logCount).toLocaleString()}
        </div>

        {paymentAware&&<label>Cash received now (PKR)<input aria-label="Cash received now" type="number" min="0" max={rate*logCount} step="1" value={paid??String(rate*logCount)} onChange={e=>setPaid(e.target.value)}/><span>Enter 0 for unpaid or a smaller amount for partial payment. The bill stays in history.</span></label>}
        {error&&<p role="alert" className="text-redDark">{error}</p>}
        <button
          onClick={handleSave}
          disabled={loading}
          className="dlg-primary w-full p-[10px] rounded-md border-none bg-textPrimary text-white text-[13px] font-medium cursor-pointer hover:opacity-90 font-sans disabled:opacity-50"
        >
          {loading ? 'Logging games...' : 'Save to log'}
        </button>
        <button
          onClick={onClose}
          disabled={loading}
          className="dlg-secondary w-full p-[7px] rounded-md border-0.5 border-border bg-transparent text-[12px] text-textSecondary cursor-pointer hover:bg-secondary font-sans mt-[5px]"
        >
          Cancel
        </button>
      </div>
    </DialogFrame>
  );
}
