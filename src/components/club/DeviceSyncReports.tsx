'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import DashboardView from './DashboardView';
import ReportsView from './ReportsView';
import LogView from './LogView';
import type { State } from '@/core/club-sync';
export default function DeviceSyncReports({state}:{state:State}) {
 const router=useRouter();
 const [view,setView]=useState('dashboard');
 useEffect(()=>{const timer=setInterval(()=>router.refresh(),30000);return ()=>clearInterval(timer);},[router]);
 const refresh=async()=>{router.refresh();};
 return <details className="mt-4"><summary>Dashboard, history & reports</summary>
 <div className="flex gap-2 my-3">{['dashboard','history','reports'].map(v=><button key={v} onClick={()=>setView(v)} className="border border-border rounded-md px-3 py-2 capitalize">{v}</button>)}</div>
 {view==='dashboard'?<DashboardView initialTables={state.tables} initialLogs={state.logs} onRefresh={refresh} demo/>:view==='history'?<LogView initialTables={state.tables} initialLogs={state.logs} onRefresh={refresh}/>:<ReportsView initialTables={state.tables} initialLogs={state.logs} onRefresh={refresh} demo/>}
 </details>;
}
