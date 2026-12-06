import { useState } from 'react';
import { mayConfigureClub } from '../../../src/core/staff-access';
import type { DurableClubRepository } from './durable-club';
export default function SyncPanel({repository}:{repository:DurableClubRepository}) {
 const status=repository.status();
 const [endpoint,setEndpoint]=useState(''),[token,setToken]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [tableId,setTableId]=useState(''),[nextId,setNextId]=useState('');
 const act=async(fn:()=>Promise<unknown>)=>{setBusy(true);setMessage('');try{await fn();setMessage('Done.');}catch(e){setMessage(e instanceof Error?e.message:'Operation failed');}finally{setBusy(false);}};
 return <details className="bg-primary border border-border rounded-lg p-3 mb-4">
 <summary>Device & sync · {status.paired?status.staffRequired&&!status.currentStaff?'Sign-in required':status.connected?'Connected':'Offline':'Local only'} · {status.pending} changes waiting</summary>
 <p className="my-2 break-all">Device ID: {status.deviceId}<br/>Club ID: {status.clubId}<br/>Last upload: {status.lastSync ?? 'Never'}</p>
 <p role="status">{status.error || message}</p>
 <p className="text-textSecondary my-2">Data saves in SQLite. Pair devices with the same registered club to share tables. A successful connection is required for handover. Conflicting changes are preserved for review.</p>
 <button disabled={busy||!status.paired} onClick={()=>void act(()=>repository.sync())} className="border border-border rounded-md px-3 mr-2">Sync now</button>
 {status.error && status.pending > 0 && (!status.staffRequired||status.currentStaff?.role==='owner') && <button disabled={busy} className="border border-border rounded-md px-3" onClick={()=>{if(confirm('Archive your pending changes locally and adopt the server version? This does not merge the archived changes.')) void act(()=>repository.adoptServer());}}>Archive local conflict & use server</button>}
 {(!status.staffRequired||status.currentStaff?.role==='owner')&&<details className="my-2"><summary>{repository.archives().length} club archives · Review</summary><pre className="overflow-auto max-h-64 text-xs whitespace-pre-wrap">{JSON.stringify(repository.archives(),null,2)}</pre></details>}
 <label className="block">Development backend URL<input aria-label="Development backend URL" className="block border border-border rounded-md p-2 w-full" value={endpoint} onChange={e=>setEndpoint(e.target.value)} placeholder="https://your-development-server"/></label>
 <label className="block mt-2">Device pairing token<input aria-label="Device pairing token" autoComplete="off" type="password" className="block border border-border rounded-md p-2 w-full" value={token} onChange={e=>setToken(e.target.value)}/></label>
 <button disabled={busy||!endpoint||!token} onClick={()=>{if(confirm('Pair this device? Current local data will be archived, then the registered club will load.')) void act(async()=>{await repository.pair(endpoint,token);setToken('');});}} className="border border-border rounded-md px-3 my-2">Pair registered device</button>
 {status.paired && (!status.staffRequired||!!status.currentStaff&&mayConfigureClub(status.currentStaff.role)) && <fieldset className="mt-3"><legend>Online table handover</legend>
 <select aria-label="Table to hand over" value={tableId} onChange={e=>setTableId(e.target.value)} className="border border-border rounded-md w-full"><option value="">Choose table</option>{repository.read().tables.filter(t=>t.ownerDeviceId===status.deviceId).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
 <input aria-label="Receiving device ID" placeholder="Receiving device ID" value={nextId} onChange={e=>setNextId(e.target.value)} className="border border-border rounded-md p-2 w-full"/>
 <button disabled={busy||!tableId||!nextId} onClick={()=>void act(()=>repository.handover(tableId,nextId))} className="border border-border rounded-md px-3 mt-2">Hand over idle table</button></fieldset>}
 </details>;
}
