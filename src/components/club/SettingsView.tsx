'use client';

import { useState } from 'react';
import { GameType } from '@/lib/constants';
import Toast from '@/components/Toast';

export interface DbTable {
  id: string;
  name: string;
  rates: Record<string, number>;
}

interface SettingsClientProps {
  persistent?: boolean;
  staffAccessEnabled?: boolean;
  durations: Record<string, number>;
  onSave: (tables: DbTable[], durations: Record<string, number>) => Promise<void>;
  initialTables: DbTable[];
  clubName: string;
  clubCity: string;
}

export default function SettingsClient({ initialTables, clubName, clubCity, durations: initialDurations, onSave, persistent = false, staffAccessEnabled = false }: SettingsClientProps) {
  const [showToast, setShowToast] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Unsaved demo settings buffer.
  const [editedTables, setEditedTables] = useState<DbTable[]>(initialTables);

  const [durations, setDurations] = useState(initialDurations);
  const updateDuration = (type: string, value: number) => setDurations(prev => ({ ...prev, [type]: value }));

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);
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
    const tempId = crypto.randomUUID();
    const newTable: DbTable = {
      id: tempId,
      name: `Table ${String.fromCharCode(65 + editedTables.length)}`,
      rates: { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, 'Century': 450 },
    };
    setEditedTables(prev => [...prev, newTable]);
  };

  const handleRemoveTable = (id: string) => {
    setEditedTables(prev => prev.filter(t => t.id !== id));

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

  const handleSave = async () => {
    setSaving(true);
    try { await onSave(editedTables, durations); triggerToast(persistent ? 'Settings saved on this device.' : 'Demo settings updated in memory.'); }
    catch (error) { triggerToast(error instanceof Error ? error.message : 'Settings could not be saved.'); }
    finally { setSaving(false); }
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
          <input type="text" readOnly value={clubName} className="w-[170px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" />
        </div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">City</div>
          <input type="text" readOnly value={clubCity} className="w-[130px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" />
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

        <div className="overflow-x-auto"><table className="w-full border-collapse text-[12px]">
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
                    aria-label={`Table name: ${t.name}`} value={t.name}
                    onChange={e => handleTableNameChange(t.id, e.target.value)}
                    className="w-[95px] font-sans text-[12px] px-2 py-1 rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]"
                  />
                </td>
                {(['6 Ball', '10 Ball', 'Full Frame', 'Century'] as const).map((gt, gtIdx) => (
                  <td key={gt} className={`py-[7px] px-2 ${i !== displayTables.length - 1 ? 'border-b-0.5 border-border' : ''} ${gtIdx === 3 ? 'flex items-center justify-between' : ''}`}>
                    <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[110px] focus-within:border-[#888]">
                      <span className="text-textTertiary text-[11px]">PKR</span>
                      <input
                        type="number"
                        aria-label={`${t.name} ${gt} rate`} value={t.rates[gt] || 0}
                        onChange={e => handleTableRateChange(t.id, gt, Number(e.target.value))}
                        className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none"
                      />
                    </div>
                    {gtIdx === 3 && (
                      <button aria-label={`Remove ${t.name}`} onClick={() => handleRemoveTable(t.id)} className="ml-2 text-textTertiary hover:text-red transition-colors cursor-pointer bg-transparent border-none">✕</button>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table></div>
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
                  aria-label={`${gd.label} duration`} value={value}
                  onChange={e => handleDurationChange(gd.type, Number(e.target.value), unit)}
                  className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none"
                />
                <select
                  aria-label={`${gd.label} duration unit`} value={unit}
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

      <div className="bg-primary border border-border rounded-lg p-[14px] mb-3 text-textSecondary">
        {staffAccessEnabled?'Staff accounts are managed by an owner. WhatsApp delivery is not implemented. Club details are read-only.':'WhatsApp delivery, staff accounts and authentication require backend integration. Club details are read-only.'}
      </div>
      <button onClick={handleSave} disabled={saving} className="px-6 py-3 rounded-md bg-textPrimary text-white">{saving ? 'Saving…' : persistent ? 'Save changes' : 'Save demo changes'}</button>

      <Toast message={toastMsg} show={showToast} />
    </div>
  );
}
