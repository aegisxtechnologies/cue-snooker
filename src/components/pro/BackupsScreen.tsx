'use client';

import { useCallback, useEffect, useState } from 'react';
import Sheet from '@/components/books/Sheet';
import type { CloudBackup } from '@/core/pro-cloud';
import { proApi, ProClientError } from '@/lib/pro-client';
import { CARD, clock, DANGER, ErrorText, LoadError, Locked, lockedReason, longDate, messageOf, OUTLINE, PageHeader, PRIMARY, useToast } from './ProUi';

const LABELS = { manual: 'Manual backup', auto: 'Nightly backup', pre_restore: 'Saved before a restore' } as const;
const when = (backup: CloudBackup) => `${longDate(backup.createdAt)}, ${clock(backup.createdAt)}`;
const describe = (backup: CloudBackup) => `${backup.billCount.toLocaleString()} bills · ${backup.dayCount} ${backup.dayCount === 1 ? 'day' : 'days'} · ${(backup.sizeBytes / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KB`;

/** Cloud backup, as on the phone: back up now, see every backup, and restore one. */
export default function BackupsScreen() {
  const [cloud, setCloud] = useState<{ revision: number; backups: CloudBackup[] } | null>(null);
  const [loadError, setLoadError] = useState('');
  const [locked, setLocked] = useState<'pro' | 'connect' | null>(null);
  const [selected, setSelected] = useState<CloudBackup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { show, toast } = useToast();

  const load = useCallback(async () => {
    setLoadError('');
    try { setCloud(await proApi('/api/owner/backups')); setLocked(null); }
    catch (cause) { const reason = lockedReason(cause); if (reason) setLocked(reason); else setLoadError(messageOf(cause)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (locked) return <div className="flex flex-col gap-3 max-w-[640px]"><PageHeader title="Cloud backup"/><Locked reason={locked} feature="Cloud backup"/></div>;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()}/>;
  if (!cloud) return <div className="text-[13px] text-textSecondary p-4" role="status">Checking backups…</div>;

  const newest = cloud.backups[0];
  const backUp = async () => {
    setBusy(true); setError('');
    try { await proApi('/api/owner/backups', 'POST'); await load(); show('Cloud backup saved'); }
    catch (cause) { setError(messageOf(cause)); }
    setBusy(false);
  };
  const restore = async (backup: CloudBackup) => {
    setBusy(true); setError('');
    try {
      await proApi(`/api/owner/backups/${encodeURIComponent(backup.id)}/restore`, 'POST', { expectedRevision: cloud.revision });
      setSelected(null); await load(); show('Backup restored. The phones pick it up when they sync.');
    } catch (cause) {
      // A phone may have synced since this page loaded: read the new revision so trying again works.
      setError(cause instanceof ProClientError && cause.code === 'REVISION_CHANGED' ? 'A phone uploaded changes since this page opened. Try the restore again.' : messageOf(cause));
      void load();
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      <PageHeader title="Cloud backup" note="Tables, rates, bills and staff names the phones have uploaded."/>
      <div className={CARD}>
        <div className="text-[16px] font-semibold">{newest ? `Backed up ${when(newest)}` : 'No cloud backup yet'}</div>
        {newest && <div className="text-[12px] text-textSecondary mt-0.5">{describe(newest)}</div>}
        <div className="text-[12px] text-textSecondary mt-2 mb-3">A nightly backup is also saved after 4:00 AM Karachi time.</div>
        {error && !selected && <ErrorText>{error}</ErrorText>}
        <button disabled={busy} onClick={() => void backUp()} className={PRIMARY}>{busy && !selected ? 'Backing up…' : 'Back up now'}</button>
      </div>

      <div className="text-[13px] font-semibold mt-2">Restore from a backup</div>
      <div className={`${CARD} p-0 overflow-hidden`}>
        {cloud.backups.length === 0 && <p className="p-4 text-[13px] text-textSecondary">No backups are available yet.</p>}
        {cloud.backups.map((backup, index) => (
          <button key={backup.id} disabled={busy} onClick={() => { setError(''); setSelected(backup); }} className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-secondary cursor-pointer disabled:cursor-not-allowed ${index ? 'border-t border-border' : ''}`}>
            <span className="min-w-0"><span className="block text-[14px]">{when(backup)}</span><span className="block text-[12px] text-textSecondary truncate">{LABELS[backup.kind]} · {describe(backup)}</span></span>
            <span className="text-textTertiary" aria-hidden>›</span>
          </button>
        ))}
      </div>
      <p className="text-[12px] text-textSecondary">A restore keeps current staff sign-ins and access settings.</p>

      {selected && (
        <Sheet label="Restore backup" onClose={busy ? () => {} : () => setSelected(null)}>
          <div className="text-[18px] font-bold mb-1">Restore the backup from {when(selected)}?</div>
          <p className="text-[13px] text-textSecondary mb-2">This replaces the club&apos;s cloud records with this backup. CueCloud saves the current records as a backup first, so you can undo it.</p>
          <p className="text-[13px] text-textSecondary mb-4">Connected phones pick up the restored records when they next sync. Let the phones finish uploading first.</p>
          {error && <ErrorText>{error}</ErrorText>}
          <button disabled={busy} onClick={() => void restore(selected)} className={`${DANGER} mb-2`}>{busy ? 'Restoring…' : 'Restore this backup'}</button>
          <button disabled={busy} onClick={() => setSelected(null)} className={OUTLINE}>Keep current records</button>
        </Sheet>
      )}
      {toast}
    </div>
  );
}
