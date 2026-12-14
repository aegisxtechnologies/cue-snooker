import { accountingReport, bill, clubDay, csvCell, dayStart, periodRange, type LedgerEntry } from './accounting';
import type { State } from './club-sync';
import { ProError } from './entitlements';
import { rangeLabel } from './report-share';

const DAY = 86_400_000;
export const ownerPeriods = ['today', 'week', 'month', 'custom'] as const;
export type OwnerPeriod = typeof ownerPeriods[number];
export interface OwnerRange {
  period: OwnerPeriod; first: string; last: string; start: number; end: number; label: string;
}
export interface OwnerClubState {
  id: string; name: string; state: State; lastSync: string | null; online: boolean; lastBackup: string | null;
}

const validDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(dayStart(day)) && clubDay(dayStart(day)) === day;
export function ownerRange(query: URLSearchParams, now = Date.now()): OwnerRange {
  const requested = query.get('period') || 'week';
  if (!ownerPeriods.includes(requested as OwnerPeriod)) throw new ProError(400, 'INVALID_PERIOD', 'Choose Today, This week, Month or Custom.');
  const period = requested as OwnerPeriod;
  if (period === 'custom') {
    const first = query.get('from') ?? '', last = query.get('to') ?? '';
    if (!validDay(first) || !validDay(last) || last < first || dayStart(last) - dayStart(first) > 365 * DAY) {
      throw new ProError(400, 'INVALID_DATES', 'Choose a valid date range of up to 366 days.');
    }
    return { period, first, last, start: dayStart(first), end: dayStart(last) + DAY, label: rangeLabel(first, last) };
  }
  const { first, start, end } = periodRange({ today: 'daily', week: 'weekly', month: 'monthly' }[period] as 'daily' | 'weekly' | 'monthly', now);
  const last = clubDay(end - 1);
  return { period, first, last, start, end, label: rangeLabel(first, last) };
}

export function pickOwnerClubs<T extends { id: string }>(clubs: T[], clubId: string | null) {
  if (!clubId || clubId === 'all') return clubs;
  const club = clubs.find(row => row.id === clubId);
  if (!club) throw new ProError(404, 'CLUB_NOT_FOUND', 'That club is unavailable.');
  return [club];
}

const addLedger = (groups: Map<string, LedgerEntry[]>, entry: LedgerEntry) => {
  const list = groups.get(entry.logId) ?? [];
  list.push(entry);
  groups.set(entry.logId, list);
};
export function buildOwnerReport(clubs: OwnerClubState[], range: OwnerRange, now = Date.now()) {
  const cutoff = Math.min(range.end, now + 1);
  const priorStart = range.start - (range.end - range.start);
  const salesByDay = new Map<string, number>();
  const bills = [];
  const clubTotals = [];
  let sales = 0, cash = 0, collected = 0, refunded = 0, refunds = 0, games = 0, due = 0, unpaidBills = 0, priorSales = 0;
  for (const club of clubs) {
    const accounting = accountingReport(club.state, priorStart, range.end, now);
    const ledger = new Map<string, LedgerEntry[]>();
    for (const entry of club.state.ledger ?? []) if (Date.parse(entry.timestamp) < cutoff) addLedger(ledger, entry);
    let clubSales = 0;
    for (const row of accounting.rows) {
      if (Date.parse(row.timestamp) < range.start) { priorSales += row.sales; continue; }
      clubSales += row.sales;
      games += row.games;
      collected += row.collected;
      refunded += row.refunded;
      if (row.kind === 'refund') refunds++;
      const date = clubDay(row.timestamp);
      salesByDay.set(date, (salesByDay.get(date) ?? 0) + row.sales);
    }
    sales += clubSales;
    clubTotals.push({ id: club.id, name: club.name, sales: clubSales, online: club.online,
      running: club.state.sessions.length, tables: club.state.tables.length, lastSync: club.lastSync, lastBackup: club.lastBackup });
    for (const log of club.state.logs) {
      const created = Date.parse(log.timestamp);
      if (created >= cutoff) continue;
      const value = bill(log, ledger.get(log.id) ?? []);
      due += value.due;
      if (value.due > 0) unpaidBills++;
      if (created < range.start) continue;
      const status = value.refunded > 0 ? (value.cash > 0 ? 'Part refunded' : 'Refunded') :
        value.due ? (value.cash > 0 ? 'Part paid' : 'Unpaid') : 'Paid';
      bills.push({ clubId: club.id, clubName: club.name, id: log.id, timestamp: log.timestamp, table: log.tableName,
        game: log.gameType, actor: log.loggedBy?.name ?? null, status, ...value });
    }
  }
  cash = collected - refunded;
  const width = Math.ceil((range.end - range.start) / DAY) > 31 ? 7 : 1;
  const series = [];
  for (let start = range.start; start < range.end; start += width * DAY) {
    const date = clubDay(start);
    const end = Math.min(range.end, start + width * DAY);
    let value = 0;
    for (let day = start; day < end; day += DAY) value += salesByDay.get(clubDay(day)) ?? 0;
    series.push({ date, last: clubDay(end - 1), sales: value });
  }
  bills.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp) || a.clubId.localeCompare(b.clubId) || a.id.localeCompare(b.id));
  clubTotals.sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
  return { range, sales, cash, collected, refunded, refunds, games, due, unpaidBills, priorSales, bills, clubTotals, series, bucketDays: width,
    running: clubTotals.reduce((sum, club) => sum + club.running, 0), tables: clubTotals.reduce((sum, club) => sum + club.tables, 0) };
}

export type OwnerReport = ReturnType<typeof buildOwnerReport>;
export function ownerReportCsv(report: OwnerReport) {
  const rows = [
    ['CueCloud Pro report', report.range.label, 'Asia/Karachi'],
    ['Net sales (PKR)', report.sales, 'Net cash (PKR)', report.cash, 'Outstanding as of period end (PKR)', report.due, 'Refunds (PKR)', report.refunded],
    ['Bill ID', 'Logged at (UTC)', 'Club', 'Table', 'Game', 'Logged by', 'Games', 'Net sales (PKR)', 'Collected (PKR)', 'Refunded (PKR)', 'Unpaid (PKR)', 'Status'],
    ...report.bills.map(row => [row.id, row.timestamp, row.clubName, row.table, row.game, row.actor ?? '', row.games, row.sales, row.collected, row.refunded, row.due, row.status]),
  ];
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
export const ownerPageSize = 25;
