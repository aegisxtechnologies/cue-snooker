'use client';
import { useEffect,useState } from 'react';
import StatCard from '../dashboard/StatCard';
import styles from './AccountingView.module.css';
import BarChart from '../dashboard/BarChart';
import { accountingReport,clubDay,clubTimeZone,dayStart,periodRange,reportCsv,type Period } from '../../core/accounting';
import type { State } from '../../core/club-sync';
import { rangeLabel,reportShareText } from '../../core/report-share';
type ClubSnapshot=Pick<State,'logs'|'ledger'> & {tables:{id:string;name:string}[]};
async function browserCsv(name:string,content:string){const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;}
export default function AccountingView({data,reports=false,pending=0,onRefresh,onExport=browserCsv,onShare,clubName=''}:{data:ClubSnapshot;reports?:boolean;pending?:number;onRefresh:()=>Promise<void>;onExport?:(name:string,content:string)=>Promise<boolean>;onShare?:(text:string)=>Promise<void>;clubName?:string}){
 const [period,setPeriod]=useState<Period|'custom'>(reports?'monthly':'daily'),[now,setNow]=useState(Date.now()),[from,setFrom]=useState(clubDay(Date.now())),[to,setTo]=useState(clubDay(Date.now())),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(id);},[]);
 const range=period==='custom'?{start:dayStart(from),end:dayStart(to)+86400000}:periodRange(period,now);
 const valid=Number.isFinite(range.start)||range.start===-Infinity;
 const report=valid&&range.start<range.end?accountingReport(data,range.start,range.end,now):null;
 const cash=(n:number)=>'PKR '+n.toLocaleString('en-PK');
 const tableIds=Array.from(new Set([...data.tables.map(t=>t.id),...data.logs.map(l=>l.tableId)]));
 const buckets=period==='daily'?Array.from({length:6},(_,i)=>({name:String(i*4).padStart(2,'0')+':00',value:0})):Array.from({length:7},(_,i)=>({name:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i],value:0}));
 for(const row of report?.rows??[]){
  const day=clubDay(row.timestamp),hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:clubTimeZone,hour:'2-digit',hourCycle:'h23'}).format(new Date(row.timestamp)));
  const index=period==='daily'?Math.floor(hour/4):(new Date(day+'T12:00Z').getUTCDay()+6)%7;buckets[index].value+=row.sales;
 }
 return <section className={styles.accounting} aria-label={reports?'Accounting reports':'Club dashboard'}>
  <div className="report-controls operations-panel">
   <label>Period<select aria-label="Report period" value={period} onChange={e=>setPeriod(e.target.value as typeof period)}><option value="daily">Today</option><option value="weekly">This week (Monday–Sunday)</option><option value="monthly">This month</option><option value="all">All time</option>{reports&&<option value="custom">Date range</option>}</select></label>
   {period==='custom'&&<div className="report-dates"><label>From<input aria-label="Report from" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Through<input aria-label="Report through" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>}
   <div className="report-actions"><button disabled={busy} onClick={async()=>{setBusy(true);try{await onRefresh();setNow(Date.now());}finally{setBusy(false);}}}>Refresh totals</button>
   {reports&&<button disabled={busy||!report} onClick={async()=>{
    setBusy(true);setMessage('');try{const saved=await onExport('cue-report-'+clubDay(now)+'.csv',reportCsv(data,range.start,range.end,now));setMessage(saved?'Report saved.':'Export cancelled. No records changed.');}catch(e){setMessage(e instanceof Error?e.message:'Export failed.');}finally{setBusy(false);}
   }}>Export CSV</button>}
   {onShare&&<button className="share-report" disabled={busy||!report} onClick={async()=>{
    const label=period==='custom'?rangeLabel(from,to):period==='all'?'All time':(()=>{const r=periodRange(period,now);return rangeLabel(r.first,clubDay(dayStart(r.last)-1));})();
    setBusy(true);setMessage('');try{await onShare(reportShareText({clubName,data,start:range.start,end:range.end,label,now}));}catch(e){setMessage(e instanceof Error?e.message:'Sharing failed.');}finally{setBusy(false);}
   }}>Share on WhatsApp</button>}</div>
   <p>Club time: {clubTimeZone}. Dates include the selected start and end days. {pending?pending+' local changes are awaiting upload.':'This device’s saved copy.'}</p>
   {message&&<p role="status">{message}</p>}
  </div>
  {!report?<p role="alert">Choose a valid date range.</p>:<>
   <div className="grid grid-cols-4 gap-2 mb-[14px]">
    <StatCard label="Net sales (PKR)" value={report.sales.toLocaleString()} subValue={report.games+' net games in period'}/>
    <StatCard label="Net cash (PKR)" value={report.cash.toLocaleString()} subValue={'Collected '+report.collected+' · refunded '+report.refunded}/>
    <StatCard label="Unpaid (PKR)" value={report.due.toLocaleString()} subValue="All bills as of range end"/>
    <StatCard label="Refund credit (PKR)" value={report.credit.toLocaleString()} subValue="Excess cash awaiting return"/>
   </div>
   <div className="grid grid-cols-2 gap-[10px] mb-[10px]">
    <section className="bg-primary border-0.5 border-border rounded-lg p-[14px]"><h2 className="text-[13px] font-medium mb-3">{period==='daily'?'Net sales by 4-hour block':'Net sales by weekday in range'}</h2><BarChart data={buckets} peakIndex={buckets.reduce((best,bucket,index)=>bucket.value>buckets[best].value?index:best,0)}/><p className="text-textSecondary text-xs">Adjustments use their recorded date; negative values reduce sales.</p></section>
    <section className="bg-primary border-0.5 border-border rounded-lg p-[14px]"><h2 className="text-[13px] font-medium mb-3">Table breakdown</h2>
     <div className="overflow-auto"><table className="accounting-table table-breakdown"><thead><tr><th>Table</th><th>Games</th><th>Net sales</th><th>Net cash</th><th>Unpaid</th></tr></thead><tbody>{tableIds.map(id=>{const r=accountingReport(data,range.start,range.end,now,id);return <tr key={id}><td>{data.tables.find(t=>t.id===id)?.name??data.logs.find(l=>l.tableId===id)?.tableName??'Removed table'}</td><td>{r.games}</td><td>{cash(r.sales)}</td><td>{cash(r.cash)}</td><td>{cash(r.due)}</td></tr>;})}</tbody></table></div>
    </section>
   </div>
   {reports&&<section className="bg-primary border-0.5 border-border rounded-lg p-[14px]"><h2 className="text-[13px] font-medium mb-3">Period ledger · {report.rows.length} entries</h2><div className="overflow-auto"><table className="accounting-table period-ledger"><thead><tr><th>Club date</th><th>Table / action</th><th>Sales change</th><th>Cash change</th><th>Staff / reason</th></tr></thead><tbody>{report.rows.map(r=><tr key={r.id}><td>{clubDay(r.timestamp)}</td><td>{r.tableName}<br/>{r.kind}</td><td>{cash(r.sales)}</td><td>{cash(r.collected-r.refunded)}</td><td>{r.actor}<br/>{r.reason}</td></tr>)}</tbody></table>{!report.rows.length&&<p>No ledger entries in this period.</p>}</div></section>}
  </>}
 </section>;
}
