import type { Log, State, StaffAttribution } from './club-sync';
export type FinanceAction='collect'|'refund'|'discount'|'correct';
export interface LedgerEntry {
 id:string;logId:string;action:FinanceAction;amount?:number;gamesCount?:number;
 reason:string;timestamp:string;actor?:StaffAttribution;deviceId:string;
}
export interface Bill {
 rate:number;games:number;gross:number;discount:number;sales:number;
 collected:number;refunded:number;cash:number;due:number;credit:number;
}
export function bill(log:Log,entries:LedgerEntry[]=[]):Bill {
 const rate=log.rate??log.cashAmount/log.gamesCount;
 let games=log.gamesCount,discount=0,collected=log.initialPaid??log.cashAmount,refunded=0;
 for(const entry of entries.filter(e=>e.logId===log.id)){
  if(entry.action==='correct')games=entry.gamesCount!;
  if(entry.action==='discount')discount=entry.amount!;
  if(entry.action==='collect')collected+=entry.amount!;
  if(entry.action==='refund')refunded+=entry.amount!;
 }
 const gross=rate*games,sales=gross-discount,cash=collected-refunded;
 return {rate,games,gross,discount,sales,collected,refunded,cash,due:Math.max(0,sales-cash),credit:Math.max(0,cash-sales)};
}
export const clubTimeZone='Asia/Karachi';
export type Period='daily'|'weekly'|'monthly'|'all';
// Building an Intl formatter is slow; reports call clubDay once or twice per bill, so one shared instance is reused.
const clubDayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:clubTimeZone,year:'numeric',month:'2-digit',day:'2-digit'});
export function clubDay(value:string|number|Date):string {
 const parts=clubDayFormat.formatToParts(new Date(value));
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k)!.value).join('-');
}
export const dayStart=(day:string)=>Date.parse(day+'T00:00:00+05:00');
const shiftDay=(day:string,days:number)=>new Date(Date.parse(day+'T12:00:00Z')+days*86400000).toISOString().slice(0,10);
export function periodRange(period:Period,now:number=Date.now()){
 const today=clubDay(now);let first=today,last=shiftDay(today,1);
 if(period==='weekly'){const weekday=new Date(today+'T12:00:00Z').getUTCDay();first=shiftDay(today,-((weekday+6)%7));last=shiftDay(first,7);}
 if(period==='monthly'){first=today.slice(0,8)+'01';const d=new Date(first+'T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);last=d.toISOString().slice(0,10);}
 return {start:period==='all'?-Infinity:dayStart(first),end:period==='all'?Infinity:dayStart(last),first,last};
}
export interface Movement {
 id:string;logId:string;timestamp:string;tableId:string;tableName:string;gameType:string;
 kind:string;games:number;sales:number;collected:number;refunded:number;reason:string;actor:string;
}
/** Ledger entries grouped by bill, each group in its original order. One pass instead of a full ledger scan per bill. */
function entriesByLog(entries:readonly LedgerEntry[]){
 const groups=new Map<string,LedgerEntry[]>();
 for(const entry of entries){const group=groups.get(entry.logId);if(group)group.push(entry);else groups.set(entry.logId,[entry]);}
 return groups;
}
export function movements(state:Pick<State,'logs'|'ledger'>):Movement[]{
 const result:Movement[]=[];
 const ledger=entriesByLog(state.ledger??[]);
 for(const log of state.logs){
  const applied:LedgerEntry[]=[];
  result.push({id:log.id,logId:log.id,timestamp:log.timestamp,tableId:log.tableId,tableName:log.tableName,gameType:log.gameType,kind:'charge',games:log.gamesCount,sales:log.cashAmount,collected:log.initialPaid??log.cashAmount,refunded:0,reason:'',actor:log.loggedBy?.name??'Legacy (no staff identity)'});
  for(const entry of ledger.get(log.id)??[]){
   const before=bill(log,applied);applied.push(entry);const after=bill(log,applied);
   result.push({id:entry.id,logId:log.id,timestamp:entry.timestamp,tableId:log.tableId,tableName:log.tableName,gameType:log.gameType,kind:entry.action,games:after.games-before.games,sales:after.sales-before.sales,collected:after.collected-before.collected,refunded:after.refunded-before.refunded,reason:entry.reason,actor:entry.actor?.name??'Legacy (no staff identity)'});
  }
 }
 // Parse each timestamp once rather than twice per comparison.
 const at=new Map(result.map(m=>[m,Date.parse(m.timestamp)]));
 return result.sort((a,b)=>at.get(a)!-at.get(b)!||a.id.localeCompare(b.id));
}
export function accountingReport(state:Pick<State,'logs'|'ledger'>,start:number,end:number,now=Date.now(),tableId=''){
 if(Number.isNaN(start)||Number.isNaN(end)||start>=end)throw Error('Choose a valid date range.');
 const cutoff=Math.min(end,now+1);
 const rows=movements(state).filter(r=>(!tableId||r.tableId===tableId)&&Date.parse(r.timestamp)>=start&&Date.parse(r.timestamp)<cutoff);
 const sum=(key:'games'|'sales'|'collected'|'refunded')=>rows.reduce((n,r)=>n+r[key],0);
 const ledger=entriesByLog((state.ledger??[]).filter(e=>Date.parse(e.timestamp)<cutoff));
 const balances=state.logs.filter(l=>(!tableId||l.tableId===tableId)&&Date.parse(l.timestamp)<cutoff).map(l=>bill(l,ledger.get(l.id)));
 const collected=sum('collected'),refunded=sum('refunded');
 return {rows,games:sum('games'),sales:sum('sales'),collected,refunded,cash:collected-refunded,due:balances.reduce((n,b)=>n+b.due,0),credit:balances.reduce((n,b)=>n+b.credit,0)};
}
export function csvCell(value:unknown){
 let text=String(value??'');if(/^[\s]*[=+@-]/.test(text)&&typeof value!=='number')text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
export function reportCsv(state:Pick<State,'logs'|'ledger'>,start:number,end:number,now=Date.now()){
 const report=accountingReport(state,start,end,now);
 const rows:unknown[][]=[
 ['Cue club report','Time zone',clubTimeZone],
 ['From (inclusive)',Number.isFinite(start)?new Date(start).toISOString():'All time','To (exclusive)',Number.isFinite(end)?new Date(end).toISOString():'As of export'],
 ['Generated',new Date(now).toISOString()],
 ['Net sales (PKR)',report.sales,'Collected',report.collected,'Refunded',report.refunded,'Net cash',report.cash],
 ['Club unpaid at range end',report.due,'Refund credit at range end',report.credit],
 ['Event ID','Bill ID','Timestamp UTC','Club date','Table','Game type','Action','Game change','Sales change PKR','Collected PKR','Refunded PKR','Staff','Reason'],
 ...report.rows.map(r=>[r.id,r.logId,r.timestamp,clubDay(r.timestamp),r.tableName,r.gameType,r.kind,r.games,r.sales,r.collected,r.refunded,r.actor,r.reason])
 ];
 return '\uFEFF'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
