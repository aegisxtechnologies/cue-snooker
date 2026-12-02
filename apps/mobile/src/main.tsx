import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IconHome, IconLayoutGrid, IconList, IconChartBar, IconSettings } from '@tabler/icons-react';
import DashboardView from '../../../src/components/club/DashboardView';
import LogView from '../../../src/components/club/LogView';
import ReportsView from '../../../src/components/club/ReportsView';
import SettingsView from '../../../src/components/club/SettingsView';
import TableCard from '../../../src/components/club/TableCardView';
import StartDialog from '../../../src/components/club/StartDialog';
import LogDialog from '../../../src/components/club/LogDialog';
import { DemoClubRepository, type ClubRepository } from './club-repository';
import '../../../src/app/globals.css';
import './style.css';

const repository: ClubRepository = new DemoClubRepository();
const navigation = [
  { path: '/dashboard', name: 'Dashboard', icon: IconHome },
  { path: '/tables', name: 'Tables', icon: IconLayoutGrid },
  { path: '/log', name: 'Log history', icon: IconList },
  { path: '/reports', name: 'Reports', icon: IconChartBar },
  { path: '/settings', name: 'Settings', icon: IconSettings },
];
function App() {
  const [path, setPath] = useState(location.hash.slice(1) || '/tables');
  const [data, setData] = useState(repository.read());
  const [startId, setStartId] = useState<string | null>(null);
  const [logId, setLogId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const refresh = async () => setData(repository.read());
  const navigate = (next: string) => { location.hash = next; };
  useEffect(() => {
    const change = () => { setPath(location.hash.slice(1) || '/tables'); setStartId(null); setLogId(null); setError(''); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const tables = data.tables.map(t => {
    const session = data.sessions.find(s => s.tableId === t.id);
    return { ...t, state: session ? 'running' : 'idle', type: session?.gameType ?? null, startedAt: session?.startedAt ?? null, sessionId: session?.id,
      games: data.logs.filter(l => l.tableId === t.id && new Date(l.timestamp).toDateString() === new Date().toDateString()).reduce((n, l) => n + l.gamesCount, 0) };
  });
  const startTable = tables.find(t => t.id === startId);
  const logTable = tables.find(t => t.id === logId);
  const title = navigation.find(n => n.path === path)?.name || 'Tables';
  return <div className="club-app">
    <header className="club-header"><div><strong>CueCloud</strong><p>Demo Snooker Club</p></div><span className="demo-tag">Cue DEV</span></header>
    <nav aria-label="Club navigation" className="club-nav">{navigation.map(item => <a key={item.path} href={'#' + item.path} aria-current={path === item.path ? 'page' : undefined}><item.icon size={20}/><span>{item.name}</span></a>)}</nav>
    <main className="club-content">
      <div className="screen-title"><h1>{title === 'Tables' ? 'Live tables' : title}</h1><time>{new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}</time></div>
      <p className="demo-notice"><strong>Temporary demo</strong> · Sample tables and rates. Sessions, logs and settings stay in memory and reset on reload. PKR totals are illustrative; no billing or account is connected.</p>
      {error && <p role="alert" className="text-redDark mb-3">{error}</p>}
      {path === '/dashboard' ? <DashboardView initialTables={data.tables} initialLogs={data.logs} onRefresh={refresh} onNavigate={navigate} demo/> :
       path === '/log' ? <LogView initialTables={data.tables} initialLogs={data.logs} onRefresh={refresh} demo/> :
       path === '/reports' ? <ReportsView initialTables={data.tables} initialLogs={data.logs} onRefresh={refresh} demo/> :
       path === '/settings' ? <SettingsView initialTables={data.tables} durations={data.durations} clubName="Demo Snooker Club" clubCity="Demo city" onSave={async (tables, durations) => { await repository.saveSettings(tables, durations); await refresh(); }}/> :
       <section aria-label="Live tables"><div className="table-grid">{tables.map(table => <TableCard key={table.id} table={table} durations={data.durations} onStartClick={setStartId} onLogClick={setLogId} onStopClick={async id => {
         try { await repository.stop(id); await refresh(); } catch (cause) { setError(String(cause)); }
       }}/>)}</div>{!tables.length && <p>No tables configured. Add a demo table in Settings.</p>}</section>}
    </main>
    {startTable && <StartDialog table={startTable} start={(id, type) => repository.start(id, type)} onClose={() => { setStartId(null); void refresh(); }}/>}
    {logTable && <LogDialog table={logTable} log={(id, count) => repository.log(id, count)} onClose={() => setLogId(null)} onLogged={() => { void refresh(); }}/>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
