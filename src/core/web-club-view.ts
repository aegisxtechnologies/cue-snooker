import { bill, clubDay, dayStart, type LedgerEntry } from './accounting';
import { gameTypes, type Operation, type State, type Table } from './club-sync';

/**
 * The website shows a club that phones also run. For a Pro owner the club lives in the synced club state (the same data every
 * phone uploads), and these pure helpers turn that state into the shapes the existing web screens already read, and turn a web
 * edit into the same operations a phone would send. No database or network code lives here.
 */

/** Device id the website acts as. Operations from it are always online, so it may control any table. */
export const webDeviceId = (ownerId: string) => 'web-' + ownerId;
export const isWebDevice = (deviceId: string) => deviceId.startsWith('web-');

export const DEFAULT_RATES: Record<string, number> = { '6 Ball': 100, '10 Ball': 140, 'Full Frame': 250, Century: 450 };
const MAX_RATE = 1_000_000;

export interface WebTable { id: string; name: string; rates: Record<string, number>; isActive: true }
export interface WebSession { id: string; tableId: string; gameType: string; startedAt: string; rate: number; duration: number; state: 'running'; startedBy?: string; table: { id: string; name: string } }
export interface WebLogRow { id: string; tableId: string; tableName: string; gameType: string; gamesCount: number; cashAmount: number; timestamp: string }
export interface WebBoardLog { id: string; sessionId: string; tableId: string; gameType: string; gamesCount: number; cashAmount: number; loggedAt: string }


/** The tables in the order the club keeps them (the order on the phones' Live tables board, which the owner can change). */
export function webTables(state: State): WebTable[] {
  return state.tables.map(t => ({ id: t.id, name: t.name, rates: { ...t.rates }, isActive: true as const }));
}

export function webSessions(state: State): WebSession[] {
  return state.sessions.map(s => ({
    id: s.id, tableId: s.tableId, gameType: s.gameType, startedAt: s.startedAt, rate: s.rate, duration: s.duration, state: 'running' as const,
    ...(s.startedBy ? { startedBy: s.startedBy.name } : {}),
    table: { id: s.tableId, name: state.tables.find(t => t.id === s.tableId)?.name ?? '' },
  })).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

/** One row per bill, newest first. Counts and amounts include corrections and discounts, so they match the phone's own reports. */
export function webLogRows(state: State): WebLogRow[] {
  const groups = new Map<string, LedgerEntry[]>();
  for (const entry of state.ledger ?? []) {
    const group = groups.get(entry.logId);
    if (group) group.push(entry); else groups.set(entry.logId, [entry]);
  }
  return state.logs.map(log => {
    const b = bill(log, groups.get(log.id));
    return { id: log.id, tableId: log.tableId, tableName: log.tableName, gameType: log.gameType, gamesCount: b.games, cashAmount: b.sales, timestamp: log.timestamp };
  }).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

/** Bills since the club's midnight, in the shape the Live tables board reads. */
export function webTodayLogs(state: State, now = Date.now()): WebBoardLog[] {
  const since = dayStart(clubDay(now));
  // Only today's bills are priced: the board refreshes every few seconds and a club's whole history can be long.
  const today = webLogRows({ ...state, logs: state.logs.filter(l => Date.parse(l.timestamp) >= since) });
  const sessionOf = new Map(state.logs.map(l => [l.id, l.sessionId]));
  return today.map(row => ({ id: row.id, sessionId: sessionOf.get(row.id) ?? '', tableId: row.tableId, gameType: row.gameType, gamesCount: row.gamesCount, cashAmount: row.cashAmount, loggedAt: row.timestamp }));
}

export class WebEditError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/** Rates the website sends may name only some game types; the rest keep their current price (or the usual default). */
export function mergeRates(input: unknown, base: Record<string, number> = DEFAULT_RATES): Record<string, number> {
  const merged: Record<string, number> = {};
  for (const g of gameTypes) merged[g] = Number.isSafeInteger(base[g]) ? base[g] : DEFAULT_RATES[g];
  if (input === undefined) return merged;
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new WebEditError('Rates must be whole numbers from 0 upwards, keyed by a known game type');
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const rate = Number(value);
    if (!(gameTypes as string[]).includes(key) || !Number.isInteger(rate) || rate < 0 || rate > MAX_RATE) throw new WebEditError('Rates must be whole numbers from 0 upwards, keyed by a known game type');
    merged[key] = rate;
  }
  return merged;
}

function cleanName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 1 || name.length > 60) throw new WebEditError('Table name must be 1 to 60 characters');
  return name;
}

// A table that came from a phone (or an older copy) can lack a price for a game type; the shared rules need all four on every table,
// so a website edit fills the gaps with the usual price instead of being refused for a table nobody touched.
const settings = (state: State, tables: Table[], durations: Record<string, number> = state.durations): Operation =>
  ({ kind: 'settings', tables: tables.map(t => ({ ...t, rates: mergeRates(undefined, t.rates) })), durations: { ...durations } });

export function addTableOperation(state: State, input: { id: string; name?: unknown; rates?: unknown; ownerDeviceId: string }): Operation {
  const name = input.name === undefined ? 'New Table' : cleanName(input.name);
  const table: Table = { id: input.id, name, rates: mergeRates(input.rates), ownerDeviceId: input.ownerDeviceId };
  return settings(state, [...state.tables.map(t => structuredClone(t)), table]);
}

export function updateTableOperation(state: State, input: { id: string; name?: unknown; rates?: unknown }): Operation {
  const old = state.tables.find(t => t.id === input.id);
  if (!old) throw new WebEditError('Table not found', 404);
  const next: Table = { ...structuredClone(old), ...(input.name === undefined ? {} : { name: cleanName(input.name) }), ...(input.rates === undefined ? {} : { rates: mergeRates(input.rates, old.rates) }) };
  return settings(state, state.tables.map(t => t.id === old.id ? next : structuredClone(t)));
}

export function removeTableOperation(state: State, id: string): Operation {
  if (!state.tables.some(t => t.id === id)) throw new WebEditError('Table not found', 404);
  return settings(state, state.tables.filter(t => t.id !== id).map(t => structuredClone(t)));
}

/**
 * Puts the listed tables in the given order. Tables that are not listed keep their relative order after the listed ones,
 * so a screen that only knows some of the tables cannot lose or duplicate any.
 */
export function reorderTablesOperation(state: State, order: unknown): Operation {
  if (!Array.isArray(order) || order.length > 500 || order.some(id => typeof id !== 'string')) throw new WebEditError('Send the table ids in the order you want');
  const rank = new Map<string, number>();
  (order as string[]).forEach((id, index) => { if (!rank.has(id)) rank.set(id, index); });
  if (!state.tables.some(t => rank.has(t.id))) throw new WebEditError('Table not found', 404);
  const tables = state.tables.map((table, index) => ({ table, index, rank: rank.get(table.id) ?? Infinity }))
    .sort((a, b) => (a.rank === b.rank ? a.index - b.index : a.rank - b.rank))
    .map(row => structuredClone(row.table));
  return settings(state, tables);
}

export function durationsOperation(state: State, input: unknown): Operation {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new WebEditError('Durations must be 1 minute to 24 hours');
  const durations: Record<string, number> = { ...state.durations };
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!(gameTypes as string[]).includes(key)) throw new WebEditError('Unknown game type');
    const seconds = Number(value);
    if (!Number.isSafeInteger(seconds) || seconds < 60 || seconds > 86400) throw new WebEditError('Durations must be 1 minute to 24 hours');
    durations[key] = seconds;
  }
  return settings(state, state.tables.map(t => structuredClone(t)), durations);
}

/** Status text for an operation the shared sync rules refused, mapped to the HTTP status the website screens already handle. */
export function editFailureStatus(message: string): number {
  if (/already running|no longer|no longer exists|Session no longer active|duplicate/i.test(message)) return 409;
  if (/Stop sessions/i.test(message)) return 409;
  return 400;
}
