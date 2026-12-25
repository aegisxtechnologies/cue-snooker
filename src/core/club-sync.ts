import { bill,accountingReport, type LedgerEntry, type FinanceAction } from './accounting';
import { cleanCustomer, type Customer } from './customer';
export type GameType = '6 Ball' | '10 Ball' | 'Full Frame' | 'Century';
export const gameTypes: GameType[] = ['6 Ball', '10 Ball', 'Full Frame', 'Century'];
export interface Table { id: string; name: string; rates: Record<string, number>; ownerDeviceId: string }
export interface StaffAttribution {id:string;name:string}
export interface Session { startedBy?:StaffAttribution; id: string; tableId: string; gameType: GameType; startedAt: string; rate: number; duration: number }
/** `customer` is who owes the bill when it was not paid in full (see core/dues.ts). */
export interface Log { customer?:Customer; rate?:number; initialPaid?:number; loggedBy?:StaffAttribution; id: string; sessionId: string; tableId: string; tableName: string; gameType: GameType; gamesCount: number; cashAmount: number; timestamp: string }
export interface ClosedSession extends Session { completedBy?:StaffAttribution; endedAt:string; closedBy:string; outcome:'stop'|'log' }
export interface State { ledger?:LedgerEntry[]; sessionHistory?:ClosedSession[]; tables: Table[]; sessions: Session[]; logs: Log[]; durations: Record<string, number> }
export interface Event { actor?:StaffAttribution & {sessionId:string}; id: string; deviceId: string; baseRevision: number; occurredAt: string; offline: boolean; operation: Operation }
export type Operation =
 | { kind: 'start'; tableId: string; sessionId: string; gameType: GameType; rate?:number; duration?:number }
 | { kind: 'stop'; sessionId: string }
 | { kind: 'log'; sessionId: string; logId: string; gamesCount: number; paidAmount?:number; customer?:Customer }
 // Puts a customer's name (and phone) on a bill, changes it, or takes it off (null). Money is untouched.
 | { kind:'customer'; logId:string; customer:Customer|null }
 | { kind:'finance';logId:string;entryId:string;action:FinanceAction;amount?:number;gamesCount?:number;reason?:string }
 | { kind: 'settings'; tables: Table[]; durations: Record<string, number> }
 | { kind: 'handover'; tableId: string; nextDeviceId: string };
export const emptyState = (): State => ({ tables: [], sessions: [], sessionHistory:[], logs: [], durations: { '6 Ball':420, '10 Ball':600, 'Full Frame':1200, Century:1800 } });
function requireValue(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
const identifier = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(v);
export function applyEvent(previous: State, event: Event, actor: string,reviewed=false): State {
 requireValue(event && identifier(event.id) && event.deviceId === actor && identifier(actor) && Number.isSafeInteger(event.baseRevision) && event.baseRevision >= 0 && typeof event.offline === 'boolean', 'Invalid event');
 requireValue(typeof event.occurredAt === 'string' && Number.isFinite(Date.parse(event.occurredAt)), 'Invalid timestamp');
 const state = structuredClone(previous), op = event.operation;
 const staff=event.actor?{id:event.actor.id,name:event.actor.name}:undefined;
 if(staff) requireValue(identifier(staff.id)&&identifier(event.actor?.sessionId)&&typeof staff.name==='string'&&staff.name.length>0&&staff.name.length<=80,'Invalid staff attribution');
 requireValue(op && typeof op === 'object', 'Invalid operation');
 const control = (tableId: string) => {
   const table = state.tables.find(t => t.id === tableId);
   requireValue(table, 'Table no longer exists');
   requireValue(!event.offline || table.ownerDeviceId === actor, 'Only the designated device may control this table offline');
   return table;
 };
 if (op.kind === 'settings') {
   requireValue(Array.isArray(op.tables) && op.tables.length <= 100 && new Set(op.tables.map(t => t.id)).size === op.tables.length && !state.sessions.length, 'Stop sessions before changing settings');
   requireValue(op.durations && gameTypes.every(g => Number.isSafeInteger(op.durations[g]) && op.durations[g] >= 60 && op.durations[g] <= 86400), 'Durations must be 1 minute to 24 hours');
   if (event.offline && gameTypes.some(g=>op.durations[g]!==state.durations[g])) requireValue(state.tables.every(t=>t.ownerDeviceId===actor), 'Connect to change club-wide durations');
   for (const table of op.tables) {
     requireValue(identifier(table.id) && typeof table.name === 'string' && table.name.trim().length > 0 && table.name.length <= 100 && identifier(table.ownerDeviceId), 'Invalid table');
     requireValue(table.rates && gameTypes.every(g => Number.isSafeInteger(table.rates[g]) && table.rates[g] >= 0 && table.rates[g] <= 1000000), 'Use whole PKR rates from 0 to 1,000,000');
     const old = state.tables.find(t => t.id === table.id);
     requireValue(old ? old.ownerDeviceId === table.ownerDeviceId : table.ownerDeviceId === actor, 'Use an online handover to change designated device');
     if (event.offline && old) {
       requireValue(JSON.stringify(old) === JSON.stringify(table) || old.ownerDeviceId === actor, 'Cannot edit another device’s table offline');
     }
   }
   for (const old of state.tables) if (!op.tables.some(t => t.id === old.id)) control(old.id);
   state.tables = structuredClone(op.tables); state.durations = { ...op.durations };
 } else if (op.kind === 'handover') {
   requireValue(!event.offline && identifier(op.nextDeviceId), 'Handover requires a connection');
   const table = control(op.tableId);
   requireValue(table.ownerDeviceId === actor && !state.sessions.some(s => s.tableId === table.id), 'Only the designated device can hand over an idle table');
   table.ownerDeviceId = op.nextDeviceId;
 } else if (op.kind === 'start') {
   const table = control(op.tableId);
   requireValue(identifier(op.sessionId) && gameTypes.includes(op.gameType) && !state.sessions.some(s => s.tableId === table.id || s.id === op.sessionId) && !state.logs.some(l => l.sessionId === op.sessionId), 'Table already running or invalid session');
   const rate=op.rate??table.rates[op.gameType],duration=op.duration??state.durations[op.gameType];
   requireValue(Number.isSafeInteger(rate)&&rate>=0&&rate<=1000000&&Number.isSafeInteger(duration)&&duration>=60&&duration<=86400,'Invalid saved rate or duration');
   requireValue(reviewed?(op.rate!==undefined&&op.duration!==undefined):(rate===table.rates[op.gameType]&&duration===state.durations[op.gameType]),'Saved price changed. An Owner must review this timer before retrying.');
   state.sessions.push({ ...(staff?{startedBy:staff}:{}), id:op.sessionId, tableId:table.id, gameType:op.gameType, startedAt:event.occurredAt, rate,duration });
 } else if (op.kind === 'stop' || op.kind === 'log') {
   const session = state.sessions.find(s => s.id === op.sessionId);
   requireValue(session, 'Session no longer active');
   const table = control(session.tableId);
   if (op.kind === 'log') {
     requireValue(identifier(op.logId) && !state.logs.some(l => l.id === op.logId || l.sessionId === session.id) && Number.isSafeInteger(op.gamesCount) && op.gamesCount >= 1 && op.gamesCount <= 1000, 'Invalid or duplicate game log');
     requireValue(op.paidAmount===undefined||(Number.isSafeInteger(op.paidAmount)&&op.paidAmount>=0&&op.paidAmount<=session.rate*op.gamesCount),'Payment must be between zero and the charge, in whole PKR');
     const customer=op.customer===undefined||op.customer===null?undefined:cleanCustomer(op.customer);
     state.logs.unshift({ ...(customer?{customer}:{}),...(staff?{loggedBy:staff}:{}), id:op.logId, sessionId:session.id, tableId:table.id, tableName:table.name, gameType:session.gameType, gamesCount:op.gamesCount, cashAmount:session.rate * op.gamesCount, rate:session.rate, ...(op.paidAmount===undefined?{}:{initialPaid:op.paidAmount}), timestamp:event.occurredAt });
   }
   (state.sessionHistory ??= []).push({...session,...(staff?{completedBy:staff}:{}),endedAt:event.occurredAt,closedBy:actor,outcome:op.kind});
   state.sessions = state.sessions.filter(s => s.id !== session.id);
 } else if(op.kind==='customer'){
   const log=state.logs.find(l=>l.id===op.logId);requireValue(log,'Bill no longer exists');
   if(state.tables.some(t=>t.id===log.tableId))control(log.tableId);else requireValue(!event.offline,'Connect to change a removed table’s bill');
   if(op.customer===null)delete log.customer;
   else log.customer=cleanCustomer(op.customer);
 } else if(op.kind==='finance'){
   const log=state.logs.find(l=>l.id===op.logId);requireValue(log,'Bill no longer exists');
   // Historical bills can still be collected after a table is removed; reconnect first.
   if(state.tables.some(t=>t.id===log.tableId))control(log.tableId);else requireValue(!event.offline,'Connect to adjust a removed table’s bill');
   const entries=state.ledger??=[],before=bill(log,entries);
   requireValue(Date.parse(event.occurredAt)>=Date.parse(log.timestamp)&&entries.filter(e=>e.logId===log.id).every(e=>Date.parse(e.timestamp)<=Date.parse(event.occurredAt)),'Accounting time cannot precede this bill’s history. Check the device clock.');
   requireValue(identifier(op.entryId)&&!entries.some(e=>e.id===op.entryId),'Invalid or duplicate ledger entry');
   requireValue(['collect','refund','discount','correct'].includes(op.action),'Invalid accounting action');
   const reason=typeof op.reason==='string'?op.reason.trim():'';
   requireValue(reason.length<=300&&(op.action==='collect'||reason.length>=3),'Enter a reason of 3–300 characters');
   if(op.action==='correct'){
    requireValue(Number.isSafeInteger(op.gamesCount)&&op.gamesCount!>=0&&op.gamesCount!<=1000&&op.gamesCount!*before.rate>=before.discount,'Count must be 0–1000 and cover the current discount');
   }else{
    requireValue(Number.isSafeInteger(op.amount)&&op.amount!>=0,'Use a whole PKR amount');
    if(op.action==='collect')requireValue(op.amount!>0&&op.amount!<=before.due,'Collection exceeds the unpaid balance');
    if(op.action==='refund')requireValue(op.amount!>0&&op.amount!<=before.cash,'Refund exceeds recorded net collections');
    if(op.action==='discount')requireValue(op.amount!<=before.gross,'Discount exceeds the charge');
   }
   (state.ledger??=[]).push({id:op.entryId,logId:log.id,action:op.action,...(op.action==='correct'?{gamesCount:op.gamesCount}:{amount:op.amount}),reason,timestamp:event.occurredAt,...(staff?{actor:staff}:{}),deviceId:actor});
 } else throw new Error('Unknown operation');
 return state;
}
export function stats(state: State) {
 const report=accountingReport(state,-Infinity,Infinity);
 return { tables:state.tables.length, running:state.sessions.length, games:report.games, revenue:report.sales,cash:report.cash,unpaid:report.due,refundCredit:report.credit };
}
