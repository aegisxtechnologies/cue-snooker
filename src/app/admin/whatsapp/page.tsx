'use client';

import React, { useEffect, useState } from 'react';
import { IconCheck, IconCircleX, IconFileText, IconLoader } from '@tabler/icons-react';
import ConsoleDialog from '@/components/admin/ConsoleDialog';

interface WhatsAppLog {
  id: string;
  clubName: string;
  messageType: string;
  content: string;
  status: 'delivered' | 'failed' | 'pending';
  sentAt: string;
  cost: number;
}

const FILTERS = ['all', 'delivered', 'failed', 'pending'] as const;
const FILTER_LABEL: Record<typeof FILTERS[number], string> = { all: 'All', delivered: 'Delivered', failed: 'Failed', pending: 'Pending' };
const typeLabel = (type: string) => type.replace(/_/g, ' ').replace(/^./, letter => letter.toUpperCase());

export default function WhatsAppLogsPage() {
  const [logs, setLogs] = useState<WhatsAppLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filterStatus, setFilterStatus] = useState<typeof FILTERS[number]>('all');

  // Selected log for content viewing dialog
  const [selectedLog, setSelectedLog] = useState<WhatsAppLog | null>(null);

  const fetchLogs = () => {
    setLoading(true);
    setLoadError(false);
    const url = filterStatus === 'all'
      ? '/api/admin/whatsapp'
      : `/api/admin/whatsapp?status=${filterStatus}`;

    fetch(url)
      .then(res => res.json())
      .then(data => {
        if (data.error) setLoadError(true);
        else setLogs(data.logs || []);
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching whatsapp logs:', err);
        setLoadError(true);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterStatus]);

  const statusBadge = (status: string) => {
    switch (status) {
      case 'delivered':
        return <span className="owner-status owner-status-good"><IconCheck size={12} aria-hidden="true" /> Delivered</span>;
      case 'failed':
        return <span className="owner-status admin-risk"><IconCircleX size={12} aria-hidden="true" /> Failed</span>;
      default:
        return <span className="owner-status owner-status-due"><IconLoader size={12} aria-hidden="true" /> Pending</span>;
    }
  };

  return (
    <>
      <header className="owner-heading">
        <div><h1>WhatsApp logs</h1><p>Every message the platform sent to clubs, and whether it arrived.</p></div>
      </header>

      <div className="admin-tabs" role="group" aria-label="Filter by delivery status">
        {FILTERS.map((status) => (
          <button key={status} type="button" aria-pressed={filterStatus === status} onClick={() => setFilterStatus(status)}>{FILTER_LABEL[status]}</button>
        ))}
      </div>

      <section className="owner-card owner-club-summary" aria-label="Messages">
        {loading ? (
          <p className="owner-empty" role="status">Loading messages…</p>
        ) : loadError ? (
          <div className="owner-empty" role="alert"><p>The messages could not be loaded.</p><button type="button" className="owner-button" onClick={fetchLogs}>Try again</button></div>
        ) : logs.length > 0 ? (
          <div className="owner-table-scroll">
            <table className="owner-table admin-whatsapp">
              <thead>
                <tr>
                  <th>Sent</th>
                  <th>Club</th>
                  <th>Type</th>
                  <th>Message</th>
                  <th className="owner-align-end">Cost</th>
                  <th>Delivery</th>
                  <th><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {new Date(log.sentAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td><strong>{log.clubName}</strong></td>
                    <td><span className="owner-status">{typeLabel(log.messageType)}</span></td>
                    <td className="admin-summary" title={log.content}>{log.content}</td>
                    <td className="owner-align-end">PKR {log.cost.toFixed(2)}</td>
                    <td>{statusBadge(log.status)}</td>
                    <td>
                      <div className="admin-row-actions">
                        <button type="button" className="owner-button" onClick={() => setSelectedLog(log)} aria-label={`Read the full message to ${log.clubName}`}>
                          <IconFileText size={16} aria-hidden="true" />Read
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="owner-empty">{filterStatus === 'all' ? 'No WhatsApp messages have been sent yet.' : `No ${FILTER_LABEL[filterStatus].toLowerCase()} messages.`}</p>
        )}
      </section>

      {selectedLog && (
        <ConsoleDialog title="Message" onClose={() => setSelectedLog(null)}>
          <p className="owner-muted">
            To <strong>{selectedLog.clubName}</strong> · {typeLabel(selectedLog.messageType)} · {new Date(selectedLog.sentAt).toLocaleString()}
          </p>
          <pre className="admin-code">{selectedLog.content}</pre>
          <p className="owner-muted admin-hint">Delivery: {statusBadge(selectedLog.status)}</p>
        </ConsoleDialog>
      )}
    </>
  );
}
