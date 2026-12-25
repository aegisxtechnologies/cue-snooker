import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { GAME_TYPES, type GameType } from './constants';
import type { ClubContext } from './auth';
import { applyWebOperations, readSynced, webClub, type SyncedWebClub } from './web-club';
import {
  WebEditError, addTableOperation, durationsOperation, editFailureStatus, removeTableOperation, reorderTablesOperation, updateTableOperation,
  webDeviceId, webLogRows, webSessions, webTables, webTodayLogs,
} from '../core/web-club-view';
import { financeOperation, type WebBooks } from '../core/web-books';
import { cleanCustomer, type Customer } from '../core/customer';

/** A customer from a request: undefined when none was sent, or a 400 answer the screen can show. */
function customerFrom(value: unknown): { customer?: Customer; error?: Response } {
  if (value === undefined || value === null) return {};
  try { return { customer: cleanCustomer(value) }; }
  catch (cause) { return { error: NextResponse.json({ error: cause instanceof Error ? cause.message : 'Check the customer’s name and phone' }, { status: 400 }) }; }
}

/** The JSON the website's Live tables, Log, Reports, Dashboard and Settings screens read, served from the synced club. */

export const MAX_GAMES_PER_LOG = 1000;

export const pausedResponse = () => NextResponse.json(
  { error: 'CueCloud Pro is paused for this club. Renew Pro to use the website with your phones.', code: 'PRO_REQUIRED' },
  { status: 402 },
);

/** Turns a refused edit into the JSON error the website screens already show; real server faults stay generic. */
export function syncedFailure(error: unknown) {
  if (error instanceof WebEditError) return NextResponse.json({ error: error.message }, { status: error.status });
  // applyEvent refuses an operation with a plain Error and a readable message ("Table already running…").
  if (error instanceof Error && Object.getPrototypeOf(error) === Error.prototype) {
    return NextResponse.json({ error: error.message }, { status: error.message === 'Table no longer exists' ? 404 : editFailureStatus(error.message) });
  }
  console.error('[web synced club] Error:', error);
  return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
}

/**
 * The one line every website data route adds. Returns null for a club on the website's own data (the route carries on exactly as
 * before), the paused notice when Pro is paused, or the synced club's answer.
 */
export async function whenSynced(context: ClubContext, run: (club: SyncedWebClub) => Promise<Response>): Promise<Response | null> {
  try {
    const web = await webClub(context);
    if (web.mode === 'legacy') return null;
    if (web.mode === 'paused') return pausedResponse();
    return await run(web);
  } catch (error) {
    return syncedFailure(error);
  }
}

export async function syncedLive(club: SyncedWebClub) {
  const { state } = await readSynced(club);
  return NextResponse.json({ tables: webTables(state), activeSessions: webSessions(state), todayLogs: webTodayLogs(state), durations: state.durations });
}

export async function syncedActiveSessions(club: SyncedWebClub) {
  const { state } = await readSynced(club);
  return NextResponse.json(webSessions(state));
}

export async function syncedTables(club: SyncedWebClub) {
  const { state } = await readSynced(club);
  return NextResponse.json(webTables(state));
}

export async function syncedClubData(club: SyncedWebClub) {
  const { state } = await readSynced(club);
  return NextResponse.json({ tables: webTables(state), logs: webLogRows(state) });
}

/** The bills and every payment, refund, discount and correction against them: what the History, Reports and Bill screens run on. */
export async function syncedBooks(club: SyncedWebClub) {
  const { state, name } = await readSynced(club);
  const books: WebBooks = { mode: 'synced', clubName: name, tables: webTables(state).map(t => ({ id: t.id, name: t.name })), logs: state.logs, ledger: state.ledger ?? [] };
  return NextResponse.json(books);
}

/** One payment, refund, discount or games correction on a bill, through the same rules a phone's does. */
export async function syncedFinance(club: SyncedWebClub, body: { logId?: unknown; action?: unknown; amount?: unknown; gamesCount?: unknown; reason?: unknown }) {
  const entryId = randomUUID();
  const { state } = await applyWebOperations(club, current => [financeOperation(current, { entryId, ...body })]);
  const entry = (state.ledger ?? []).find(e => e.id === entryId)!;
  return NextResponse.json({ success: true, entry });
}

/** Puts a customer's name (and phone) on a bill, changes it, or takes it off (`customer: null`), through the same rules a phone uses. */
export async function syncedCustomer(club: SyncedWebClub, body: { logId?: unknown; customer?: unknown }) {
  if (typeof body.logId !== 'string' || !body.logId) return NextResponse.json({ error: 'Missing bill' }, { status: 400 });
  if (body.customer === undefined) return NextResponse.json({ error: 'Send the customer, or null to take the name off' }, { status: 400 });
  const { customer, error } = customerFrom(body.customer);
  if (error) return error;
  const logId = body.logId;
  const { state } = await applyWebOperations(club, current => {
    if (!current.logs.some(l => l.id === logId)) throw new WebEditError('That bill no longer exists', 404);
    return [{ kind: 'customer', logId, customer: customer ?? null }];
  });
  return NextResponse.json({ success: true, customer: state.logs.find(l => l.id === logId)?.customer ?? null });
}

export async function syncedLogs(club: SyncedWebClub) {
  const { state } = await readSynced(club);
  return NextResponse.json(webLogRows(state).map(row => ({ ...row, loggedAt: row.timestamp, table: { id: row.tableId, name: row.tableName } })));
}

export async function syncedStart(club: SyncedWebClub, body: { tableId?: unknown; gameType?: unknown }) {
  if (typeof body.tableId !== 'string' || !body.tableId) return NextResponse.json({ error: 'Missing tableId' }, { status: 400 });
  if (!GAME_TYPES.includes(body.gameType as GameType)) return NextResponse.json({ error: 'Unknown game type' }, { status: 400 });
  const tableId = body.tableId, gameType = body.gameType as GameType, sessionId = randomUUID();
  const { state } = await applyWebOperations(club, () => [{ kind: 'start', tableId, sessionId, gameType }]);
  return NextResponse.json(webSessions(state).find(s => s.id === sessionId));
}

export async function syncedStop(club: SyncedWebClub, body: { sessionId?: unknown }) {
  if (typeof body.sessionId !== 'string' || !body.sessionId) return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
  const sessionId = body.sessionId;
  const { state } = await applyWebOperations(club, () => [{ kind: 'stop', sessionId }]);
  const closed = state.sessionHistory?.find(s => s.id === sessionId);
  return NextResponse.json({ success: true, session: closed ? { id: closed.id, tableId: closed.tableId, state: 'ended', endedAt: closed.endedAt } : null });
}

export async function syncedLog(club: SyncedWebClub, body: { sessionId?: unknown; gamesCount?: unknown; paidAmount?: unknown; customer?: unknown }) {
  if (typeof body.sessionId !== 'string' || !body.sessionId) return NextResponse.json({ error: 'Missing sessionId' }, { status: 400 });
  const gamesCount = body.gamesCount;
  if (typeof gamesCount !== 'number' || !Number.isInteger(gamesCount) || gamesCount < 1 || gamesCount > MAX_GAMES_PER_LOG) {
    return NextResponse.json({ error: `gamesCount must be a whole number between 1 and ${MAX_GAMES_PER_LOG}` }, { status: 400 });
  }
  // Left out, the bill counts as paid in full (as on the phone). A smaller amount leaves the rest to collect later.
  const paidAmount = body.paidAmount;
  if (paidAmount !== undefined && paidAmount !== null && (typeof paidAmount !== 'number' || !Number.isInteger(paidAmount) || paidAmount < 0)) {
    return NextResponse.json({ error: 'Paid now must be a whole PKR amount' }, { status: 400 });
  }
  // Who owes what is left unpaid (the Dues list). Optional here, as on an older phone; the screens ask for it.
  const { customer, error } = customerFrom(body.customer);
  if (error) return error;
  const sessionId = body.sessionId, logId = randomUUID();
  const { state } = await applyWebOperations(club, () => [{ kind: 'log', sessionId, logId, gamesCount, ...(typeof paidAmount === 'number' ? { paidAmount } : {}), ...(customer ? { customer } : {}) }]);
  const log = state.logs.find(l => l.id === logId)!;
  return NextResponse.json({ id: log.id, sessionId: log.sessionId, tableId: log.tableId, tableName: log.tableName, gameType: log.gameType, gamesCount: log.gamesCount, cashAmount: log.cashAmount, loggedAt: log.timestamp });
}

export async function syncedAddTable(club: SyncedWebClub, body: { name?: unknown; rates?: unknown }) {
  const id = randomUUID();
  const { state } = await applyWebOperations(club, (current, phone) => [
    addTableOperation(current, { id, name: body.name, rates: body.rates, ownerDeviceId: webDeviceId(club.ownerId) }),
    // A table made on the website is handed to the active phone, so that phone can still run it while offline.
    ...(phone ? [{ kind: 'handover' as const, tableId: id, nextDeviceId: phone }] : []),
  ]);
  return NextResponse.json(webTables(state).find(t => t.id === id));
}

export async function syncedUpdateTable(club: SyncedWebClub, body: { id?: unknown; name?: unknown; rates?: unknown }) {
  if (typeof body.id !== 'string' || !body.id) return NextResponse.json({ error: 'Missing table id' }, { status: 400 });
  const id = body.id;
  const { state } = await applyWebOperations(club, current => [updateTableOperation(current, { id, name: body.name, rates: body.rates })]);
  return NextResponse.json(webTables(state).find(t => t.id === id));
}

export async function syncedRemoveTable(club: SyncedWebClub, body: { id?: unknown }) {
  if (typeof body.id !== 'string' || !body.id) return NextResponse.json({ error: 'Missing table id' }, { status: 400 });
  const id = body.id;
  await applyWebOperations(club, current => [removeTableOperation(current, id)]);
  return NextResponse.json({ success: true });
}

export async function syncedReorderTables(club: SyncedWebClub, body: { order?: unknown }) {
  const { state } = await applyWebOperations(club, current => [reorderTablesOperation(current, body.order)]);
  return NextResponse.json(webTables(state));
}

export async function syncedDurations(club: SyncedWebClub, body: { durations?: unknown }) {
  const { state } = await applyWebOperations(club, current => [durationsOperation(current, body.durations)]);
  return NextResponse.json({ success: true, durations: state.durations });
}

export const syncedResetRefused = () => NextResponse.json(
  { error: 'This club is shared with your phones, so its history cannot be erased from the website.' },
  { status: 409 },
);
