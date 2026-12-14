import { accountingReport, clubDay, movements } from './accounting';
import type { State } from './club-sync';

type Snapshot = Pick<State, 'logs' | 'ledger'> & { tables: { id: string; name: string }[] };

const pkr = (n: number) => 'PKR ' + Math.round(n).toLocaleString('en-PK');
const dayLabel = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Human label for a report range given its first and last club days (inclusive). */
export function rangeLabel(firstDay: string, lastDay: string) {
  return firstDay === lastDay ? dayLabel(firstDay) : dayLabel(firstDay) + ' – ' + dayLabel(lastDay);
}

/**
 * Plain-text club report for sharing to WhatsApp (or any chat). Uses the same accounting as
 * the on-screen report, so totals always match. Uses WhatsApp's *bold* markup, which shows
 * as plain asterisks elsewhere.
 */
export function reportShareText(input: { clubName: string; data: Snapshot; start: number; end: number; label: string; now?: number; sections?: { sales: boolean; tables: boolean } }) {
  const { clubName, data, start, end, label, sections = { sales: true, tables: true } } = input, now = input.now ?? Date.now();
  const report = accountingReport(data, start, end, now);
  const lines = [`*${clubName.trim() || 'Snooker club'}: report*`, label, ''];

  if (!report.rows.length && (sections.sales || sections.tables)) {
    lines.push('No games or payments recorded in this period.');
  }

  if (sections.sales && report.rows.length) {
    lines.push(`Games: ${report.games}`, `Sales: ${pkr(report.sales)}`, `Cash collected: ${pkr(report.cash)}`);
    if (report.due) lines.push(`Unpaid: ${pkr(report.due)}`);
    if (report.credit) lines.push(`Refund owed: ${pkr(report.credit)}`);
  }

  if (sections.tables && report.rows.length) {
    const tableIds = Array.from(new Set(report.rows.map(r => r.tableId)));
    lines.push('', '*By table*');
    for (const id of tableIds) {
      const r = accountingReport(data, start, end, now, id);
      if (!r.games && !r.sales && !r.cash) continue;
      const name = data.tables.find(t => t.id === id)?.name ?? report.rows.find(row => row.tableId === id)?.tableName ?? 'Removed table';
      lines.push(`• ${name}: ${r.games} ${r.games === 1 ? 'game' : 'games'} · ${pkr(r.sales)}`);
    }

    const cutoff = Math.min(end, now + 1);
    const byType = new Map<string, number>();
    for (const m of movements(data)) {
      const t = Date.parse(m.timestamp);
      if (t >= start && t < cutoff && m.games) byType.set(m.gameType, (byType.get(m.gameType) ?? 0) + m.games);
    }
    const types = Array.from(byType).filter(([, games]) => games > 0);
    if (types.length) {
      lines.push('', '*By game*');
      for (const [type, games] of types) lines.push(`• ${type}: ${games}`);
    }
  }
  lines.push('', `Sent from CueCloud · ${clubDay(now)}`);
  return lines.join('\n');
}
