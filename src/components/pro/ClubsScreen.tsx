'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Sheet from '@/components/books/Sheet';
import type { ProClubDto } from '@/core/pro-clubs';
import { proApi, ProClientError } from '@/lib/pro-client';
import { CARD, DANGER, ErrorText, FIELD, Field, initials, LoadError, Locked, lockedReason, messageOf, OUTLINE, PageHeader, PRIMARY, useToast } from './ProUi';

interface ClubsData { main: { name: string; city: string }; clubs: ProClubDto[]; current: string | null }
type Editing = { club: ProClubDto | null } | null;

type Period = 'today' | 'week' | 'month';
const PERIODS: { id: Period; label: string; noun: string }[] = [
  { id: 'today', label: 'Today', noun: 'today' }, { id: 'week', label: 'This week', noun: 'this week' }, { id: 'month', label: 'Month', noun: 'this month' },
];
interface AllClubsReport { sales: number; due: number; games: number; priorSales: number; running: number; tables: number;
  clubTotals: { id: string; name: string; sales: number; running: number; tables: number }[] }
const rs = (amount: number) => 'Rs ' + Math.round(amount).toLocaleString('en-PK');

/** Every club side by side, as on the phone's "All clubs overview": sales and unpaid for all of them together, and each club's share. */
function AllClubs() {
  const [period, setPeriod] = useState<Period>('today');
  const [report, setReport] = useState<AllClubsReport | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError('');
    fetch('/api/owner/overview?period=' + period, { cache: 'no-store' })
      .then(async response => {
        const json = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error((json as { error?: string }).error || 'Could not load the totals.');
        if (live) setReport(json as AllClubsReport);
      })
      .catch(cause => { if (live) setError(cause instanceof Error ? cause.message : 'Could not load the totals.'); });
    return () => { live = false; };
  }, [period]);
  const noun = PERIODS.find(p => p.id === period)!.noun;
  const top = Math.max(1, ...(report?.clubTotals ?? []).map(club => club.sales));
  const change = report && report.priorSales > 0 ? Math.round((report.sales - report.priorSales) / report.priorSales * 100) : null;
  return (
    <section className={CARD} aria-labelledby="all-clubs-title">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 id="all-clubs-title" className="text-[14px] font-semibold">All clubs</h2>
        <div className="flex gap-1" role="group" aria-label="Period">
          {PERIODS.map(p => <button key={p.id} aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}
            className={`h-8 px-3 rounded-full text-[12px] border cursor-pointer ${period === p.id ? 'bg-green text-onAccent border-green font-semibold' : 'border-border text-textSecondary hover:bg-secondary'}`}>{p.label}</button>)}
        </div>
      </div>
      {error ? <p role="alert" className="text-[13px] text-red">{error}</p> : !report ? <p className="text-[13px] text-textSecondary" role="status">Adding up your clubs…</p> : <>
        <div className="grid grid-cols-3 gap-2 bg-secondary border border-border rounded-lg p-3 mb-3">
          <div><div className="text-[11px] text-textSecondary">Net sales</div><div className="text-[16px] font-semibold tabular-nums">{rs(report.sales)}</div>
            {change !== null && <div className={`text-[11px] ${change >= 0 ? 'text-green' : 'text-red'}`}>{change > 0 ? '+' : ''}{change}% vs before</div>}</div>
          <div><div className="text-[11px] text-textSecondary">Games</div><div className="text-[16px] font-semibold tabular-nums">{report.games.toLocaleString('en-PK')}</div></div>
          <div><div className="text-[11px] text-textSecondary">Unpaid</div><div className={`text-[16px] font-semibold tabular-nums ${report.due ? 'text-amber' : ''}`}>{rs(report.due)}</div></div>
        </div>
        <ul className="flex flex-col gap-2.5">
          {report.clubTotals.map(club => (
            <li key={club.id}>
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate"><b className="font-medium">{club.name}</b> <span className="text-textSecondary">· {club.running} of {club.tables} tables running</span></span>
                <span className="font-semibold tabular-nums whitespace-nowrap">{rs(club.sales)}</span>
              </div>
              <div className="h-1.5 rounded-full bg-secondary mt-1"><div className="h-1.5 rounded-full bg-green" style={{ width: Math.round(club.sales / top * 100) + '%' }} /></div>
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-textTertiary mt-3">Sales {noun} for every club on the cloud, from what the phones have uploaded.</p>
      </>}
    </section>
  );
}

/** Opens the website on another club: everything else on the website then shows that club until the owner switches back. */
async function openClub(clubId: string | null) {
  await proApi('/api/owner/clubs/select', 'POST', { clubId });
  window.location.assign('/dashboard');
}

/**
 * My clubs, as on the phone: the main club and the extra clubs on the cloud. The website shows one club at a time; switching only
 * changes what this browser shows. A club added on a phone that never synced is listed, but it can be opened only on that phone.
 */
export default function ClubsScreen() {
  const [data, setData] = useState<ClubsData | null>(null);
  const [loadError, setLoadError] = useState('');
  const [locked, setLocked] = useState<'pro' | 'connect' | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const { show, toast } = useToast();

  const load = useCallback(async () => {
    setLoadError('');
    try { setData(await proApi<ClubsData>('/api/owner/clubs')); setLocked(null); }
    catch (cause) { const reason = lockedReason(cause); if (reason) setLocked(reason); else setLoadError(messageOf(cause)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const header = <PageHeader title="Clubs" note="Run several clubs from one account. The website shows one club at a time."/>;
  if (locked) return <div className="flex flex-col gap-3 max-w-[640px]">{header}<Locked reason={locked} feature="Several clubs"/></div>;
  if (loadError) return <LoadError message={loadError} onRetry={() => void load()}/>;
  if (!data) return <div className="text-[13px] text-textSecondary p-4" role="status">Loading clubs…</div>;

  const live = data.clubs.filter(club => !club.archived);
  const onCloud = live.filter(club => club.cloudLinked);
  const phoneOnly = live.filter(club => !club.cloudLinked);
  const archived = data.clubs.filter(club => club.archived);
  const showing = onCloud.find(club => club.id === data.current);

  const open = async (clubId: string | null) => {
    setBusy(clubId ?? 'main'); setError('');
    try { await openClub(clubId); } catch (cause) { setError(messageOf(cause)); setBusy(''); }
  };
  const restore = async (club: ProClubDto) => {
    setBusy(club.id); setError('');
    try { await proApi(`/api/pro/clubs/${encodeURIComponent(club.id)}`, 'PATCH', { archived: false }); await load(); show(`${club.name} restored`); }
    catch (cause) { setError(messageOf(cause)); }
    setBusy('');
  };

  const row = (key: string, name: string, city: string, tag: string, action: ReactNode, first: boolean) => (
    <div key={key} className={`flex items-center gap-3 px-4 py-3 ${first ? '' : 'border-t border-border'}`}>
      <span aria-hidden className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center text-[12px] font-semibold shrink-0">{initials(name)}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium truncate">{name}</span>
        <span className="block text-[12px] text-textSecondary truncate">{[tag, city].filter(Boolean).join(' · ')}</span>
      </span>
      {action}
    </div>
  );
  const openButton = (clubId: string | null, current: boolean) => current
    ? <span className="text-[12px] font-semibold text-green whitespace-nowrap">● Showing</span>
    : <button disabled={!!busy} onClick={() => void open(clubId)} className="h-9 px-3 rounded-md border border-border text-[12px] hover:bg-secondary cursor-pointer disabled:opacity-50 shrink-0">{busy === (clubId ?? 'main') ? 'Opening…' : 'Open'}</button>;

  return (
    <div className="flex flex-col gap-3 max-w-[640px]">
      {header}
      <div className={`${CARD} text-[13px]`}>Showing now: <b>{showing?.name ?? data.main.name}</b></div>
      {onCloud.length > 0 && <AllClubs />}
      {error && <ErrorText>{error}</ErrorText>}

      <div className="text-[13px] font-semibold mt-1">Your clubs</div>
      <div className={`${CARD} p-0 overflow-hidden`}>
        {row('main', data.main.name, data.main.city, 'Main club', openButton(null, !showing), true)}
        {onCloud.map(club => row(club.id, club.name, club.city, 'On the cloud', (
          <span className="flex items-center gap-2 shrink-0">
            <button disabled={!!busy} onClick={() => setEditing({ club })} className="h-9 px-3 rounded-md text-[12px] text-textSecondary hover:bg-secondary cursor-pointer disabled:opacity-50">Edit</button>
            {openButton(club.id, club.id === showing?.id)}
          </span>
        ), false))}
      </div>
      <button disabled={!!busy} onClick={() => setEditing({ club: null })} className={PRIMARY}>Add a club</button>
      <p className="text-[12px] text-textSecondary">A new club starts with no tables. Add them in Settings after you open it. Your phones can open it from Devices, under Find other cloud clubs.</p>

      {phoneOnly.length > 0 && <>
        <div className="text-[13px] font-semibold mt-2">Only on a phone</div>
        <div className={`${CARD} p-0 overflow-hidden`}>
          {phoneOnly.map((club, index) => row(club.id, club.name, club.city, 'Not on the cloud yet', null, index === 0))}
        </div>
        <p className="text-[12px] text-textSecondary">These were added on a phone. To see one here, open it on that phone and turn on sync in Devices. One of them may be the phone&apos;s name for your main club.</p>
      </>}

      {archived.length > 0 && <>
        <div className="text-[13px] font-semibold mt-2">Archived</div>
        <div className={`${CARD} p-0 overflow-hidden`}>
          {archived.map((club, index) => row(club.id, club.name, club.city, 'Archived. Nothing was deleted', (
            <button disabled={!!busy} onClick={() => void restore(club)} className="h-9 px-3 rounded-md border border-border text-[12px] hover:bg-secondary cursor-pointer disabled:opacity-50 shrink-0">{busy === club.id ? 'Restoring…' : 'Restore'}</button>
          ), index === 0))}
        </div>
      </>}

      {editing && <ClubSheet club={editing.club} showing={!!editing.club && editing.club.id === showing?.id}
        onClose={() => setEditing(null)}
        onSaved={async message => { setEditing(null); await load(); show(message); }}/>}
      {toast}
    </div>
  );
}

/** Add a club, or edit or archive one. Archiving hides a club and pauses its sync; nothing is deleted and it can be restored. */
function ClubSheet({ club, showing, onClose, onSaved }: { club: ProClubDto | null; showing: boolean; onClose: () => void; onSaved: (message: string) => Promise<void> }) {
  const [name, setName] = useState(club?.name ?? '');
  const [city, setCity] = useState(club?.city ?? '');
  const [address, setAddress] = useState(club?.address ?? '');
  const [confirmArchive, setConfirmArchive] = useState(false);
  // As on the phone: a new club can start with the tables, rates and game times of the club shown now. Bills are never copied.
  const [copyTables, setCopyTables] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(messageOf(cause)); setBusy(false); }
  };
  const save = () => run(async () => {
    if (name.trim().length < 2) throw new Error('Enter the club name (2 to 80 characters).');
    const fields = { name: name.trim(), city: city.trim(), address: address.trim() };
    if (!club) {
      await proApi('/api/owner/clubs', 'POST', { ...fields, copyTables });
      // The new club is now the one this browser shows.
      window.location.assign('/settings');
      return;
    }
    await proApi(`/api/pro/clubs/${encodeURIComponent(club.id)}`, 'PATCH', fields);
    if (showing) { window.location.reload(); return; }
    await onSaved('Club saved');
  });
  const archive = () => run(async () => {
    try { await proApi(`/api/pro/clubs/${encodeURIComponent(club!.id)}`, 'PATCH', { archived: true }); }
    catch (cause) {
      // The club list must keep one club that is not archived. The main club is not on that list until a phone adds it.
      if (cause instanceof ProClientError && cause.code === 'LAST_CLUB') throw new Error('CueCloud keeps at least one extra club on record. Add another club first, then archive this one.');
      throw cause;
    }
    if (showing) { await openClub(null); return; }
    await onSaved(`${club!.name} archived`);
  });

  if (club && confirmArchive) return (
    <Sheet label="Archive club" onClose={busy ? () => {} : () => setConfirmArchive(false)}>
      <div className="text-[18px] font-bold mb-1">Archive {club.name}?</div>
      <p className="text-[13px] text-textSecondary mb-4">The club is hidden and its phones stop syncing. Nothing is deleted, and you can restore it here any time.{showing ? ' The website goes back to your main club.' : ''}</p>
      {error && <ErrorText>{error}</ErrorText>}
      <button disabled={busy} onClick={() => void archive()} className={`${DANGER} mb-2`}>{busy ? 'Archiving…' : 'Archive club'}</button>
      <button disabled={busy} onClick={() => setConfirmArchive(false)} className={OUTLINE}>Go back</button>
    </Sheet>
  );
  return (
    <Sheet label={club ? 'Edit club' : 'Add a club'} onClose={busy ? () => {} : onClose}>
      <form onSubmit={event => { event.preventDefault(); void save(); }}>
        <div className="text-[18px] font-bold mb-3">{club ? 'Edit club' : 'Add a club'}</div>
        <Field id="club-name" label="Club name">
          <input id="club-name" autoFocus value={name} maxLength={80} onChange={event => setName(event.target.value)} className={FIELD} autoComplete="organization"/>
        </Field>
        <Field id="club-city" label="City">
          <input id="club-city" value={city} maxLength={60} onChange={event => setCity(event.target.value)} className={FIELD} autoComplete="address-level2"/>
        </Field>
        <Field id="club-address" label="Address" hint="Optional">
          <input id="club-address" value={address} maxLength={160} onChange={event => setAddress(event.target.value)} className={FIELD} autoComplete="street-address"/>
        </Field>
        {!club && (
          <fieldset className="mb-3">
            <legend className="block text-[12px] text-textSecondary mb-1.5">Start with</legend>
            <label className="flex items-start gap-2 text-[13px] mb-1.5 cursor-pointer"><input type="radio" name="club-start" className="mt-0.5" checked={copyTables} onChange={() => setCopyTables(true)}/> Copy tables, rates and game times from the club shown now</label>
            <label className="flex items-start gap-2 text-[13px] cursor-pointer"><input type="radio" name="club-start" className="mt-0.5" checked={!copyTables} onChange={() => setCopyTables(false)}/> Start empty</label>
            <p className="text-[11px] text-textTertiary mt-1">Bills and history are never copied. Each club keeps its own records.</p>
          </fieldset>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        <button disabled={busy} className={`${PRIMARY} mb-2`}>{busy ? 'Saving…' : club ? 'Save' : 'Add club'}</button>
        <button type="button" disabled={busy} onClick={onClose} className={OUTLINE}>Cancel</button>
        {club && <button type="button" disabled={busy} onClick={() => setConfirmArchive(true)} className="mt-3 w-full text-[13px] text-red hover:underline cursor-pointer">Archive this club</button>}
      </form>
    </Sheet>
  );
}
