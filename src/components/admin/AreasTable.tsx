'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { AreaRow } from '@/core/admin-areas';

const rupees = (value: number) => 'Rs ' + value.toLocaleString('en-US');

/** Territories: each city's target and sales rep are edited in the row and saved one city at a time. */
export default function AreasTable({ rows }: { rows: AreaRow[] }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, { target: string; rep: string }>>(() => Object.fromEntries(rows.map(row => [row.city, { target: String(row.target), rep: row.rep }])));
  const [fresh, setFresh] = useState({ city: '', target: '', rep: '' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const save = async (city: string, target: string, rep: string, done?: () => void) => {
    setBusy(city); setError(''); setSaved('');
    try {
      const response = await fetch('/api/admin/areas', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ city, target: target.trim() === '' ? NaN : Number(target), rep }) });
      const result = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? 'The territory was not saved.');
      setSaved(result?.message ?? 'Saved.'); done?.(); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The territory was not saved.'); } finally { setBusy(''); }
  };

  return <>
    {(error || saved) && <p role={error ? 'alert' : 'status'} className={error ? 'admin-error admin-pad' : 'admin-preview admin-pad'}>{error || saved}</p>}
    <div className="owner-table-scroll"><table className="owner-table admin-areas">
      <thead><tr><th>City</th><th className="owner-align-end">Clubs</th><th className="owner-align-end">MRR</th><th>Sales rep</th><th>Coverage</th><th><span className="sr-only">Save</span></th></tr></thead>
      <tbody>{rows.map(row => {
        const draft = drafts[row.city] ?? { target: String(row.target), rep: row.rep };
        const edit = (patch: Partial<typeof draft>) => setDrafts(current => ({ ...current, [row.city]: { ...draft, ...patch } }));
        return <tr key={row.city}>
          <td><strong>{row.city}</strong></td><td className="owner-align-end">{row.clubs}</td><td className="owner-align-end">{rupees(row.mrrRs)}</td>
          <td><input aria-label={'Sales rep for ' + row.city} className="admin-cell" type="text" maxLength={60} placeholder="Unassigned" value={draft.rep} onChange={event => edit({ rep: event.target.value })}/></td>
          <td><span className="admin-coverage"><span className="admin-track" aria-hidden="true">{(row.coverage ?? 0) > 0 && <i style={{ width: Math.round((row.coverage ?? 0) * 100) + '%' }}/>}</span>
            <span>{row.clubs}/</span><input aria-label={'Target clubs in ' + row.city} className="admin-cell admin-cell-num" type="number" min={0} max={100000} step={1} value={draft.target} onChange={event => edit({ target: event.target.value })}/></span></td>
          <td className="owner-align-end"><button type="button" className="owner-button" disabled={!!busy || (draft.target === String(row.target) && draft.rep === row.rep) || draft.target.trim() === ''} onClick={() => save(row.city, draft.target, draft.rep)}>{busy === row.city ? 'Saving…' : 'Save'}</button></td>
        </tr>;
      })}</tbody></table></div>
    {/* After the column headings, so the table never looks like it is missing its header. */}
    {rows.length === 0 && <p className="owner-empty">No clubs or territories yet. Add a city below to start.</p>}
    <form className="admin-add-city" onSubmit={event => { event.preventDefault(); void save(fresh.city, fresh.target, fresh.rep, () => setFresh({ city: '', target: '', rep: '' })); }}>
      <strong>Add a city</strong>
      <label>City<input className="admin-cell" type="text" maxLength={60} placeholder="City" value={fresh.city} onChange={event => setFresh({ ...fresh, city: event.target.value })} required/></label>
      <label>Target clubs<input className="admin-cell admin-cell-num" type="number" min={0} max={100000} step={1} placeholder="Target" value={fresh.target} onChange={event => setFresh({ ...fresh, target: event.target.value })} required/></label>
      <label>Sales rep<input className="admin-cell" type="text" maxLength={60} placeholder="Sales rep" value={fresh.rep} onChange={event => setFresh({ ...fresh, rep: event.target.value })}/></label>
      <button type="submit" className="owner-button owner-primary" disabled={!!busy}>Add city</button>
    </form>
  </>;
}
