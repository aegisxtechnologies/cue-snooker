import { accountingReport, clubDay, dayStart, periodRange, type FinanceAction, type LedgerEntry, type Period } from './accounting';
import type { Log, Operation, State } from './club-sync';
import { WebEditError } from './web-club-view';

/**
 * The website's History, Reports and Bill screens run on the same books a phone has: the bills (`logs`) and every correction,
 * discount and payment against them (`ledger`). The server hands those over as they are, and these pure helpers do the rest
 * with the phone's own accounting code, so a bill reads the same on both.
 */
export interface WebBooks {
  /**
   * 'synced': a Pro club shared with the phones. 'local': a Free club kept in this browser, like a Free phone keeps its club; both can be
   * adjusted. 'legacy': the website's old server copy of a Free club, read only.
   */
  mode: 'synced' | 'legacy' | 'local';
  clubName: string;
  tables: { id: string; name: string }[];
  logs: Log[];
  ledger: LedgerEntry[];
}

export const FINANCE_ACTIONS: readonly FinanceAction[] = ['collect', 'refund', 'discount', 'correct'];

/**
 * A payment, refund, discount or games correction on one bill, as the operation a phone would send. The shared rules
 * (applyEvent) still decide whether it is allowed (collect no more than is due, refund no more than was paid, and so on).
 */
export function financeOperation(state: Pick<State, 'logs'>, input: { entryId: string; logId?: unknown; action?: unknown; amount?: unknown; gamesCount?: unknown; reason?: unknown }): Operation {
  const log = typeof input.logId === 'string' ? state.logs.find(l => l.id === input.logId) : undefined;
  if (!log) throw new WebEditError('That bill no longer exists', 404);
  if (!FINANCE_ACTIONS.includes(input.action as FinanceAction)) throw new WebEditError('Unknown bill action');
  const action = input.action as FinanceAction;
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length > 300) throw new WebEditError('The reason can be at most 300 characters');
  if (action !== 'collect' && reason.length < 3) throw new WebEditError('Enter a reason of at least 3 characters');
  if (action === 'correct') {
    const games = input.gamesCount;
    if (typeof games !== 'number' || !Number.isInteger(games) || games < 0 || games > 1000) throw new WebEditError('Games must be a whole number from 0 to 1000');
    return { kind: 'finance', logId: log.id, entryId: input.entryId, action, gamesCount: games, reason };
  }
  const amount = input.amount;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0 || amount > 100_000_000) throw new WebEditError('Use a whole PKR amount');
  return { kind: 'finance', logId: log.id, entryId: input.entryId, action, amount, reason };
}

export const rupees = (amount: number) => 'Rs ' + new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 }).format(Math.round(amount));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "Mon 7 Dec" for a club day. */
export const dayLabel = (day: string) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const shortMonth = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });

export type PeriodPick = 'today' | 'week' | 'month' | 'all' | 'custom';
/** The fixed periods. "custom" is a range the owner types in, so it has no entry here. */
export const PICKS: { id: Exclude<PeriodPick, 'custom'>; label: string; period: Period; name: string }[] = [
  { id: 'today', label: 'Today', period: 'daily', name: 'Today' }, { id: 'week', label: 'This week', period: 'weekly', name: 'This week' },
  { id: 'month', label: 'Month', period: 'monthly', name: 'This month' }, { id: 'all', label: 'All', period: 'all', name: 'All time' },
];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A typed-in range is usable when both days are real club days, in order, and not in the future. */
export function customRangeProblem(range: { from: string; to: string }, now: number): string {
  if (!DAY.test(range.from) || !DAY.test(range.to) || Number.isNaN(Date.parse(range.from + 'T12:00:00Z')) || Number.isNaN(Date.parse(range.to + 'T12:00:00Z'))) return 'Pick a start and an end day.';
  if (range.from > range.to) return 'The start day must not be after the end day.';
  if (range.to > clubDay(now)) return 'Pick days up to today.';
  return '';
}

/** First and last club day of a period (the last day inclusive), and the instants that bound it. */
export function resolvePick(pick: PeriodPick, logs: readonly { timestamp: string }[], now: number, custom?: { from: string; to: string }) {
  const today = clubDay(now);
  if (pick === 'custom') {
    const range = custom && !customRangeProblem(custom, now) ? custom : { from: today, to: today };
    return { first: range.from, last: range.to, start: dayStart(range.from), end: dayStart(range.to) + 86400000 };
  }
  const p = periodRange(PICKS.find(x => x.id === pick)!.period, now);
  if (pick === 'all') {
    const days = logs.map(l => clubDay(l.timestamp)).sort();
    return { first: days[0] ?? today, last: today, start: -Infinity, end: Infinity };
  }
  return { first: p.first, last: addDays(p.last, -1), start: p.start, end: p.end };
}

/** "Mon 7 – Sun 13 Dec": the month is only written once when both ends fall in the same month. */
export const rangeText = (first: string, last: string) =>
  first === last ? dayLabel(first)
    : first.slice(0, 7) === last.slice(0, 7) ? dayLabel(first).replace(/ [A-Za-z]+$/, '') + ' – ' + dayLabel(last)
      : dayLabel(first) + ' – ' + dayLabel(last);

/** File name such as cuecloud-7-13-dec.csv. */
export function csvName(pick: PeriodPick, first: string, last: string) {
  if (pick === 'all') return 'cuecloud-all-time.csv';
  const d = (day: string) => String(Number(day.slice(8)));
  const m = (day: string) => shortMonth(day).toLowerCase();
  if (first === last) return `cuecloud-${d(first)}-${m(first)}.csv`;
  return first.slice(0, 7) === last.slice(0, 7) ? `cuecloud-${d(first)}-${d(last)}-${m(last)}.csv` : `cuecloud-${d(first)}-${m(first)}-${d(last)}-${m(last)}.csv`;
}

type Row = ReturnType<typeof accountingReport>['rows'][number];
export function groupSales(rows: Row[], keyOf: (r: Row) => string, nameOf: (r: Row) => string) {
  const map = new Map<string, { name: string; games: number; sales: number }>();
  for (const r of rows) {
    const key = keyOf(r), entry = map.get(key) ?? { name: nameOf(r), games: 0, sales: 0 };
    entry.games += r.games; entry.sales += r.sales; map.set(key, entry);
  }
  return Array.from(map.values()).filter(e => e.games || e.sales).sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
}

/** Plain text for the WhatsApp message. The preview shows exactly this, so what you see is what is sent. */
export function reportText(input: {
  clubName: string; label: string; games: number; sales: number; cash: number; due: number;
  byTable: { name: string; sales: number }[]; byType: { name: string; games: number; sales: number }[];
}) {
  const lines = ['*CueCloud report*', input.clubName.trim() || 'My club', input.label, '',
    `Games: ${input.games}`, `Sales: ${rupees(input.sales)}`, `Cash collected: ${rupees(input.cash)}`, `Unpaid: ${rupees(input.due)}`];
  if (input.byTable.length) { lines.push('', '*By table*'); for (const t of input.byTable) lines.push(`${t.name}: ${rupees(t.sales)}`); }
  if (input.byType.length) { lines.push('', '*By game type*'); for (const t of input.byType) lines.push(`${t.name}: ${plural(t.games, 'game')}, ${rupees(t.sales)}`); }
  return lines.join('\n');
}

/** The wa.me link that opens WhatsApp with the message already written. */
export const whatsAppLink = (text: string) => 'https://wa.me/?text=' + encodeURIComponent(text);

/** A bill's part-paid amount parsed from a text box: blank means "paid in full" (undefined); anything else must be a whole PKR amount. */
export function paidNowFrom(text: string, charge: number): { ok: true; paid: number | undefined } | { ok: false; message: string } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: true, paid: undefined };
  if (!/^\d{1,9}$/.test(trimmed)) return { ok: false, message: 'Enter the amount paid in whole rupees, or leave it blank if paid in full.' };
  const paid = Number(trimmed);
  if (paid > charge) return { ok: false, message: `Paid now can't be more than the charge (${rupees(charge)}).` };
  return { ok: true, paid };
}

