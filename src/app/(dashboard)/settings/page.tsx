'use client';

import { useState, useEffect } from 'react';
import { useTableStore } from '@/stores/useTableStore';
import Toast from '@/components/Toast';

export default function SettingsPage() {
  const [mounted, setMounted] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  
  // Danger Zone States
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const tables = useTableStore(s => s.tables);
  const addTable = useTableStore(s => s.addTable);
  const removeTable = useTableStore(s => s.removeTable);
  const updateTable = useTableStore(s => s.updateTable);
  const eraseAllData = useTableStore(s => s.eraseAllData);
  const loadMockupData = useTableStore(s => s.loadMockupData);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="text-[12px] text-textTertiary py-10 animate-pulse text-center">Loading settings...</div>;
  }

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);
  };

  const handleEraseConfirm = () => {
    if (confirmPassword === 'password123') {
      eraseAllData();
      setConfirmPassword('');
      setDeleteError(null);
      setShowDeleteModal(false);
      triggerToast('All logs and game counts erased successfully.');
    } else {
      setDeleteError('Incorrect password. Please try again.');
    }
  };

  const handleLoadDemoData = () => {
    loadMockupData();
    triggerToast('Demo mockup data loaded successfully.');
  };

  const handleSave = () => {
    triggerToast('Settings changes saved successfully.');
  };

  return (
    <div>
      <div className="text-[15px] font-medium mb-[14px]">Settings</div>
      
      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="text-[13px] font-medium mb-3">Club details</div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">Club name</div>
          <input type="text" defaultValue="Star Snooker Club" className="w-[170px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" />
        </div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">City</div>
          <input type="text" defaultValue="Rawalpindi" className="w-[130px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" />
        </div>
        <div className="flex items-center justify-between py-[11px]">
          <div className="text-[13px] text-textPrimary">Number of tables</div>
          <input type="number" defaultValue="6" className="w-[60px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] text-right" />
        </div>
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="flex items-center justify-between mb-3">
          <div>
            <span className="text-[13px] font-medium mr-2">Table names & rates</span>
            <span className="text-[11px] text-textTertiary">Per table, per game type</span>
          </div>
          <button 
            onClick={addTable}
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
            {tables.map((t, i) => (
              <tr key={t.id}>
                <td className={`py-[7px] px-2 ${i !== tables.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                  <input 
                    type="text" 
                    value={t.name} 
                    onChange={e => updateTable(t.id, { name: e.target.value })}
                    className="w-[95px] font-sans text-[12px] px-2 py-1 rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" 
                  />
                </td>
                <td className={`py-[7px] px-2 ${i !== tables.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                  <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[75px] focus-within:border-[#888]">
                    <span className="text-textTertiary text-[11px]">PKR</span>
                    <input 
                      type="number" 
                      value={t.rates['6 Ball']} 
                      onChange={e => updateTable(t.id, { rates: { ...t.rates, '6 Ball': Number(e.target.value) } })}
                      className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" 
                    />
                  </div>
                </td>
                <td className={`py-[7px] px-2 ${i !== tables.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                  <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[75px] focus-within:border-[#888]">
                    <span className="text-textTertiary text-[11px]">PKR</span>
                    <input 
                      type="number" 
                      value={t.rates['10 Ball']} 
                      onChange={e => updateTable(t.id, { rates: { ...t.rates, '10 Ball': Number(e.target.value) } })}
                      className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" 
                    />
                  </div>
                </td>
                <td className={`py-[7px] px-2 ${i !== tables.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                  <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[75px] focus-within:border-[#888]">
                    <span className="text-textTertiary text-[11px]">PKR</span>
                    <input 
                      type="number" 
                      value={t.rates['Full Frame']} 
                      onChange={e => updateTable(t.id, { rates: { ...t.rates, 'Full Frame': Number(e.target.value) } })}
                      className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" 
                    />
                  </div>
                </td>
                <td className={`py-[7px] px-2 ${i !== tables.length - 1 ? 'border-b-0.5 border-border' : ''} flex items-center justify-between`}>
                  <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[75px] focus-within:border-[#888]">
                    <span className="text-textTertiary text-[11px]">PKR</span>
                    <input 
                      type="number" 
                      value={t.rates['Century']} 
                      onChange={e => updateTable(t.id, { rates: { ...t.rates, 'Century': Number(e.target.value) } })}
                      className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" 
                    />
                  </div>
                  <button onClick={() => removeTable(t.id)} className="ml-2 text-textTertiary hover:text-red transition-colors cursor-pointer bg-transparent border-none">✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="text-[13px] font-medium mb-3">Game durations</div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">6 Ball</div>
          <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[95px] focus-within:border-[#888]">
            <input type="number" defaultValue="7" className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" />
            <select className="text-textTertiary text-[11px] bg-transparent outline-none border-none font-sans cursor-pointer">
              <option>min</option>
              <option>hr</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">10 Ball</div>
          <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[95px] focus-within:border-[#888]">
            <input type="number" defaultValue="10" className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" />
            <select className="text-textTertiary text-[11px] bg-transparent outline-none border-none font-sans cursor-pointer">
              <option>min</option>
              <option>hr</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">Full Frame</div>
          <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[95px] focus-within:border-[#888]">
            <input type="number" defaultValue="20" className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" />
            <select className="text-textTertiary text-[11px] bg-transparent outline-none border-none font-sans cursor-pointer">
              <option>min</option>
              <option>hr</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between py-[11px]">
          <div className="text-[13px] text-textPrimary">Century game</div>
          <div className="flex items-center gap-1 bg-primary border-0.5 border-border rounded-md px-2 py-1 w-[95px] focus-within:border-[#888]">
            <input type="number" defaultValue="30" className="w-full font-sans text-[12px] bg-transparent text-textPrimary outline-none" />
            <select className="text-textTertiary text-[11px] bg-transparent outline-none border-none font-sans cursor-pointer">
              <option>min</option>
              <option>hr</option>
            </select>
          </div>
        </div>
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="text-[13px] font-medium mb-3">WhatsApp summary</div>
        <div className="flex items-center justify-between py-[11px] border-b-0.5 border-border">
          <div className="text-[13px] text-textPrimary">WhatsApp number</div>
          <input type="text" defaultValue="+92 300 1234567" className="w-[160px] font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888]" />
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
              <td className="py-[8px] px-[10px] text-textPrimary font-medium border-b-0.5 border-border">Ahmed Khan</td>
              <td className="py-[8px] px-[10px] text-textTertiary border-b-0.5 border-border">Owner</td>
              <td className="py-[8px] px-[10px] text-textTertiary border-b-0.5 border-border">+92 300 xxx</td>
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
          
          <button 
            onClick={handleLoadDemoData}
            className="px-[13px] py-[6px] rounded-md text-[11px] font-medium border border-green bg-greenLight text-greenDark hover:bg-[#9FE1CB] cursor-pointer transition-colors"
          >
            Load demo mockup data
          </button>
        </div>
      </div>

      <div className="flex justify-end mt-1 pb-5">
        <button 
          onClick={handleSave}
          className="px-6 py-[9px] rounded-md border-none bg-textPrimary text-white text-[13px] font-medium cursor-pointer font-sans hover:opacity-90"
        >
          Save changes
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
