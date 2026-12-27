'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import CueBoard from '@/components/club/CueBoard';
import StartModal from '@/components/tables/StartModal';
import LogModal from '@/components/tables/LogModal';
import RunningDialog from '@/components/tables/RunningDialog';
import WebToast from '@/components/WebToast';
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
  const durations = useTableStore(s => s.durations);

  const [startModalId, setStartModalId] = useState<string | null>(null);
  const [logModalId, setLogModalId] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [club, setClub] = useState<{ name: string; sync: 'synced' | 'paused' | 'legacy'; payLater: boolean }>({ name: '', sync: 'legacy', payLater: false });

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

  // The timers on the board count down every second.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    fetch('/api/me').then(res => res.json()).then(data => { if (data && !data.error) setClub({ name: data.clubName ?? '', sync: data.sync ?? 'legacy', payLater: data.sync !== 'paused' }); }).catch(() => undefined);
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

  const handleLogged = (msg: string, logData?: BoardLog, continued = false) => {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);
    
    // When the next game was started on the same table, wait for the refresh instead of briefly showing the table idle.
    if (logData && !continued) {
      mutations.current++;
      // Optimistic: remove session from active, add log to today's logs
      setActiveSessions(prev => prev.filter(s => s.id !== logData.sessionId));
      setGameLogs(prev => [logData, ...prev]);
    }
    // Background sync for consistency (non-blocking)
    loadData();
  };

  const handleStopClick = async (sessionId: string) => {
    // The running dialog already asked the owner to confirm.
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
        setToastMsg('Could not stop the game. Try again.');
        setShowToast(true);
        setTimeout(() => setShowToast(false), 2500);
      }
    } catch (e) {
      console.error(e);
      setToastMsg('Could not stop the game. Check the connection.');
      setShowToast(true);
      setTimeout(() => setShowToast(false), 2500);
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
  const runningTable = runningId ? enrichedTables.find(t => t.id === runningId && t.state === 'running') : null;

  const gamesToday = gameLogs.reduce((total, log) => total + log.gamesCount, 0);
  const salesToday = gameLogs.reduce((total, log) => total + (log.cashAmount ?? 0), 0);
  const dateLabel = new Date(now).toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short' });
  const chip = club.sync === 'synced' ? { text: 'Synced', ok: true } : club.sync === 'paused' ? { text: 'Pro paused', ok: false } : undefined;

  return (
    <div>
      <CueBoard
        tables={enrichedTables}
        durations={durations}
        now={now}
        dateLabel={dateLabel}
        clubLabel={club.name}
        chip={chip}
        gamesToday={gamesToday}
        salesToday={salesToday}
        onStart={setStartModalId}
        onOpenRunning={setRunningId}
        onLog={setLogModalId}
      />

      {runningTable && (
        <RunningDialog
          table={runningTable}
          durations={durations}
          now={now}
          onClose={() => setRunningId(null)}
          onLog={() => { setRunningId(null); setLogModalId(runningTable.id); }}
          onStop={() => { setRunningId(null); if (runningTable.sessionId) void handleStopClick(runningTable.sessionId); }}
        />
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
          partPay={club.payLater}
          durations={durations}
          now={now}
          onStop={() => { if (logTable.sessionId) void handleStopClick(logTable.sessionId); }}
          onClose={() => setLogModalId(null)}
          onLogged={handleLogged}
        />
      )}

      <WebToast message={toastMsg} show={showToast} />
    </div>
  );
}
