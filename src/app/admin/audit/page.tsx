'use client';

import React, { useEffect, useState } from 'react';
import { 
  IconHistory, 
  IconUser, 
  IconActivity, 
  IconBuildingStore 
} from '@tabler/icons-react';

interface AuditLog {
  id: string;
  actorEmail: string;
  action: string;
  clubName: string | null;
  details: string;
  createdAt: string;
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterAction, setFilterAction] = useState<string>('all');

  const fetchLogs = () => {
    setLoading(true);
    const url = filterAction === 'all' 
      ? '/api/admin/audit' 
      : `/api/admin/audit?action=${filterAction}`;
    
    fetch(url)
      .then(res => res.json())
      .then(data => {
        if (!data.error) {
          setLogs(data.logs || []);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching audit logs:', err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchLogs();
  }, [filterAction]);

  const getActionBadgeColor = (action: string) => {
    switch (action) {
      case 'CREATE_CLUB': return 'bg-greenLight text-green border-green/10';
      case 'SUSPEND_CLUB': return 'bg-redLight text-red border-red/10';
      case 'UNSUSPEND_CLUB': return 'bg-greenLight text-green border-green/10';
      case 'RESET_PASSWORD': return 'bg-amberLight text-amber border-amber/10';
      case 'DELETE_CLUB': return 'bg-redLight text-red border-red/10';
      case 'UPDATE_TICKET': return 'bg-blueLight text-blue border-blue/10';
      default: return 'bg-secondary text-textSecondary border-border';
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Page Header */}
      <div>
        <h1 className="text-xl font-bold text-textPrimary font-sans">System Security Ledger</h1>
        <p className="text-xs text-textSecondary font-sans">
          Immutable audit trails of all super-admin operations, configuration overrides, and security updates.
        </p>
      </div>

      {/* Control Filters */}
      <div className="flex flex-wrap gap-2 bg-primary p-4 rounded-xl border border-border shadow-sm">
        {(['all', 'CREATE_CLUB', 'SUSPEND_CLUB', 'UNSUSPEND_CLUB', 'RESET_PASSWORD', 'DELETE_CLUB', 'UPDATE_TICKET'] as const).map((action) => (
          <button
            key={action}
            onClick={() => setFilterAction(action)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border font-mono transition-all duration-150 ${
              filterAction === action
                ? 'bg-textPrimary text-white border-textPrimary'
                : 'bg-white text-textSecondary border-border hover:bg-secondary'
            }`}
          >
            {action === 'all' ? 'All Operations' : action.replace('_', ' ')}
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
                <th className="p-4">Administrator</th>
                <th className="p-4">Operation type</th>
                <th className="p-4">Scoped Club</th>
                <th className="p-4 pr-6">Ledger Details</th>
              </tr>
            </thead>
            <tbody className="text-xs text-textSecondary font-sans divide-y divide-border">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-secondary/20 transition-colors">
                  
                  {/* Timestamp */}
                  <td className="p-4 pl-6 font-mono text-[11px] whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit'
                    })}
                  </td>

                  {/* Actor */}
                  <td className="p-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 font-bold text-textPrimary">
                      <IconUser size={13} className="text-textTertiary" />
                      {log.actorEmail.split('@')[0]}
                      <span className="text-[10px] text-textTertiary font-mono">({log.actorEmail})</span>
                    </div>
                  </td>

                  {/* Operation Type */}
                  <td className="p-4 whitespace-nowrap">
                    <span className={`px-2.5 py-0.5 rounded border text-[10px] font-bold font-mono uppercase ${getActionBadgeColor(log.action)}`}>
                      {log.action.replace('_', ' ')}
                    </span>
                  </td>

                  {/* Scoped Club */}
                  <td className="p-4 whitespace-nowrap">
                    {log.clubName ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-textPrimary">
                        <IconBuildingStore size={13} className="text-textTertiary" />
                        {log.clubName}
                      </span>
                    ) : (
                      <span className="text-textTertiary font-mono">— Systemwide</span>
                    )}
                  </td>

                  {/* Details */}
                  <td className="p-4 pr-6 text-textSecondary leading-normal min-w-[200px]">
                    {log.details}
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-primary border border-border rounded-xl p-12 text-center shadow-sm">
          <div className="mx-auto w-12 h-12 bg-secondary rounded-full flex items-center justify-center mb-3">
            <IconHistory className="text-textTertiary" size={24} />
          </div>
          <h3 className="font-bold text-textPrimary text-sm mb-1 font-sans">No audit logs</h3>
          <p className="text-xs text-textSecondary font-sans">No recorded operations match the chosen filters.</p>
        </div>
      )}
    </div>
  );
}
