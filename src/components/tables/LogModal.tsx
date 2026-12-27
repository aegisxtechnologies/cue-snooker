'use client';

import { useState } from 'react';
import type { BoardLog, BoardTable } from '@/components/club/board-types';
import { paidNowFrom } from '@/core/web-books';
import { cleanCustomer, type Customer } from '@/core/customer';
import { useDialog } from '@/lib/useDialog';
import { GAME_TYPES } from '@/lib/constants';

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
  // As on the phone: paid in full now, or pay later (optionally with part of it paid now).
  const [later, setLater] = useState(false);
  const [paidText, setPaidText] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  // A customer often goes straight on to another game type on the same table: log these games and start the next one, with its own timer.
  const [next, setNext] = useState<string | null>(null);
  // An optional discount, saved on the bill straight after it is logged (the same Discount a bill has in History).
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountText, setDiscountText] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [error, setError] = useState('');
  const box = useDialog(() => { if (!loading) onClose(); });

  const rates = (table.rates || {}) as Record<string, number>;
  const gameType = table.type || '6 Ball';
  // A running game keeps the price it started at, even if the table's rate was edited since.
  const rate = table.rate ?? (rates[gameType] || 100);

  const changeGames = (d: number) => {
    setLogCount(prev => Math.max(1, prev + d));
  };

  const charge = Math.round(rate * logCount);
  const discount = partPay && discountOpen ? Math.min(Number(discountText || '0'), charge) : 0;
  // What the customer pays: the charge less any discount. "Paid in full" means this amount.
  const total = charge - discount;
  // Pay later with nothing typed means nothing paid now. Anything left unpaid goes on the Dues list under the customer's name,
  // so the name is needed then (the phone asks the same).
  const paidLater = Number(paidText || '0');
  const owes = partPay && later && total > 0 && paidLater < total;

  const handleSave = async () => {
    if (discountOpen && discount > 0 && discountReason.trim().length < 3) { setError('Enter a reason for the discount (at least 3 characters).'); return; }
    if (discountOpen && Number(discountText || '0') > charge) { setError(`The discount can't be more than the bill (Rs ${charge.toLocaleString()}).`); return; }
    // Paid in full with a discount: record what was actually paid (the discounted amount), so nothing shows as owed back.
    const paid = !partPay ? { ok: true as const, paid: undefined }
      : !later ? { ok: true as const, paid: discount > 0 ? total : undefined }
      : paidNowFrom(paidText || '0', total);
    if (!paid.ok) { setError(paid.message); return; }
    let customer: Customer | undefined;
    if (owes) {
      try { customer = cleanCustomer({ name: customerName, phone: customerPhone }); }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'Enter the customer’s name.'); return; }
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/game-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: table.sessionId,
          gamesCount: logCount,
          ...(paid.paid === undefined ? {} : { paidAmount: paid.paid }),
          ...(customer ? { customer } : {})
        })
      });

      if (res.ok) {
        const logData = await res.json();
        let discounted = '';
        if (discount > 0) {
          const saved = await fetch('/api/club/finance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ logId: logData.id, action: 'discount', amount: discount, reason: discountReason.trim() }) }).catch(() => null);
          discounted = saved?.ok ? ` · Rs ${discount.toLocaleString()} off` : ' · the discount was not saved, add it from History';
        }
        let started = '';
        if (next) {
          // The bill is saved either way; if the next game cannot start, say so and leave the table free to start by hand.
          const start = await fetch('/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tableId: table.id, gameType: next }) }).catch(() => null);
          started = start?.ok ? ` · ${next} started` : ` · ${next} could not start, start it from the table`;
        }
        onLogged(
          `${table.name} · ${logCount} game${logCount > 1 ? 's' : ''} · Rs ${total.toLocaleString()}${discounted}${started}`,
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
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="log-title" tabIndex={-1} className="bg-primary rounded-xl p-5 w-[300px] max-h-[92vh] overflow-y-auto border-0.5 border-border outline-none" onClick={event => event.stopPropagation()}>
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
            {!discountOpen ? (
              <button type="button" disabled={loading} onClick={() => setDiscountOpen(true)} className="text-[12px] text-green hover:underline cursor-pointer bg-transparent border-none p-0">+ Add a discount</button>
            ) : (
              <div className="rounded-md border-0.5 border-border p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-textSecondary">Discount</span>
                  <button type="button" disabled={loading} onClick={() => { setDiscountOpen(false); setDiscountText(''); setDiscountReason(''); setError(''); }} className="text-[12px] text-textSecondary hover:text-textPrimary bg-transparent border-none cursor-pointer">Remove</button>
                </div>
                <span className="flex items-center gap-2 h-10 px-3 rounded-md border-0.5 border-border bg-secondary focus-within:border-green">
                  <span className="text-textSecondary text-[13px]">Rs</span>
                  <input aria-label="Discount amount" inputMode="numeric" autoComplete="off" placeholder="0" value={discountText} disabled={loading}
                    onChange={event => { setDiscountText(event.target.value.replace(/\D/g, '').slice(0, 7)); setError(''); }} className="flex-1 min-w-0 bg-transparent outline-none text-[14px] text-textPrimary" />
                </span>
                <input aria-label="Discount reason" placeholder="Reason, e.g. Regular customer" maxLength={300} value={discountReason} disabled={loading}
                  onChange={event => { setDiscountReason(event.target.value); setError(''); }}
                  className="h-10 px-3 rounded-md border-0.5 border-border bg-secondary text-[13px] text-textPrimary outline-none focus:border-green" />
                <div className="flex flex-wrap gap-1.5">
                  {['Regular customer', 'Owner approved', 'Table fault'].map(chip => (
                    <button key={chip} type="button" disabled={loading} onClick={() => { setDiscountReason(chip); setError(''); }} className="h-7 px-2.5 rounded-full border-0.5 border-border text-[11px] text-textSecondary hover:bg-secondary">{chip}</button>
                  ))}
                </div>
                {discount > 0 && <div className="text-[12px] text-textSecondary">Rs {charge.toLocaleString()} − Rs {discount.toLocaleString()} = <b className="text-textPrimary">Rs {total.toLocaleString()}</b> to pay</div>}
              </div>
            )}
          </div>
        )}
        {partPay && (
          <div className="mb-[12px]">
            <div className="text-[12px] text-textSecondary mb-1" id="paid-now-label">Paid now</div>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="paid-now-label">
              <button type="button" role="radio" aria-checked={!later} disabled={loading} onClick={() => { setLater(false); setPaidText(''); setError(''); }}
                className={`h-10 rounded-md border text-[13px] font-medium ${!later ? 'border-green bg-green/15 text-green' : 'border-border text-textSecondary hover:bg-secondary'}`}>Paid in full</button>
              <button type="button" role="radio" aria-checked={later} disabled={loading} onClick={() => { setLater(true); setError(''); }}
                className={`h-10 rounded-md border text-[13px] font-medium ${later ? 'border-amber bg-amber/15 text-amber' : 'border-border text-textSecondary hover:bg-secondary'}`}>Pay later</button>
            </div>
            {later && (
              <label className="block mt-2"><span className="block text-[12px] text-textSecondary mb-1">Paid now, if any (Rs)</span>
                <input id="paid-now" inputMode="numeric" autoComplete="off" placeholder="0" value={paidText} disabled={loading}
                  onChange={event => { setPaidText(event.target.value.replace(/\D/g, '').slice(0, 9)); setError(''); }}
                  className="w-full h-10 px-3 rounded-md border-0.5 border-border bg-secondary text-[14px] text-textPrimary outline-none focus:border-green" /></label>
            )}
            <div className="text-[11px] text-textTertiary mt-1">{!later ? 'Nothing left unpaid.' : owes ? `Rs ${(total - paidLater).toLocaleString()} goes on the Dues list under this name.` : 'Nothing left to pay on this bill.'}</div>
          </div>
        )}
        {owes && (
          <div className="mb-[12px] flex flex-col gap-2">
            <label className="block"><span className="block text-[12px] text-textSecondary mb-1">Customer name (needed)</span>
              <input aria-label="Customer name" autoComplete="off" maxLength={60} value={customerName} disabled={loading} onChange={event => { setCustomerName(event.target.value); setError(''); }}
                className="w-full h-10 px-3 rounded-md border-0.5 border-border bg-secondary text-[14px] text-textPrimary outline-none focus:border-green" /></label>
            <label className="block"><span className="block text-[12px] text-textSecondary mb-1">Phone number (optional)</span>
              <input aria-label="Customer phone number" type="tel" inputMode="tel" autoComplete="off" maxLength={20} placeholder="03XX XXXXXXX" value={customerPhone} disabled={loading} onChange={event => { setCustomerPhone(event.target.value); setError(''); }}
                className="w-full h-10 px-3 rounded-md border-0.5 border-border bg-secondary text-[14px] text-textPrimary outline-none focus:border-green" /></label>
          </div>
        )}
        <div className="mb-[12px]">
          <div className="text-[12px] text-textSecondary mb-1" id="next-game-label">Next game on this table</div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="next-game-label">
            {[null, ...GAME_TYPES].map(type => (
              <button key={type ?? 'none'} type="button" role="radio" aria-checked={next === type} disabled={loading} onClick={() => setNext(type)}
                className={`h-8 px-2.5 rounded-full border text-[12px] ${next === type ? 'border-green bg-green/15 text-green font-semibold' : 'border-border text-textSecondary hover:bg-secondary'}`}>
                {type ?? 'None'}
              </button>
            ))}
          </div>
          <div className="text-[11px] text-textTertiary mt-1">{next ? `The table keeps running: ${next} starts with its own timer (Rs ${(rates[next] ?? 0).toLocaleString()}/game).` : 'The table becomes free.'}</div>
        </div>
        {error && <p role="alert" className="mb-[10px] rounded-md bg-red/10 text-red text-[12px] px-3 py-2">{error}</p>}
        <button
          onClick={handleSave}
          disabled={loading}
          className="w-full p-[10px] rounded-md border-none bg-textPrimary text-onInk text-[13px] font-medium cursor-pointer hover:opacity-90 font-sans disabled:opacity-50"
        >
          {loading ? 'Logging games...' : next ? `Log & start ${next}` : 'Save to log'}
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
