import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { MemorySessionRepository, type TimerSession } from '../../../src/core/session-repository';
import { formatTimer, timerSnapshot } from '../../../src/core/timer';
import './style.css';

const repository = new MemorySessionRepository();

function App() {
  const [session, setSession] = useState<TimerSession | null>(null);
  const [now, setNow] = useState(Date.now());
  const [duration, setDuration] = useState(420);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const snapshot = session ? timerSnapshot(session.startedAt, session.durationSeconds, now) : null;

  async function toggleTimer() {
    setBusy(true);
    setError('');
    try {
      if (session) await repository.stop(session.id);
      else await repository.start({ id: crypto.randomUUID(), startedAt: new Date().toISOString(), durationSeconds: duration });
      setSession(await repository.getActive());
      setNow(Date.now());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Timer could not be updated. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <main>
    <header><strong>CueCloud</strong><span>Cue DEV · {Capacitor.getPlatform()}</span></header>
    <h1>Timer sandbox</h1>
    <p className="intro">Try a table timer without signing in or connecting to a club.</p>
    <section aria-labelledby="table-title">
      <div className="table-heading"><h2 id="table-title">Practice table</h2><span className={snapshot?.isOvertime ? 'overtime' : 'state'}>{snapshot ? snapshot.isOvertime ? 'Overtime' : 'Running' : 'Ready'}</span></div>
      <label htmlFor="duration">Game duration</label>
      <select id="duration" value={duration} disabled={!!session || busy} onChange={event => setDuration(Number(event.target.value))}>
        <option value={420}>6 Ball · 7 minutes</option>
        <option value={600}>10 Ball · 10 minutes</option>
        <option value={1200}>Full Frame · 20 minutes</option>
        <option value={1800}>Century · 30 minutes</option>
      </select>
      <p className="timer" aria-label={`${snapshot?.isOvertime ? 'Overtime' : 'Time remaining'} ${formatTimer(snapshot?.remaining ?? duration)}`}>{snapshot?.isOvertime ? '+' : ''}{formatTimer(snapshot?.remaining ?? duration)}</p>
      <button onClick={toggleTimer} disabled={busy}>{busy ? 'Updating timer…' : session ? 'Stop timer' : 'Start timer'}</button>
      {error && <p role="alert">{error}</p>}
    </section>
    <aside><h2>Temporary preview</h2><p>Timers reset when this app reloads. No bills, game results, or rankings are saved. SQLite storage and cloud sync are planned.</p></aside>
  </main>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
