import type { ClubContext } from './auth';
import type { GameType } from './constants';
import { getCachedLogs, getCachedTables } from './queries';
import { readSynced, webClub } from './web-club';
import { webLogRows, webTables } from '../core/web-club-view';

export interface PageTable { id: string; name: string; rates: Record<string, number> }
export interface PageLog { id: string; tableId: string; tableName: string; gameType: GameType; gamesCount: number; cashAmount: number; timestamp: string }

export type ClubPageData =
  | { mode: 'paused' }
  | { mode: 'legacy' | 'synced'; tables: PageTable[]; logs: PageLog[]; durations?: Record<string, number>;
      /** Set when the owner opened one of their extra clubs on the Clubs page: its own name and city. */
      extra?: { name: string; city: string } };

/**
 * Tables and bills for the Dashboard, Log, Reports and Settings pages. A Pro owner reads the club the phones sync with;
 * everyone else reads the website's own data. Both come back in the same shape, so the screens do not care which it was.
 */
export async function loadClubPageData(context: ClubContext): Promise<ClubPageData> {
  const web = await webClub(context);
  if (web.mode === 'paused') return { mode: 'paused' };
  if (web.mode === 'synced') {
    const { state } = await readSynced(web);
    return {
      mode: 'synced',
      tables: webTables(state).map(t => ({ id: t.id, name: t.name, rates: t.rates })),
      logs: webLogRows(state) as PageLog[],
      durations: state.durations,
      ...(web.extra ? { extra: { name: web.extra.name, city: web.extra.city } } : {}),
    };
  }
  const [tables, logs] = await Promise.all([getCachedTables(context.clubId), getCachedLogs(context.clubId)]);
  return {
    mode: 'legacy',
    tables: tables.map(t => ({ id: t.id, name: t.name, rates: (t.rates ?? {}) as Record<string, number> })),
    logs: logs.map(l => ({
      id: l.id, tableId: l.tableId, tableName: l.table.name, gameType: l.gameType as GameType,
      gamesCount: l.gamesCount, cashAmount: l.cashAmount, timestamp: new Date(l.loggedAt).toISOString(),
    })),
  };
}
