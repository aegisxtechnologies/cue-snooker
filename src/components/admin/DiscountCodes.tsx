'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeDiscount, usedText, type DiscountCode } from '@/core/discounts';

/** Discount codes: list, switch off or on, and create. Owners apply a code in the app; it lowers what they pay for the next payments. */
export default function DiscountCodes({ codes }: { codes: DiscountCode[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState({ code: '', percentOff: '', periods: '1', maxUses: '' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const send = async (key: string, method: 'POST' | 'PUT', body: unknown, done?: () => void) => {
    setBusy(key); setError(''); setNote('');
    try {
      const response = await fetch('/api/admin/discounts', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? 'That did not save.');
      setNote(result?.message ?? 'Saved.'); done?.(); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'That did not save.'); } finally { setBusy(''); }
  };
  const number = (text: string) => (text.trim() === '' ? NaN : Number(text));

  return <section className="owner-card" aria-labelledby="dc-title"><div className="owner-card-heading"><h2 id="dc-title">Discount codes</h2><span>{codes.filter(code => code.active).length} on</span></div>
    {(error || note) && <p role={error ? 'alert' : 'status'} className={error ? 'admin-error admin-pad' : 'admin-preview admin-pad'}>{error || note}</p>}
    {codes.length ? <div className="owner-table-scroll"><table className="owner-table"><thead><tr><th>Code</th><th>Discount</th><th className="owner-align-end">Used</th><th><span className="sr-only">On or off</span></th></tr></thead>
      <tbody>{codes.map(code => <tr key={code.code}><td><strong>{code.code}</strong></td><td>{describeDiscount(code)}</td><td className="owner-align-end">{usedText(code)}</td>
        <td className="owner-align-end"><input type="checkbox" role="switch" className="admin-switch" aria-label={`Code ${code.code} is on`} checked={code.active} disabled={!!busy}
          onChange={event => void send('toggle-' + code.code, 'PUT', { code: code.code, active: event.target.checked })}/></td></tr>)}</tbody></table></div>
      : <p className="owner-empty">No codes yet.</p>}
    <form className="admin-add-city" onSubmit={event => { event.preventDefault(); void send('new', 'POST', { code: draft.code, percentOff: number(draft.percentOff), periods: number(draft.periods), maxUses: draft.maxUses.trim() === '' ? null : number(draft.maxUses) }, () => setDraft({ code: '', percentOff: '', periods: '1', maxUses: '' })); }}>
      <strong>New code</strong>
      <input aria-label="Code" className="admin-cell" placeholder="FOUNDER50" maxLength={20} value={draft.code} onChange={event => setDraft({ ...draft, code: event.target.value.toUpperCase() })} required/>
      <input aria-label="Percent off" className="admin-cell admin-cell-num" type="number" min={1} max={100} step={1} placeholder="% off" value={draft.percentOff} onChange={event => setDraft({ ...draft, percentOff: event.target.value })} required/>
      <input aria-label="Number of payments it covers" className="admin-cell admin-cell-num" type="number" min={1} max={24} step={1} placeholder="Payments" value={draft.periods} onChange={event => setDraft({ ...draft, periods: event.target.value })} required/>
      <input aria-label="Maximum uses (optional)" className="admin-cell admin-cell-num" type="number" min={1} step={1} placeholder="Max uses" value={draft.maxUses} onChange={event => setDraft({ ...draft, maxUses: event.target.value })}/>
      <button type="submit" className="owner-button owner-primary" disabled={!!busy}>{busy === 'new' ? 'Saving…' : 'Add code'}</button>
    </form>
    <p className="admin-more">An owner applies a code in the app. It lowers what they pay for the next payments; the amount you see when recording a payment already includes it.</p>
  </section>;
}
