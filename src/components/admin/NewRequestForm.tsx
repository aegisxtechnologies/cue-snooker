'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Log a request that reached you outside the app, with the owner's first message. */
export default function NewRequestForm({ clubs }: { clubs: { id: string; name: string }[] }) {
  const router = useRouter();
  const [club, setClub] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/admin/support/thread', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clubId: club, subject, body }) });
      const result = (await response.json().catch(() => null)) as { error?: string; id?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? 'The request was not saved.');
      setSubject(''); setBody('');
      router.push('/admin/support?ticket=' + encodeURIComponent(result?.id ?? '')); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The request was not saved.'); } finally { setBusy(false); }
  };

  return <details className="admin-new-request"><summary className="owner-button">Log a request</summary>
    <form onSubmit={submit} className="admin-stack-form">
      <label>Club<select value={club} onChange={event => setClub(event.target.value)} required><option value="">Choose a club</option>{clubs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Subject<input type="text" maxLength={120} value={subject} onChange={event => setSubject(event.target.value)} required/></label>
      <label>What the owner said<textarea rows={3} maxLength={2000} value={body} onChange={event => setBody(event.target.value)} required/></label>
      {error && <p role="alert" className="admin-error">{error}</p>}
      <button type="submit" className="owner-button owner-primary" disabled={busy || !club || subject.trim().length < 3 || !body.trim()}>{busy ? 'Saving…' : 'Save request'}</button>
    </form></details>;
}
