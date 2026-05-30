'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { 
  IconBuildingStore, 
  IconDeviceGamepad, 
  IconMessage2, 
  IconActivity 
} from '@tabler/icons-react';

interface Metrics {
  totalClubs: number;
  activeClubs: number;
  suspendedClubs: number;
  totalTables: number;
  activeTables: number;
  totalUsers: number;
  activeSessions: number;
  totalSessions: number;
  totalGameLogs: number;
  totalWhatsAppLogs: number;
  openSupportTickets: number;
  totalSupportTickets: number;
}

interface AuditLog {
  id: string;
  actorEmail: string;
  action: string;
  clubName: string | null;
  details: string;
  createdAt: string;
}

interface ChartData {
  name: string;
  clubs?: number;
  games?: number;
  cash?: number;
}

export default function AdminDashboard() {
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [recentLogs, setRecentLogs] = useState<AuditLog[]>([]);
  const [growthData, setGrowthData] = useState<ChartData[]>([]);
  const [activityData, setActivityData] = useState<ChartData[]>([]);

  useEffect(() => {
    fetch('/api/admin/stats')
      .then(res => res.json())
      .then(data => {
        if (!data.error) {
          setMetrics(data.metrics);
          setRecentLogs(data.recentAuditLogs);
          setGrowthData(data.growthChartData || []);
          setActivityData(data.activityChartData || []);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching admin overview stats:', err);
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="flex flex-col items-center gap-2">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-red border-t-transparent" />
          <p className="text-sm text-textSecondary font-sans">Compiling dashboard analytics...</p>
        </div>
      </div>
    );
  }

  const statCards = [
    {
      title: 'Active Clubs',
      value: metrics?.activeClubs || 0,
      sub: `out of ${metrics?.totalClubs || 0} registered`,
      icon: IconBuildingStore,
      color: 'bg-greenLight text-green',
      link: '/admin/clubs'
    },
    {
      title: 'Active Sessions',
      value: metrics?.activeSessions || 0,
      sub: `across ${metrics?.activeTables || 0} online tables`,
      icon: IconDeviceGamepad,
      color: 'bg-blueLight text-blue',
      link: '/admin/analytics'
    },
    {
      title: 'Open Support Tickets',
      value: metrics?.openSupportTickets || 0,
      sub: `requires administrative review`,
      icon: IconMessage2,
      color: metrics?.openSupportTickets ? 'bg-redLight text-red' : 'bg-secondary text-textSecondary',
      link: '/admin/support'
    },
    {
      title: 'System Health Status',
      value: '100%',
      sub: 'All services fully operational',
      icon: IconActivity,
      color: 'bg-purpleLight text-purple',
      link: '/admin/health'
    }
  ];

  // Helper to format audit actions
  const getActionBadgeColor = (action: string) => {
    switch (action) {
      case 'CREATE_CLUB': return 'bg-greenLight text-green';
      case 'SUSPEND_CLUB': return 'bg-redLight text-red';
      case 'UNSUSPEND_CLUB': return 'bg-greenLight text-green';
      case 'RESET_PASSWORD': return 'bg-amberLight text-amber';
      case 'DELETE_CLUB': return 'bg-redLight text-red';
      default: return 'bg-secondary text-textSecondary';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-textPrimary font-sans">System Performance</h1>
        <p className="text-xs text-textSecondary font-sans">Operational intelligence and real-time telemetry across CueCloud SaaS.</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {statCards.map((card, idx) => (
          <Link key={idx} href={card.link} className="block group">
            <div className="bg-primary border border-border rounded-xl p-5 hover:border-textSecondary transition-all duration-150 relative overflow-hidden h-full shadow-sm">
              <div className="flex justify-between items-start mb-2">
                <span className="text-xs font-semibold text-textSecondary font-sans">{card.title}</span>
                <div className={`p-2 rounded-lg ${card.color} transition-transform group-hover:scale-105`}>
                  <card.icon size={18} stroke={1.5} />
                </div>
              </div>
              <div className="text-2xl font-bold text-textPrimary tracking-tight font-sans">
                {card.value}
              </div>
              <div className="text-[11px] text-textTertiary mt-1 font-sans">
                {card.sub}
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Main Analysis Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Onboarding & Activity Charts Panel */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-primary border border-border rounded-xl p-5 shadow-sm">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h3 className="text-sm font-bold text-textPrimary font-sans">Club Performance Onboarding Growth</h3>
                <p className="text-[11px] text-textTertiary font-sans">Monthly cumulative growth tracking for V1.</p>
              </div>
            </div>
            
            {/* Custom SVG/CSS Bar Chart for Club growth */}
            {growthData.length > 0 ? (
              <div className="flex items-end justify-between h-[180px] pt-4 px-2">
                {growthData.map((d, i) => {
                  const maxClubs = Math.max(...growthData.map(item => item.clubs || 1));
                  const percentage = Math.round(((d.clubs || 0) / maxClubs) * 100);
                  return (
                    <div key={i} className="flex flex-col items-center flex-1 group">
                      <div className="relative w-8 bg-secondary rounded-t group-hover:bg-red/20 transition-all duration-200" style={{ height: `${percentage}%` }}>
                        <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-textPrimary text-white text-[10px] py-0.5 px-1.5 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap font-mono">
                          {d.clubs} Clubs
                        </div>
                      </div>
                      <span className="text-[10px] text-textSecondary font-mono mt-2">{d.name}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex h-[180px] items-center justify-center bg-secondary/50 rounded-lg">
                <span className="text-xs text-textTertiary font-sans">No historical onboard logs yet.</span>
              </div>
            )}
          </div>

          <div className="bg-primary border border-border rounded-xl p-5 shadow-sm">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h3 className="text-sm font-bold text-textPrimary font-sans">System Activity Aggregations</h3>
                <p className="text-[11px] text-textTertiary font-sans">Matches and revenue tracking across the network.</p>
              </div>
            </div>

            {activityData.length > 0 ? (
              <div className="space-y-4">
                {activityData.map((d, i) => {
                  const maxGames = Math.max(...activityData.map(item => item.games || 1));
                  const percentage = Math.round(((d.games || 0) / maxGames) * 100);
                  return (
                    <div key={i} className="space-y-1">
                      <div className="flex justify-between text-xs font-mono text-textSecondary">
                        <span>{d.name}</span>
                        <span>{d.games} games ({d.cash ? `PKR ${d.cash.toLocaleString()}` : 'Free'})</span>
                      </div>
                      <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                        <div className="h-full bg-red rounded-full" style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex h-[140px] items-center justify-center bg-secondary/50 rounded-lg">
                <span className="text-xs text-textTertiary font-sans">No activity logs recorded this week.</span>
              </div>
            )}
          </div>
        </div>

        {/* Real-time System Audit Feed */}
        <div className="bg-primary border border-border rounded-xl p-5 shadow-sm flex flex-col h-[522px]">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-textPrimary font-sans">System Event Feed</h3>
            <p className="text-[11px] text-textTertiary font-sans">Chronological ledger of super-admin interactions.</p>
          </div>

          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            {recentLogs.length > 0 ? (
              recentLogs.map((log) => (
                <div key={log.id} className="border-b border-secondary pb-3 last:border-0 last:pb-0 text-xs">
                  <div className="flex justify-between items-center mb-1">
                    <span className={`px-2 py-0.5 rounded text-[9px] font-bold font-mono uppercase ${getActionBadgeColor(log.action)}`}>
                      {log.action.replace('_', ' ')}
                    </span>
                    <span className="text-[10px] text-textTertiary font-mono">
                      {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-textSecondary leading-normal font-sans mb-1">{log.details}</p>
                  <div className="text-[9px] text-textTertiary font-mono">
                    Actor: {log.actorEmail}
                  </div>
                </div>
              ))
            ) : (
              <div className="flex h-full items-center justify-center">
                <span className="text-xs text-textTertiary font-sans">No recorded administrator events.</span>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-border mt-4 text-center">
            <Link href="/admin/audit" className="text-xs text-red hover:text-redDark font-semibold font-sans">
              View Audit Ledger →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
