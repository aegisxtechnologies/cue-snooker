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
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { DurableClubRepository } from './durable-club';
import { openDatabase } from './sqlite-store';
import SyncPanel from './SyncPanel';
import StaffPanel from './StaffPanel';
import { mayConfigureClub,mayViewReports } from '../../../src/core/staff-access';
import '../../../src/app/globals.css';
import './style.css';

let repository: ClubRepository;
let durable: DurableClubRepository | undefined;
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
  useEffect(() => {
    if (!durable) return;
    const unsubscribe=durable.subscribe(()=>{setData(durable!.read());});
    const sync=()=>{void durable!.sync();};
    const offline=()=>durable!.networkLost();
    let disposed=false;
    let networkListener:PluginListenerHandle|undefined;
    void Network.addListener('networkStatusChange',status=>{
      durable!.setNetworkAvailable(status.connected);
      if(status.connected) sync();
    }).then(handle=>{if(disposed)void handle.remove();else networkListener=handle;}).catch(offline);
    const resume=()=>{if(document.visibilityState==='visible')sync();};
    const interval=window.setInterval(sync,30000);
    window.addEventListener('online',sync);
    window.addEventListener('offline',offline);
    document.addEventListener('visibilitychange',resume);
    sync();
    return ()=>{disposed=true;void networkListener?.remove();unsubscribe();clearInterval(interval);window.removeEventListener('online',sync);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',resume);};
  }, []);
  const navigate = (next: string) => { location.hash = next; };
  useEffect(() => {
    const change = () => { setPath(location.hash.slice(1) || '/tables'); setStartId(null); setLogId(null); setError(''); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const tables = data.tables.map(t => {
    const session = data.sessions.find(s => s.tableId === t.id);
    return { ...t, state: session ? 'running' : 'idle', type: session?.gameType ?? null, startedAt: session?.startedAt ?? null, sessionId: session?.id, startedBy:session?.startedBy?.name,
      games: data.logs.filter(l => l.tableId === t.id && new Date(l.timestamp).toDateString() === new Date().toDateString()).reduce((n, l) => n + l.gamesCount, 0) };
  });
  const startTable = tables.find(t => t.id === startId);
  const logTable = tables.find(t => t.id === logId);
  const access=durable?.status();
  const locked=!!access?.staffRequired&&!access.currentStaff;
  const role=access?.currentStaff?.role??'owner';
  const visibleNavigation=navigation.filter(item=>item.path==='/settings'?mayConfigureClub(role):['/dashboard','/reports'].includes(item.path)?mayViewReports(role):true);
  const screenPath=visibleNavigation.some(item=>item.path===path)?path:'/tables';
  const title = locked?'Staff sign-in':navigation.find(n => n.path === screenPath)?.name || 'Tables';
  useEffect(()=>{setStartId(null);setLogId(null);setError('');},[access?.currentStaff?.id,locked]);
  return <div className="club-app">
    <header className="club-header"><div><strong>CueCloud</strong><p>{durable ? 'Local club' : 'Browser demo'}</p></div><span className="demo-tag">Cue DEV</span></header>
    {!locked&&<nav aria-label="Club navigation" className="club-nav">{visibleNavigation.map(item => <a key={item.path} href={'#' + item.path} aria-current={screenPath === item.path ? 'page' : undefined}><item.icon size={20}/><span>{item.name}</span></a>)}</nav>}
    <main className="club-content">
      <div className="screen-title"><h1>{title === 'Tables' ? 'Live tables' : title}</h1><time>{new Date().toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}</time></div>
      {!locked&&!access?.staffRequired&&<p className="demo-notice">{durable ? 'Local SQLite storage · Data survives closing the app. Cloud sharing requires device registration and pairing. Only designated devices can manage tables offline. Staff access is a development feature; billing is not implemented.' : 'Browser preview · temporary demo data resets on reload.'}</p>}
      {durable && <SyncPanel repository={durable}/ >}
      {durable&&<StaffPanel repository={durable} manage={!locked&&screenPath==='/settings'}/>}
      {!locked&&error && <p role="alert" className="text-redDark mb-3">{error}</p>}
      {locked?null:screenPath === '/dashboard' ? <DashboardView initialTables={data.tables} initialLogs={data.logs} onRefresh={refresh} onNavigate={navigate} demo/> :
       screenPath === '/log' ? <LogView initialTables={data.tables} initialLogs={data.logs} onRefresh={refresh} demo/> :
       screenPath === '/reports' ? <ReportsView initialTables={data.tables} initialLogs={data.logs} onRefresh={refresh} demo/> :
       screenPath === '/settings' ? <SettingsView staffAccessEnabled={!!access?.staffRequired} persistent={!!durable} initialTables={data.tables} durations={data.durations} clubName={durable ? 'Local club' : 'Demo club'} clubCity="" onSave={async (tables, durations) => { await repository.saveSettings(tables, durations); await refresh(); }}/> :
       <section aria-label="Live tables"><div className="table-grid">{tables.map(table => <TableCard key={table.id} table={table} durations={data.durations} onStartClick={setStartId} onLogClick={setLogId} onStopClick={async id => {
         try { await repository.stop(id); await refresh(); } catch (cause) { setError(String(cause)); }
       }}/>)}</div>{!tables.length && <p>No tables configured. Add a table in Settings.</p>}</section>}
    </main>
    {!locked&&startTable && <StartDialog table={startTable} start={(id, type) => repository.start(id, type)} onClose={() => { setStartId(null); void refresh(); }}/>}
    {!locked&&logTable && <LogDialog table={logTable} log={(id, count) => repository.log(id, count)} onClose={() => setLogId(null)} onLogged={() => { void refresh(); }}/>}
  </div>;
}
const root=createRoot(document.getElementById('root')!);
async function boot() {
 try {
   if (Capacitor.getPlatform()==='android') { durable=await new DurableClubRepository(await openDatabase(),undefined,async()=>(await Network.getStatus()).connected).open(); repository=durable; }
   else repository=new DemoClubRepository();
   root.render(<React.StrictMode><App/></React.StrictMode>);
 } catch { root.render(<main className="p-5"><h1>Local database could not open</h1><p>Your saved data has not been reset. Restart the app and retry.</p><button onClick={()=>location.reload()}>Retry</button></main>); }
}
void boot();
