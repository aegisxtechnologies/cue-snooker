// Small per-club figures saved next to the cloud copy whenever it changes, so owner console pages never read a club's
// whole bill history. Pure: no I/O.
import { clubDay, dayStart, movements } from './accounting';
import type { State } from './club-sync';

const DAY = 86_400_000;
/** Club days kept per club, counting back from the day the figures were made. The longest console chart is 14 days. */
export const STATS_DAYS = 14;

export interface ClubStats {
  /** Revision of the cloud copy these figures came from. Figures for any other revision are stale and must not be used. */
  revision: number;
  tables: number;
  bills: number;
  /** Time of the latest bill as stored on it, or null before the first bill. */
  lastBillAt: string | null;
  /**
   * Bills logged and net sales (the same movements the accounting report sums) per club day (Karachi), from
   * STATS_DAYS - 1 days before the figures were made onward. Days with nothing are left out.
   */
  days: Record<string, { bills: number; sales: number }>;
}

export function clubStats(state: Pick<State, 'tables' | 'logs' | 'ledger'>, revision: number, now: number): ClubStats {
  const from = dayStart(clubDay(now)) - (STATS_DAYS - 1) * DAY;
  const days: ClubStats['days'] = {};
  const day = (at: number) => (days[clubDay(at)] ??= { bills: 0, sales: 0 });
  let latest = -Infinity, lastBillAt: string | null = null;
  for (const log of state.logs) {
    const at = Date.parse(log.timestamp);
    if (at > latest) { latest = at; lastBillAt = log.timestamp; }
    if (at >= from) day(at).bills++;
  }
  for (const movement of movements(state)) {
    const at = Date.parse(movement.timestamp);
    if (at >= from) day(at).sales += movement.sales;
  }
  return { revision, tables: state.tables.length, bills: state.logs.length, lastBillAt, days };
}

/** Bills on each of the last `days` club days ending today, oldest first. Works for up to STATS_DAYS days. */
export function billsByDay(stats: ClubStats | null, days: number, now: number) {
  const today = dayStart(clubDay(now));
  return Array.from({ length: days }, (_, i) => {
    const date = clubDay(today - (days - 1 - i) * DAY);
    return { date, bills: stats?.days[date]?.bills ?? 0 };
  });
}

/** Net sales on today's club day. */
export const salesToday = (stats: ClubStats, now: number) => stats.days[clubDay(now)]?.sales ?? 0;

/** Reads a stored value back, or null when it is missing, malformed or from another revision. */
export function currentStats(value: unknown, revision: number): ClubStats | null {
  const stats = value as ClubStats | null;
  return stats && typeof stats === 'object' && stats.revision === revision && typeof stats.days === 'object' && stats.days ? stats : null;
}
