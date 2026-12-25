import { useState } from 'react';
import { accountingReport,bill,csvCell } from '../../../src/core/accounting';
import { reconcile,type ReviewChoice } from '../../../src/core/reconciliation';
import type { DurableClubRepository } from './durable-club';
import { saveCsv } from './secure-secrets';
type Review=Awaited<ReturnType<DurableClubRepository['reviewConflict']>>;
type PendingChange=Review['pending'][number];
function ChangeContext({event,review}:{event:PendingChange;review:Review}){
 const op=event.operation,local=review.local,server=review.state;
 const sessionId='sessionId' in op?op.sessionId:undefined;
 const session=[...local.sessions,...(local.sessionHistory??[]),...server.sessions,...(server.sessionHistory??[])].find(s=>s.id===sessionId);
 const log=op.kind==='finance'||op.kind==='customer'?[...local.logs,...server.logs].find(l=>l.id===op.logId):undefined;
 const tableId='tableId' in op?op.tableId:session?.tableId??log?.tableId;
 const table=[...local.tables,...server.tables].find(t=>t.id===tableId);
 const live=server.sessions.find(s=>s.tableId===tableId),closed=server.sessionHistory?.find(s=>s.id===sessionId);
 const cash=(amount:number)=>'PKR '+amount.toLocaleString('en-PK');
 const sessionDescription=session?session.gameType+' · '+cash(session.rate)+'/game · started '+new Date(session.startedAt).toLocaleString('en-PK',{timeZone:'Asia/Karachi'}):'Saved session context unavailable';
 const currentTable=server.tables.find(t=>t.id===tableId);
 let details:string[]=[],current='';
 if(op.kind==='start'){
  details=[op.gameType+' · saved rate '+(op.rate===undefined?'unavailable':cash(op.rate)+'/game')+' · saved duration '+(op.duration===undefined?'unavailable':op.duration+' seconds'),'Session '+op.sessionId,'Starting a timer does not record a charge.'];
  current=!currentTable?'Server: table no longer exists.':live?'Server: table is running '+live.gameType+' in session '+live.id+'.':'Server: table is idle. Current '+op.gameType+' rate '+cash(currentTable.rates[op.gameType])+'/game; duration '+server.durations[op.gameType]+' seconds. Retrying keeps the saved rate and duration above.';
 }else if(op.kind==='stop'||op.kind==='log'){
  details=['Session '+op.sessionId,sessionDescription,op.kind==='stop'?'Stop without recording a game or charge.':op.gamesCount+' games · charge '+(session?cash(session.rate*op.gamesCount):'unavailable')+' · cash received '+(op.paidAmount===undefined?'full charge':cash(op.paidAmount))+' · bill '+op.logId];
  const logged=server.logs.find(l=>l.sessionId===op.sessionId);
  current=logged?'Server: already logged as bill '+logged.id+'.':closed?'Server: session already '+(closed.outcome==='stop'?'stopped':'logged')+' at '+new Date(closed.endedAt).toLocaleString('en-PK',{timeZone:'Asia/Karachi'})+'.':server.sessions.some(s=>s.id===op.sessionId)?'Server: this session is still active.':'Server: this session is not active. A dependent start must be reviewed first, otherwise keep this change in the archive.';
 }else if(op.kind==='finance'){
  details=['Bill '+op.logId,(log?log.gameType+' · original '+log.gamesCount+' games · charge '+cash(log.cashAmount):'Saved bill context unavailable'),op.action==='correct'?'Correct to '+op.gamesCount+' games.':op.action==='discount'?'Set total discount to '+cash(op.amount!)+'.':(op.action==='collect'?'Collect ':'Refund ')+cash(op.amount!)+'.','Reason: '+(op.reason||'No collection note')];
  const saved=server.logs.find(l=>l.id===op.logId);
  if(saved){const b=bill(saved,server.ledger);current='Server bill: '+b.games+' games · sales '+cash(b.sales)+' · net cash '+cash(b.cash)+' · unpaid '+cash(b.due)+' · refund credit '+cash(b.credit)+'.';}
  else current='Server: this bill does not exist yet. Review its earlier log before retrying this adjustment.';
 }else if(op.kind==='customer'){
  details=['Bill '+op.logId,op.customer?'Customer: '+op.customer.name+(op.customer.phone?' · '+op.customer.phone:''):'Take the customer name off this bill.'];
  const saved=server.logs.find(l=>l.id===op.logId);
  current=saved?'Server bill customer: '+(saved.customer?saved.customer.name:'none')+'.':'Server: this bill does not exist yet.';
 }else if(op.kind==='handover'){
  details=['Transfer designated offline control to device '+op.nextDeviceId+'.'];
  current=currentTable?'Server: designated device '+currentTable.ownerDeviceId+(live?'; table is running.':'; table is idle.'):'Server: table no longer exists.';
 }else{
  details=op.tables.map(t=>t.name+' · '+Object.entries(t.rates).map(([game,rate])=>game+' '+cash(rate)).join(' · '));
  const removed=server.tables.filter(t=>!op.tables.some(next=>next.id===t.id));if(removed.length)details.push('Remove: '+removed.map(t=>t.name).join(', '));
  details.push('Durations: '+Object.entries(op.durations).map(([game,seconds])=>game+' '+seconds+' seconds').join(' · '));
  current='Server: '+server.tables.length+' tables; '+server.sessions.length+' active sessions. Settings retries must pass the current session and ownership checks.';
 }
 return <><p><strong>{table?.name??log?.tableName??(op.kind==='settings'?'Club settings':'Removed or unknown table')}</strong></p>{details.map((text,index)=><p key={index}>{text}</p>)}<p>{current}</p><p>Saved against revision {event.baseRevision}; reviewing server revision {review.revision}.</p></>;
}
export default function ConflictReview({repository}:{repository:DurableClubRepository}){
 const [review,setReview]=useState<Review|null>(null),[choices,setChoices]=useState<Record<string,ReviewChoice>>({}),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const status=repository.status();if(status.currentStaff?.role!=='owner')return null;
 const run=async(fn:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await fn();}catch(e){setMessage(e instanceof Error?e.message:'Review failed.');}finally{setBusy(false);}};
 let preview=null,problem='';
 if(review)try{preview=reconcile(review.state,review.pending,review.applied,choices,status.deviceId).state;}catch(e){problem=e instanceof Error?e.message:'Invalid retry';}
 const totals=(state:Review['state'])=>{const r=accountingReport(state,-Infinity,Infinity);return 'Sales PKR '+r.sales+' · net cash PKR '+r.cash+' · unpaid PKR '+r.due;};
 return <section className="operations-panel" aria-label="Conflict recovery">
  {!!status.pending&&<><h3>Review saved changes</h3><p>Compare with the latest server copy. Retrying keeps the original author, event ID and amount. Changes you keep in an archive remain exportable; they are not counted on the server.</p>
   <button disabled={busy} onClick={()=>void run(async()=>{const r=await repository.reviewConflict();setReview(r);setChoices(Object.fromEntries(r.pending.map(e=>[e.id,'retry'])));})}>Compare pending changes</button>
   {review&&<form onSubmit={e=>{e.preventDefault();if(confirm('Apply these choices? Original work stays in a local archive.'))void run(async()=>{await repository.resolveConflict(review.revision,choices,reason);setReview(null);setReason('');setMessage('Review saved. Check sync status for any work still waiting.');});}}>
    <p>Server revision {review.revision}: {totals(review.state)}</p>
    {preview&&<p>After selected retries: {totals(preview)}</p>}
    <ol>{review.pending.map(e=><li key={e.id}><strong>{e.operation.kind}</strong> · {e.actor?.name??'Unsigned legacy work'} · {new Date(e.occurredAt).toLocaleString()}<p className="text-xs">Event {e.id}</p><ChangeContext event={e} review={review}/>
     {review.applied.includes(e.id)?<p>Already applied on the server. It will not be counted again.</p>:<label>Decision<select aria-label={'Review '+e.id} value={choices[e.id]??''} onChange={x=>setChoices({...choices,[e.id]:x.target.value as ReviewChoice})}><option value="retry">Retry against server copy</option><option value="archive">Keep in archive only</option></select></label>}
    </li>)}</ol>
    {problem&&<p role="alert">{problem}</p>}
    <label>Reason for this review<input aria-label="Conflict review reason" value={reason} onChange={e=>setReason(e.target.value)} required minLength={3} maxLength={300}/></label>
    <button disabled={busy||!!problem}>Apply reviewed choices</button>
   </form>}
  </>}
  <details><summary>Saved club archives · {repository.archives().length}</summary><ul>{repository.archives().map((a,index)=><li key={index}>{new Date(a.at).toLocaleString()} · {a.pending.length} changes · {a.state.logs.length} bills<button disabled={busy} onClick={()=>void run(async()=>{const content='\uFEFF'+[['Created','Club ID','Saved state JSON','Original pending events JSON','Review JSON'],[a.at,a.clubId,JSON.stringify(a.state),JSON.stringify(a.pending),JSON.stringify((a as unknown as {review?:unknown}).review??{})]].map(row=>row.map(csvCell).join(',')).join('\r\n');const saved=await saveCsv('cue-archive-'+index+'.csv',content);setMessage(saved?'Archive exported.':'Export cancelled.');})}>Export saved archive</button></li>)}</ul></details>
  {message&&<p role="status">{message}</p>}
 </section>;
}
