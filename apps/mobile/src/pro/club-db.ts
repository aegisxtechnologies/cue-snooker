// Jobs on a club database other than the one that is open: read its totals, create it, rename it.
// Each job opens the database, does one thing and closes it again. Never call these with the open club's database.
import { accountingReport, periodRange, type Period } from '../../../../src/core/accounting';
import type { State } from '../../../../src/core/club-sync';
import { DurableClubRepository, type LocalAccount } from '../durable-club';
import { secretsFor } from '../secure-secrets';
import { withDatabase } from '../sqlite-store';
import type { ClubSnapshot } from '../club-repository';
import type { RegistryClub } from './club-registry';

export interface ClubTotals { tables: number; running: number; sales: number; games: number; unpaid: number }
export type OverviewRange = 'today' | 'week' | 'month';
const PERIOD: Record<OverviewRange, Period> = { today: 'daily', week: 'weekly', month: 'monthly' };

/** Sales, games and unpaid for a club's saved data over the range. Pure: used for the open club and for the others. */
export function totalsOf(state: Pick<State, 'tables' | 'sessions' | 'logs' | 'ledger'>, range: OverviewRange, now: number): ClubTotals {
  const p = periodRange(PERIOD[range], now);
  const report = accountingReport(state, p.start, p.end, now);
  return { tables: state.tables.length, running: state.sessions.length, sales: report.sales, games: report.games, unpaid: report.due };
}
export const totalsOfSnapshot = (data: ClubSnapshot, range: OverviewRange, now: number) => totalsOf(data as unknown as State, range, now);

/** Reads a club's saved state straight from its checkpoint row. Nothing is opened for writing. */
export async function readClubState(dbName: string): Promise<State | null> {
  return withDatabase(dbName, async db => {
    try {
      const rows = await db.query('SELECT value FROM cue_checkpoint WHERE id=1');
      const value = rows.values?.[0]?.value;
      return value ? (JSON.parse(String(value)) as { state: State }).state : null;
    } catch { return null; } // a club that was never opened has no checkpoint yet
  });
}

/** Saved state of every club in the list. The open club uses what is already in memory; the others are read one at a time. */
export async function loadClubStates(clubs: RegistryClub[], openDb: string, open: State): Promise<Record<string, State | null>> {
  const result: Record<string, State | null> = {};
  for (const club of clubs) result[club.id] = club.dbName === openDb ? open : await readClubState(club.dbName).catch(() => null);
  return result;
}

export interface NewClubSetup {
  account: LocalAccount;
  /** Tables and rates to copy. Bills, history and the day's totals are never part of this. */
  copyFrom?: ClubSnapshot;
}

/** Creates the new club's database with the owner signed in, and optionally the tables and rates of another club. */
export async function createClubDb(dbName: string, setup: NewClubSetup): Promise<void> {
  await withDatabase(dbName, async db => {
    const repository = await new DurableClubRepository(db, undefined, undefined, secretsFor(dbName)).open();
    await repository.setAccount(setup.account);
    if (setup.copyFrom) {
      const tables = setup.copyFrom.tables.map(t => ({ id: crypto.randomUUID(), name: t.name, rates: { ...t.rates } }));
      if (tables.length) await repository.saveSettings(tables, { ...setup.copyFrom.durations });
    }
  });
}

/** Writes a name, city and address into another club's own record, so it matches the list when that club opens. */
export async function renameClubDb(dbName: string, profile: { clubName: string; city: string; address: string }): Promise<void> {
  await withDatabase(dbName, async db => {
    const repository = await new DurableClubRepository(db, undefined, undefined, secretsFor(dbName)).open();
    await repository.updateProfile(profile);
  });
}
