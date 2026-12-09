import { useState } from 'react';
import { bill,type FinanceAction } from '../../../src/core/accounting';
import type { ClubRepository,ClubSnapshot } from './club-repository';
export default function PaymentsPanel({repository,data,canAdjust,selected,onSelect,onSaved}:{repository:ClubRepository;data:ClubSnapshot;canAdjust:boolean;selected:string;onSelect:(id:string)=>void;onSaved:()=>Promise<void>}){
 const [action,setAction]=useState<FinanceAction>('collect'),[value,setValue]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const log=data.logs.find(l=>l.id===selected),summary=log?bill(log,data.ledger):null;
 return <section className="operations-panel" aria-label="Bill payments">
  <h2>Payments and bill history</h2><p>Record cash already received. This does not charge a card or send a payment.</p>
  <label>Bill<select aria-label="Payment bill" value={selected} onChange={e=>{onSelect(e.target.value);setValue('');setReason('');setMessage('');setAction('collect');}}><option value="">Choose a logged bill</option>{data.logs.map(l=><option value={l.id} key={l.id}>{l.tableName} · {l.gameType} · {new Date(l.timestamp).toLocaleString('en-PK',{timeZone:'Asia/Karachi'})}</option>)}</select></label>
  {log&&summary&&<>
   <dl className="bill-totals"><div><dt>Original charge</dt><dd>PKR {log.cashAmount.toLocaleString()} · {log.gamesCount} games</dd></div><div><dt>Current sales</dt><dd>PKR {summary.sales.toLocaleString()} · {summary.games} games</dd></div><div><dt>Net cash collected</dt><dd>PKR {summary.cash.toLocaleString()}</dd></div><div><dt>Unpaid</dt><dd>PKR {summary.due.toLocaleString()}</dd></div><div><dt>Refund credit</dt><dd>PKR {summary.credit.toLocaleString()}</dd></div></dl>
   <p>Rate saved at start: PKR {summary.rate}/game. Discount: PKR {summary.discount}. Refunds recorded: PKR {summary.refunded}.</p>
   <form className="staff-form" onSubmit={async e=>{
    e.preventDefault();setBusy(true);setMessage('');
    try{await repository.finance(log.id,action,Number(value),reason);await onSaved();setValue('');setReason('');setMessage('Saved to the local ledger.');}catch(error){setMessage(error instanceof Error?error.message:'Could not save.');}finally{setBusy(false);}
   }}>
    <label>Action<select aria-label="Bill action" value={action} onChange={e=>{setAction(e.target.value as FinanceAction);setValue('');setMessage('');}}><option value="collect">Collect unpaid cash</option>{canAdjust&&<><option value="discount">Set total discount</option><option value="correct">Correct game count</option><option value="refund">Refund recorded cash</option></>}</select></label>
    <label>{action==='correct'?'Correct game count':action==='discount'?'Total discount (PKR)':'Amount (PKR)'}<input aria-label="Bill value" type="number" min={action==='collect'||action==='refund'?1:0} max={action==='correct'?1000:action==='collect'?summary.due:action==='refund'?summary.cash:summary.gross} step="1" required value={value} onChange={e=>setValue(e.target.value)}/></label>
    <label>{action==='collect'?'Note (optional)':'Reason (required)'}<input aria-label="Bill reason" value={reason} maxLength={300} minLength={action==='collect'?0:3} required={action!=='collect'} onChange={e=>setReason(e.target.value)}/></label>
    {action==='refund'&&<p>A refund changes collected cash, not the charge. Discount or correct the bill first if the sale was reduced; otherwise it becomes unpaid again.</p>}
    {action==='discount'&&<p>This replaces the current total discount. Excess cash becomes refund credit; it is never refunded automatically.</p>}
    <button className="staff-primary" disabled={busy}>{busy?'Saving…':'Save ledger entry'}</button>
   </form>
   <details><summary>Ledger history · {(data.ledger??[]).filter(e=>e.logId===log.id).length} changes</summary>
    <p>Original: {log.gamesCount} games, PKR {log.cashAmount}; paid PKR {log.initialPaid??log.cashAmount}. Logged by {log.loggedBy?.name??'Legacy (no staff identity)'}.</p>
    <ol>{(data.ledger??[]).filter(e=>e.logId===log.id).map(e=><li key={e.id}><strong>{e.action}</strong> · {e.gamesCount!==undefined?e.gamesCount+' games':'PKR '+e.amount} · {e.actor?.name??'Legacy'} · {new Date(e.timestamp).toLocaleString('en-PK',{timeZone:'Asia/Karachi'})}<p>{e.reason||'Cash collection'}</p></li>)}</ol>
   </details>
  </>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
