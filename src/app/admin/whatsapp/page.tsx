'use client';

import React, { useEffect, useState } from 'react';
import { 
  IconBrandWhatsapp, 
  IconCheck, 
  IconCircleX, 
  IconLoader, 
  IconFileText 
} from '@tabler/icons-react';

interface WhatsAppLog {
  id: string;
  clubName: string;
  messageType: string;
  content: string;
  status: 'delivered' | 'failed' | 'pending';
  sentAt: string;
  cost: number;
}

export default function WhatsAppLogsPage() {
  const [logs, setLogs] = useState<WhatsAppLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  
  // Selected log for content viewing modal
  const [selectedLog, setSelectedLog] = useState<WhatsAppLog | null>(null);

  const fetchLogs = () => {
    setLoading(true);
    const url = filterStatus === 'all' 
      ? '/api/admin/whatsapp' 
      : `/api/admin/whatsapp?status=${filterStatus}`;
    
    fetch(url)
      .then(res => res.json())
      .then(data => {
        if (!data.error) {
          setLogs(data.logs || []);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching whatsapp logs:', err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchLogs();
  }, [filterStatus]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'delivered':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-greenLight text-green">
            <IconCheck size={12} />
            Delivered
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-redLight text-red">
            <IconCircleX size={12} />
            Failed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amberLight text-amber animate-pulse">
            <IconLoader size={12} className="animate-spin" />
            Pending
          </span>
        );
    }
  };

  const getMessageTypeColor = (type: string) => {
    switch (type.toLowerCase()) {
      case 'daily_summary': return 'bg-blueLight text-blue';
      case 'member_onboard': return 'bg-purpleLight text-purple';
      case 'reset_password': return 'bg-amberLight text-amber';
      default: return 'bg-secondary text-textSecondary';
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-textPrimary font-sans">WhatsApp Delivery Ledger</h1>
          <p className="text-xs text-textSecondary font-sans">
            Real-time delivery status, message payload audits, and messaging network performance.
          </p>
        </div>
      </div>

      {/* Control Filters */}
      <div className="flex gap-2 bg-primary p-4 rounded-xl border border-border shadow-sm">
        {(['all', 'delivered', 'failed', 'pending'] as const).map((status) => (
          <button
            key={status}
            onClick={() => setFilterStatus(status)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg capitalize border font-sans transition-all duration-150 ${
              filterStatus === status
                ? 'bg-textPrimary text-white border-textPrimary'
                : 'bg-white text-textSecondary border-border hover:bg-secondary'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {/* Logs Table */}
      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-red border-t-transparent" />
        </div>
      ) : logs.length > 0 ? (
        <div className="bg-primary border border-border rounded-xl overflow-hidden shadow-sm">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-secondary/50 border-b border-border text-xs text-textSecondary font-mono uppercase">
                <th className="p-4 pl-6">Timestamp</th>
                <th className="p-4">Recipient Club</th>
                <th className="p-4">Message Type</th>
                <th className="p-4">Message Summary</th>
                <th className="p-4 text-center">Cost</th>
                <th className="p-4">Delivery</th>
                <th className="p-4 pr-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="text-xs text-textSecondary font-sans divide-y divide-border">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-secondary/20 transition-colors">
                  
                  {/* Timestamp */}
                  <td className="p-4 pl-6 font-mono text-[11px]">
                    {new Date(log.sentAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })}
                  </td>

                  {/* Recipient */}
                  <td className="p-4">
                    <div className="font-bold text-textPrimary">{log.clubName}</div>
                  </td>

                  {/* Message Type */}
                  <td className="p-4">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold font-mono uppercase ${getMessageTypeColor(log.messageType)}`}>
                      {log.messageType.replace('_', ' ')}
                    </span>
                  </td>

                  {/* Content Preview */}
                  <td className="p-4 max-w-xs truncate">
                    <span className="text-textSecondary">{log.content}</span>
                  </td>

                  {/* Cost */}
                  <td className="p-4 text-center font-mono">
                    {log.cost > 0 ? `PKR ${log.cost.toFixed(2)}` : 'PKR 0.00'}
                  </td>

                  {/* Delivery Status */}
                  <td className="p-4">
                    {getStatusBadge(log.status)}
                  </td>

                  {/* Actions */}
                  <td className="p-4 pr-6 text-right">
                    <button
                      onClick={() => setSelectedLog(log)}
                      className="p-1.5 bg-secondary hover:bg-textPrimary border border-border text-textSecondary hover:text-white rounded-md transition-colors inline-flex items-center gap-1"
                      title="Inspect Payload"
                    >
                      <IconFileText size={14} />
                      Payload
                    </button>
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-primary border border-border rounded-xl p-12 text-center shadow-sm">
          <div className="mx-auto w-12 h-12 bg-secondary rounded-full flex items-center justify-center mb-3">
            <IconBrandWhatsapp className="text-textTertiary" size={24} />
          </div>
          <h3 className="font-bold text-textPrimary text-sm mb-1 font-sans">No WhatsApp logs</h3>
          <p className="text-xs text-textSecondary font-sans">No recorded WhatsApp messages match the current criteria.</p>
        </div>
      )}

      {/* Payload Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-primary w-full max-w-lg border border-border rounded-xl shadow-lg relative overflow-hidden flex flex-col max-h-[500px]">
            <div className="absolute top-0 left-0 right-0 h-1 bg-green" />
            
            {/* Header */}
            <div className="p-5 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-textPrimary font-sans">Inspect WhatsApp Payload</h3>
                <p className="text-[10px] text-textSecondary font-mono mt-0.5">ID: {selectedLog.id}</p>
              </div>
              <span className={`px-2 py-0.5 rounded text-[9px] font-bold font-mono uppercase ${getMessageTypeColor(selectedLog.messageType)}`}>
                {selectedLog.messageType.replace('_', ' ')}
              </span>
            </div>

            {/* Scrollable Payload Content */}
            <div className="p-5 overflow-y-auto bg-secondary/30 flex-1">
              <div className="bg-white border border-border rounded-lg p-4 font-mono text-[11px] text-textPrimary whitespace-pre-wrap leading-relaxed">
                {selectedLog.content}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-border flex justify-between items-center bg-secondary/10">
              <span className="text-[11px] text-textTertiary font-mono">
                Delivered: {new Date(selectedLog.sentAt).toLocaleString()}
              </span>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 bg-textPrimary text-white rounded-lg text-xs font-semibold hover:bg-black font-sans transition-colors"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
