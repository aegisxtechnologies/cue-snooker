'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import { GUIDE_REPLAY_EVENT } from '@/core/web-guide';
import { settingsProblem } from '@/core/settings-check';
import { useTableStore } from '@/stores/useTableStore';
import { GAME_DURATIONS, GAME_TYPES, GameType } from '@/lib/constants';
import WebToast from '@/components/WebToast';
import PasswordInput from '@/components/PasswordInput';
import { useDialog } from '@/lib/useDialog';
import { proApi } from '@/lib/pro-client';
import { clubFetch, exportBrowserBackup, forgetSignedIn, restoreBrowserBackup } from '@/lib/browser-club';

export interface DbTable {
  id: string;
  name: string;
  rates: Record<string, number>;
}

interface SettingsClientProps {
  initialTables: DbTable[];
  clubName: string;
  clubCity: string;
  waNumber?: string;
  ownerName?: string;
  /** Support, devices and billing belong to the owner's account; a staff login does not get those rows. */
  isOwner?: boolean;
  /** Set for a Pro owner: the game timer lengths of the club the phones sync with. They win over this browser's saved ones. */
  syncedDurations?: Record<string, number>;
  /** One of the owner's extra clubs (opened on the Clubs page). Its name and city are edited there. */
  extraClub?: boolean;
  /** A Free club kept in this browser: saved here, with a backup file, and erasable. */
  browserClub?: boolean;
}

export default function SettingsClient({ initialTables, clubName, clubCity, isOwner = false, syncedDurations, extraClub = false, browserClub = false }: SettingsClientProps) {
  const synced = syncedDurations !== undefined;
  const router = useRouter();
  const [showToast, setShowToast] = useState(false);
  // The club's name and city: the owner can change them here (an extra club is edited on the Clubs page).
  const [profile, setProfile] = useState({ name: clubName, city: clubCity });
  const [draft, setDraft] = useState(profile);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [saving, setSaving] = useState(false);
  
  // Danger Zone States
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // DB tables state (source of truth, seeded by server props)
  const [dbTables, setDbTables] = useState<DbTable[]>(initialTables);

  // Local edits tracking (unsaved changes buffer)
  const [editedTables, setEditedTables] = useState<DbTable[]>(initialTables);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [addedTables, setAddedTables] = useState<DbTable[]>([]);

  // Duration settings (still in Zustand — client-side preference)
  const durations = useTableStore(s => s.durations);
  const updateDuration = useTableStore(s => s.updateDuration);
  const eraseAllData = useTableStore(s => s.eraseAllData);

  // For a synced club the timer lengths belong to the club, not to this browser.
  const savedDurations = useRef<string>(JSON.stringify(syncedDurations ?? {}));
  useEffect(() => {
    if (syncedDurations) useTableStore.setState({ durations: syncedDurations as typeof durations });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const triggerToast = (msg: string, ms = 2500) => {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), ms);
  };

  // --- Table editing handlers ---
  const handleTableNameChange = (id: string, name: string) => {
    setEditedTables(prev => prev.map(t => t.id === id ? { ...t, name } : t));
  };

  const handleTableRateChange = (id: string, gameType: string, value: number) => {
    setEditedTables(prev => prev.map(t => 
      t.id === id ? { ...t, rates: { ...t.rates, [gameType]: value } } : t
    ));
  };

  const handleAddTable = () => {
    const tempId = `new-${Date.now()}`;
    // As on the phone: "Table 3" (the next number not in use), starting with the rates of the first table.
    let n = editedTables.length + 1;
    while (editedTables.some(t => t.name === `Table ${n}`)) n++;
    const newTable: DbTable = {
      id: tempId,
      name: `Table ${n}`,
      rates: editedTables[0] ? { ...editedTables[0].rates } : { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 },
    };
    setAddedTables(prev => [...prev, newTable]);
    setEditedTables(prev => [...prev, newTable]);
  };

  // Move a table up or down the board. Only a club shared with the phones keeps an order; the others stay in name order.
  const handleMoveTable = (id: string, direction: -1 | 1) => {
    setEditedTables(prev => {
      const from = prev.findIndex(t => t.id === id), to = from + direction;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };

  const handleRemoveTable = (id: string) => {
    setEditedTables(prev => prev.filter(t => t.id !== id));
    if (id.startsWith('new-')) {
      setAddedTables(prev => prev.filter(t => t.id !== id));
    } else {
      setRemovedIds(prev => [...prev, id]);
    }
  };

  // Copy one table's rates onto another table, or onto every other table. Nothing is saved until "Save changes".
  const [copyFrom, setCopyFrom] = useState('');
  const [copyTo, setCopyTo] = useState('all');
  const fromId = editedTables.some(t => t.id === copyFrom) ? copyFrom : editedTables[0]?.id ?? '';
  const toId = copyTo === 'all' || (copyTo !== fromId && editedTables.some(t => t.id === copyTo)) ? copyTo : 'all';
  const handleCopyRates = () => {
    const from = editedTables.find(t => t.id === fromId);
    if (!from) return;
    const targets = editedTables.filter(t => t.id !== fromId && (toId === 'all' || t.id === toId));
    if (!targets.length) return;
    setEditedTables(prev => prev.map(t => targets.some(target => target.id === t.id) ? { ...t, rates: { ...from.rates } } : t));
    triggerToast(`${from.name || 'The table'}'s rates copied to ${targets.length === 1 ? targets[0].name || 'the table' : `${targets.length} tables`}. Save to keep them.`, 4500);
  };

  // --- Duration handlers ---
  const handleResetDurations = () => {
    for (const type of GAME_TYPES) updateDuration(type, GAME_DURATIONS[type]);
  };
  const getDurationDisplay = (type: GameType) => {
    const sec = durations[type] || 600;
    if (sec % 3600 === 0 && sec >= 3600) {
      return { value: sec / 3600, unit: 'hr' };
    }
    return { value: Math.round(sec / 60), unit: 'min' };
  };

  const handleDurationChange = (type: GameType, val: number, unit: string) => {
    const multiplier = unit === 'hr' ? 3600 : 60;
    updateDuration(type, val * multiplier);
  };

  // --- Save all changes to DB ---
  const handleSave = async () => {
    const problem = settingsProblem(editedTables, durations);
    if (problem) { triggerToast(problem, 7000); return; }
    setSaving(true);
    try {
      // One change at a time, in order, stopping at the first the server refuses: a refusal must not be reported as "saved",
      // and the edits that were not saved stay on screen to be retried.
      const promises: Array<() => Promise<Response>> = [];

      // 1. Delete removed tables
      for (const id of removedIds) {
        promises.push(() =>
          clubFetch('/api/tables', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
          })
        );
      }

      // 2. Add new tables (with any name or rate typed since they were added)
      for (const added of addedTables) {
        const t = editedTables.find(row => row.id === added.id) ?? added;
        promises.push(() =>
          clubFetch('/api/tables', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: t.name, rates: t.rates })
          })
        );
      }

      // 3. Update existing tables that changed
      for (const edited of editedTables) {
        if (edited.id.startsWith('new-')) continue; // skip newly added (handled above)
        if (removedIds.includes(edited.id)) continue; // skip removed

        const original = dbTables.find(t => t.id === edited.id);
        if (!original) continue;

        // Check if anything changed
        const nameChanged = original.name !== edited.name;
        const ratesChanged = JSON.stringify(original.rates) !== JSON.stringify(edited.rates);

        if (nameChanged || ratesChanged) {
          promises.push(() =>
            clubFetch('/api/tables', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: edited.id, name: edited.name, rates: edited.rates })
            })
          );
        }
      }

      // The board order of a synced club (tables added in this same save go to the end, then can be moved).
      const keptIds = editedTables.filter(t => !t.id.startsWith('new-')).map(t => t.id);
      const savedOrder = dbTables.map(t => t.id).filter(id => keptIds.includes(id));
      if (synced && keptIds.join() !== savedOrder.join()) {
        promises.push(() => clubFetch('/api/tables', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order: keptIds })
        }));
      }

      // Timer lengths of a synced club are saved with the club, so the phones use them too.
      const durationsToSave = synced && JSON.stringify(durations) !== savedDurations.current;
      if (durationsToSave) {
        promises.push(() => clubFetch('/api/club/durations', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ durations })
        }));
      }

      let saved = 0;
      let failure: string | null = null;
      for (const send of promises) {
        const response = await send();
        if (!response.ok) {
          failure = (await response.json().catch(() => null))?.error || 'Some changes could not be saved.';
          break;
        }
        saved++;
      }
      if (!failure && durationsToSave) savedDurations.current = JSON.stringify(durations);

      // Nothing was saved (for example a synced club with a game running): keep every edit on screen so it can be retried.
      if (failure && saved === 0) {
        triggerToast(failure, 7000);
        return;
      }

      // Fetch fresh tables to sync state
      const res = await clubFetch('/api/tables');
      if (res.ok) {
        const freshTables: DbTable[] = await res.json();
        const mapped = freshTables.map(t => ({
          id: t.id,
          name: t.name,
          rates: t.rates,
        }));
        setDbTables(mapped);
        setEditedTables(mapped);
        setRemovedIds([]);
        setAddedTables([]);
      }
      
      triggerToast(failure ? `${saved} change${saved === 1 ? '' : 's'} saved. ${failure}` : 'Settings saved successfully.', failure ? 7000 : 2500);
    } catch (e) {
      console.error('Failed to save settings:', e);
      triggerToast('Error saving settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async () => {
    setProfileBusy(true); setProfileError('');
    try {
      const saved = await proApi<{ name: string; city: string }>('/api/owner/profile', 'PATCH', { name: draft.name, city: draft.city });
      setProfile({ name: saved.name, city: saved.city });
      setEditingProfile(false);
      triggerToast('Club details saved');
      router.refresh();
    } catch (cause) {
      setProfileError(cause instanceof Error && cause.message ? cause.message : 'Could not save. Try again.');
    } finally { setProfileBusy(false); }
  };

  // --- Danger Zone ---
  const handleEraseConfirm = async () => {
    if (!confirmPassword) {
      setDeleteError('Enter your owner password to confirm.');
      return;
    }
    {
      setSaving(true);
      try {
        // The server checks this against the owner's real account password.
        const res = await clubFetch('/api/club/data', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: confirmPassword }),
        });

        if (res.ok) {
          eraseAllData();
          setConfirmPassword('');
          setDeleteError(null);
          setShowDeleteModal(false);
          triggerToast('All club logs, revenue, and stats erased from database.');
          // Clean reload to show zeroed charts and statistics
          window.location.reload();
        } else {
          const err = await res.json();
          setDeleteError(err.error || 'Failed to erase database data.');
        }
      } catch (err) {
        console.error(err);
        setDeleteError('Network error trying to erase data.');
      } finally {
        setSaving(false);
      }
    }
  };

  // All tables to display (existing + newly added, minus removed)
  const displayTables = editedTables;

  return (
    <div>
      <h1 className="text-[22px] font-bold tracking-tight mb-[14px]">Settings</h1>
      
      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-medium mb-1">Club details</h2>
          {isOwner && !extraClub && !editingProfile && (
            <button onClick={() => { setDraft(profile); setProfileError(''); setEditingProfile(true); }} className="text-[11px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary">Edit</button>
          )}
        </div>
        {extraClub
          ? <p className="text-[11px] text-textTertiary mb-1">To change this club&apos;s name or city, open <Link href="/clubs" className="underline">Clubs</Link> and choose Edit.</p>
          : <p className="text-[11px] text-textTertiary mb-1">{isOwner ? 'The name and city appear on reports and on the WhatsApp summaries you share.' : 'Only the club owner can change these.'}</p>}
        {editingProfile ? (
          <form className="flex flex-col gap-2 my-2" onSubmit={event => { event.preventDefault(); void handleSaveProfile(); }}>
            <input aria-label="Club name" maxLength={80} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} className="w-full px-[10px] py-[7px] text-[12px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-sans" />
            <input aria-label="City" maxLength={60} value={draft.city} onChange={e => setDraft({ ...draft, city: e.target.value })} className="w-full px-[10px] py-[7px] text-[12px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-sans" />
            {profileError && <p role="alert" className="text-[11px] text-red bg-red/10 p-2 rounded-md border border-red/20">{profileError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={profileBusy} onClick={() => setEditingProfile(false)} className="px-3 py-[6px] rounded-md border-0.5 border-border bg-transparent text-[12px] text-textSecondary cursor-pointer font-sans hover:bg-secondary">Cancel</button>
              <button disabled={profileBusy} className="px-4 py-[6px] rounded-md border-none bg-textPrimary text-onInk text-[12px] font-medium cursor-pointer font-sans hover:opacity-90 disabled:opacity-50">{profileBusy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        ) : null}
        <dl>
          <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
            <dt className="text-[13px] text-textPrimary">Club name</dt>
            <dd className="text-[13px] text-textSecondary">{profile.name}</dd>
          </div>
          <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
            <dt className="text-[13px] text-textPrimary">City</dt>
            <dd className="text-[13px] text-textSecondary">{profile.city}</dd>
          </div>
          <div className="flex items-center justify-between py-[11px]">
            <dt className="text-[13px] text-textPrimary">Number of tables</dt>
            <dd className="text-[13px] text-textSecondary">{displayTables.length} <span className="text-textTertiary">(add or remove tables below)</span></dd>
          </div>
        </dl>
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="inline text-[13px] font-medium mr-2">Table names &amp; rates</h2>
            <span className="text-[11px] text-textTertiary">Per table, per game type{synced ? ' · ▲ ▼ sets the order on the board and on your phones' : ''}</span>
          </div>
          <button 
            onClick={handleAddTable}
            className="text-[11px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary"
          >
            + Add table
          </button>
        </div>

        <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full min-w-[560px] border-collapse text-[12px]">
          <thead>
            <tr>
              <th className="text-left py-[6px] px-2 text-[11px] text-textTertiary border-b-0.5 border-border w-[22%]">Table name</th>
              <th className="text-left py-[6px] px-2 text-[11px] text-textTertiary border-b-0.5 border-border">6 Ball</th>
              <th className="text-left py-[6px] px-2 text-[11px] text-textTertiary border-b-0.5 border-border">10 Ball</th>
              <th className="text-left py-[6px] px-2 text-[11px] text-textTertiary border-b-0.5 border-border">Full Frame</th>
              <th className="text-left py-[6px] px-2 text-[11px] text-textTertiary border-b-0.5 border-border">Century</th>
            </tr>
          </thead>
          <tbody>
            {displayTables.map((t, i) => (
              <tr key={t.id}>
                <td className={`py-[7px] px-2 ${i !== displayTables.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                  <div className="flex items-center gap-1">
                    {synced && (
                      <span className="flex flex-col shrink-0">
                        <button type="button" onClick={() => handleMoveTable(t.id, -1)} disabled={i === 0} aria-label={`Move ${t.name || 'new table'} up`} className="text-[9px] leading-none px-1 py-[2px] text-textTertiary hover:text-textPrimary disabled:opacity-30 cursor-pointer bg-transparent border-none">▲</button>
                        <button type="button" onClick={() => handleMoveTable(t.id, 1)} disabled={i === displayTables.length - 1} aria-label={`Move ${t.name || 'new table'} down`} className="text-[9px] leading-none px-1 py-[2px] text-textTertiary hover:text-textPrimary disabled:opacity-30 cursor-pointer bg-transparent border-none">▼</button>
                      </span>
                    )}
                    <input
                      type="text"
                      aria-label={`Table name for ${t.name || 'new table'}`}
                      maxLength={60}
                      required
                      value={t.name}
                      onChange={e => handleTableNameChange(t.id, e.target.value)}
                      className="w-[95px] font-sans text-[12px] px-2 py-1 rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]"
                    />
                  </div>
                </td>
                {(['6 Ball', '10 Ball', 'Full Frame', 'Century'] as const).map((gt, gtIdx) => (
                  <td key={gt} className={`py-[7px] px-2 ${i !== displayTables.length - 1 ? 'border-b-0.5 border-border' : ''} ${gtIdx === 3 ? 'flex items-center justify-between' : ''}`}>
                    <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[75px] focus-within:border-[#888]">
                      <span className="text-textTertiary text-[11px]">Rs</span>
                      <input 
                        type="number" 
                        min={0}
                        max={1000000}
                        step={1}
                        required
                        aria-label={`${t.name || 'New table'} ${gt} rate in rupees`}
                        value={t.rates[gt] || 0}
                        onChange={e => handleTableRateChange(t.id, gt, Number(e.target.value))}
                        className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" 
                      />
                    </div>
                    {gtIdx === 3 && (
                      <button onClick={() => handleRemoveTable(t.id)} aria-label={`Remove ${t.name || 'table'}`} className="ml-2 text-textTertiary hover:text-red transition-colors cursor-pointer bg-transparent border-none">✕</button>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {displayTables.length > 1 && (
          <div className="flex flex-wrap items-end gap-2 mt-3 pt-3 border-t-0.5 border-border" role="group" aria-label="Copy rates">
            <label className="flex flex-col gap-1 text-[11px] text-textTertiary">Copy rates from
              <select value={fromId} onChange={e => setCopyFrom(e.target.value)} className="text-[12px] px-2 py-1 rounded-md border-0.5 border-border bg-primary text-textPrimary font-sans">
                {displayTables.map(t => <option key={t.id} value={t.id}>{t.name || 'New table'}</option>)}
              </select></label>
            <label className="flex flex-col gap-1 text-[11px] text-textTertiary">to
              <select value={toId} onChange={e => setCopyTo(e.target.value)} className="text-[12px] px-2 py-1 rounded-md border-0.5 border-border bg-primary text-textPrimary font-sans">
                <option value="all">All other tables</option>
                {displayTables.filter(t => t.id !== fromId).map(t => <option key={t.id} value={t.id}>{t.name || 'New table'}</option>)}
              </select></label>
            <button onClick={handleCopyRates} className="text-[11px] px-[10px] py-[6px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary">Copy rates</button>
          </div>
        )}
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[13px] font-medium">Game durations</h2>
          <button onClick={handleResetDurations} className="text-[11px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary">Reset to defaults ({GAME_TYPES.map(t => Math.round(GAME_DURATIONS[t] / 60)).join(', ')})</button>
        </div>
        <p className="text-[11px] text-textTertiary mb-1">How long each game type may run. The overtime alert on the Tables board starts when a game passes its time.</p>
        {[
          { label: '6 Ball', type: '6 Ball' as GameType },
          { label: '10 Ball', type: '10 Ball' as GameType },
          { label: 'Full Frame', type: 'Full Frame' as GameType },
          { label: 'Century', type: 'Century' as GameType },
        ].map((gd, idx, arr) => {
          const { value, unit } = getDurationDisplay(gd.type);
          return (
            <div key={gd.type} className={`flex items-center justify-between py-[11px] ${idx !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
              <div className="text-[13px] text-textPrimary">{gd.label}</div>
              <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[95px] focus-within:border-[#888]">
                <input 
                  type="number" 
                  min={1}
                  max={unit === 'hr' ? 24 : 1440}
                  step={1}
                  required
                  aria-label={`${gd.label} game time`}
                  value={value}
                  onChange={e => handleDurationChange(gd.type, Number(e.target.value), unit)}
                  className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" 
                />
                <select 
                  aria-label={`${gd.label} time unit`}
                  value={unit}
                  onChange={e => handleDurationChange(gd.type, value, e.target.value)}
                  className="text-textTertiary text-[11px] bg-transparent outline-none border-none font-sans cursor-pointer"
                >
                  <option value="min">min</option>
                  <option value="hr">hr</option>
                </select>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <h2 className="text-[13px] font-medium mb-1">Help</h2>
        <button onClick={() => window.dispatchEvent(new Event(GUIDE_REPLAY_EVENT))} className="flex w-full items-center justify-between py-[11px] border-b-0.5 border-border text-left bg-transparent cursor-pointer">
          <span><span className="block text-[13px] text-textPrimary">App guide</span><span className="block text-[11px] text-textTertiary">A short tour of the tables, bills and reports</span></span>
          <span className="text-textTertiary" aria-hidden>›</span>
        </button>
        {isOwner && (
          <Link href="/support" className="flex w-full items-center justify-between py-[11px] text-left">
            <span><span className="block text-[13px] text-textPrimary">Help and support</span><span className="block text-[11px] text-textTertiary">Message CueCloud and read replies</span></span>
            <span className="text-textTertiary" aria-hidden>›</span>
          </Link>
        )}
      </div>

      {isOwner && <ChangePasswordCard notify={triggerToast} />}

      {browserClub && <BrowserBackupCard notify={triggerToast} />}

      {isOwner && synced && !browserClub && (
        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
          <h2 className="text-[13px] font-medium mb-1">Your club with CueCloud Pro</h2>
          {[
            { href: '/clubs', title: 'Clubs', note: 'Add a club or switch to another one' },
            { href: '/staff', title: 'Staff and roles', note: 'Add staff, set PINs and roles' },
            { href: '/shifts', title: 'Shift report', note: 'Cash and sales by person' },
            { href: '/devices', title: 'Devices', note: 'Phones signed in to this club. Rename or sign one out' },
            { href: '/conflicts', title: 'Sync conflicts', note: 'Phone changes waiting for review' },
            { href: '/activity', title: 'Activity', note: 'Sign-ins, staff changes and phones added or removed' },
            { href: '/backups', title: 'Cloud backup', note: 'Back up now or restore a backup' },
            { href: '/summary', title: 'WhatsApp summary', note: 'Send today’s totals on WhatsApp' },
            { href: '/billing', title: 'Plan and billing', note: 'Your plan, payments and how to pay' },
          ].map((row, index, all) => (
            <Link key={row.href} href={row.href} className={`flex w-full items-center justify-between py-[11px] text-left ${index !== all.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
              <span><span className="block text-[13px] text-textPrimary">{row.title}</span><span className="block text-[11px] text-textTertiary">{row.note}</span></span>
              <span className="text-textTertiary" aria-hidden>›</span>
            </Link>
          ))}
        </div>
      )}

      {isOwner && (!synced || browserClub) && (
        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
          <h2 className="text-[13px] font-medium mb-1">CueCloud Pro</h2>
          <Link href="/billing" className="flex w-full items-center justify-between py-[11px] text-left">
            <span><span className="block text-[13px] text-textPrimary">Plan and billing</span><span className="block text-[11px] text-textTertiary">Start Pro for several clubs, phones, staff and cloud backup</span></span>
            <span className="text-textTertiary" aria-hidden>›</span>
          </Link>
        </div>
      )}

      {/* On a phone there is no sidebar, so signing out lives here (a shared club phone must be able to sign out). */}
      <SignOutRow />

      {/* Danger Zone */}
      <div className="bg-primary border-0.5 border-red/30 rounded-lg p-[14px] mb-[10px]">
        <h2 className="text-[13px] font-medium text-red mb-[3px]">Danger zone</h2>
        {synced && !browserClub ? (
          <div className="text-[11px] text-textSecondary leading-relaxed">
            This club is shared with your phones, so its history cannot be erased from the website.
          </div>
        ) : (<>
        <div className="text-[11px] text-textSecondary mb-[12px] leading-relaxed">
          Once you erase all data, all game logs, revenue charts, and table statistics will be permanently reset to zero. This action cannot be undone.
        </div>
        
        <div className="flex gap-[8px]">
          <button 
            onClick={() => setShowDeleteModal(true)}
            className="px-[13px] py-[6px] rounded-md text-[11px] font-medium border border-red bg-redLight text-redDark hover:brightness-125 cursor-pointer transition-colors"
          >
            Erase all data
          </button>
        </div>
        </>)}
      </div>

      <div className="flex justify-end mt-1 pb-5">
        <button 
          onClick={handleSave}
          disabled={saving}
          className="px-6 py-[9px] rounded-md border-none bg-textPrimary text-onInk text-[13px] font-medium cursor-pointer font-sans hover:opacity-90 disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save changes'}
        </button>
      </div>

      {/* Password Confirmation Modal */}
      {showDeleteModal && (
        <EraseDialog
          password={confirmPassword}
          onPassword={setConfirmPassword}
          error={deleteError}
          busy={saving}
          onConfirm={() => void handleEraseConfirm()}
          onClose={() => {
            if (saving) return;
            setShowDeleteModal(false);
            setConfirmPassword('');
            setDeleteError(null);
          }}
        />
      )}

      <WebToast message={toastMsg} show={showToast} />
    </div>
  );
}

/**
 * A Free club lives in this browser, like a Free phone keeps its club on the phone. Clearing the browser's site data (or another
 * computer) loses it, so the owner can keep a backup file and restore it here or in another browser.
 */
function BrowserBackupCard({ notify }: { notify: (message: string, ms?: number) => void }) {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ name: string; text: string } | null>(null);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const download = async () => {
    setBusy(true); setError('');
    try {
      const backup = await exportBrowserBackup();
      const url = URL.createObjectURL(new Blob([backup.text], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url; link.download = backup.name; document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      notify(`Saved ${backup.name}. Keep it somewhere safe.`, 5000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not make the backup.'); }
    setBusy(false);
  };
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (file.size > 50 * 1024 * 1024) { setError('That file is too big to be a CueCloud backup.'); return; }
    setPending({ name: file.name, text: await file.text() });
  };
  const restore = async () => {
    if (!pending) return;
    setBusy(true); setError('');
    const problem = await restoreBrowserBackup(pending.text).catch(cause => (cause instanceof Error ? cause.message : 'Could not restore the backup.'));
    if (problem) { setError(problem); setBusy(false); return; }
    window.location.reload();
  };
  const button = 'text-[11px] px-[10px] py-[6px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary disabled:opacity-50';
  return (
    <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
      <h2 className="text-[13px] font-medium mb-1">Saved in this browser</h2>
      <p className="text-[11px] text-textTertiary mb-3 leading-relaxed">
        On the Free plan your tables, bills and dues are kept in this browser, the way the phone app keeps them on the phone. They stay when you close
        the browser, but clearing the browser&apos;s data, a private window or another computer won&apos;t have them. Keep a backup file to be safe.
      </p>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => void download()} disabled={busy} className={button}>Download backup</button>
        <button onClick={() => fileInput.current?.click()} disabled={busy} className={button}>Restore from a backup</button>
        <input ref={fileInput} type="file" accept="application/json,.json" className="hidden" onChange={event => { void pick(event.target.files?.[0]); event.target.value = ''; }} />
      </div>
      {pending && (
        <div className="mt-3 rounded-md border-0.5 border-border p-3" role="alertdialog" aria-labelledby="restore-title">
          <p id="restore-title" className="text-[12px] text-textPrimary mb-2">Replace everything saved in this browser with <b>{pending.name}</b>? Bills made here since that backup are lost.</p>
          <div className="flex gap-2">
            <button onClick={() => void restore()} disabled={busy} className="text-[11px] px-[10px] py-[6px] rounded-md border border-red bg-redLight text-redDark cursor-pointer disabled:opacity-50">{busy ? 'Restoring…' : 'Restore this backup'}</button>
            <button onClick={() => setPending(null)} disabled={busy} className={button}>Cancel</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-[11px] text-red bg-red/10 p-2 rounded-md border border-red/20">{error}</p>}
    </div>
  );
}

const NEW_PASSWORD_MIN = 8;

/** Change the sign-in password, as on the phone: the current one is checked first, and you stay signed in. */
function ChangePasswordCard({ notify }: { notify: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { setOpen(false); setCurrent(''); setNext(''); setAgain(''); setError(''); };
  const submit = async () => {
    if (!current) { setError('Enter your current password.'); return; }
    if (next.length < NEW_PASSWORD_MIN) { setError(`New password must be at least ${NEW_PASSWORD_MIN} characters.`); return; }
    if (next !== again) { setError('The new passwords don’t match.'); return; }
    setBusy(true); setError('');
    try {
      const supabase = createSupabaseBrowserClient();
      const email = (await supabase.auth.getUser()).data.user?.email;
      if (!email) throw new Error('Sign in again to change your password.');
      if ((await supabase.auth.signInWithPassword({ email, password: current })).error) throw new Error('Your current password is wrong.');
      const updated = await supabase.auth.updateUser({ password: next });
      if (updated.error) throw new Error(updated.error.message || 'Could not change the password. Try again.');
      close();
      notify('Password updated');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not change the password. Try again.');
    } finally { setBusy(false); }
  };
  const field = 'w-full px-[10px] py-[7px] text-[12px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-sans';
  return (
    <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
      <button onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} className="flex w-full items-center justify-between text-left bg-transparent cursor-pointer">
        <span><span className="block text-[13px] font-medium text-textPrimary">Change password</span><span className="block text-[11px] text-textTertiary">At least {NEW_PASSWORD_MIN} characters. You stay signed in.</span></span>
        <span className="text-textTertiary" aria-hidden>{open ? '⌃' : '›'}</span>
      </button>
      {open && (
        <form className="flex flex-col gap-2 mt-3" onSubmit={event => { event.preventDefault(); void submit(); }}>
          <PasswordInput aria-label="Current password" placeholder="Current password" autoComplete="current-password" maxLength={72} value={current} onChange={e => setCurrent(e.target.value)} className={field} />
          <PasswordInput aria-label="New password" placeholder="New password" autoComplete="new-password" maxLength={72} value={next} onChange={e => setNext(e.target.value)} className={field} />
          <PasswordInput aria-label="Confirm new password" placeholder="Confirm new password" autoComplete="new-password" maxLength={72} value={again} onChange={e => setAgain(e.target.value)} className={field} />
          {error && <p role="alert" className="text-[11px] text-red bg-red/10 p-2 rounded-md border border-red/20">{error}</p>}
          <button disabled={busy} className="self-end px-4 py-[7px] rounded-md border-none bg-textPrimary text-onInk text-[12px] font-medium cursor-pointer font-sans hover:opacity-90 disabled:opacity-50">{busy ? 'Updating…' : 'Update password'}</button>
        </form>
      )}
    </div>
  );
}

/** Phone-width only: the sidebar (with its sign-out button) is hidden there. */
function SignOutRow() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    await createSupabaseBrowserClient().auth.signOut();
    forgetSignedIn();
    router.push('/login');
  };
  return (
    <div className="md:hidden bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px] flex items-center justify-between gap-3">
      <div>
        <h2 className="text-[13px] font-medium">Account</h2>
        <p className="text-[11px] text-textSecondary">Sign out of the website on this phone.</p>
      </div>
      <button onClick={() => void signOut()} disabled={busy} className="h-9 px-4 shrink-0 whitespace-nowrap rounded-md border-0.5 border-border text-[13px] font-medium hover:bg-secondary disabled:opacity-50">
        {busy ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
  );
}

/** The erase confirmation: Esc or a tap outside cancels, focus stays inside, and the password is checked by the server. */
function EraseDialog({ password, onPassword, error, busy, onConfirm, onClose }: {
  password: string; onPassword: (value: string) => void; error: string | null; busy: boolean; onConfirm: () => void; onClose: () => void;
}) {
  const box = useDialog(onClose);
  return (
    <div className="fixed inset-0 bg-black/45 flex items-center justify-center z-[200] p-4" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="erase-title" aria-describedby="erase-text" tabIndex={-1} className="bg-primary rounded-xl p-5 w-full max-w-[320px] border-0.5 border-border outline-none">
        <h2 id="erase-title" className="text-[14px] font-medium mb-[4px] text-red">Erase all club data?</h2>
        <p id="erase-text" className="text-[11px] text-textSecondary mb-[14px] leading-relaxed">
          Every bill, report and table total is deleted for good. Enter the password you sign in with to confirm.
        </p>
        {error && <p role="alert" className="mb-3 text-[11px] text-red bg-red/10 p-2 rounded-md border border-red/20">{error}</p>}
        <label htmlFor="erase-password" className="sr-only">Your password</label>
        <div className="mb-4">
          <PasswordInput
            id="erase-password"
            autoComplete="current-password"
            value={password}
            onChange={event => onPassword(event.target.value)}
            placeholder="Your password"
            onKeyDown={event => { if (event.key === 'Enter' && !busy) onConfirm(); }}
            className="w-full px-[10px] py-[7px] text-[12px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-sans"
          />
        </div>
        <button onClick={onConfirm} disabled={busy || !password} className="w-full p-[9px] rounded-md border-none bg-red text-onInk text-[12px] font-medium cursor-pointer hover:opacity-90 disabled:opacity-50 font-sans">
          {busy ? 'Erasing…' : 'Delete everything'}
        </button>
        <button onClick={onClose} disabled={busy} className="w-full p-[6px] rounded-md border-0.5 border-border bg-transparent text-[11px] text-textSecondary cursor-pointer hover:bg-secondary font-sans mt-[5px]">
          Cancel
        </button>
      </div>
    </div>
  );
}
