'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import TableCard from '@/components/tables/TableCard';
import StartModal from '@/components/tables/StartModal';
import LogModal from '@/components/tables/LogModal';
import Toast from '@/components/Toast';
import TablesSkeleton from '@/components/skeletons/TablesSkeleton';
import ProPausedNotice from '@/components/club/ProPausedNotice';
import { useTableStore } from '@/stores/useTableStore';
import type { BoardLog, BoardSession, BoardTable } from '@/components/club/board-types';

export default function TablesPage() {
  const [mounted, setMounted] = useState(false);
  const [dbTables, setDbTables] = useState<BoardTable[]>([]);
  const [activeSessions, setActiveSessions] = useState<BoardSession[]>([]);
  const [gameLogs, setGameLogs] = useState<BoardLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(false);

  const [startModalId, setStartModalId] = useState<string | null>(null);
  const [logModalId, setLogModalId] = useState<string | null>(null);
  
  const [toastMsg, setToastMsg] = useState('');
  const [showToast, setShowToast] = useState(false);

  // Counts local changes (start, stop, log). A refresh that began before one of them must not overwrite it with older data.
  const mutations = useRef(0);

  // Single combined fetch — replaces 3 separate API calls
  const loadData = useCallback(async () => {
    const startedAt = mutations.current;
    try {
      const res = await fetch('/api/tables/live');
      if (res.ok) {
        const data = await res.json();
        if (mutations.current !== startedAt) return; // stale: the next refresh will bring the newer state
        setPaused(false);
        setDbTables(data.tables);
        setActiveSessions(data.activeSessions);
        setGameLogs(data.todayLogs);
        // A Pro owner's timer lengths belong to the club, so the phones and this board count down to the same minute.
        if (data.durations) useTableStore.setState({ durations: data.durations });
      } else if (res.status === 402) {
        setPaused(true);
      }
    } catch (e) {
      console.error('Error fetching live table data:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    loadData();

    // Refresh the whole board every 5 seconds, so a game started, stopped or logged on a phone shows up here too.
    const interval = setInterval(loadData, 5000);
    return () => clearInterval(interval);
  }, [loadData]);

  const handleStartClose = (newSession?: BoardSession) => {
    setStartModalId(null);
    if (newSession) {
      mutations.current++;
      // Optimistic: add new session to active sessions instantly
      setActiveSessions(prev => [...prev, newSession]);
      // Background sync for consistency (non-blocking)
      loadData();
    }
  };

  const handleLogged = (msg: string, logData?: BoardLog) => {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);
    
    if (logData) {
      mutations.current++;
      // Optimistic: remove session from active, add log to today's logs
      setActiveSessions(prev => prev.filter(s => s.id !== logData.sessionId));
      setGameLogs(prev => [logData, ...prev]);
    }
    // Background sync for consistency (non-blocking)
    loadData();
  };

  const handleStopClick = async (sessionId: string) => {
    if (!confirm('Are you sure you want to stop this session?')) return;
    
    // Optimistic: remove session immediately from UI
    mutations.current++;
    setActiveSessions(prev => prev.filter(s => s.id !== sessionId));
    setToastMsg('Session stopped successfully.');
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);

    try {
      const res = await fetch('/api/sessions', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId })
      });
      if (!res.ok) {
        alert('Failed to stop session.');
      }
    } catch (e) {
      console.error(e);
    }
    // Show what the server really has: after a failure that puts the game back, after a stop it brings the new totals.
    mutations.current++;
    loadData();
  };

  if (!mounted || loading) {
    return <TablesSkeleton />;
  }

  if (paused) {
    return <ProPausedNotice />;
  }

  // Calculate today's logged games count for each table
  const tableGamesToday: Record<string, number> = {};
  gameLogs.forEach(l => {
    tableGamesToday[l.tableId] = (tableGamesToday[l.tableId] || 0) + l.gamesCount;
  });

  // Enrich tables with their active sessions
  const enrichedTables = dbTables.map(table => {
    const active = activeSessions.find(s => s.tableId === table.id);
    return {
      ...table,
      state: active ? 'running' : 'idle',
      type: active ? active.gameType : null,
      rate: active?.rate,
      startedBy: active?.startedBy,
      startedAt: active ? active.startedAt : null,
      sessionId: active ? active.id : null,
      games: tableGamesToday[table.id] || 0,
    };
  });

  const startTable = startModalId ? enrichedTables.find(t => t.id === startModalId) : null;
  const logTable = logModalId ? enrichedTables.find(t => t.id === logModalId) : null;

  return (
    <div>
      <div className="flex items-center justify-between mb-[14px]">
        <div className="text-[15px] font-medium">Live tables</div>
      </div>

      {enrichedTables.length === 0 ? (
        <div className="bg-primary rounded-lg border border-border p-12 text-center text-textTertiary text-[13px]">
          No tables configured yet in settings.
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {enrichedTables.map(table => (
            <TableCard 
              key={table.id} 
              table={table} 
              onStartClick={setStartModalId}
              onLogClick={setLogModalId}
              onStopClick={handleStopClick}
            />
          ))}
        </div>
      )}

      {startTable && (
        <StartModal 
          table={startTable} 
          onClose={handleStartClose}
        />
      )}

      {logTable && (
        <LogModal 
          table={logTable} 
          onClose={() => setLogModalId(null)}
          onLogged={handleLogged}
        />
      )}

      <Toast message={toastMsg} show={showToast} />
    </div>
  );
}
