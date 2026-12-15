'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconBan, IconBrandWhatsapp, IconCheck, IconEye } from '@tabler/icons-react';

/** Message the owner, and suspend or reactivate a website club. Suspending asks once more; the server records who did it. */
export default function ClubActions({ clubId, suspended, canSuspend, whatsapp }: { clubId: string; suspended: boolean; canSuspend: boolean; whatsapp: string | null }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = async () => {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/admin/clubs/' + clubId, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ suspended: !suspended }) });
      if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The change was not saved.');
      setConfirming(false);
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The change was not saved.'); } finally { setBusy(false); }
  };
  return <div className="owner-actions admin-club-actions">
    {/* A plain link on purpose: opening it writes an audit row, so it must never be prefetched. */}
    <a className="owner-button" href={'/admin/clubs/' + clubId + '/view'}><IconEye size={18} aria-hidden="true"/>View as owner</a>
    {whatsapp && <a className="owner-button" href={whatsapp} target="_blank" rel="noopener noreferrer"><IconBrandWhatsapp size={18} aria-hidden="true"/>Message owner</a>}
    {canSuspend && (confirming
      ? <><span role="alert" className="owner-note">{suspended ? 'Let this club sign in again?' : 'Stop this club from signing in?'}</span>
        <button type="button" className="owner-button owner-primary" onClick={change} disabled={busy}>{busy ? 'Saving…' : suspended ? 'Yes, reactivate' : 'Yes, suspend'}</button>
        <button type="button" className="owner-button" onClick={() => setConfirming(false)} disabled={busy}>Cancel</button></>
      : <button type="button" className="owner-button" onClick={() => setConfirming(true)}>
        {suspended ? <IconCheck size={18} aria-hidden="true"/> : <IconBan size={18} aria-hidden="true"/>}{suspended ? 'Reactivate' : 'Suspend'}</button>)}
    {error && <span role="alert" className="owner-note admin-error">{error}</span>}
  </div>;
}
