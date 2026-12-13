import { GAME_TYPES } from '../../../src/lib/constants';
import type { ClubRepository } from './club-repository';

/** Key that records the two starter tables were added for this owner, so they are only ever added once. */
export const starterKey = (userId: string) => 'cue.starter.' + userId;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Two empty starter tables the first time an owner signs in on a club with no tables, no games and no
 * history. Rates stay at 0 until the owner sets them, so no price is ever invented. Uses the normal
 * settings save, so it is one ordinary settings event. Returns true when tables were added.
 */
export async function addStarterTables(repository: Pick<ClubRepository, 'read' | 'saveSettings'>, userId: string, store?: Store): Promise<boolean> {
  try {
    const memory = store ?? localStorage, key = starterKey(userId), data = repository.read();
    if (data.tables.length || data.logs.length || data.sessions.length || memory.getItem(key)) return false;
    const rates = Object.fromEntries(GAME_TYPES.map(game => [game, 0]));
    await repository.saveSettings([1, 2].map(n => ({ id: crypto.randomUUID(), name: 'Table ' + n, rates: { ...rates } })), data.durations);
    memory.setItem(key, '1');
    return true;
  } catch {
    return false; // The club still opens; the owner can add tables in Settings.
  }
}
