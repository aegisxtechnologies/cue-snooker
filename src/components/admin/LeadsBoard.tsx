'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { STAGES, STAGE_LABEL, type Stage } from '@/core/admin-growth';

interface Column { stage: Stage; label: string; total: number; more: number; leads: { id: string; name: string; city: string; area: string; rep: string; stage: Stage }[] }

/** The leads pipeline: add a lead, import a CSV, and move a lead to another stage from a menu (no drag needed). */
export default function LeadsBoard({ columns, lost }: { columns: Column[]; lost: number }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: '', city: '', area: '', rep: '' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [skipped, setSkipped] = useState<{ row: number; reason: string }[]>([]);

  const call = async (key: string, url: string, method: string, body: unknown) => {
    setBusy(key); setError(''); setNote(''); setSkipped([]);
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = (await response.json().catch(() => null)) as { error?: string; message?: string; imported?: number; skipped?: { row: number; reason: string }[]; skippedTotal?: number } | null;
      if (!response.ok) throw new Error(result?.error ?? 'That did not save.');
      router.refresh();
      return result;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'That did not save.'); return null; } finally { setBusy(''); }
  };

  const readFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    const result = await call('import', '/api/admin/leads/import', 'POST', { csv: await chosen.text() });
    if (file.current) file.current.value = '';
    if (result) { setNote(`Imported ${result.imported ?? 0} club${result.imported === 1 ? '' : 's'}${result.skippedTotal ? `, skipped ${result.skippedTotal}` : ''}.`); setSkipped(result.skipped ?? []); }
  };

  return <>
    <div className="owner-actions admin-lead-actions">
      <input ref={file} type="file" accept=".csv,text/csv" className="sr-only" aria-label="Choose a CSV file of leads" onChange={event => void readFile(event.target.files?.[0])}/>
      <button type="button" className="owner-button" disabled={!!busy} onClick={() => file.current?.click()}>{busy === 'import' ? 'Importing…' : 'Import leads'}</button>
      <button type="button" className="owner-button owner-primary" onClick={() => setAdding(open => !open)} aria-expanded={adding}>Add lead</button>
    </div>
    {(error || note) && <p role={error ? 'alert' : 'status'} className={error ? 'admin-error' : 'admin-preview'}>{error || note}</p>}
    {skipped.length > 0 && <ul className="admin-skipped">{skipped.map(item => <li key={item.row}>Row {item.row}: {item.reason}</li>)}</ul>}
    {adding && <form className="owner-card admin-add-lead" onSubmit={async event => { event.preventDefault(); const done = await call('add', '/api/admin/leads', 'POST', draft); if (done) { setDraft({ name: '', city: '', area: '', rep: '' }); setAdding(false); setNote('Lead added.'); } }}>
      <input aria-label="Club name" className="admin-cell" placeholder="Club name" required maxLength={80} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })}/>
      <input aria-label="City" className="admin-cell" placeholder="City" maxLength={60} value={draft.city} onChange={event => setDraft({ ...draft, city: event.target.value })}/>
      <input aria-label="Area" className="admin-cell" placeholder="Area" maxLength={60} value={draft.area} onChange={event => setDraft({ ...draft, area: event.target.value })}/>
      <input aria-label="Sales rep" className="admin-cell" placeholder="Rep" maxLength={60} value={draft.rep} onChange={event => setDraft({ ...draft, rep: event.target.value })}/>
      <button type="submit" className="owner-button owner-primary" disabled={!!busy || draft.name.trim().length < 2}>{busy === 'add' ? 'Adding…' : 'Save lead'}</button>
    </form>}
    <div className="admin-board">{columns.map(column => <section key={column.stage} className="admin-column" aria-label={column.label}>
      <h3>{column.label} <span>{column.total}</span></h3>
      {column.leads.length ? <ul>{column.leads.map(lead => <li key={lead.id}>
        <strong>{lead.name}</strong><small>{[lead.city, lead.area, lead.rep].filter(Boolean).join(' · ') || 'No details'}</small>
        <select aria-label={'Move ' + lead.name + ' to another stage'} value={lead.stage} disabled={!!busy} onChange={event => void call('move-' + lead.id, '/api/admin/leads', 'PUT', { id: lead.id, stage: event.target.value })}>
          {STAGES.map(stage => <option key={stage} value={stage}>{STAGE_LABEL[stage]}</option>)}</select></li>)}
        {column.more > 0 && <li className="admin-more-leads">and {column.more} more</li>}</ul> : <p className="owner-muted">Nothing here yet.</p>}
    </section>)}</div>
    {lost > 0 && <p className="owner-muted admin-pad">{lost} lead{lost === 1 ? '' : 's'} marked lost are hidden from the board.</p>}
  </>;
}
