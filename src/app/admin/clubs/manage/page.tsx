'use client';

import React, { useEffect, useState } from 'react';
import { 
  IconSearch, 
  IconTrash, 
  IconLock, 
  IconBan, 
  IconCheck, 
  IconDots, 
  IconBuildingStore, 
  IconUser, 
  IconDeviceGamepad 
} from '@tabler/icons-react';

interface Club {
  id: string;
  name: string;
  city: string;
  waNumber: string;
  waSummaryTime: string;
  suspended: boolean;
  plan: string;
  createdAt: string;
  ownerName: string;
  ownerPhone: string;
  usersCount: number;
  tablesCount: number;
  gamesCount: number;
}

export default function ClubsManagementPage() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'suspended'>('all');
  
  // Modals state
  const [actionClub, setActionClub] = useState<Club | null>(null);
  const [modalType, setModalType] = useState<'reset-password' | 'delete' | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const fetchClubs = () => {
    setLoading(true);
    fetch('/api/admin/clubs')
      .then(res => res.json())
      .then(data => {
        if (!data.error) {
          setClubs(data.clubs || []);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching clubs:', err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchClubs();
  }, []);

  const handleToggleSuspend = async (club: Club) => {
    try {
      const response = await fetch(`/api/admin/clubs/${club.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suspended: !club.suspended })
      });
      const data = await response.json();
      if (data.success) {
        setClubs(prev => prev.map(c => c.id === club.id ? { ...c, suspended: !c.suspended } : c));
        setMessage({
          text: `Club "${club.name}" is now ${!club.suspended ? 'suspended' : 'active'}.`,
          type: 'success'
        });
      } else {
        setMessage({ text: data.error || 'Failed to update club status.', type: 'error' });
      }
    } catch (e) {
      console.error(e);
      setMessage({ text: 'Internal server error.', type: 'error' });
    }
    setTimeout(() => setMessage(null), 5000);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionClub || !newPassword || newPassword.length < 6) return;
    setSubmitting(true);

    try {
      const response = await fetch(`/api/admin/clubs/${actionClub.id}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPassword })
      });
      const data = await response.json();
      setSubmitting(false);
      if (data.success) {
        setMessage({ text: `Successfully reset password for "${actionClub.ownerName}".`, type: 'success' });
        closeModal();
      } else {
        setMessage({ text: data.error || 'Failed to reset password.', type: 'error' });
      }
    } catch (e) {
      setSubmitting(false);
      console.error(e);
      setMessage({ text: 'Internal server error.', type: 'error' });
    }
    setTimeout(() => setMessage(null), 5000);
  };

  const handleDeleteClub = async () => {
    if (!actionClub) return;
    setSubmitting(true);

    try {
      const response = await fetch(`/api/admin/clubs/${actionClub.id}`, {
        method: 'DELETE'
      });
      const data = await response.json();
      setSubmitting(false);
      if (data.success) {
        setClubs(prev => prev.filter(c => c.id !== actionClub.id));
        setMessage({ text: `Club "${actionClub.name}" completely removed from CueCloud database.`, type: 'success' });
        closeModal();
      } else {
        setMessage({ text: data.error || 'Failed to delete club.', type: 'error' });
      }
    } catch (e) {
      setSubmitting(false);
      console.error(e);
      setMessage({ text: 'Internal server error.', type: 'error' });
    }
    setTimeout(() => setMessage(null), 5000);
  };

  const openModal = (club: Club, type: 'reset-password' | 'delete') => {
    setActionClub(club);
    setModalType(type);
    setNewPassword('');
  };

  const closeModal = () => {
    setActionClub(null);
    setModalType(null);
    setNewPassword('');
  };

  // Filter & Search Logic
  const filteredClubs = clubs.filter(club => {
    const matchesSearch = 
      club.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      club.city.toLowerCase().includes(searchTerm.toLowerCase()) ||
      club.ownerName.toLowerCase().includes(searchTerm.toLowerCase());
    
    if (filterStatus === 'active') return matchesSearch && !club.suspended;
    if (filterStatus === 'suspended') return matchesSearch && club.suspended;
    return matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-textPrimary font-sans">Club Operations</h1>
          <p className="text-xs text-textSecondary font-sans">Audit and manage onboarded snooker clubs and owner access keys.</p>
        </div>
      </div>

      {/* Message Notifications */}
      {message && (
        <div className={`p-4 rounded-lg text-sm border font-sans ${
          message.type === 'success' 
            ? 'bg-greenLight border-green/30 text-greenDark' 
            : 'bg-redLight border-red/30 text-redDark'
        }`}>
          {message.text}
        </div>
      )}

      {/* Control Filters and Search */}
      <div className="flex flex-col md:flex-row gap-3 justify-between items-center bg-primary p-4 rounded-xl border border-border shadow-sm">
        <div className="relative w-full md:w-80">
          <IconSearch className="absolute left-3 top-2.5 h-4 w-4 text-textTertiary" />
          <input
            type="text"
            placeholder="Search clubs, cities, or owners..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
          />
        </div>
        
        <div className="flex gap-2 w-full md:w-auto">
          {(['all', 'active', 'suspended'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setFilterStatus(status)}
              className={`flex-1 md:flex-initial px-4 py-2 text-xs font-semibold rounded-lg capitalize border font-sans transition-all duration-150 ${
                filterStatus === status
                  ? 'bg-textPrimary text-white border-textPrimary'
                  : 'bg-white text-textSecondary border-border hover:bg-secondary'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Clubs Grid/Table */}
      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-red border-t-transparent" />
        </div>
      ) : filteredClubs.length > 0 ? (
        <div className="bg-primary border border-border rounded-xl overflow-hidden shadow-sm">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-secondary/50 border-b border-border text-xs text-textSecondary font-mono uppercase">
                <th className="p-4 pl-6">Club & City</th>
                <th className="p-4">Owner & Phone</th>
                <th className="p-4 text-center">Tables / Users</th>
                <th className="p-4 text-center">Activity</th>
                <th className="p-4">Billing Plan</th>
                <th className="p-4">Status</th>
                <th className="p-4 pr-6 text-right">Console Access</th>
              </tr>
            </thead>
            <tbody className="text-xs text-textSecondary font-sans divide-y divide-border">
              {filteredClubs.map((club) => (
                <tr key={club.id} className="hover:bg-secondary/20 transition-colors">
                  
                  {/* Name and City */}
                  <td className="p-4 pl-6">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-red/10 flex items-center justify-center text-red shrink-0">
                        <IconBuildingStore size={18} stroke={1.5} />
                      </div>
                      <div>
                        <div className="font-bold text-textPrimary text-[13px]">{club.name}</div>
                        <div className="text-[11px] text-textTertiary">{club.city}</div>
                      </div>
                    </div>
                  </td>

                  {/* Owner details */}
                  <td className="p-4">
                    <div>
                      <div className="font-semibold text-textPrimary flex items-center gap-1.5">
                        <IconUser size={13} className="text-textTertiary" />
                        {club.ownerName}
                      </div>
                      <div className="text-[11px] text-textTertiary mt-0.5">{club.ownerPhone}</div>
                    </div>
                  </td>

                  {/* Tables and Users counts */}
                  <td className="p-4 text-center font-mono">
                    <div className="font-semibold text-textPrimary">{club.tablesCount} Tables</div>
                    <div className="text-[10px] text-textTertiary mt-0.5">{club.usersCount} Users</div>
                  </td>

                  {/* Matches played activity */}
                  <td className="p-4 text-center">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blueLight text-blue font-mono">
                      <IconDeviceGamepad size={12} />
                      {club.gamesCount} games
                    </span>
                  </td>

                  {/* Billing Plan */}
                  <td className="p-4 font-mono capitalize">
                    <span className="inline-flex px-2 py-0.5 bg-[#FFF9E6] border border-[#FFE8B3] text-amber text-[10px] rounded font-semibold">
                      {club.plan}
                    </span>
                  </td>

                  {/* Suspension status */}
                  <td className="p-4">
                    {club.suspended ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-redLight text-red">
                        <span className="w-1.5 h-1.5 rounded-full bg-red" />
                        Suspended
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-greenLight text-green">
                        <span className="w-1.5 h-1.5 rounded-full bg-green" />
                        Active
                      </span>
                    )}
                  </td>

                  {/* Control / Actions */}
                  <td className="p-4 pr-6 text-right">
                    <div className="flex justify-end gap-2">
                      {/* Suspend / Reactivate */}
                      <button
                        onClick={() => handleToggleSuspend(club)}
                        className={`p-1.5 rounded-md border transition-colors ${
                          club.suspended
                            ? 'bg-greenLight hover:bg-green text-green hover:text-white border-green/20'
                            : 'bg-redLight hover:bg-red text-red hover:text-white border-red/20'
                        }`}
                        title={club.suspended ? 'Reactivate Club' : 'Suspend Club'}
                      >
                        {club.suspended ? <IconCheck size={14} /> : <IconBan size={14} />}
                      </button>

                      {/* Reset Owner Password */}
                      <button
                        onClick={() => openModal(club, 'reset-password')}
                        className="p-1.5 bg-secondary hover:bg-textPrimary border border-border text-textSecondary hover:text-white rounded-md transition-colors"
                        title="Reset Owner Password"
                      >
                        <IconLock size={14} />
                      </button>

                      {/* Hard Delete */}
                      <button
                        onClick={() => openModal(club, 'delete')}
                        className="p-1.5 bg-redLight hover:bg-red border border-red/20 text-red hover:text-white rounded-md transition-colors"
                        title="Delete Club"
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-primary border border-border rounded-xl p-12 text-center shadow-sm">
          <div className="mx-auto w-12 h-12 bg-secondary rounded-full flex items-center justify-center mb-3">
            <IconBuildingStore className="text-textTertiary" size={24} />
          </div>
          <h3 className="font-bold text-textPrimary text-sm mb-1 font-sans">No matching clubs</h3>
          <p className="text-xs text-textSecondary font-sans">We couldn't find any snooker clubs matching your selection.</p>
        </div>
      )}

      {/* Password Reset Modal */}
      {modalType === 'reset-password' && actionClub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-primary w-full max-w-md border border-border rounded-xl shadow-lg relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1 bg-amber" />
            <form onSubmit={handleResetPassword} className="p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-textPrimary font-sans">Reset Owner Password</h3>
                <p className="text-[11px] text-textSecondary font-sans">
                  Change password for owner <strong>{actionClub.ownerName}</strong> of club <strong>{actionClub.name}</strong>.
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-textSecondary font-sans">New Passphrase</label>
                <input
                  type="password"
                  placeholder="Minimum 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full px-3 py-2 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 border border-border text-textSecondary rounded-lg text-xs hover:bg-secondary font-sans"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-textPrimary text-white rounded-lg text-xs hover:bg-black font-semibold font-sans disabled:opacity-55"
                >
                  {submitting ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Double Confirmation Delete Modal */}
      {modalType === 'delete' && actionClub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-primary w-full max-w-md border border-border rounded-xl shadow-lg relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-red" />
            <div className="p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-red font-sans">CRITICAL: Delete Club Record?</h3>
                <p className="text-[11px] text-textSecondary font-sans mt-1 leading-relaxed">
                  You are about to completely wipe the database records for <strong>{actionClub.name}</strong> in {actionClub.city}.
                </p>
              </div>

              <div className="p-3 bg-redLight rounded-lg border border-red/20 text-[11px] text-redDark space-y-1.5 font-sans leading-relaxed">
                <p className="font-bold">This operation CANNOT be undone and will immediately delete:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>All table records ({actionClub.tablesCount} tables)</li>
                  <li>All game sessions, logs and matches ({actionClub.gamesCount} sessions)</li>
                  <li>All registered employees and owners ({actionClub.usersCount} users)</li>
                  <li>Their corresponding Supabase Auth accounts</li>
                </ul>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 border border-border text-textSecondary rounded-lg text-xs hover:bg-secondary font-sans"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteClub}
                  disabled={submitting}
                  className="px-4 py-2 bg-red hover:bg-redDark text-white rounded-lg text-xs font-semibold font-sans disabled:opacity-55"
                >
                  {submitting ? 'Wiping DB...' : 'Confirm Permanent Deletion'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
