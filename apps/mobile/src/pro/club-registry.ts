// The list of clubs an owner runs on this phone. Each club has its own database (cue_club_<id>), so a
// bill, a table or a rate can never leak from one club into another. The first club keeps the original
// database (cue_club_v1) and is only listed here, never moved or copied. Nothing is ever deleted:
// archiving only hides a club. Plain functions over a storage object, so the rules are tested without a phone.
import { clubRegistryKey, DEFAULT_CLUB_DB } from '../pro-gate';

export interface RegistryClub {
  id: string; name: string; city: string; address: string;
  /** SQLite database that holds this club's data. */
  dbName: string; createdAt: string; archivedAt: string | null;
}
type Reader = Pick<Storage, 'getItem'>;
type Store = Reader & Pick<Storage, 'setItem'>;
const local = (): Store => localStorage;

export class RegistryError extends Error {
  constructor(public code: 'LIMIT_REACHED' | 'LAST_CLUB' | 'CURRENT_CLUB' | 'NOT_FOUND' | 'INVALID_NAME', message: string) { super(message); }
}

export const dbNameFor = (id: string) => 'cue_club_' + id.replace(/[^A-Za-z0-9]/g, '_');
const activeOf = (clubs: RegistryClub[]) => clubs.filter(c => !c.archivedAt);

export function readClubs(ownerId: string, store: Reader = local()): RegistryClub[] {
  try {
    const value = JSON.parse(store.getItem(clubRegistryKey(ownerId)) ?? 'null') as { clubs?: RegistryClub[] } | null;
    return Array.isArray(value?.clubs) ? value!.clubs.filter(c => c && typeof c.id === 'string' && typeof c.dbName === 'string') : [];
  } catch { return []; }
}
function write(ownerId: string, clubs: RegistryClub[], store: Store) { store.setItem(clubRegistryKey(ownerId), JSON.stringify({ clubs })); }

/** The club that is open right now (the original database on a phone that has only ever had one), listed once. Safe to call every time. */
export function ensureFirstClub(ownerId: string, profile: { name: string; city: string; address: string }, now: number, store: Store = local(), openDb: string = DEFAULT_CLUB_DB): RegistryClub[] {
  const clubs = readClubs(ownerId, store);
  if (clubs.length) return clubs;
  const first: RegistryClub = { id: crypto.randomUUID(), name: profile.name, city: profile.city, address: profile.address, dbName: openDb, createdAt: new Date(now).toISOString(), archivedAt: null };
  write(ownerId, [first], store);
  return [first];
}

export function cleanName(name: string) {
  const value = name.trim();
  if (value.length < 2 || value.length > 80) throw new RegistryError('INVALID_NAME', 'Enter the club name (2 to 80 characters).');
  return value;
}

/** Adds a club. `limit` is the plan's club limit from the cached entitlement; the server enforces it too. */
export function addClub(ownerId: string, input: { id?: string; name: string; city: string; address: string }, limit: number, now: number, store: Store = local()): RegistryClub {
  const clubs = readClubs(ownerId, store);
  if (activeOf(clubs).length >= limit) throw new RegistryError('LIMIT_REACHED', `Your plan allows ${limit} clubs.`);
  const id = input.id ?? crypto.randomUUID();
  const club: RegistryClub = { id, name: cleanName(input.name), city: input.city.trim().slice(0, 60), address: input.address.trim().slice(0, 160), dbName: dbNameFor(id), createdAt: new Date(now).toISOString(), archivedAt: null };
  write(ownerId, [...clubs, club], store);
  return club;
}

export function editClub(ownerId: string, id: string, input: { name: string; city: string; address: string }, store: Store = local()): RegistryClub {
  const clubs = readClubs(ownerId, store), club = clubs.find(c => c.id === id);
  if (!club) throw new RegistryError('NOT_FOUND', 'That club was not found.');
  const next = { ...club, name: cleanName(input.name), city: input.city.trim().slice(0, 60), address: input.address.trim().slice(0, 160) };
  write(ownerId, clubs.map(c => c.id === id ? next : c), store);
  return next;
}

/** Hide or restore a club. Never deletes. The club you are using, and the last visible club, cannot be archived. */
export function setArchived(ownerId: string, id: string, archived: boolean, ctx: { currentId: string | null; limit: number; now: number }, store: Store = local()): RegistryClub {
  const clubs = readClubs(ownerId, store), club = clubs.find(c => c.id === id);
  if (!club) throw new RegistryError('NOT_FOUND', 'That club was not found.');
  if (archived && !club.archivedAt) {
    if (id === ctx.currentId) throw new RegistryError('CURRENT_CLUB', 'Switch to another club before archiving this one.');
    if (activeOf(clubs).length <= 1) throw new RegistryError('LAST_CLUB', 'Keep at least one club. Add another before archiving this one.');
  }
  if (!archived && club.archivedAt && activeOf(clubs).length >= ctx.limit) throw new RegistryError('LIMIT_REACHED', `Your plan allows ${ctx.limit} clubs.`);
  const next = { ...club, archivedAt: archived ? new Date(ctx.now).toISOString() : null };
  write(ownerId, clubs.map(c => c.id === id ? next : c), store);
  return next;
}

/** The open club keeps its name, city and address in its own record (Club settings edits that). Keep the list in step with it. */
export function syncCurrent(ownerId: string, clubs: RegistryClub[], openDb: string, profile: { name: string; city: string; address: string }, store: Store = local()): RegistryClub[] {
  const current = clubs.find(c => c.dbName === openDb);
  if (!current || (current.name === profile.name && current.city === profile.city && current.address === profile.address)) return clubs;
  const next = clubs.map(c => c.id === current.id ? { ...c, ...profile } : c);
  write(ownerId, next, store);
  return next;
}

/** The club whose database is open right now. */
export const currentClub = (clubs: RegistryClub[], openDb: string) => clubs.find(c => c.dbName === openDb) ?? null;
export const visibleClubs = activeOf;
