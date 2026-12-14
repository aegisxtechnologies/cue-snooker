import { assertWithinLimit, ProError } from './entitlements';
import { requireEntitlement, type ProDeps } from './pro-service';

// Several clubs under one owner (Pro). Pure rules over a small store interface, like pro-service.ts,
// so the same code runs against Postgres, in tests and in the development-only phone preview.
// A club is never deleted: archiving hides it and keeps every record.

export interface ProClubRecord {
  id: string; ownerId: string; name: string; city: string; address: string;
  archivedAt: string | null; createdAt: string; cloudLinked?: boolean;
}
export interface ProClubDto { id: string; name: string; city: string; address: string; archived: boolean; createdAt: string; cloudLinked?: boolean }

export interface ProClubStore {
  list(ownerId: string): Promise<ProClubRecord[]>;
  /** The club with this id whoever owns it (ids are unique across owners). */
  find(id: string): Promise<ProClubRecord | null>;
  save(club: ProClubRecord): Promise<void>;
}
export interface ClubDeps extends ProDeps { clubs: ProClubStore }

export class InMemoryClubStore implements ProClubStore {
  rows = new Map<string, ProClubRecord>();
  async list(ownerId: string) { return [...this.rows.values()].filter(c => c.ownerId === ownerId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(c => ({ ...c })); }
  async find(id: string) { const row = this.rows.get(id); return row ? { ...row } : null; }
  async save(club: ProClubRecord) { this.rows.set(club.id, { ...club }); }
}

const ID = /^[A-Za-z0-9_-]{8,64}$/;
const toDto = (c: ProClubRecord): ProClubDto => ({ id: c.id, name: c.name, city: c.city, address: c.address, archived: !!c.archivedAt, createdAt: c.createdAt, ...(c.cloudLinked ? { cloudLinked: true } : {}) });

export function cleanClubInput(input: { name?: unknown; city?: unknown; address?: unknown }, partial = false) {
  const out: { name?: string; city?: string; address?: string } = {};
  if (!partial || input.name !== undefined) {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (name.length < 2 || name.length > 80) throw new ProError(400, 'INVALID_NAME', 'Enter the club name (2 to 80 characters).');
    out.name = name;
  }
  if (!partial || input.city !== undefined) {
    if (input.city !== undefined && typeof input.city !== 'string') throw new ProError(400, 'INVALID_CITY', 'Enter a city.');
    out.city = ((input.city as string | undefined) ?? '').trim().slice(0, 60);
  }
  if (!partial || input.address !== undefined) {
    if (input.address !== undefined && typeof input.address !== 'string') throw new ProError(400, 'INVALID_ADDRESS', 'Enter an address.');
    out.address = ((input.address as string | undefined) ?? '').trim().slice(0, 160);
  }
  return out;
}

const activeCount = (clubs: ProClubRecord[]) => clubs.filter(c => !c.archivedAt).length;

export async function listClubs(deps: ClubDeps, ownerId: string): Promise<ProClubDto[]> {
  await requireEntitlement(deps, ownerId, 'multi_club');
  return (await deps.clubs.list(ownerId)).map(toDto);
}

/**
 * Registers a club. The phone sends its own id, so registering the same club twice is harmless and
 * does not count twice against the plan. A new club past the plan limit is refused (HTTP 402).
 */
export async function createClub(deps: ClubDeps, ownerId: string, input: { id?: unknown; name?: unknown; city?: unknown; address?: unknown }): Promise<ProClubDto> {
  const entitlement = await requireEntitlement(deps, ownerId, 'multi_club');
  const fields = cleanClubInput(input);
  if (input.id !== undefined && (typeof input.id !== 'string' || !ID.test(input.id))) throw new ProError(400, 'INVALID_ID', 'That club id is not valid.');
  const id = (input.id as string | undefined) ?? crypto.randomUUID();
  const known = await deps.clubs.find(id);
  if (known) {
    if (known.ownerId !== ownerId) throw new ProError(409, 'CLUB_TAKEN', 'That club id is already in use.');
    return toDto(known);
  }
  const owned = await deps.clubs.list(ownerId);
  assertWithinLimit(entitlement, 'clubs', activeCount(owned));
  const club: ProClubRecord = { id, ownerId, name: fields.name!, city: fields.city ?? '', address: fields.address ?? '', archivedAt: null, createdAt: new Date(deps.now()).toISOString() };
  await deps.clubs.save(club);
  return toDto(club);
}

/** Edit name, city or address, and archive or restore. Never deletes. The last visible club cannot be archived. */
export async function updateClub(deps: ClubDeps, ownerId: string, id: string, input: { name?: unknown; city?: unknown; address?: unknown; archived?: unknown }): Promise<ProClubDto> {
  const entitlement = await requireEntitlement(deps, ownerId, 'multi_club');
  const club = await deps.clubs.find(id);
  if (!club || club.ownerId !== ownerId) throw new ProError(404, 'NOT_FOUND', 'That club was not found.');
  if (input.archived !== undefined && typeof input.archived !== 'boolean') throw new ProError(400, 'INVALID_ARCHIVE', 'Archive must be true or false.');
  const fields = cleanClubInput(input, true);
  const next: ProClubRecord = { ...club, ...fields };
  if (input.archived === true && !club.archivedAt) {
    const owned = await deps.clubs.list(ownerId);
    if (activeCount(owned) <= 1) throw new ProError(409, 'LAST_CLUB', 'Keep at least one club. Add another before archiving this one.');
    next.archivedAt = new Date(deps.now()).toISOString();
  } else if (input.archived === false && club.archivedAt) {
    assertWithinLimit(entitlement, 'clubs', activeCount(await deps.clubs.list(ownerId)));
    next.archivedAt = null;
  }
  await deps.clubs.save(next);
  return toDto(next);
}
