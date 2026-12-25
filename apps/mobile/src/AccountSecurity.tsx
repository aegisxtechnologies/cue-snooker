import { useState } from 'react';
import type { DurableClubRepository } from './durable-club';
interface Session {id:string;deviceId:string;createdAt:string;expiresAt:string;current:boolean}
interface Audit {id:string;createdAt:string;action:string;actorId:string|null;targetId:string|null;details:Record<string,unknown>}
const auditLabels:Record<string,string>={'login.succeeded':'Signed in','login.denied':'Sign-in denied','session.logout':'Signed out','session.revoked':'Session revoked','password.changed':'Password changed','password.change-denied':'Password change denied','staff.created':'Staff account created','staff.updated':'Staff account updated','owner.provisioned':'First Owner set up','owner.recovered':'Owner access recovered','device.registered':'Device registered','device.revoked':'Device revoked','conflict.reviewed':'Conflict review recorded','conflict.retried':'Reviewed change retried','conflict.detected':'Change held for review','club.profile':'Club name or city changed','shift.opened':'Shift started','shift.closed':'Shift closed','staff.removed':'Staff member removed','pin.succeeded':'Signed in with a PIN','pin.denied':'PIN not accepted','pin.locked':'PIN sign-in locked','club.linked':'Club linked to the cloud'};
function auditDetails(details:Record<string,unknown>){
 return Object.entries(details).map(([key,value])=>{
  if(key==='archivedIds'||key==='retriedIds')return (key==='archivedIds'?'Kept in archive: ':'Selected for retry: ')+(Array.isArray(value)?value.length:0)+' changes';
  if(key==='before'||key==='after'){const account=value as {role?:string;disabled?:boolean};return (key==='before'?'Previous account: ':'Updated account: ')+account.role+', '+(account.disabled?'disabled':'active');}
  const labels:Record<string,string>={reason:'Reason',name:'Name',username:'Username',role:'Role',revision:'Server revision',passwordReset:'Password reset',administrator:'Deployment administrator',staffId:'Staff account',eventId:'Change ID',cashHandedOver:'Cash handed over (Rs)',closedBy:'Closed by',city:'City'};
  return (labels[key]??key)+': '+(typeof value==='boolean'?(value?'Yes':'No'):String(value));
 }).join(' · ');
}
export default function AccountSecurity({repository,manage,staffId,members=[]}:{repository:DurableClubRepository;manage:boolean;staffId?:string;members?:{id:string;name:string}[]}){
 const [sessions,setSessions]=useState<Session[]>([]),[audit,setAudit]=useState<Audit[]>([]),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[old,setOld]=useState(''),[password,setPassword]=useState('');
 const [more,setMore]=useState(false);
 const person=(id:string|null)=>id?(members.find(m=>m.id===id)?.name??(repository.status().currentStaff?.id===id?'You':'Account …'+id.slice(-8))):'Deployment administrator / denied sign-in';
 const run=async(fn:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await fn();}catch(e){setMessage(e instanceof Error?e.message:'Request failed.');}finally{setBusy(false);}};
 const load=async()=>{const r=await repository.accountAction({action:'sessions',...(manage&&staffId?{staffId}:{})});setSessions(r.sessions);setLoaded(true);};
 return <details className="operations-panel account-security"><summary>Account security{manage&&staffId?' · selected staff account':''}</summary>
  <p>Session controls require a connection. Revoked devices lock when they next reconnect; saved club records and queues are retained.</p>
  <button disabled={busy} onClick={()=>void run(load)}>Refresh active sessions</button>
  {loaded&&<ul>{sessions.map(s=><li key={s.id}><strong>{s.current?'This session':'Device '+s.deviceId.slice(-8)}</strong><p>Signed in {new Date(s.createdAt).toLocaleString()} · expires {new Date(s.expiresAt).toLocaleString()}</p><button disabled={busy} onClick={()=>{if(confirm('Revoke this session? Offline devices learn this when they reconnect.'))void run(async()=>{await repository.accountAction({action:'revoke-session',sessionId:s.id});await load();});}}>Revoke session{s.current?' (this device)':''}</button></li>)}{!sessions.length&&<li>No active sessions for this account.</li>}</ul>}
  <details><summary>Change my password</summary><form className="staff-form" onSubmit={e=>{e.preventDefault();void run(async()=>{try{await repository.accountAction({action:'change-password',currentPassword:old,password});}finally{setOld('');setPassword('');}});}}>
   <label>Current password<input aria-label="Current staff password" type="password" autoComplete="current-password" required value={old} onChange={e=>setOld(e.target.value)}/></label>
   <label>New password<input aria-label="Change staff password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)}/></label>
   <p>Changing your password ends all your sessions, including this one. Sign in again to continue or upload your preserved work.</p>
   <button disabled={busy}>Change password and sign out</button>
  </form></details>
  {manage&&<details><summary>Account audit trail</summary>
   <button disabled={busy} onClick={()=>void run(async()=>{const r=await repository.accountAction({action:'audit'});setAudit(r.audit);setMore(r.hasMore);})}>Refresh account audit</button>
   <ol>{audit.map(a=><li key={a.id}><strong>{auditLabels[a.action]??a.action.replaceAll('.',' ')}</strong> · {new Date(a.createdAt).toLocaleString()}<p>By {person(a.actorId)}{a.targetId?' · '+(members.some(m=>m.id===a.targetId)?person(a.targetId):'Record …'+a.targetId.slice(-8)):''}</p><p>{auditDetails(a.details)}</p></li>)}</ol>
   {more&&<button disabled={busy} onClick={()=>void run(async()=>{const r=await repository.accountAction({action:'audit',beforeId:audit[audit.length-1].id});setAudit([...audit,...r.audit]);setMore(r.hasMore);})}>Load older audit entries</button>}
  </details>}
  {message&&<p role="alert">{message}</p>}
 </details>;
}
