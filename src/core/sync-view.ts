import { applyEvent, gameTypes, type Event, type State, type Table } from './club-sync';

// Plain-language views of sync state for the Pro "Devices and sync" screens. Pure functions only: the phone
// uses them to say what is waiting to upload and what two phones disagree about. Nothing here changes
// the reducer (club-sync.ts) or the way events are uploaded.

const rs = (amount: number) => 'Rs ' + amount.toLocaleString('en-US');
const ZONE = 'Asia/Karachi';

export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: ZONE });
const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: ZONE });

/** "just now", "2 minutes ago", "3 hours ago", "yesterday, 11:40 PM", then a date. */
export function agoLabel(iso: string | null | undefined, now: number): string {
  if (!iso) return 'never';
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return 'never';
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  if (dayOf(then) === dayOf(now)) { const hours = Math.floor(minutes / 60); return `${hours} hour${hours === 1 ? '' : 's'} ago`; }
  if (dayOf(then) === dayOf(now - 86400000)) return 'yesterday, ' + clockTime(iso);
  return new Date(then).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: ZONE }) + ', ' + clockTime(iso);
}

const sessionOf = (state: State, id: string) => [...state.sessions, ...(state.sessionHistory ?? [])].find(s => s.id === id);
const nameOf = (state: State, tableId: string | undefined) => state.tables.find(t => t.id === tableId)?.name ?? 'A table';

/** One line for one saved change, in the owner's words. `state` is this phone's own state (it already contains the change). */
export function describeChange(event: Event, state: State): string {
  const op = event.operation;
  switch (op.kind) {
    case 'start': return `${nameOf(state, op.tableId)} started`;
    case 'stop': return `${nameOf(state, sessionOf(state, op.sessionId)?.tableId)} stopped`;
    case 'log': return `${nameOf(state, sessionOf(state, op.sessionId)?.tableId)} logged ${op.gamesCount} ${op.gamesCount === 1 ? 'game' : 'games'}`;
    case 'finance':
      if (op.action === 'collect') return `Payment collected, ${rs(op.amount ?? 0)}`;
      if (op.action === 'refund') return `Refund, ${rs(op.amount ?? 0)}`;
      if (op.action === 'discount') return `Discount, ${rs(op.amount ?? 0)}`;
      return `Bill corrected to ${op.gamesCount ?? 0} ${op.gamesCount === 1 ? 'game' : 'games'}`;
    case 'customer': return op.customer ? `${op.customer.name} named on a bill` : 'Name taken off a bill';
    case 'settings': return 'Club settings changed';
    case 'handover': return `${nameOf(state, op.tableId)} handed over`;
  }
}

export interface WaitingChange { id: string; label: string; at: string }
/** The changes saved on this phone that the server has not acknowledged yet, oldest first. */
export const waitingChanges = (pending: Event[], state: State): WaitingChange[] =>
  pending.map(event => ({ id: event.id, label: describeChange(event, state), at: event.occurredAt }));

/** What this phone last knew of the server's tables and durations. It lets a conflict tell "only I changed this" from "we both did". */
export interface SettingsBase { tables: Table[]; durations: Record<string, number> }

export interface ConflictDiff { label: string; thisPhone: string; server: string }
export interface ConflictItem {
  eventId: string;
  /** Card title on the list, for example "Table 4 rate". */
  title: string;
  /** Heading on the detail screen, for example "Table 4 · 10 Ball rate". */
  detailTitle: string;
  changedAt: string;
  diffs: ConflictDiff[];
  /** Short value for each side, for example "Rs 150". With several differences it is a count. */
  thisPhone: string;
  server: string;
  /** Why retrying this change on the server copy would fail, or null if it would apply. */
  retryProblem: string | null;
}
export interface ConflictExplanation {
  /** Changes the owner has to look at. */
  items: ConflictItem[];
  /** Saved changes that apply cleanly on top of the server copy; they are kept without a question. */
  automatic: number;
  /** Saved changes the server already has. They are not counted twice. */
  alreadyApplied: number;
  /** "1,204 bills · 6 tables · 4 rates", for the state after every change that applies is kept. */
  matches: string;
}

function serverNote(event: Event, server: State): string {
  const op = event.operation;
  if (op.kind === 'start') {
    if (!server.tables.some(t => t.id === op.tableId)) return 'The table no longer exists';
    return server.sessions.some(s => s.tableId === op.tableId) ? 'The table is already running' : 'The table is free';
  }
  if (op.kind === 'stop' || op.kind === 'log') {
    const closed = server.sessionHistory?.find(s => s.id === op.sessionId);
    if (closed) return closed.outcome === 'stop' ? 'Already stopped' : 'Already logged';
    return server.sessions.some(s => s.id === op.sessionId) ? 'Still running' : 'Not running';
  }
  if (op.kind === 'finance' || op.kind === 'customer') return server.logs.some(l => l.id === op.logId) ? 'The bill is there' : 'The bill is not there yet';
  if (op.kind === 'handover') return 'Another phone looks after this table';
  return 'The club settings';
}

/**
 * Where this phone's settings change and the server copy disagree. A row counts only if the server moved it
 * since this phone last synced; a value only this phone changed is not a conflict. Without a base every difference counts.
 */
function settingsDiffs(tables: Table[], durations: Record<string, number>, server: State, base?: SettingsBase) {
  const diffs: ConflictDiff[] = [];
  let rate: { table: string; game: string } | null = null;
  const was = (id: string) => base?.tables.find(t => t.id === id);
  for (const table of tables) {
    const there = server.tables.find(t => t.id === table.id), old = was(table.id);
    if (!there) { if (old) diffs.push({ label: table.name, thisPhone: 'Kept', server: 'Removed' }); continue; }
    if (table.name !== there.name && !(old && there.name === old.name)) diffs.push({ label: `${there.name} name`, thisPhone: table.name, server: there.name });
    for (const game of gameTypes) {
      const mine = table.rates[game], theirs = there.rates[game];
      if (mine === theirs || (old && theirs === old.rates[game])) continue;
      diffs.push({ label: `${table.name} · ${game} rate`, thisPhone: rs(mine), server: rs(theirs) });
      rate ??= { table: table.name, game };
    }
  }
  for (const there of server.tables) {
    if (tables.some(t => t.id === there.id)) continue;
    const old = was(there.id);
    if (!old) diffs.push({ label: there.name, thisPhone: 'Not on this phone', server: 'Added' });
    else if (JSON.stringify(old) !== JSON.stringify(there)) diffs.push({ label: there.name, thisPhone: 'Removed', server: 'Kept' });
  }
  for (const game of gameTypes) {
    if (durations[game] === server.durations[game] || (base && server.durations[game] === base.durations[game])) continue;
    diffs.push({ label: `${game} time`, thisPhone: `${Math.round(durations[game] / 60)} min`, server: `${Math.round(server.durations[game] / 60)} min` });
  }
  return { diffs, rate: diffs.length === 1 ? rate : null };
}

/**
 * Explains, change by change, what happens if this phone's saved changes are kept on top of the server copy.
 * It mirrors reconcile(): every change is retried in order and a change that fails stays out, so the answer matches
 * what Apply will do. Read-only: nothing is written anywhere.
 */
export function explainConflicts(input: { pending: Event[]; local: State; server: State; applied: string[]; deviceId: string; base?: SettingsBase }): ConflictExplanation {
  let state = structuredClone(input.server);
  const items: ConflictItem[] = [];
  let automatic = 0, alreadyApplied = 0;
  for (const event of input.pending) {
    if (input.applied.includes(event.id)) { alreadyApplied++; continue; }
    const op = event.operation;
    let problem: string | null = null;
    try { state = applyEvent(state, event, input.deviceId, true); }
    catch (cause) { problem = cause instanceof Error ? cause.message : 'This change cannot be applied.'; }
    if (op.kind === 'settings') {
      const { diffs, rate } = settingsDiffs(op.tables, op.durations, input.server, input.base);
      if (!problem && !diffs.length) { automatic++; continue; }
      items.push({
        eventId: event.id, changedAt: event.occurredAt, retryProblem: problem, diffs,
        title: rate ? `${rate.table} rate` : 'Club settings',
        detailTitle: rate ? `${rate.table} · ${rate.game} rate` : 'Club settings',
        thisPhone: diffs.length === 1 ? diffs[0].thisPhone : `${diffs.length} changes`,
        server: diffs.length === 1 ? diffs[0].server : `${diffs.length} differences`,
      });
    } else if (problem) {
      const here = describeChange(event, input.local);
      items.push({ eventId: event.id, changedAt: event.occurredAt, retryProblem: problem, title: here, detailTitle: here, diffs: [], thisPhone: 'Add this change', server: serverNote(event, input.server) });
    } else automatic++;
  }
  return { items, automatic, alreadyApplied, matches: `${state.logs.length.toLocaleString('en-US')} ${state.logs.length === 1 ? 'bill' : 'bills'} · ${state.tables.length} ${state.tables.length === 1 ? 'table' : 'tables'} · ${gameTypes.length} rates` };
}
