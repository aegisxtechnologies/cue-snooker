'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ClubConflicts } from '@/lib/sync-conflicts';
import { proApi } from '@/lib/pro-client';
import { CARD, clock, LoadError, Locked, lockedReason, longDate, messageOf, OUTLINE, PageHeader } from './ProUi';

const KINDS: Record<string, string> = { start: 'table starts', stop: 'table stops', log: 'logged games', finance: 'money entries', settings: 'settings changes', handover: 'table handovers' };
const kindsText = (kinds: string[]) => kinds.map(kind => KINDS[kind] ?? 'changes').filter((v, i, all) => all.indexOf(v) === i).join(', ');
const when = (iso: string) => `${longDate(iso)}, ${clock(iso)}`;

/**
 * Sync conflicts, as far as the website can see them. The changes themselves stay on the phone that made them, so the owner
 * compares and decides on that phone. This screen says which phones are waiting and what earlier reviews decided.
 */
export default function ConflictsScreen() {
  const [data, setData] = useState<ClubConflicts | null>(null);
  const [loadError, setLoadError] = useState('');
  const [locked, setLocked] = useState<'pro' | 'connect' | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setLoadError('');
    try { setData(await proApi<ClubConflicts>('/api/owner/conflicts')); setLocked(null); }
    catch (cause) { const reason = lockedReason(cause); if (reason) setLocked(reason); else setLoadError(messageOf(cause)); }
    setBusy(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const header = <PageHeader title="Sync conflicts" note="Changes a phone made while another device changed the same thing."/>;
  if (locked) return <div className="flex flex-col gap-3 max-w-[640px]">{header}<Locked reason={locked} feature="Sync"/></div>;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()}/>;
  if (!data) return <div className="text-[13px] text-textSecondary p-4" role="status">Checking phones…</div>;

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      {header}
      {data.waiting.length === 0
        ? <div className={`${CARD} text-[14px]`} role="status"><b className="text-green">No changes waiting.</b> <span className="text-textSecondary">Every phone&apos;s changes have reached the cloud or been reviewed.</span></div>
        : <>
          <div role="alert" className="rounded-xl border border-amber/40 bg-amber/10 px-4 py-3 text-[13px]">
            <b>{data.waiting.length === 1 ? 'A phone has' : `${data.waiting.length} phones have`} changes waiting for your review.</b> Nothing is lost: they stay on the phone until you decide.
          </div>
          <div className={`${CARD} p-0 overflow-hidden`}>
            {data.waiting.map((phone, index) => (
              <div key={phone.deviceId} className={`px-4 py-3 ${index ? 'border-t border-border' : ''}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px] font-semibold">{phone.name}{phone.signedOut ? <span className="font-normal text-textSecondary"> · signed out</span> : null}</span>
                  <span className="text-[12px] font-semibold text-amber whitespace-nowrap">{phone.count} {phone.count === 1 ? 'change' : 'changes'}</span>
                </div>
                <div className="text-[12px] text-textSecondary">Waiting since {when(phone.since)}{phone.kinds.length ? ` · ${kindsText(phone.kinds)}` : ''}</div>
              </div>
            ))}
          </div>
          <div className={`${CARD} text-[13px]`}>
            <div className="text-[14px] font-semibold mb-2">How to sort it out</div>
            <ol className="list-decimal pl-5 flex flex-col gap-1.5">
              <li>On that phone, open the CueCloud app and sign in as the owner.</li>
              <li>Go to Settings, then Devices, and tap <b>Review changes</b>.</li>
              <li>For each change, keep the phone&apos;s version or the cloud copy, write a short reason and apply.</li>
            </ol>
            <p className="text-[12px] text-textSecondary mt-2">This has to happen on the phone because only that phone holds the changes. The website&apos;s own edits go straight to the cloud, so they never wait here.</p>
          </div>
        </>}

      <div className="text-[13px] font-semibold mt-2">Past reviews</div>
      <div className={`${CARD} p-0 overflow-hidden`}>
        {data.reviews.length === 0 && <p className="p-4 text-[13px] text-textSecondary">No reviews yet.</p>}
        {data.reviews.map((review, index) => (
          <div key={review.id} className={`px-4 py-3 ${index ? 'border-t border-border' : ''}`}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[14px]">{when(review.at)}</span>
              <span className="text-[12px] text-textSecondary text-right">{review.keptPhone} phone {review.keptPhone === 1 ? 'change' : 'changes'} kept · {review.keptCloud} set aside</span>
            </div>
            <div className="text-[12px] text-textSecondary break-words">{review.reviewer} on {review.phone}{review.reason ? ` · “${review.reason}”` : ''}</div>
          </div>
        ))}
      </div>
      <button disabled={busy} onClick={() => void load()} className={OUTLINE}>{busy ? 'Checking…' : 'Check again'}</button>
    </div>
  );
}
