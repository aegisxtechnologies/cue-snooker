'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

/** Log a request that reached you outside the app, with the owner's first message. */
export default function NewRequestForm({ clubs }: { clubs: { id: string; name: string }[] }) {
  const router = useRouter();
  const host = useRef<HTMLDetailsElement>(null);
  const [club, setClub] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => { if (host.current) host.current.open = false; };
  // Escape and a click anywhere outside the form close it, like a menu.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && host.current?.open) { close(); host.current.querySelector('summary')?.focus(); } };
    const onPointer = (event: PointerEvent) => { if (host.current?.open && event.target instanceof Node && !host.current.contains(event.target)) close(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onPointer); };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/admin/support/thread', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clubId: club, subject, body }) });
      const result = (await response.json().catch(() => null)) as { error?: string; id?: string } | null;
      if (!response.ok) throw new Error(result?.error ?? 'The request was not saved.');
      setSubject(''); setBody(''); close();
      router.push('/admin/support?ticket=' + encodeURIComponent(result?.id ?? '')); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The request was not saved.'); } finally { setBusy(false); }
  };

  return <details ref={host} className="admin-new-request"><summary className="owner-button">Log a request</summary>
    <form onSubmit={submit} className="admin-stack-form">
      <div className="admin-thread-head"><strong>Log a request</strong><button type="button" className="owner-button" onClick={close}>Close</button></div>
      {!clubs.length ? <p className="owner-muted">There are no clubs to log a request for yet. A request belongs to a club, so it can be logged once a club has signed up or been onboarded.</p> : <>
        <label>Club<select value={club} onChange={event => setClub(event.target.value)} required><option value="">Choose a club</option>{clubs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Subject<input type="text" maxLength={120} value={subject} onChange={event => setSubject(event.target.value)} required/></label>
        <label>What the owner said<textarea rows={3} maxLength={2000} value={body} onChange={event => setBody(event.target.value)} required/></label>
        {error && <p role="alert" className="admin-error">{error}</p>}
        <button type="submit" className="owner-button owner-primary" disabled={busy || !club || subject.trim().length < 3 || !body.trim()}>{busy ? 'Saving…' : 'Save request'}</button>
      </>}
    </form></details>;
}
