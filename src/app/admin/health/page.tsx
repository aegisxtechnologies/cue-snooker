'use client';

import React, { useEffect, useState } from 'react';
import { 
  IconActivity, 
  IconDatabase, 
  IconServer, 
  IconMessage, 
  IconRefresh 
} from '@tabler/icons-react';

interface HealthData {
  status: string;
  timestamp: string;
  services: {
    database: {
      name: string;
      status: 'HEALTHY' | 'UNHEALTHY';
      latencyMs: number;
      connectionPool: string;
    };
    serverRuntime: {
      name: string;
      status: string;
      uptime: number;
      nodeVersion: string;
      platform: string;
      memory: {
        heapUsedMb: number;
        heapTotalMb: number;
        rssMb: number;
      };
    };
    whatsAppGateway: {
      name: string;
      status: string;
      latencyMs: number;
    };
  };
}

export default function SystemHealthPage() {
  const [health, setHealth] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchHealth = () => {
    setRefreshing(true);
    fetch('/api/admin/health')
      .then(res => res.json())
      .then(data => {
        if (!data.error) {
          setHealth(data);
        }
        setLoading(false);
        setRefreshing(false);
      })
      .catch(err => {
        console.error('Error fetching system health status:', err);
        setLoading(false);
        setRefreshing(false);
      });
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  const formatUptime = (seconds: number) => {
    const d = Math.floor(seconds / (3600 * 24));
    const h = Math.floor((seconds % (3600 * 24)) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);

    const dDisplay = d > 0 ? `${d}d ` : '';
    const hDisplay = h > 0 ? `${h}h ` : '';
    const mDisplay = m > 0 ? `${m}m ` : '';
    const sDisplay = `${s}s`;
    return `${dDisplay}${hDisplay}${mDisplay}${sDisplay}`;
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="flex flex-col items-center gap-2">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-red border-t-transparent" />
          <p className="text-sm text-textSecondary font-sans">Connecting system telemetry...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-textPrimary font-sans">System Telemetry</h1>
          <p className="text-xs text-textSecondary font-sans">
            Real-time diagnostic parameters, host memory footprint, and server connection latency.
          </p>
        </div>
        <button
          onClick={fetchHealth}
          disabled={refreshing}
          className="flex items-center gap-1.5 px-3 py-1.5 border border-border bg-white hover:bg-secondary text-textSecondary hover:text-textPrimary font-semibold rounded-lg text-xs font-sans transition-colors"
        >
          <IconRefresh size={14} className={refreshing ? 'animate-spin' : ''} />
          {refreshing ? 'Refreshing...' : 'Force Diagnostics Check'}
        </button>
      </div>

      {/* Global Status Banner */}
      {health && (
        <div className={`p-5 rounded-xl border font-sans flex items-center gap-4 shadow-sm relative overflow-hidden ${
          health.status === 'ALL_SYSTEMS_OPERATIONAL'
            ? 'bg-greenLight border-green/20 text-greenDark'
            : 'bg-redLight border-red/20 text-redDark'
        }`}>
          <div className={`absolute top-0 left-0 bottom-0 w-1.5 ${
            health.status === 'ALL_SYSTEMS_OPERATIONAL' ? 'bg-green' : 'bg-red'
          }`} />
          <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
            health.status === 'ALL_SYSTEMS_OPERATIONAL' ? 'bg-green/10 text-green' : 'bg-red/10 text-red'
          }`}>
            <IconActivity size={24} />
          </div>
          <div>
            <h2 className="font-bold text-[13.5px]">
              {health.status === 'ALL_SYSTEMS_OPERATIONAL' ? 'All Systems Operational' : 'Degraded System Performance'}
            </h2>
            <p className="text-xs opacity-85 mt-0.5">
              Diagnostics verified at {new Date(health.timestamp).toLocaleString()} • Latency threshold: Nominally Healthy.
            </p>
          </div>
        </div>
      )}

      {/* Diagnostic breakdown grid */}
      {health && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          {/* Services Checklist */}
          <div className="bg-primary border border-border rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-secondary pb-3">
              <IconDatabase className="text-red" size={20} />
              <h3 className="font-bold text-textPrimary text-xs uppercase tracking-wider font-mono">
                PostgreSQL Database
              </h3>
            </div>
            
            <div className="space-y-4 text-xs font-sans">
              <div className="flex justify-between">
                <span className="text-textTertiary">Service Name:</span>
                <span className="font-semibold text-textPrimary">{health.services.database.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-textTertiary">Status:</span>
                <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold ${
                  health.services.database.status === 'HEALTHY' ? 'bg-greenLight text-green' : 'bg-redLight text-red'
                }`}>
                  {health.services.database.status}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-textTertiary">Response Latency:</span>
                <span className="font-semibold font-mono text-textPrimary">{health.services.database.latencyMs} ms</span>
              </div>
              <div className="flex justify-between">
                <span className="text-textTertiary">Connection Manager:</span>
                <span className="font-mono text-textPrimary">{health.services.database.connectionPool}</span>
              </div>
            </div>
          </div>

          {/* Node.js Runtime Platform */}
          <div className="bg-primary border border-border rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-secondary pb-3">
              <IconServer className="text-red" size={20} />
              <h3 className="font-bold text-textPrimary text-xs uppercase tracking-wider font-mono">
                Server Environment
              </h3>
            </div>
            
            <div className="space-y-4 text-xs font-sans">
              <div className="flex justify-between">
                <span className="text-textTertiary">Node Version:</span>
                <span className="font-mono font-semibold text-textPrimary">{health.services.serverRuntime.nodeVersion}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-textTertiary">Platform:</span>
                <span className="font-mono font-semibold capitalize text-textPrimary">{health.services.serverRuntime.platform}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-textTertiary">Uptime:</span>
                <span className="font-semibold text-textPrimary">{formatUptime(health.services.serverRuntime.uptime)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-textTertiary">RAM Usage (Heap):</span>
                <span className="font-mono font-semibold text-textPrimary">
                  {health.services.serverRuntime.memory.heapUsedMb} MB / {health.services.serverRuntime.memory.heapTotalMb} MB
                </span>
              </div>
            </div>
          </div>

          {/* WhatsApp Gateway API */}
          <div className="bg-primary border border-border rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-secondary pb-3">
              <IconMessage className="text-red" size={20} />
              <h3 className="font-bold text-textPrimary text-xs uppercase tracking-wider font-mono">
                Messaging Gateway
              </h3>
            </div>
            
            <div className="space-y-4 text-xs font-sans">
              <div className="flex justify-between">
                <span className="text-textTertiary">Provider API:</span>
                <span className="font-semibold text-textPrimary">{health.services.whatsAppGateway.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-textTertiary">Service Status:</span>
                <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-bold bg-greenLight text-green">
                  {health.services.whatsAppGateway.status}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-textTertiary">Roundtrip Latency:</span>
                <span className="font-mono font-semibold text-textPrimary">{health.services.whatsAppGateway.latencyMs} ms</span>
              </div>
              <div className="flex justify-between">
                <span className="text-textTertiary">Endpoint Routing:</span>
                <span className="font-mono text-textPrimary">api.twilio.com/v1/sms</span>
              </div>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
