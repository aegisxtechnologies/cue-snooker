export type GameType = '6 Ball' | '10 Ball' | 'Full Frame' | 'Century';
export const gameTypes: GameType[] = ['6 Ball', '10 Ball', 'Full Frame', 'Century'];
export interface Table { id: string; name: string; rates: Record<string, number>; ownerDeviceId: string }
export interface StaffAttribution {id:string;name:string}
export interface Session { startedBy?:StaffAttribution; id: string; tableId: string; gameType: GameType; startedAt: string; rate: number; duration: number }
export interface Log { loggedBy?:StaffAttribution; id: string; sessionId: string; tableId: string; tableName: string; gameType: GameType; gamesCount: number; cashAmount: number; timestamp: string }
export interface ClosedSession extends Session { completedBy?:StaffAttribution; endedAt:string; closedBy:string; outcome:'stop'|'log' }
export interface State { sessionHistory?:ClosedSession[]; tables: Table[]; sessions: Session[]; logs: Log[]; durations: Record<string, number> }
export interface Event { actor?:StaffAttribution & {sessionId:string}; id: string; deviceId: string; baseRevision: number; occurredAt: string; offline: boolean; operation: Operation }
export type Operation =
 | { kind: 'start'; tableId: string; sessionId: string; gameType: GameType }
 | { kind: 'stop'; sessionId: string }
 | { kind: 'log'; sessionId: string; logId: string; gamesCount: number }
 | { kind: 'settings'; tables: Table[]; durations: Record<string, number> }
 | { kind: 'handover'; tableId: string; nextDeviceId: string };
export const emptyState = (): State => ({ tables: [], sessions: [], sessionHistory:[], logs: [], durations: { '6 Ball':420, '10 Ball':600, 'Full Frame':1200, Century:1800 } });
function requireValue(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
const identifier = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(v);
export function applyEvent(previous: State, event: Event, actor: string): State {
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
   state.sessions.push({ ...(staff?{startedBy:staff}:{}), id:op.sessionId, tableId:table.id, gameType:op.gameType, startedAt:event.occurredAt, rate:table.rates[op.gameType], duration:state.durations[op.gameType] });
 } else if (op.kind === 'stop' || op.kind === 'log') {
   const session = state.sessions.find(s => s.id === op.sessionId);
   requireValue(session, 'Session no longer active');
   const table = control(session.tableId);
   if (op.kind === 'log') {
     requireValue(identifier(op.logId) && !state.logs.some(l => l.id === op.logId || l.sessionId === session.id) && Number.isSafeInteger(op.gamesCount) && op.gamesCount >= 1 && op.gamesCount <= 1000, 'Invalid or duplicate game log');
     state.logs.unshift({ ...(staff?{loggedBy:staff}:{}), id:op.logId, sessionId:session.id, tableId:table.id, tableName:table.name, gameType:session.gameType, gamesCount:op.gamesCount, cashAmount:session.rate * op.gamesCount, timestamp:event.occurredAt });
   }
   (state.sessionHistory ??= []).push({...session,...(staff?{completedBy:staff}:{}),endedAt:event.occurredAt,closedBy:actor,outcome:op.kind});
   state.sessions = state.sessions.filter(s => s.id !== session.id);
 } else throw new Error('Unknown operation');
 return state;
}
export function stats(state: State) {
 return { tables:state.tables.length, running:state.sessions.length, games:state.logs.reduce((n,l)=>n+l.gamesCount,0), revenue:state.logs.reduce((n,l)=>n+l.cashAmount,0) };
}
