'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AccountingView from './AccountingView';
import LogView from './LogView';
import { bill } from '@/core/accounting';
import type { State } from '@/core/club-sync';
export default function DeviceSyncReports({state}:{state:State}) {
 const router=useRouter(),[view,setView]=useState('dashboard');
 useEffect(()=>{const timer=setInterval(()=>router.refresh(),30000);return()=>clearInterval(timer);},[router]);
 const refresh=async()=>{router.refresh();};
 return <details className="mt-4"><summary>Dashboard, history & reports</summary>
 <div className="flex gap-2 my-3">{['dashboard','history','reports'].map(v=><button key={v} onClick={()=>setView(v)} className="border border-border rounded-md px-3 py-2 capitalize">{v}</button>)}</div>
 {view==='history'?<LogView initialTables={state.tables} initialLogs={state.logs.map(l=>({...l,gamesCount:bill(l,state.ledger).games,cashAmount:bill(l,state.ledger).sales}))} onRefresh={refresh} accounting/>:<AccountingView data={state} onRefresh={refresh} reports={view==='reports'}/>}
 </details>;
}
