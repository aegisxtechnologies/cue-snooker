'use client';

import React, { useEffect, useState } from 'react';
import { actionLabel, AUDIT_ACTIONS } from '@/core/audit-actions';

interface AuditLog {
  id: string;
  actorEmail: string;
  action: string;
  clubName: string | null;
  details: string;
  createdAt: string;
}

const DANGER = new Set(['SUSPEND_CLUB', 'DELETE_CLUB', 'RESET_PASSWORD']);
const GOOD = new Set(['CREATE_CLUB', 'UNSUSPEND_CLUB', 'RECORD_PAYMENT']);

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filterAction, setFilterAction] = useState<string>('all');

  const fetchLogs = () => {
    setLoading(true);
    setLoadError(false);
    const url = filterAction === 'all'
      ? '/api/admin/audit'
      : `/api/admin/audit?action=${encodeURIComponent(filterAction)}`;

    fetch(url)
      .then(res => res.json())
      .then(data => {
        if (data.error) setLoadError(true);
        else setLogs(data.logs || []);
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching audit logs:', err);
        setLoadError(true);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterAction]);

  return (
    <>
      <header className="owner-heading">
        <div><h1>Audit log</h1><p>Every change made from this console, newest first (the latest 100).</p></div>
        <label className="owner-select">
          <span className="sr-only">Show</span>
          <select value={filterAction} onChange={(e) => setFilterAction(e.target.value)}>
            <option value="all">All actions</option>
            {AUDIT_ACTIONS.map(action => <option key={action} value={action}>{actionLabel(action)}</option>)}
          </select>
        </label>
      </header>

      <section className="owner-card owner-club-summary" aria-label="Audit log">
        {loading ? (
          <p className="owner-empty" role="status">Loading the audit log…</p>
        ) : loadError ? (
          <div className="owner-empty" role="alert"><p>The audit log could not be loaded.</p><button type="button" className="owner-button" onClick={fetchLogs}>Try again</button></div>
        ) : logs.length > 0 ? (
          <div className="owner-table-scroll">
            <table className="owner-table admin-ledger">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>Club</th>
                  <th>What changed</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {new Date(log.createdAt).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="admin-cell-detail">{log.actorEmail}</td>
                    <td><span className={'owner-status' + (DANGER.has(log.action) ? ' admin-risk' : GOOD.has(log.action) ? ' owner-status-good' : '')}>{actionLabel(log.action)}</span></td>
                    <td>{log.clubName ?? <span className="owner-muted">Whole platform</span>}</td>
                    <td className="admin-cell-detail">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="owner-empty">{filterAction === 'all' ? 'Nothing has been recorded yet.' : 'No changes of this kind have been recorded.'}</p>
        )}
      </section>
    </>
  );
}
