import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { IconCircleCheck } from '@tabler/icons-react';
import AccountingView from './AccountingView';
import { BillScreen, HistoryScreen } from './Bills';
import DuesScreen from './Dues';
import { knownCustomers } from '../../../src/core/dues';
import ReportsScreen from './Reports';
import SettingsScreens from './Settings';
import { bill,clubDay } from '../../../src/core/accounting';
import { saveCsv,secretsFor } from './secure-secrets';
import SettingsView from '../../../src/components/club/SettingsView';
import TableBoard from './TableBoard';
import { LogSheet, RunSheet, StartSheet, StopSheet } from './TableSheets';
import { DemoClubRepository, type ClubRepository } from './club-repository';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { App as CapApp } from '@capacitor/app';
import { backAction } from './back-rules';
import { DurableClubRepository } from './durable-club';
import { openDatabase } from './sqlite-store';
import SyncPanel from './SyncPanel';
import StaffPanel from './StaffPanel';
import FreeWelcome from './FreeWelcome';
import AppGuide from './AppGuide';
import { guideDue, guideSteps, markGuideDone } from './app-guide';
import { starterKey } from './starter-tables';
import { activeDbName, clearActiveClub, DEFAULT_CLUB_DB, DEV_TOOLS, proActiveFor, readProCache, retainedDbName, setActiveClub } from './pro-gate';
import { DEFAULT_SERVER_URL, signUpConfigured } from './club-signup';
import { shareReport } from './share-report';
import { dismiss, fetchAppConfig, needsUpdate, rememberedFloor, unseen, type AppNotice } from './app-config';
import { mayConfigureClub,mayViewReports } from '../../../src/core/staff-access';
import '../../../src/app/globals.css';
import './style.css';

// Pro screens are a separate chunk, fetched only when a Pro route is opened. Free start-up never touches it.
const ProRoutes = React.lazy(() => import('./pro/ProRoutes'));
let repository: ClubRepository;
let durable: DurableClubRepository | undefined;
// The club database that is open. Always the original one on a Free phone.
let openDb = DEFAULT_CLUB_DB;
// What the Android Back button does right now. It leaves the app until the main screen takes over (so the
// "database could not open" screen and the first moments of start-up still let Back out). See back-rules.ts.
let handleBack: () => void = () => { void CapApp.exitApp(); };
const NavIcon = ({ children }: { children: React.ReactNode }) => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
// Four tabs, as in the approved mockups. /dashboard still opens when linked to, it just has no tab.
const navigation = [
  { path: '/tables', name: 'Tables', icon: () => <NavIcon><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="3.5" cy="6.5" r="1"/><circle cx="20.5" cy="6.5" r="1"/></NavIcon> },
  { path: '/log', name: 'History', icon: () => <NavIcon><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></NavIcon> },
  { path: '/reports', name: 'Reports', icon: () => <NavIcon><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></NavIcon> },
  { path: '/settings', name: 'Settings', icon: () => <NavIcon><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></NavIcon> },
];
const dashboardRoute = { path: '/dashboard', name: 'Dashboard' };
const tap = (pattern: number | number[] = 12) => { try { navigator.vibrate?.(pattern); } catch { /* vibration is optional */ } };
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || '?';

/** Brief, non-blocking confirmation of the action the user just completed. */
function Toast({ message }: { message: string }) {
  return <div className="club-toast" role="status"><IconCircleCheck size={18} aria-hidden/><span>{message}</span></div>;
}

function App() {
  const [path, setPath] = useState(location.hash.slice(1) || '/tables');
  const [data, setData] = useState(repository.read());
  const [startId, setStartId] = useState<string | null>(null);
  const [logId, setLogId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [stopId, setStopId] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [, setProVersion] = useState(0);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [floor, setFloor] = useState<string | null>(rememberedFloor);
  const [notices, setNotices] = useState<AppNotice[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);
  // Set by the "App guide" row in Settings: the tour opens as soon as the board is on screen.
  const [guideAsked, setGuideAsked] = useState(false);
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
    const change = () => { setPath(location.hash.slice(1) || '/tables'); setStartId(null); setLogId(null); setRunId(null); setError(''); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const tables = data.tables.map(t => {
    const session = data.sessions.find(s => s.tableId === t.id);
    return { ...t, state: session ? 'running' : 'idle', type: session?.gameType ?? null, startedAt: session?.startedAt ?? null, sessionId: session?.id,rate:session?.rate, startedBy:session?.startedBy?.name,
      games: data.logs.filter(l => l.tableId === t.id && clubDay(l.timestamp) === clubDay(Date.now())).reduce((n, l) => n + bill(l,data.ledger).games, 0) };
  });
  const startTable = tables.find(t => t.id === startId);
  const logTable = tables.find(t => t.id === logId && t.state === 'running');
  const access=durable?.status();
  const locked=!!access?.staffRequired&&!access.currentStaff;
  const role=access?.currentStaff?.role??'owner';
  const visibleNavigation=navigation.filter(item=>item.path==='/settings'?mayConfigureClub(role):item.path==='/reports'?mayViewReports(role):true);
  // "/log/bill/<id>" is the History tab with a detail screen open on top of it.
  const section='/'+(path.split('/')[1]||'tables'), sub=path.split('/').slice(2).filter(Boolean);
  const screenPath=visibleNavigation.some(item=>item.path===section)||(section===dashboardRoute.path&&mayViewReports(role))?section:'/tables';
  const title = locked?'Staff sign-in':[...navigation,dashboardRoute].find(n => n.path === screenPath)?.name || 'Tables';
  useEffect(()=>{setStartId(null);setLogId(null);setRunId(null);setError('');setStopId(null);},[access?.currentStaff?.id,locked]);
  const board = screenPath === '/tables' && !locked;
  // The standalone owner and the cloud owner use the same Settings screens.
  const ownerPhone = !!access?.account && (!access.paired || access.localOnly || access.currentStaff?.role === 'owner');
  const settingsNew = screenPath === '/settings' && ownerPhone;
  const ported = (board || screenPath === '/log' || screenPath === '/reports' || settingsNew) && !locked;
  // One shared tick keeps the live summary honest while the board is open; cards keep their own timers.
  useEffect(() => { if (!ported) return; const id = window.setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [ported]);
  const today = clubDay(now);
  const todayBills = data.logs.filter(l => clubDay(l.timestamp) === today).map(l => bill(l, data.ledger));
  const todayGames = todayBills.reduce((total, b) => total + b.games, 0);
  const todaySales = todayBills.reduce((total, b) => total + b.sales, 0);
  const running = tables.filter(t => t.state === 'running');
  const runTable = tables.find(t => t.id === runId && t.state === 'running');
  const stopTable = tables.find(t => t.sessionId === stopId);
  const staffName = access?.currentStaff?.name;
  // Free = this phone runs one club on its own (never paired to a CueCloud server).
  const free = !!durable && !access?.paired;
  const account = access?.account;
  // Cached on this phone, fail-closed (Free) and re-read once a minute so the offline grace can lapse. No network.
  const proActive = proActiveFor(account?.userId, Date.now());
  const cachedPlan = readProCache(account?.userId)?.entitlement;
  const pausedOwnerId = access?.cloudPaused && !access.localOnly && cachedPlan?.state === 'paused' ? account?.userId : undefined;
  useEffect(() => {
    if (!pausedOwnerId) return;
    const kept = retainedDbName(pausedOwnerId);
    if (kept === openDb) return;
    setActiveClub(pausedOwnerId, kept);
    location.hash = '/tables';
    location.reload();
  }, [pausedOwnerId]);
  // Ask the server for the oldest allowed app version and any messages for clubs. Offline or failing, it changes nothing.
  const cityForConfig = account?.city ?? '';
  useEffect(() => {
    let live = true;
    void fetchAppConfig(__CUE_APP_VERSION__, { pro: proActive, city: cityForConfig }).then(result => { if (live && result) { setFloor(result.minAppVersion); setNotices(unseen(result.announcements)); } });
    return () => { live = false; };
  }, [proActive, cityForConfig]);
  const hadPro = cachedPlan?.state === 'paused' || !!cachedPlan?.pro;
  const showBilling = !proActive && hadPro;
  const recoveryBilling = locked && !!account && hadPro && screenPath === '/settings' && sub[0] === 'pro' && ['billing', 'how-to-pay', 'cancel'].includes(sub[1]);
  const syncChip = !access?.paired || access.localOnly ? 'On this phone' : access.conflict ? 'Needs review' : access.pending ? `${access.pending} waiting` : access.connected && !access.error ? 'Synced' : 'Offline';
  // Nothing played yet on a signed-in Free phone: the board shows the three-step intro.
  const firstRun = free && !!account && !data.logs.length && !data.sessions.length;
  const starterAdded = !!account && (() => { try { return localStorage.getItem(starterKey(account.userId)) === '1'; } catch { return false; } })();
  // First-time tour. Remembered per person: the staff member signed in, otherwise the owner's account.
  const guideId = access?.currentStaff?.id ?? account?.userId;
  const guideForStaff = !!access?.currentStaff && access.currentStaff.role !== 'owner';
  const hasHistory = data.logs.length > 0 || data.sessions.length > 0;
  useEffect(() => {
    if (!board || guideOpen || !guideId) return;
    if (guideAsked) { setGuideAsked(false); setGuideOpen(true); }
    else if (guideDue({ id: guideId, staff: guideForStaff, hasHistory })) setGuideOpen(true);
  }, [board, guideOpen, guideId, guideAsked, guideForStaff, hasHistory]);
  const closeGuide = useCallback(() => { if (guideId) markGuideDone(guideId); setGuideOpen(false); }, [guideId]);
  // Android Back, from the top down: the tour, then an open sheet (the same close Escape gives it), then the screen's own back
  // arrow, then the Tables tab, then out of the app. Runs after every render so it always sees the screen that is showing.
  useEffect(() => {
    handleBack = () => {
      const dialogs = document.querySelectorAll('dialog[open]');
      const arrow = document.querySelector<HTMLButtonElement>('button.bill-back');
      const action = backAction({ guideOpen, dialogOpen: dialogs.length > 0, hasBackArrow: !!arrow, locked, screenPath });
      if (action === 'close-guide') closeGuide();
      else if (action === 'close-dialog') dialogs[dialogs.length - 1].dispatchEvent(new Event('cancel', { cancelable: true }));
      else if (action === 'press-arrow') arrow?.click();
      else if (action === 'go-tables') navigate('/tables');
      else void CapApp.exitApp();
    };
  });
  const clubLabel = account?.clubName || (durable ? 'Local club' : 'Browser demo');
  const stopSession = async (sessionId: string) => {
    try { await repository.stop(sessionId); setStopId(null); await refresh(); announce(`${stopTable?.name ?? 'Table'} is free again`); }
    catch (cause) { setStopId(null); setError(String(cause)); }
  };
  if (needsUpdate(__CUE_APP_VERSION__, floor)) return <main className="boot-fail" role="alert"><h1>Update CueCloud</h1><p>This version of CueCloud is too old to keep working. Update it from the Play Store, then open it again. Your tables, bills and reports are saved on this phone and will be there.</p></main>;
  if (path === '/shift' && durable && access?.currentStaff && access.paired && !access.cloudPaused) return <div className="club-app"><main className="club-content on-board">
    <Suspense fallback={null}><ProRoutes mode="shift" repository={durable} sub={sub} data={data} openDb={openDb} now={now} onNavigate={navigate} onToast={announce} onEntitlement={() => setProVersion(v => v + 1)}/></Suspense>
  </main>{toast && <Toast message={toast}/>}</div>;
  if (free && !account) return <FreeWelcome repository={durable!}/>;
  // The approved Live tables mockup has no brand bar. Paired (non-Free) devices keep it for the staff avatar.
  const hideHeader = ported && (free || ownerPhone);
  if (recoveryBilling && durable && account) return <div className="club-app"><main className="club-content on-board">
    <Suspense fallback={null}><ProRoutes account={account} sub={sub} data={data} openDb={openDb} now={now} onNavigate={navigate} onToast={announce} onEntitlement={() => setProVersion(v => v + 1)}/></Suspense>
  </main></div>;
  return <div className="club-app">
    {!hideHeader && <header className="club-header">
      <div className="brand"><span className="brand-mark" aria-hidden/><div className="brand-text"><strong>CueCloud</strong><p>{clubLabel}</p></div></div>
      <div className="header-side">{staffName && <span className="staff-avatar" title={'Signed in as ' + staffName}>{initials(staffName)}</span>}<span className="demo-tag">{free ? 'Free' : 'Cue DEV'}</span></div>
    </header>}
    {!locked&&!(ported&&sub.length)&&<nav aria-label="Club navigation" className="club-nav">{visibleNavigation.map(item => <a key={item.path} href={'#' + item.path} aria-current={screenPath === item.path ? 'page' : undefined}><span className="nav-pill"><item.icon/></span><span>{item.name}</span></a>)}</nav>}
    <main className={'club-content' + (ported ? ' on-board' : '')}>
      {notices[0] && <div className="bill-card" role="status" style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <span>{notices[0].message}</span>
        <button className="cc-outline" onClick={() => { dismiss(notices[0].id); setNotices(list => list.slice(1)); }}>Dismiss</button></div>}
      {!ported && <div className="screen-title"><h1>{title}</h1><time>{new Date(now).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}</time></div>}
      {!free&&!ownerPhone&&!locked&&!access?.staffRequired&&<details className="demo-notice"><summary>{durable ? 'Saved on this device' : 'Browser preview'}</summary><p>{durable ? 'Local SQLite storage · Data survives closing the app. Cloud sharing requires device registration and pairing. Only designated devices can manage tables offline. Staff access is a development feature; billing is not implemented.' : 'Browser preview · temporary demo data resets on reload.'}</p></details>}
      {durable && !free && !ownerPhone && <SyncPanel repository={durable}/ >}
      {durable && !free && !ownerPhone && <StaffPanel repository={durable} manage={!locked&&screenPath==='/settings'} onShift={access?.paired && !access.cloudPaused ? () => navigate('/shift') : undefined}/>}
      {locked && account && hadPro && <button className="cc-outline" onClick={() => navigate('/settings/pro/billing')}>Plan and billing</button>}
      {access?.localOnly && board && <p className="pg-meta mb-3" role="status">Pro is paused. Changes are saved on this phone.</p>}
      {!locked&&error && <p role="alert" className="text-redDark mb-3">{error}</p>}
      {locked?null:screenPath === '/dashboard' ? <AccountingView data={data} onExport={saveCsv} onRefresh={refresh} pending={access?.pending} onShare={shareReport} clubName={clubLabel}/> :
       screenPath === '/log' ? (sub[0] === 'bill' && sub[1]
         // "/log/bill/<id>/dues[/<person>]": a bill opened from Dues goes back there.
         ? <BillScreen data={data} logId={sub[1]} canAdjust={mayConfigureClub(role)} repository={repository} now={now} onBack={() => navigate(sub[2] === 'dues' ? '/log/dues' + (sub[3] ? '/' + sub[3] : '') : '/log')} onSaved={refresh} onToast={announce}/>
         : sub[0] === 'dues'
           ? <DuesScreen data={data} now={now} clubName={clubLabel} personKey={sub[1] ? decodeURIComponent(sub[1]) : undefined} repository={repository} onNavigate={navigate} onSaved={refresh} onToast={announce}/>
           : <HistoryScreen data={data} now={now} onOpenBill={id => navigate('/log/bill/' + id)} onGoTables={() => navigate('/tables')} onOpenDues={() => navigate('/log/dues')}/>) :
       screenPath === '/reports' ? <ReportsScreen data={data} now={now} clubName={clubLabel} details={sub[0] === 'details'} onNavigate={navigate}/> :
       screenPath === '/settings' ? (settingsNew && account
         ? (sub[0] === 'pro' || (proActive && (!sub.length || sub[0] === 'clubs')))
           ? <Suspense fallback={null}><ProRoutes repository={durable!} account={account} sub={sub} data={data} openDb={openDb} now={now} onNavigate={navigate} onToast={announce} onEntitlement={() => setProVersion(v => v + 1)}/></Suspense>
           : <SettingsScreens data={data} account={account} repository={repository} sub={sub} onNavigate={navigate} onRefresh={refresh} onToast={announce} proActive={proActive} onOpenPro={!proActive && (DEV_TOOLS || !!DEFAULT_SERVER_URL) ? () => navigate('/settings/pro') : undefined}
             onShowGuide={() => { setGuideAsked(true); navigate('/tables'); }}
             onOpenCloud={!access?.localOnly && !!DEFAULT_SERVER_URL && signUpConfigured() ? () => navigate('/settings/pro/sync') : undefined}
             onOpenBilling={showBilling ? () => navigate('/settings/pro/billing') : undefined}
             onSaveProfile={async profile => {
               await durable!.updateProfile(profile); await refresh();
               // A connected Pro owner's change reaches CueCloud as well, so the website shows the same name and city. Offline it stays on this phone.
               if (access?.paired && !access.localOnly && access.connected && access.currentStaff?.role === 'owner') {
                 try { await durable!.accountAction({ action: 'profile-update', name: profile.clubName, city: profile.city }); }
                 catch (cause) { throw new Error('Saved on this phone, but CueCloud could not be updated: ' + (cause instanceof Error && cause.message ? cause.message : 'try again.')); }
               }
             }} onSignOut={async () => { if (access?.paired) await durable!.signOut(); else await durable!.clearAccount(); clearActiveClub(); }}/>
         : <SettingsView staffAccessEnabled={!!access?.staffRequired} persistent={!!durable} initialTables={data.tables} durations={data.durations} clubName={durable ? 'Local club' : 'Demo club'} clubCity="" onSave={async (tables, durations) => { await repository.saveSettings(tables, durations); await refresh(); }}/>) :
       board && sub[0] === 'clubs' && proActive && account
         ? <Suspense fallback={null}><ProRoutes mode="overview" account={account} sub={sub} data={data} openDb={openDb} now={now} onNavigate={navigate} onToast={announce} onEntitlement={() => setProVersion(v => v + 1)}/></Suspense> :
       <TableBoard tables={tables} durations={data.durations} now={now} offlineNote={!access?.paired || access.localOnly} canConfigure={mayConfigureClub(role)}
         clubSwitch={ownerPhone && proActive && account ? { label: [account.clubName, account.city].filter(Boolean).join(' · '), chip: syncChip, onOpen: () => setSwitcherOpen(true) } : undefined}
         dateLabel={new Date(now).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')} clubLabel={clubLabel}
         runningCount={running.length} gamesToday={todayGames} salesToday={todaySales}
         firstRun={firstRun} starterNote={firstRun && starterAdded && openDb === DEFAULT_CLUB_DB && tables.length === 2} onSetRates={() => navigate('/settings/rates')}
         onStart={id => { tap(10); setStartId(id); }} onOpenRunning={id => { tap(10); setRunId(id); }} onLog={id => { tap(10); setLogId(id); }}/>}
    </main>
    {!locked&&startTable && <StartSheet table={startTable} durations={data.durations} start={(id, type) => repository.start(id, type)} onClose={started => { setStartId(null); void refresh(); if (started) announce(`${startTable.name} started · timer running`); }}/>}
    {!locked&&runTable && <RunSheet table={runTable} durations={data.durations} now={now} onClose={() => setRunId(null)} onLog={() => { setRunId(null); setLogId(runTable.id); }} onStop={() => { setRunId(null); setStopId(runTable.sessionId!); }}/>}
    {!locked&&logTable && <LogSheet table={logTable} durations={data.durations} now={now} log={(id, count, paid, customer) => repository.log(id, count, paid, customer)} customers={knownCustomers(data.logs)} startNext={type => repository.start(logTable.id, type)}
      discount={mayConfigureClub(role) ? (logId, amount, reason) => repository.finance(logId, 'discount', amount, reason) : undefined} onClose={() => setLogId(null)}
      onLogged={(customer, next, discountMissed) => { void refresh(); announce((customer ? `Games recorded · ${customer.name} is on Dues` : `Games recorded for ${logTable.name}`) + (discountMissed ? ' · discount not saved, add it from History' : '') + (next ? (next.started ? ` · ${next.gameType} started` : ` · ${next.gameType} could not start`) : '')); }} onStop={() => { setLogId(null); setStopId(logTable.sessionId!); }}/>}
    {!locked&&stopTable && <StopSheet table={stopTable} onClose={() => setStopId(null)} onBack={() => { setStopId(null); setLogId(stopTable.id); }} onConfirm={() => { tap(18); void stopSession(stopTable.sessionId!); }}/>}
    {switcherOpen && board && proActive && account && <Suspense fallback={null}><ProRoutes mode="switcher" account={account} sub={sub} data={data} openDb={openDb} now={now} onClose={() => setSwitcherOpen(false)} onNavigate={navigate} onToast={announce} onEntitlement={() => setProVersion(v => v + 1)}/></Suspense>}
    {toast && <Toast message={toast}/>}
    {guideOpen && board && <AppGuide steps={guideSteps(visibleNavigation.map(item => item.path))} onClose={closeGuide}/>}
  </div>;
}
const root=createRoot(document.getElementById('root')!);
async function boot() {
 // Take over Back once, before anything can fail to open. If that is refused, hand Back back to Android so it still leaves the app.
 if (Capacitor.getPlatform()==='android') void CapApp.addListener('backButton',()=>handleBack()).catch(()=>CapApp.toggleBackButtonHandler({enabled:false})).catch(()=>{});
 try {
   if (Capacitor.getPlatform()==='android') { openDb=activeDbName(Date.now());durable=await new DurableClubRepository(await openDatabase(openDb),undefined,async()=>(await Network.getStatus()).connected,secretsFor(openDb)).open(); repository=durable; }
   else repository=new DemoClubRepository();
   root.render(<React.StrictMode><App/></React.StrictMode>);
 } catch (cause) { root.render(<main className="boot-fail"><h1>Local database could not open</h1><p>Your saved data has not been reset. Restart the app and retry.</p>{DEV_TOOLS && <p>{openDb}: {String((cause as Error)?.message ?? cause)}</p>}<button onClick={()=>location.reload()}>Retry</button></main>); }
}
void boot();
