'use client';

import React, { useEffect, useState } from 'react';
import { 
  IconTicket, 
  IconCircleCheck, 
  IconAlertTriangle, 
  IconCircleDot, 
  IconCheck, 
  IconChevronDown, 
  IconChevronUp 
} from '@tabler/icons-react';

interface SupportTicket {
  id: string;
  clubId: string;
  clubName: string;
  clubCity: string;
  subject: string;
  status: 'open' | 'in_progress' | 'resolved';
  notes: string;
  createdAt: string;
  resolvedAt: string | null;
}

export default function SupportTicketsPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  
  // Expanded tickets tracker
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);
  
  // Administrative editing state
  const [editingNotes, setEditingNotes] = useState('');
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null);
  
  // Success/Error notifications
  const [message, setMessage] = useState<string | null>(null);

  const fetchTickets = () => {
    setLoading(true);
    const url = filterStatus === 'all' ? '/api/admin/support' : `/api/admin/support?status=${filterStatus}`;
    
    fetch(url)
      .then(res => res.json())
      .then(data => {
        if (!data.error) {
          setTickets(data.tickets || []);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching support tickets:', err);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchTickets();
  }, [filterStatus]);

  const handleUpdateTicket = async (ticket: SupportTicket, newStatus: string, finalNotes?: string) => {
    setUpdatingTicketId(ticket.id);
    try {
      const response = await fetch(`/api/admin/support/${ticket.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: newStatus,
          notes: finalNotes !== undefined ? finalNotes : ticket.notes
        })
      });
      
      const data = await response.json();
      setUpdatingTicketId(null);
      
      if (data.success) {
        setTickets(prev => prev.map(t => t.id === ticket.id ? { 
          ...t, 
          status: newStatus as any, 
          notes: finalNotes !== undefined ? finalNotes : t.notes,
          resolvedAt: newStatus === 'resolved' ? new Date().toISOString() : t.resolvedAt
        } : t));
        setMessage(`Support ticket "${ticket.subject}" updated to ${newStatus}.`);
        setTimeout(() => setMessage(null), 4000);
      } else {
        alert(data.error || 'Failed to update ticket.');
      }
    } catch (e) {
      setUpdatingTicketId(null);
      console.error(e);
      alert('Internal server error.');
    }
  };

  const handleToggleExpand = (ticket: SupportTicket) => {
    if (expandedTicketId === ticket.id) {
      setExpandedTicketId(null);
    } else {
      setExpandedTicketId(ticket.id);
      setEditingNotes(ticket.notes);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'open':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-redLight text-red">
            <IconCircleDot size={12} />
            Open
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amberLight text-amber">
            <IconAlertTriangle size={12} />
            In Progress
          </span>
        );
      case 'resolved':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-greenLight text-green">
            <IconCircleCheck size={12} />
            Resolved
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-textPrimary font-sans">Support Desk</h1>
          <p className="text-xs text-textSecondary font-sans">
            Review and resolve operational tickets filed by club operators and employees.
          </p>
        </div>
      </div>

      {/* Alert Banner */}
      {message && (
        <div className="p-4 bg-greenLight border border-green/20 text-greenDark rounded-lg text-xs font-sans">
          {message}
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-2 bg-primary p-4 rounded-xl border border-border shadow-sm">
        {(['all', 'open', 'in_progress', 'resolved'] as const).map((status) => (
          <button
            key={status}
            onClick={() => setFilterStatus(status)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg capitalize border font-sans transition-all duration-150 ${
              filterStatus === status
                ? 'bg-textPrimary text-white border-textPrimary'
                : 'bg-white text-textSecondary border-border hover:bg-secondary'
            }`}
          >
            {status.replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Support list */}
      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-red border-t-transparent" />
        </div>
      ) : tickets.length > 0 ? (
        <div className="space-y-4">
          {tickets.map((ticket) => {
            const isExpanded = expandedTicketId === ticket.id;
            return (
              <div 
                key={ticket.id}
                className={`bg-primary border rounded-xl overflow-hidden shadow-sm transition-all duration-200 ${
                  isExpanded ? 'border-textSecondary ring-1 ring-secondary' : 'border-border hover:border-textTertiary'
                }`}
              >
                {/* Header row */}
                <div 
                  onClick={() => handleToggleExpand(ticket)}
                  className="p-5 flex items-center justify-between cursor-pointer select-none"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-red/10 flex items-center justify-center text-red shrink-0">
                      <IconTicket size={20} stroke={1.5} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-textPrimary text-[13.5px] truncate font-sans">{ticket.subject}</h3>
                      <div className="flex items-center gap-3 text-[11px] text-textTertiary mt-1 font-sans">
                        <span>Club: <strong>{ticket.clubName} ({ticket.clubCity})</strong></span>
                        <span>•</span>
                        <span>Opened: {new Date(ticket.createdAt).toLocaleDateString()}</span>
                        {ticket.resolvedAt && (
                          <>
                            <span>•</span>
                            <span className="text-green">Resolved: {new Date(ticket.resolvedAt).toLocaleDateString()}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    {getStatusBadge(ticket.status)}
                    {isExpanded ? <IconChevronUp size={16} className="text-textTertiary" /> : <IconChevronDown size={16} className="text-textTertiary" />}
                  </div>
                </div>

                {/* Collapsible Action Area */}
                {isExpanded && (
                  <div className="border-t border-border bg-secondary/35 p-5 space-y-4 font-sans text-xs">
                    
                    {/* Support Details */}
                    <div>
                      <h4 className="font-bold text-textPrimary uppercase text-[10px] tracking-wider text-textTertiary font-mono mb-1.5">
                        Operator Support Notes
                      </h4>
                      <div className="bg-white border border-border p-4 rounded-lg text-textSecondary leading-relaxed text-xs">
                        {ticket.notes || "The operator did not specify any additional support comments. Standard assistance requested."}
                      </div>
                    </div>

                    {/* Admin Action Comments */}
                    <div className="space-y-2">
                      <label className="font-bold text-textPrimary uppercase text-[10px] tracking-wider text-textTertiary font-mono block">
                        Admin Internal Resolutions Comments
                      </label>
                      <textarea
                        value={editingNotes}
                        onChange={(e) => setEditingNotes(e.target.value)}
                        placeholder="Log diagnostic steps or resolution criteria..."
                        className="w-full h-24 px-3 py-2 border border-border rounded-lg text-xs bg-white focus:outline-none focus:border-textSecondary font-sans"
                      />
                    </div>

                    {/* Save Controls */}
                    <div className="flex justify-between items-center">
                      <div className="flex gap-2">
                        {ticket.status !== 'resolved' && (
                          <button
                            onClick={() => handleUpdateTicket(ticket, 'resolved', editingNotes)}
                            disabled={updatingTicketId === ticket.id}
                            className="px-4 py-2 bg-green hover:bg-greenDark text-white font-semibold rounded-lg text-xs flex items-center gap-1 transition-colors"
                          >
                            <IconCheck size={14} />
                            Resolve Ticket
                          </button>
                        )}
                        
                        {ticket.status === 'open' && (
                          <button
                            onClick={() => handleUpdateTicket(ticket, 'in_progress', editingNotes)}
                            disabled={updatingTicketId === ticket.id}
                            className="px-4 py-2 border border-[#FFE8B3] bg-[#FFF9E6] hover:bg-[#FAEEDA] text-amber font-semibold rounded-lg text-xs transition-colors"
                          >
                            Mark In Progress
                          </button>
                        )}

                        {ticket.status === 'resolved' && (
                          <button
                            onClick={() => handleUpdateTicket(ticket, 'open', editingNotes)}
                            disabled={updatingTicketId === ticket.id}
                            className="px-4 py-2 border border-red/20 bg-redLight hover:bg-red/10 text-red font-semibold rounded-lg text-xs transition-colors"
                          >
                            Reopen Ticket
                          </button>
                        )}
                      </div>

                      <button
                        onClick={() => handleUpdateTicket(ticket, ticket.status, editingNotes)}
                        disabled={updatingTicketId === ticket.id}
                        className="px-4 py-2 bg-textPrimary hover:bg-black text-white font-semibold rounded-lg text-xs transition-colors"
                      >
                        {updatingTicketId === ticket.id ? 'Saving...' : 'Save Notes Only'}
                      </button>
                    </div>

                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-primary border border-border rounded-xl p-12 text-center shadow-sm">
          <div className="mx-auto w-12 h-12 bg-secondary rounded-full flex items-center justify-center mb-3">
            <IconTicket className="text-textTertiary" size={24} />
          </div>
          <h3 className="font-bold text-textPrimary text-sm mb-1 font-sans">No tickets found</h3>
          <p className="text-xs text-textSecondary font-sans">No operational support tickets match your filter criteria.</p>
        </div>
      )}
    </div>
  );
}
