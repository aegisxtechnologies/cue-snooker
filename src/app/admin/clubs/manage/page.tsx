'use client';

import React, { useEffect, useState } from 'react';
import { IconBan, IconCheck, IconLock, IconSearch, IconTrash } from '@tabler/icons-react';
import ConsoleDialog from '@/components/admin/ConsoleDialog';
import { PASSWORD_MIN, passwordProblem } from '@/core/password-rule';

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

const FILTERS = ['all', 'active', 'suspended'] as const;

export default function ClubsManagementPage() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<typeof FILTERS[number]>('all');

  // Dialog state
  const [actionClub, setActionClub] = useState<Club | null>(null);
  const [modalType, setModalType] = useState<'reset-password' | 'delete' | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const fetchClubs = () => {
    setLoading(true);
    setLoadError(false);
    fetch('/api/admin/clubs')
      .then(res => res.json())
      .then(data => {
        if (data.error) setLoadError(true);
        else setClubs(data.clubs || []);
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching clubs:', err);
        setLoadError(true);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchClubs();
  }, []);

  const say = (text: string, type: 'success' | 'error') => {
    setMessage({ text, type });
    setTimeout(() => setMessage(null), 6000);
  };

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
        say(`Club "${club.name}" is now ${!club.suspended ? 'suspended' : 'active'}.`, 'success');
      } else {
        say(data.error || 'Failed to update club status.', 'error');
      }
    } catch (e) {
      console.error(e);
      say('Something went wrong. Try again.', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionClub || passwordProblem(newPassword)) return;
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
        say(`Password reset for "${actionClub.ownerName}".`, 'success');
        closeModal();
      } else {
        say(data.error || 'Failed to reset password.', 'error');
      }
    } catch (e) {
      setSubmitting(false);
      console.error(e);
      say('Something went wrong. Try again.', 'error');
    }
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
        say(`Club "${actionClub.name}" was deleted.`, 'success');
        closeModal();
      } else {
        say(data.error || 'Failed to delete club.', 'error');
      }
    } catch (e) {
      setSubmitting(false);
      console.error(e);
      say('Something went wrong. Try again.', 'error');
    }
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
  const term = searchTerm.trim().toLowerCase();
  const filteredClubs = clubs.filter(club => {
    const matchesSearch = !term ||
      club.name.toLowerCase().includes(term) ||
      club.city.toLowerCase().includes(term) ||
      club.ownerName.toLowerCase().includes(term);

    if (filterStatus === 'active') return matchesSearch && !club.suspended;
    if (filterStatus === 'suspended') return matchesSearch && club.suspended;
    return matchesSearch;
  });
  const passwordError = newPassword ? passwordProblem(newPassword) : null;

  return (
    <>
      <header className="owner-heading">
        <div><h1>Manage accounts</h1><p>Suspend a club, reset an owner&apos;s password or remove a club.</p></div>
      </header>

      {message && <p role={message.type === 'error' ? 'alert' : 'status'} className={message.type === 'error' ? 'admin-error' : 'admin-preview'}>{message.text}</p>}

      <div className="owner-toolbar">
        <div className="admin-search">
          <IconSearch size={18} aria-hidden="true" />
          <input
            type="search"
            className="admin-input"
            aria-label="Search clubs, cities or owners"
            placeholder="Search clubs, cities or owners"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="admin-tabs" role="group" aria-label="Filter by status">
          {FILTERS.map(status => (
            <button key={status} type="button" aria-pressed={filterStatus === status} onClick={() => setFilterStatus(status)}>
              {status === 'all' ? 'All' : status === 'active' ? 'Active' : 'Suspended'}
            </button>
          ))}
        </div>
      </div>

      <section className="owner-card owner-club-summary" aria-label="Accounts">
        {loading ? (
          <p className="owner-empty" role="status">Loading accounts…</p>
        ) : loadError ? (
          <div className="owner-empty" role="alert"><p>The accounts could not be loaded.</p><button type="button" className="owner-button" onClick={fetchClubs}>Try again</button></div>
        ) : filteredClubs.length > 0 ? (
          <div className="owner-table-scroll">
            <table className="owner-table admin-clubs">
              <thead>
                <tr>
                  <th>Club</th>
                  <th>Owner</th>
                  <th className="owner-align-end">Tables</th>
                  <th className="owner-align-end">Users</th>
                  <th className="owner-align-end">Games</th>
                  <th>Plan</th>
                  <th>Status</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {filteredClubs.map((club) => (
                  <tr key={club.id}>
                    <td><strong>{club.name}</strong><br /><span className="owner-muted">{club.city || 'No city'}</span></td>
                    <td>{club.ownerName}<br /><span className="owner-muted">{club.ownerPhone}</span></td>
                    <td className="owner-align-end">{club.tablesCount}</td>
                    <td className="owner-align-end">{club.usersCount}</td>
                    <td className="owner-align-end">{club.gamesCount}</td>
                    <td><span className="owner-status">{club.plan}</span></td>
                    <td>{club.suspended ? <span className="owner-status admin-risk">Suspended</span> : <span className="owner-status owner-status-good">Active</span>}</td>
                    <td>
                      <div className="admin-row-actions">
                        <button type="button" className="owner-button admin-icon-button" onClick={() => handleToggleSuspend(club)}
                          aria-label={`${club.suspended ? 'Reactivate' : 'Suspend'} ${club.name}`} title={club.suspended ? 'Reactivate club' : 'Suspend club'}>
                          {club.suspended ? <IconCheck size={18} aria-hidden="true" /> : <IconBan size={18} aria-hidden="true" />}
                        </button>
                        <button type="button" className="owner-button admin-icon-button" onClick={() => openModal(club, 'reset-password')}
                          aria-label={`Reset the owner password for ${club.name}`} title="Reset owner password">
                          <IconLock size={18} aria-hidden="true" />
                        </button>
                        <button type="button" className="owner-button admin-icon-button admin-danger" onClick={() => openModal(club, 'delete')}
                          aria-label={`Delete ${club.name}`} title="Delete club">
                          <IconTrash size={18} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="owner-empty">{clubs.length ? 'No clubs match your search.' : 'No clubs yet. Clubs appear here when an owner signs up or you onboard one.'}</p>
        )}
      </section>

      {modalType === 'reset-password' && actionClub && (
        <ConsoleDialog title="Reset owner password" onClose={closeModal}>
          <form onSubmit={handleResetPassword} className="admin-dialog-body" style={{ padding: 0 }}>
            <p className="owner-muted">Set a new password for <strong>{actionClub.ownerName}</strong>, the owner of <strong>{actionClub.name}</strong>.</p>
            <label>New password
              <input
                type="password"
                autoComplete="new-password"
                placeholder={`At least ${PASSWORD_MIN} characters`}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={PASSWORD_MIN}
                aria-invalid={!!passwordError}
                aria-describedby={passwordError ? 'reset-password-error' : undefined}
              />
            </label>
            {passwordError && <p id="reset-password-error" className="admin-field-error" role="alert">{passwordError}</p>}
            <div className="owner-actions">
              <button type="button" className="owner-button" onClick={closeModal}>Cancel</button>
              <button type="submit" className="owner-button owner-primary" disabled={submitting || !newPassword || !!passwordError}>
                {submitting ? 'Updating…' : 'Update password'}
              </button>
            </div>
          </form>
        </ConsoleDialog>
      )}

      {modalType === 'delete' && actionClub && (
        <ConsoleDialog title="Delete this club?" onClose={closeModal}>
          <p className="owner-muted">You are about to delete <strong>{actionClub.name}</strong>{actionClub.city ? ` in ${actionClub.city}` : ''}.</p>
          <div className="admin-dialog-risk">
            <strong>This cannot be undone. It deletes:</strong>
            <ul>
              <li>{actionClub.tablesCount} {actionClub.tablesCount === 1 ? 'table' : 'tables'}</li>
              <li>All game sessions, logs and matches ({actionClub.gamesCount} {actionClub.gamesCount === 1 ? 'game' : 'games'})</li>
              <li>{actionClub.usersCount} {actionClub.usersCount === 1 ? 'user' : 'users'} and their sign-in accounts</li>
            </ul>
          </div>
          <div className="owner-actions">
            <button type="button" className="owner-button" onClick={closeModal}>Cancel</button>
            <button type="button" className="owner-button owner-primary admin-danger" onClick={handleDeleteClub} disabled={submitting}>
              {submitting ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </ConsoleDialog>
      )}
    </>
  );
}
