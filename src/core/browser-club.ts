import { applyEvent, emptyState, gameTypes, type GameType, type Operation, type State } from './club-sync';
import { cleanCustomer, type Customer } from './customer';
import { financeOperation, type WebBooks } from './web-books';
import {
  WebEditError, addTableOperation, durationsOperation, editFailureStatus, mergeRates, removeTableOperation, reorderTablesOperation,
  updateTableOperation, webSessions, webTables, webTodayLogs,
} from './web-club-view';

// A Free club on the website is kept in the browser, the way the phone app keeps a Free club on the phone. Its data is the same club state
// a phone has (tables, running games, bills, payments, customers), changed only through the shared rules (applyEvent). These pure helpers
// answer the website's own data requests from that state, in the shapes the server gives a Pro club, so the screens work unchanged.
// No storage and no network here: see lib/browser-club.ts.

export const BROWSER_CLUB_VERSION = 1;
export interface BrowserClub { version: 1; clubId: string; deviceId: string; revision: number; state: State; savedAt: string }

/** A device id the shared rules accept (letters, digits and dashes). One per browser per club. */
export const browserDeviceId = (random: string) => 'browser-' + random.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 60);

/** What the website already had on the server for this club, turned into the browser's copy the first time it opens. */
export interface ServerCopy {
  tables: { id: string; name: string; rates?: unknown }[];
  sessions: { id: string; tableId: string; gameType: string; startedAt: string }[];
  logs: { id: string; sessionId: string; tableId: string; tableName: string; gameType: string; gamesCount: number; cashAmount: number; timestamp: string }[];
  durations?: Record<string, number>;
}

const identifier = (value: string) => /^[a-zA-Z0-9-]{1,100}$/.test(value);

/** The browser's first copy of a club: its tables, any game still running, and every bill so far (paid in full, as the website kept them). */
export function seedFromServer(copy: ServerCopy, deviceId: string): State {
  const state = emptyState();
  for (const type of gameTypes) {
    const seconds = copy.durations?.[type];
    if (Number.isSafeInteger(seconds) && seconds! >= 60 && seconds! <= 86400) state.durations[type] = seconds!;
  }
  state.tables = copy.tables.filter(t => identifier(t.id)).map(t => ({
    id: t.id, name: (t.name || 'Table').slice(0, 100), ownerDeviceId: deviceId,
    rates: mergeRates(undefined, (t.rates && typeof t.rates === 'object' ? t.rates : {}) as Record<string, number>),
  }));
  for (const s of copy.sessions) {
    const table = state.tables.find(t => t.id === s.tableId);
    if (!table || !identifier(s.id) || !gameTypes.includes(s.gameType as GameType) || state.sessions.some(x => x.tableId === table.id)) continue;
    const gameType = s.gameType as GameType;
    state.sessions.push({ id: s.id, tableId: table.id, gameType, startedAt: s.startedAt, rate: table.rates[gameType], duration: state.durations[gameType] });
  }
  state.logs = copy.logs.filter(l => identifier(l.id) && l.gamesCount > 0).map(l => ({
    id: l.id, sessionId: identifier(l.sessionId) ? l.sessionId : l.id, tableId: l.tableId, tableName: l.tableName, gameType: (gameTypes.includes(l.gameType as GameType) ? l.gameType : '6 Ball') as GameType,
    gamesCount: l.gamesCount, cashAmount: l.cashAmount, rate: Math.round(l.cashAmount / l.gamesCount), timestamp: l.timestamp,
  }));
  return state;
}

export interface LocalAnswer { status: number; body: unknown; next?: BrowserClub }
const ok = (body: unknown, next?: BrowserClub): LocalAnswer => ({ status: 200, body, ...(next ? { next } : {}) });
const refuse = (status: number, error: string): LocalAnswer => ({ status, body: { error } });

/** Applies operations in order through the shared rules, each as one event from this browser. Throws what the rules refuse. */
function apply(club: BrowserClub, operations: Operation[], now: number): BrowserClub {
  let state = club.state, revision = club.revision;
  for (const operation of operations) {
    state = applyEvent(state, { id: crypto.randomUUID(), deviceId: club.deviceId, baseRevision: revision, occurredAt: new Date(now).toISOString(), offline: false, operation }, club.deviceId);
    revision++;
  }
  return { ...club, state, revision, savedAt: new Date(now).toISOString() };
}

function customerOf(value: unknown): Customer | undefined {
  if (value === undefined || value === null) return undefined;
  return cleanCustomer(value);
}

/**
 * Answers one of the website's data requests for a Free club from its browser copy. `null` means the request is not about the club's
 * data and goes to the server as usual (sign-in, support, billing). A change comes back as `next`, which the caller saves.
 */
export function answerLocally(club: BrowserClub, request: { method: string; path: string; body?: Record<string, unknown> }, context: { clubName: string; now: number }): LocalAnswer | null {
  const { method, path } = request, body = request.body ?? {}, state = club.state, now = context.now;
  const key = method.toUpperCase() + ' ' + path.split('?')[0];
  try {
    switch (key) {
      case 'GET /api/tables/live': return ok({ tables: webTables(state), activeSessions: webSessions(state), todayLogs: webTodayLogs(state, now), durations: state.durations });
      case 'GET /api/sessions/active': return ok(webSessions(state));
      case 'GET /api/tables': return ok(webTables(state));
      case 'GET /api/club/books': {
        const books: WebBooks = { mode: 'local', clubName: context.clubName, tables: webTables(state).map(t => ({ id: t.id, name: t.name })), logs: state.logs, ledger: state.ledger ?? [] };
        return ok(books);
      }
      case 'POST /api/sessions': {
        if (typeof body.tableId !== 'string' || !body.tableId) return refuse(400, 'Missing tableId');
        if (!gameTypes.includes(body.gameType as GameType)) return refuse(400, 'Unknown game type');
        const sessionId = crypto.randomUUID();
        const next = apply(club, [{ kind: 'start', tableId: body.tableId, sessionId, gameType: body.gameType as GameType }], now);
        return ok(webSessions(next.state).find(s => s.id === sessionId), next);
      }
      case 'DELETE /api/sessions': {
        if (typeof body.sessionId !== 'string' || !body.sessionId) return refuse(400, 'Missing sessionId');
        return ok({ success: true }, apply(club, [{ kind: 'stop', sessionId: body.sessionId }], now));
      }
      case 'POST /api/game-logs': {
        if (typeof body.sessionId !== 'string' || !body.sessionId) return refuse(400, 'Missing sessionId');
        const games = body.gamesCount, paid = body.paidAmount;
        if (typeof games !== 'number' || !Number.isInteger(games) || games < 1 || games > 1000) return refuse(400, 'gamesCount must be a whole number between 1 and 1000');
        if (paid !== undefined && paid !== null && (typeof paid !== 'number' || !Number.isInteger(paid) || paid < 0)) return refuse(400, 'Paid now must be a whole PKR amount');
        const customer = customerOf(body.customer), logId = crypto.randomUUID();
        const next = apply(club, [{ kind: 'log', sessionId: body.sessionId, logId, gamesCount: games, ...(typeof paid === 'number' ? { paidAmount: paid } : {}), ...(customer ? { customer } : {}) }], now);
        const log = next.state.logs.find(l => l.id === logId)!;
        return ok({ id: log.id, sessionId: log.sessionId, tableId: log.tableId, tableName: log.tableName, gameType: log.gameType, gamesCount: log.gamesCount, cashAmount: log.cashAmount, loggedAt: log.timestamp }, next);
      }
      case 'POST /api/tables': {
        const id = crypto.randomUUID();
        const next = apply(club, [addTableOperation(state, { id, name: body.name, rates: body.rates, ownerDeviceId: club.deviceId })], now);
        return ok(webTables(next.state).find(t => t.id === id), next);
      }
      case 'PUT /api/tables': {
        if (typeof body.id !== 'string' || !body.id) return refuse(400, 'Missing table id');
        const id = body.id;
        const next = apply(club, [updateTableOperation(state, { id, name: body.name, rates: body.rates })], now);
        return ok(webTables(next.state).find(t => t.id === id), next);
      }
      case 'DELETE /api/tables': {
        if (typeof body.id !== 'string' || !body.id) return refuse(400, 'Missing table id');
        return ok({ success: true }, apply(club, [removeTableOperation(state, body.id)], now));
      }
      case 'PATCH /api/tables': {
        const next = apply(club, [reorderTablesOperation(state, body.order)], now);
        return ok(webTables(next.state), next);
      }
      case 'PUT /api/club/durations': {
        const next = apply(club, [durationsOperation(state, body.durations)], now);
        return ok({ success: true, durations: next.state.durations }, next);
      }
      case 'POST /api/club/finance': {
        const entryId = crypto.randomUUID();
        const next = apply(club, [financeOperation(state, { entryId, ...body })], now);
        return ok({ success: true, entry: (next.state.ledger ?? []).find(e => e.id === entryId) }, next);
      }
      case 'POST /api/club/customer': {
        if (typeof body.logId !== 'string' || !body.logId) return refuse(400, 'Missing bill');
        if (body.customer === undefined) return refuse(400, 'Send the customer, or null to take the name off');
        const logId = body.logId;
        if (!state.logs.some(l => l.id === logId)) return refuse(404, 'That bill no longer exists');
        const next = apply(club, [{ kind: 'customer', logId, customer: customerOf(body.customer) ?? null }], now);
        return ok({ success: true, customer: next.state.logs.find(l => l.id === logId)?.customer ?? null }, next);
      }
      default: return null;
    }
  } catch (error) {
    if (error instanceof WebEditError) return refuse(error.status, error.message);
    const message = error instanceof Error && error.message ? error.message : 'Could not save. Try again.';
    return refuse(message === 'Table no longer exists' ? 404 : editFailureStatus(message), message);
  }
}

/** A backup file the owner can keep and restore in this or another browser. */
export interface BrowserBackup { kind: 'cuecloud-browser-backup'; version: 1; clubId: string; clubName: string; savedAt: string; revision: number; state: State }

export function makeBackup(club: BrowserClub, clubName: string, now: number): BrowserBackup {
  return { kind: 'cuecloud-browser-backup', version: 1, clubId: club.clubId, clubName, savedAt: new Date(now).toISOString(), revision: club.revision, state: club.state };
}

/** Checks a backup file before it replaces the browser's copy. Returns the state to restore, or the reason it cannot be used. */
export function readBackup(text: string, clubId: string): { state: State; revision: number; savedAt: string } | { problem: string } {
  let data: Partial<BrowserBackup>;
  try { data = JSON.parse(text); } catch { return { problem: 'This is not a CueCloud backup file.' }; }
  if (!data || data.kind !== 'cuecloud-browser-backup' || data.version !== 1) return { problem: 'This is not a CueCloud backup file.' };
  if (data.clubId !== clubId) return { problem: `This backup is from another club${data.clubName ? ` (${data.clubName})` : ''}.` };
  const s = data.state as State | undefined;
  const lists = s && ['tables', 'sessions', 'logs'].every(k => Array.isArray((s as unknown as Record<string, unknown>)[k])) && (s.ledger === undefined || Array.isArray(s.ledger));
  const durations = s && s.durations && gameTypes.every(g => Number.isSafeInteger(s.durations[g]));
  if (!s || !lists || !durations) return { problem: 'This backup file is damaged and cannot be restored.' };
  return { state: s, revision: Number.isSafeInteger(data.revision) ? data.revision! : 0, savedAt: typeof data.savedAt === 'string' ? data.savedAt : '' };
}
