import { useState } from 'react';
import { clockTime, explainConflicts } from '../../../../src/core/sync-view';
import { reconcile, type ReviewChoice } from '../../../../src/core/reconciliation';
import type { DurableClubRepository } from '../durable-club';
import ConflictReview from '../ConflictReview';
import { Chevron, Field, TopBar } from '../Settings';
import { messageOf } from './ProUi';

const ROOT = '/settings/pro/sync';
type Review = Awaited<ReturnType<DurableClubRepository['reviewConflict']>>;

export default function Conflicts({ repository, selected, onNavigate, onToast }: {
  repository: DurableClubRepository; selected?: string;
  onNavigate: (path: string) => void; onToast: (message: string) => void;
}) {
  const [review, setReview] = useState<Review | null>(null);
  const [choices, setChoices] = useState<Record<string, ReviewChoice>>({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = repository.status();
  const explanation = review && explainConflicts({ pending: review.pending, local: review.local, server: review.state, applied: review.applied, deviceId: status.deviceId, base: repository.settingsBase() });
  const item = explanation?.items.find(row => row.eventId === selected);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (cause) { setError(messageOf(cause)); }
    finally { setBusy(false); }
  };
  const load = () => void run(async () => {
    const next = await repository.reviewConflict();
    setReview(next); setChoices({});
    if (selected) onNavigate(ROOT + '/conflicts');
  });
  const decisions = review && explanation && Object.fromEntries(review.pending.map(event => [
    event.id, explanation.items.some(row => row.eventId === event.id) ? choices[event.id] : 'retry',
  ])) as Record<string, ReviewChoice> | null;
  const canApply = !!review && !!explanation && !!decisions && explanation.items.every(row => choices[row.eventId]) && reason.trim().length >= 3;
  let problem = '';
  if (canApply && review && decisions) {
    try { reconcile(review.state, review.pending, review.applied, decisions, status.deviceId); }
    catch (cause) { problem = messageOf(cause); }
  }

  if (item) return <div className="pg g16 has-bar">
    <TopBar title="Review change" onBack={() => onNavigate(ROOT + '/conflicts')}/>
    <h1>{item.detailTitle}</h1>
    <p className="pg-meta">Saved on this phone at {clockTime(item.changedAt)}.</p>
    {(item.diffs.length ? item.diffs : [{ label: item.title, thisPhone: item.thisPhone, server: item.server }]).map(diff => <div className="bill-card pro-sync-card" key={diff.label}>
      {item.diffs.length > 1 && <h2>{diff.label}</h2>}
      <dl className="pro-device-info"><dt>This phone</dt><dd>{diff.thisPhone}</dd><dt>Cloud copy</dt><dd>{diff.server}</dd></dl>
    </div>)}
    {item.retryProblem && <p className="cc-error">{item.retryProblem}</p>}
    <div className="set-savebar">
      <button className="cc-outline" disabled={!!item.retryProblem} onClick={() => { setChoices({ ...choices, [item.eventId]: 'retry' }); onNavigate(ROOT + '/conflicts'); }}>Keep this phone’s change</button>
      <button className="cc-primary" onClick={() => { setChoices({ ...choices, [item.eventId]: 'archive' }); onNavigate(ROOT + '/conflicts'); }}>Keep cloud copy</button>
    </div>
  </div>;

  return <div className="pg g16 has-bar">
    <TopBar title={status.pending ? "Needs review" : "Saved club archives"} onBack={() => onNavigate(ROOT)}/>
    {!!status.pending && <p className="pg-meta">Compare the saved changes with the cloud copy. The original changes stay in a local archive after you apply your choices.</p>}
    {!!status.pending && !review && <button className="cc-primary" disabled={busy || status.currentStaff?.role !== 'owner'} onClick={load}>{busy ? 'Loading…' : 'Compare changes'}</button>}
    {status.currentStaff?.role !== 'owner' && <p className="pg-meta">Sign in as the owner to review changes.</p>}
    {explanation && <>
      {!!explanation.items.length && <div className="set-list">{explanation.items.map(row => <button className="set-row" key={row.eventId} onClick={() => onNavigate(ROOT + '/conflicts/' + encodeURIComponent(row.eventId))}>
        <span className="set-row-t"><span>{row.title}</span><small>{row.thisPhone} · Cloud: {row.server}</small></span>
        <span className="set-pill">{choices[row.eventId] === 'retry' ? 'This phone' : choices[row.eventId] === 'archive' ? 'Cloud copy' : 'Review'}</span><Chevron/>
      </button>)}</div>}
      <p className="pg-meta">{explanation.automatic} can be applied automatically · {explanation.alreadyApplied} already synced</p>
      <Field label="Reason for this review" value={reason} onChange={setReason} maxLength={300}/>
      {problem && <p role="alert" className="cc-error">{problem}</p>}
      <button className="cc-primary" disabled={busy || !canApply || !!problem} onClick={() => void run(async () => {
        if (!review || !decisions) return;
        await repository.resolveConflict(review.revision, decisions, reason);
        onToast('Review saved');
        onNavigate(ROOT);
      })}>Apply choices</button>
      <button className="cc-outline" disabled={busy} onClick={load}>Refresh comparison</button>
    </>}
    {error && <p role="alert" className="cc-error">{error}</p>}
    {!status.pending && status.conflicts > 0 && <ConflictReview repository={repository}/>}
  </div>;
}
