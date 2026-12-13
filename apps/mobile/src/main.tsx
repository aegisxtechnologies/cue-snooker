import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IconHome, IconLayoutGrid, IconList, IconChartBar, IconSettings, IconCircleCheck, IconAlertTriangle } from '@tabler/icons-react';
import AccountingView from './AccountingView';
import PaymentsPanel from './PaymentsPanel';
import { bill,clubDay } from '../../../src/core/accounting';
import { nativeSecrets,saveCsv } from './secure-secrets';
import LogView from '../../../src/components/club/LogView';
import SettingsView from '../../../src/components/club/SettingsView';
import TableCard from '../../../src/components/club/TableCardView';
import StartDialog from '../../../src/components/club/StartDialog';
import LogDialog from '../../../src/components/club/LogDialog';
import DialogFrame from '../../../src/components/club/DialogFrame';
import { DemoClubRepository, type ClubRepository } from './club-repository';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { DurableClubRepository } from './durable-club';
import { openDatabase } from './sqlite-store';
import SyncPanel from './SyncPanel';
import StaffPanel from './StaffPanel';
import FreeWelcome, { FreeAccountCard } from './FreeWelcome';
import { shareReport } from './share-report';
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
const money = (amount: number) => new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 }).format(Math.round(amount));
const tap = (pattern: number | number[] = 12) => { try { navigator.vibrate?.(pattern); } catch { /* vibration is optional */ } };
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || '?';

/** Brief, non-blocking confirmation of the action the user just completed. */
function Toast({ message }: { message: string }) {
  return <div className="club-toast" role="status"><IconCircleCheck size={18} aria-hidden/><span>{message}</span></div>;
}

/** Replaces the browser confirm() so destructive stops look and feel like the rest of the app. */
function ConfirmSheet({ tableName, onCancel, onConfirm }: { tableName: string; onCancel: () => void; onConfirm: () => void }) {
  const [working, setWorking] = useState(false);
  return <DialogFrame title="Stop without logging" onClose={onCancel}>
    <div className="dialog-card sheet-card bg-primary">
      <div className="sheet-warning"><IconAlertTriangle size={20} aria-hidden/></div>
      <div className="sheet-title">Stop {tableName} without a bill?</div>
      <div className="sheet-body">No games and no charge will be recorded. Use <strong>Log early</strong> instead if the customer owes for this frame.</div>
      <button className="dlg-primary sheet-danger" disabled={working} onClick={() => { setWorking(true); tap(18); onConfirm(); }}>{working ? 'Stopping…' : 'Stop without a bill'}</button>
      <button className="dlg-secondary" disabled={working} onClick={onCancel}>Keep the timer running</button>
    </div>
  </DialogFrame>;
}
function App() {
  const [path, setPath] = useState(location.hash.slice(1) || '/tables');
  const [data, setData] = useState(repository.read());
  const [startId, setStartId] = useState<string | null>(null);
  const [logId, setLogId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [billId,setBillId]=useState('');
  const [stopId, setStopId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const refresh = async () => setData(repository.read());
  const announce = (message: string) => { setToast(message); tap(12); };
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 3600); return () => clearTimeout(timer); }, [toast]);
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
    return { ...t, state: session ? 'running' : 'idle', type: session?.gameType ?? null, startedAt: session?.startedAt ?? null, sessionId: session?.id,rate:session?.rate, startedBy:session?.startedBy?.name,
      games: data.logs.filter(l => l.tableId === t.id && clubDay(l.timestamp) === clubDay(Date.now())).reduce((n, l) => n + bill(l,data.ledger).games, 0) };
  });
  const startTable = tables.find(t => t.id === startId);
  const logTable = tables.find(t => t.id === logId);
  const access=durable?.status();
  const locked=!!access?.staffRequired&&!access.currentStaff;
  const role=access?.currentStaff?.role??'owner';
  const visibleNavigation=navigation.filter(item=>item.path==='/settings'?mayConfigureClub(role):['/dashboard','/reports'].includes(item.path)?mayViewReports(role):true);
  const screenPath=visibleNavigation.some(item=>item.path===path)?path:'/tables';
  const title = locked?'Staff sign-in':navigation.find(n => n.path === screenPath)?.name || 'Tables';
  useEffect(()=>{setStartId(null);setLogId(null);setError('');setStopId(null);},[access?.currentStaff?.id,locked]);
  const board = screenPath === '/tables' && !locked;
  // One shared tick keeps the live summary honest while the board is open; cards keep their own timers.
  useEffect(() => { if (!board) return; const id = window.setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [board]);
  const today = clubDay(now);
  const todayBills = data.logs.filter(l => clubDay(l.timestamp) === today).map(l => bill(l, data.ledger));
  const todayGames = todayBills.reduce((total, b) => total + b.games, 0);
  const todaySales = todayBills.reduce((total, b) => total + b.sales, 0);
  const running = tables.filter(t => t.state === 'running');
  const overdue = running.filter(t => t.startedAt && t.type && Date.parse(t.startedAt) + (data.durations[t.type] ?? 600) * 1000 <= now);
  const stopTable = tables.find(t => t.sessionId === stopId);
  const staffName = access?.currentStaff?.name;
  // Free = this phone runs one club on its own (never paired to a CueCloud server).
  const free = !!durable && !access?.paired;
  const account = access?.account;
  const clubLabel = account?.clubName || (durable ? 'Local club' : 'Browser demo');
  const stopSession = async (sessionId: string) => {
    try { await repository.stop(sessionId); setStopId(null); await refresh(); announce(`${stopTable?.name ?? 'Table'} is free again`); }
    catch (cause) { setStopId(null); setError(String(cause)); }
  };
  if (free && !account) return <FreeWelcome repository={durable!}/>;
  return <div className="club-app">
    <header className="club-header">
      <div className="brand"><span className="brand-mark" aria-hidden/><div className="brand-text"><strong>CueCloud</strong><p>{clubLabel}</p></div></div>
      <div className="header-side">{staffName && <span className="staff-avatar" title={'Signed in as ' + staffName}>{initials(staffName)}</span>}<span className="demo-tag">{free ? 'Free' : 'Cue DEV'}</span></div>
    </header>
    {!locked&&<nav aria-label="Club navigation" className="club-nav">{visibleNavigation.map(item => <a key={item.path} href={'#' + item.path} aria-current={screenPath === item.path ? 'page' : undefined}><item.icon size={20}/><span>{item.name}</span></a>)}</nav>}
    <main className="club-content">
      <div className="screen-title"><h1>{title === 'Tables' ? 'Live tables' : title}</h1><time>{new Date(now).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}</time></div>
      {board && !!tables.length && <section className="today-strip" aria-label="Today at this club">
        <div className={'stat-tile' + (running.length ? ' stat-live' : '')}><span className="stat-value">{running.length}<small>/{tables.length}</small></span><span className="stat-label">Running</span></div>
        <div className="stat-tile"><span className="stat-value">{todayGames}</span><span className="stat-label">Games today</span></div>
        <div className="stat-tile"><span className="stat-value"><small>PKR</small> {money(todaySales)}</span><span className="stat-label">Sales today</span></div>
      </section>}
      {board && !!overdue.length && <p className="attention-bar" role="status"><IconAlertTriangle size={16} aria-hidden/>{overdue.length === 1 ? `${overdue[0].name} is in overtime — log the games to bill it` : `${overdue.length} tables are in overtime — log the games to bill them`}</p>}
      {!free&&!locked&&!access?.staffRequired&&<details className="demo-notice"><summary>{durable ? 'Saved on this device' : 'Browser preview'}</summary><p>{durable ? 'Local SQLite storage · Data survives closing the app. Cloud sharing requires device registration and pairing. Only designated devices can manage tables offline. Staff access is a development feature; billing is not implemented.' : 'Browser preview · temporary demo data resets on reload.'}</p></details>}
      {durable && !free && <SyncPanel repository={durable}/ >}
      {durable && !free && <StaffPanel repository={durable} manage={!locked&&screenPath==='/settings'}/>}
      {durable && free && screenPath === '/settings' && <FreeAccountCard repository={durable}/>}
      {!locked&&error && <p role="alert" className="text-redDark mb-3">{error}</p>}
      {locked?null:screenPath === '/dashboard' ? <AccountingView data={data} onExport={saveCsv} onRefresh={refresh} pending={access?.pending} onShare={shareReport} clubName={clubLabel}/> :
       screenPath === '/log' ? <><LogView initialTables={data.tables} initialLogs={data.logs.map(l=>({...l,gamesCount:bill(l,data.ledger).games,cashAmount:bill(l,data.ledger).sales}))} onRefresh={refresh} accounting onManage={id=>{setBillId(id);requestAnimationFrame(()=>document.querySelector('[aria-label="Bill payments"]')?.scrollIntoView());}} demo/><PaymentsPanel repository={repository} data={data} canAdjust={mayConfigureClub(role)} selected={billId} onSelect={setBillId} onSaved={refresh}/></> :
       screenPath === '/reports' ? <AccountingView data={data} onExport={saveCsv} onRefresh={refresh} reports pending={access?.pending} onShare={shareReport} clubName={clubLabel}/> :
       screenPath === '/settings' ? <SettingsView staffAccessEnabled={!!access?.staffRequired} persistent={!!durable} initialTables={data.tables} durations={data.durations} clubName={durable ? 'Local club' : 'Demo club'} clubCity="" onSave={async (tables, durations) => { await repository.saveSettings(tables, durations); await refresh(); }}/> :
       <section aria-label="Live tables"><div className="table-grid">{tables.map(table => <TableCard key={table.id} table={table} durations={data.durations} onStartClick={id => { tap(10); setStartId(id); }} onLogClick={id => { tap(10); setLogId(id); }} onStopClick={id => { tap(10); setStopId(id); }}/>)}</div>
       {!tables.length && <div className="empty-state"><span className="empty-mark" aria-hidden/><h2>Your board is empty</h2><p>No tables configured. Add a table in Settings.</p>{mayConfigureClub(role) && <a className="empty-cta" href="#/settings">Add your first table</a>}</div>}</section>}
    </main>
    {!locked&&startTable && <StartDialog table={startTable} start={(id, type) => repository.start(id, type)} onClose={session => { setStartId(null); void refresh(); if (session) announce(`${startTable.name} started · timer running`); }}/>}
    {!locked&&logTable && <LogDialog paymentAware table={logTable} log={(id, count,paid) => repository.log(id, count,paid)} onClose={() => setLogId(null)} onLogged={() => { void refresh(); announce(`Games recorded for ${logTable.name}`); }}/>}
    {!locked&&stopTable && <ConfirmSheet tableName={stopTable.name} onCancel={() => setStopId(null)} onConfirm={() => { void stopSession(stopTable.sessionId!); }}/>}
    {toast && <Toast message={toast}/>}
  </div>;
}
const root=createRoot(document.getElementById('root')!);
async function boot() {
 try {
   if (Capacitor.getPlatform()==='android') { durable=await new DurableClubRepository(await openDatabase(),undefined,async()=>(await Network.getStatus()).connected,nativeSecrets).open(); repository=durable; }
   else repository=new DemoClubRepository();
   root.render(<React.StrictMode><App/></React.StrictMode>);
 } catch { root.render(<main className="p-5"><h1>Local database could not open</h1><p>Your saved data has not been reset. Restart the app and retry.</p><button onClick={()=>location.reload()}>Retry</button></main>); }
}
void boot();
