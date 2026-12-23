'use client';

import { useEffect, useRef, useState } from 'react';
import { useTableStore } from '@/stores/useTableStore';
import { GameType } from '@/lib/constants';
import Toast from '@/components/Toast';

export interface DbTable {
  id: string;
  name: string;
  rates: Record<string, number>;
}

interface SettingsClientProps {
  initialTables: DbTable[];
  clubName: string;
  clubCity: string;
  waNumber: string;
  ownerName: string;
  /** Set for a Pro owner: the game timer lengths of the club the phones sync with. They win over this browser's saved ones. */
  syncedDurations?: Record<string, number>;
}

export default function SettingsClient({ initialTables, clubName, clubCity, waNumber, ownerName, syncedDurations }: SettingsClientProps) {
  const synced = syncedDurations !== undefined;
  const [showToast, setShowToast] = useState(false);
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
    const newTable: DbTable = {
      id: tempId,
      name: `Table ${String.fromCharCode(65 + editedTables.length)}`,
      rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 },
    };
    setAddedTables(prev => [...prev, newTable]);
    setEditedTables(prev => [...prev, newTable]);
  };

  const handleRemoveTable = (id: string) => {
    setEditedTables(prev => prev.filter(t => t.id !== id));
    if (id.startsWith('new-')) {
      setAddedTables(prev => prev.filter(t => t.id !== id));
    } else {
      setRemovedIds(prev => [...prev, id]);
    }
  };

  // --- Duration handlers ---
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
    setSaving(true);
    try {
      // One change at a time, in order, stopping at the first the server refuses: a refusal must not be reported as "saved",
      // and the edits that were not saved stay on screen to be retried.
      const promises: Array<() => Promise<Response>> = [];

      // 1. Delete removed tables
      for (const id of removedIds) {
        promises.push(() =>
          fetch('/api/tables', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
          })
        );
      }

      // 2. Add new tables
      for (const t of addedTables) {
        promises.push(() =>
          fetch('/api/tables', {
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
            fetch('/api/tables', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: edited.id, name: edited.name, rates: edited.rates })
            })
          );
        }
      }

      // Timer lengths of a synced club are saved with the club, so the phones use them too.
      const durationsToSave = synced && JSON.stringify(durations) !== savedDurations.current;
      if (durationsToSave) {
        promises.push(() => fetch('/api/club/durations', {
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
      const res = await fetch('/api/tables');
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

  // --- Danger Zone ---
  const handleEraseConfirm = async () => {
    if (confirmPassword === 'password123') {
      setSaving(true);
      try {
        const res = await fetch('/api/club/data', {
          method: 'DELETE'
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
    } else {
      setDeleteError('Incorrect password. Please try again.');
    }
  };

  // All tables to display (existing + newly added, minus removed)
  const displayTables = editedTables;

  return (
    <div>
      <div className="text-[15px] font-medium mb-[14px]">Settings</div>
      
      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="text-[13px] font-medium mb-3">Club details</div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">Club name</div>
          <input type="text" defaultValue={clubName} className="w-[170px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" />
        </div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">City</div>
          <input type="text" defaultValue={clubCity} className="w-[130px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" />
        </div>
        <div className="flex items-center justify-between py-[11px]">
          <div className="text-[13px] text-textPrimary">Number of tables</div>
          <input type="number" value={displayTables.length} readOnly className="w-[60px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textTertiary outline-none text-right" />
        </div>
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="flex items-center justify-between mb-3">
          <div>
            <span className="text-[13px] font-medium mr-2">Table names & rates</span>
            <span className="text-[11px] text-textTertiary">Per table, per game type</span>
          </div>
          <button 
            onClick={handleAddTable}
            className="text-[11px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary"
          >
            + Add table
          </button>
        </div>

        <table className="w-full border-collapse text-[12px]">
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
                  <input 
                    type="text" 
                    value={t.name} 
                    onChange={e => handleTableNameChange(t.id, e.target.value)}
                    className="w-[95px] font-sans text-[12px] px-2 py-1 rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" 
                  />
                </td>
                {(['6 Ball', '10 Ball', 'Full Frame', 'Century'] as const).map((gt, gtIdx) => (
                  <td key={gt} className={`py-[7px] px-2 ${i !== displayTables.length - 1 ? 'border-b-0.5 border-border' : ''} ${gtIdx === 3 ? 'flex items-center justify-between' : ''}`}>
                    <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[75px] focus-within:border-[#888]">
                      <span className="text-textTertiary text-[11px]">PKR</span>
                      <input 
                        type="number" 
                        value={t.rates[gt] || 0} 
                        onChange={e => handleTableRateChange(t.id, gt, Number(e.target.value))}
                        className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" 
                      />
                    </div>
                    {gtIdx === 3 && (
                      <button onClick={() => handleRemoveTable(t.id)} className="ml-2 text-textTertiary hover:text-red transition-colors cursor-pointer bg-transparent border-none">✕</button>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="text-[13px] font-medium mb-3">Game durations</div>
        {[
          { label: '6 Ball', type: '6 Ball' as GameType },
          { label: '10 Ball', type: '10 Ball' as GameType },
          { label: 'Full Frame', type: 'Full Frame' as GameType },
          { label: 'Century game', type: 'Century' as GameType },
        ].map((gd, idx, arr) => {
          const { value, unit } = getDurationDisplay(gd.type);
          return (
            <div key={gd.type} className={`flex items-center justify-between py-[11px] ${idx !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
              <div className="text-[13px] text-textPrimary">{gd.label}</div>
              <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[95px] focus-within:border-[#888]">
                <input 
                  type="number" 
                  value={value} 
                  onChange={e => handleDurationChange(gd.type, Number(e.target.value), unit)}
                  className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" 
                />
                <select 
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
        <div className="text-[13px] font-medium mb-3">WhatsApp summary</div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">WhatsApp number</div>
          <input type="text" defaultValue={waNumber || '+92 300 1234567'} className="w-[160px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" />
        </div>
        <div className="flex items-center justify-between py-[11px]">
          <div className="text-[13px] text-textPrimary">Send time</div>
          <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[100px] focus-within:border-[#888]">
            <input type="text" defaultValue="11:00" className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none text-center" />
            <select defaultValue="PM" className="text-textTertiary text-[11px] bg-transparent outline-none border-none font-sans cursor-pointer">
              <option>AM</option>
              <option>PM</option>
            </select>
          </div>
        </div>
        <div className="mt-3">
          <div className="text-[11px] font-medium text-textSecondary mb-2">Preview message</div>
          <div className="bg-greenLight rounded-md p-3 text-[11px] text-greenDark leading-[1.9] font-mono">
            CueCloud · Star Snooker Club · 22 May<br/><br/>
            Total: PKR 18,200 · 96 games<br/><br/>
            VIP Table — 31 games — PKR 5,580<br/>
            Table A &nbsp;&nbsp;— 24 games — PKR 3,840<br/>
            Table B &nbsp;&nbsp;— 20 games — PKR 3,200<br/>
            Back Room — 21 games — PKR 3,360<br/><br/>
            6Ball PKR 4,200 · 10Ball PKR 3,840<br/>
            Full Frame PKR 6,600 · Century PKR 3,560<br/><br/>
            Peak: 8–9 PM · vs yesterday +PKR 2,400
          </div>
        </div>
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[13px] font-medium">Staff accounts</span>
          <button className="text-[11px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary">
            + Add staff
          </button>
        </div>
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr>
              <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Name</th>
              <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Role</th>
              <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Phone</th>
              <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border"></th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="py-[8px] px-[10px] text-textPrimary font-medium border-b-0.5 border-border">{ownerName}</td>
              <td className="py-[8px] px-[10px] text-textTertiary border-b-0.5 border-border">Owner</td>
              <td className="py-[8px] px-[10px] text-textTertiary border-b-0.5 border-border">{waNumber || '+92 300 xxx'}</td>
              <td className="py-[8px] px-[10px] text-textPrimary border-b-0.5 border-border">—</td>
            </tr>
            <tr>
              <td className="py-[8px] px-[10px] text-textPrimary font-medium">Bilal Raza</td>
              <td className="py-[8px] px-[10px] text-textTertiary">Employee</td>
              <td className="py-[8px] px-[10px] text-textTertiary">+92 312 xxx</td>
              <td className="py-[8px] px-[10px] text-right text-[11px] text-red cursor-pointer">Remove</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Danger Zone */}
      <div className="bg-primary border-0.5 border-red/30 rounded-lg p-[14px] mb-[10px]">
        <div className="text-[13px] font-medium text-red mb-[3px]">Danger Zone</div>
        {synced ? (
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
            className="px-[13px] py-[6px] rounded-md text-[11px] font-medium border border-red bg-redLight text-redDark hover:bg-[#F7C1C1] cursor-pointer transition-colors"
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
          className="px-6 py-[9px] rounded-md border-none bg-textPrimary text-white text-[13px] font-medium cursor-pointer font-sans hover:opacity-90 disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save changes'}
        </button>
      </div>

      {/* Password Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/45 flex items-center justify-center z-[200]">
          <div className="bg-primary rounded-xl p-5 w-[300px] border-0.5 border-border">
            <div className="text-[14px] font-medium mb-[4px] text-red">Confirm data erasure</div>
            <div className="text-[11px] text-textSecondary mb-[14px] leading-relaxed">
              Are you sure you want to delete all club metrics? Please enter your owner password to confirm:
            </div>
            
            {deleteError && (
              <div className="mb-3 text-[11px] text-red bg-red/10 p-2 rounded-md border border-red/20">
                {deleteError}
              </div>
            )}

            <div className="mb-4">
              <input 
                type="password" 
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Enter password" 
                onKeyDown={(e) => e.key === 'Enter' && handleEraseConfirm()}
                className="w-full px-[10px] py-[7px] text-[12px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] font-sans"
              />
            </div>
            
            <button 
              onClick={handleEraseConfirm}
              className="w-full p-[9px] rounded-md border-none bg-red text-white text-[12px] font-medium cursor-pointer hover:opacity-90 font-sans"
            >
              Delete everything
            </button>
            <button 
              onClick={() => {
                setShowDeleteModal(false);
                setConfirmPassword('');
                setDeleteError(null);
              }}
              className="w-full p-[6px] rounded-md border-0.5 border-border bg-transparent text-[11px] text-textSecondary cursor-pointer hover:bg-secondary font-sans mt-[5px]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <Toast message={toastMsg} show={showToast} />
    </div>
  );
}
