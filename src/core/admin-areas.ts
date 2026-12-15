// Pure rules behind the owner console Areas (A5) and Map (A4) pages. No I/O.
import { recurringRevenue } from './admin-overview';
import type { AdminClubRecord, AdminClubRow } from './admin-clubs';
import { ProError, type Entitlement } from './entitlements';

/** Centres of the main cities, used to place a club that has no exact position yet. They are a convenience, not data about the club. */
export const CITY_CENTRES: Record<string, { lat: number; lng: number }> = {
  Karachi: { lat: 24.8607, lng: 67.0011 }, Lahore: { lat: 31.5204, lng: 74.3587 }, Rawalpindi: { lat: 33.5651, lng: 73.0169 },
  Islamabad: { lat: 33.6844, lng: 73.0479 }, Peshawar: { lat: 34.0151, lng: 71.5249 }, Faisalabad: { lat: 31.4504, lng: 73.1350 },
  Multan: { lat: 30.1575, lng: 71.5249 }, Quetta: { lat: 30.1798, lng: 66.9750 }, Hyderabad: { lat: 25.3960, lng: 68.3578 },
  Gujranwala: { lat: 32.1877, lng: 74.1945 }, Sialkot: { lat: 32.4945, lng: 74.5229 },
};
/** Positions outside Pakistan are refused: a mistyped sign or a swapped latitude and longitude would put a club in the sea. */
export const PAKISTAN_BOUNDS = { lat: [23, 38] as const, lng: [60, 78] as const };

/** A city as one spelling: a known city by its proper name, otherwise the typed name with tidy spacing and capitals. */
export function canonicalCity(raw: string): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const known = Object.keys(CITY_CENTRES).find(name => name.toLowerCase() === text.toLowerCase());
  return known ?? text.split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

// ---- Areas ---------------------------------------------------------------------------------------------------

export interface Territory { city: string; target: number; rep: string }
export interface Share { ownerId: string; city: string }
export interface AreaRow { city: string; clubs: number; mrrRs: number; rep: string; target: number; coverage: number | null }

/**
 * One row per city that has clubs or a saved target. MRR counts each paying owner once, in the city of their first club.
 * A Free owner who chose to share their area counts as a club when no other record of them exists.
 */
export function buildAreas(input: { clubs: readonly AdminClubRecord[]; entitlements: ReadonlyMap<string, Entitlement>; territories: readonly Territory[]; shares: readonly Share[] }): AreaRow[] {
  const cities = new Map<string, { clubs: number; mrrRs: number }>();
  const bump = (city: string, clubs: number, mrrRs: number) => { const row = cities.get(city) ?? { clubs: 0, mrrRs: 0 }; row.clubs += clubs; row.mrrRs += mrrRs; cities.set(city, row); };
  const owners = new Set<string>();
  for (const club of input.clubs) {
    const city = canonicalCity(club.city) || 'No city';
    let mrr = 0;
    if (club.ownerId && !owners.has(club.ownerId)) { mrr = recurringRevenue([input.entitlements.get(club.ownerId)].filter((e): e is Entitlement => !!e)).mrr; }
    if (club.ownerId) owners.add(club.ownerId);
    bump(city, 1, mrr);
  }
  for (const share of input.shares) if (!owners.has(share.ownerId)) { owners.add(share.ownerId); bump(canonicalCity(share.city) || 'No city', 1, 0); }
  const saved = new Map(input.territories.map(row => [canonicalCity(row.city), row]));
  const names = new Set([...cities.keys(), ...saved.keys()]);
  return [...names].map((city): AreaRow => {
    const counts = cities.get(city) ?? { clubs: 0, mrrRs: 0 }, territory = saved.get(city);
    const target = territory?.target ?? 0;
    return { city, clubs: counts.clubs, mrrRs: Math.round(counts.mrrRs), rep: territory?.rep ?? '', target, coverage: target > 0 ? Math.min(1, counts.clubs / target) : null };
  }).sort((a, b) => b.clubs - a.clubs || a.city.localeCompare(b.city));
}

/** Checks `{ city, target, rep }` from the console. */
export function validateTerritory(body: unknown): Territory {
  const value = body as { city?: unknown; target?: unknown; rep?: unknown } | null;
  if (!value || typeof value !== 'object') throw new ProError(400, 'INVALID_TERRITORY', 'Send a city, a target and a rep.');
  const city = typeof value.city === 'string' ? canonicalCity(value.city) : '';
  if (city.length < 2 || city.length > 60 || /[\u0000-\u001f<>]/.test(city)) throw new ProError(400, 'INVALID_CITY', 'Enter a city name of 2 to 60 characters.');
  const target = value.target;
  if (typeof target !== 'number' || !Number.isInteger(target) || target < 0 || target > 100_000) throw new ProError(400, 'INVALID_TARGET', 'The target must be a whole number from 0 to 100,000.');
  const rep = typeof value.rep === 'string' ? value.rep.replace(/\s+/g, ' ').trim() : '';
  if (rep.length > 60 || /[\u0000-\u001f<>]/.test(rep)) throw new ProError(400, 'INVALID_REP', 'The sales rep name can be at most 60 characters.');
  return { city, target, rep };
}
export const describeTerritory = (row: Territory) => `Set ${row.city}: target ${row.target}${row.rep ? ', rep ' + row.rep : ', no rep'}`;

// ---- Map -----------------------------------------------------------------------------------------------------

export const PIN_FILTERS = ['all', 'pro', 'trial', 'free', 'at_risk'] as const;
export type PinFilter = typeof PIN_FILTERS[number];
export type PinKind = Exclude<PinFilter, 'all'>;
export const KIND_LABEL: Record<PinKind, string> = { pro: 'Pro, healthy', trial: 'Trial', free: 'Free', at_risk: 'At risk' };
export const KIND_COLOUR: Record<PinKind, string> = { pro: '#2fcb5e', trial: '#f2b84b', free: '#86b7f2', at_risk: '#f0846c' };
export interface Location { lat: number; lng: number; area: string }
export interface Pin {
  key: string; name: string; city: string; area: string; lat: number; lng: number; approximate: boolean; kind: PinKind;
  href: string | null; salesToday: number | null;
}

/** At risk wins over the plan, then trial, then Free; every other Pro club is one pin kind. */
export function pinKind(row: Pick<AdminClubRow, 'category' | 'health'>): PinKind {
  if (row.health?.status === 'at_risk') return 'at_risk';
  if (row.category === 'trial') return 'trial';
  if (row.category === 'free') return 'free';
  return 'pro';
}

export interface MapResult { pins: Pin[]; unplaced: { key: string; name: string; city: string }[] }
/**
 * A club with a saved position is placed exactly. Otherwise it sits on its city's centre and is marked approximate, and a
 * club in no known city is listed as not placed. Shared Free owners are placed by what they shared.
 */
export function buildMap(input: { rows: readonly AdminClubRow[]; locations: ReadonlyMap<string, Location>; shares: readonly (Share & { name: string; area: string; lat: number | null; lng: number | null })[]; knownOwners: ReadonlySet<string> }): MapResult {
  const pins: Pin[] = [], unplaced: MapResult['unplaced'] = [];
  for (const row of input.rows) {
    const city = canonicalCity(row.city), saved = input.locations.get(row.id), centre = CITY_CENTRES[city];
    const place = saved ?? (centre ? { ...centre, area: '' } : null);
    if (!place) { unplaced.push({ key: row.id, name: row.name, city }); continue; }
    pins.push({ key: row.id, name: row.name, city, area: saved?.area ?? '', lat: place.lat, lng: place.lng, approximate: !saved, kind: pinKind(row), href: '/admin/clubs/' + row.id, salesToday: row.salesToday });
  }
  for (const share of input.shares) {
    if (input.knownOwners.has(share.ownerId)) continue;
    const city = canonicalCity(share.city);
    const exact = share.lat !== null && share.lng !== null ? { lat: share.lat, lng: share.lng } : null, centre = exact ?? CITY_CENTRES[city];
    if (!centre) continue;
    pins.push({ key: 'owner-' + share.ownerId, name: share.name || 'Free club', city, area: share.area, lat: centre.lat, lng: centre.lng, approximate: !exact, kind: 'free', href: null, salesToday: null });
  }
  return { pins, unplaced };
}

export const filterPins = (pins: readonly Pin[], filter: PinFilter, city: string) =>
  pins.filter(pin => (filter === 'all' || pin.kind === filter) && (!city || pin.city === city));

export interface AreaGroup { area: string; clubs: number; salesToday: number | null }
/** The areas of one city with how many clubs each holds, and today's sales when any club in the area reports them. */
export function areaGroups(pins: readonly Pin[], city: string): AreaGroup[] {
  const groups = new Map<string, AreaGroup>();
  for (const pin of pins) {
    if (pin.city !== city) continue;
    const name = pin.area || 'Not set';
    const group = groups.get(name) ?? { area: name, clubs: 0, salesToday: null };
    group.clubs++;
    if (pin.salesToday !== null) group.salesToday = (group.salesToday ?? 0) + pin.salesToday;
    groups.set(name, group);
  }
  return [...groups.values()].sort((a, b) => b.clubs - a.clubs || a.area.localeCompare(b.area));
}

/** Checks `{ clubKey, lat, lng, area }` from the console. */
export function validateLocation(body: unknown): { clubKey: string; lat: number; lng: number; area: string } {
  const value = body as { clubKey?: unknown; lat?: unknown; lng?: unknown; area?: unknown } | null;
  if (!value || typeof value !== 'object' || typeof value.clubKey !== 'string' || !value.clubKey || value.clubKey.length > 100) throw new ProError(400, 'INVALID_LOCATION', 'Choose a club.');
  const { lat, lng } = value;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) throw new ProError(400, 'INVALID_LOCATION', 'Enter the latitude and longitude as numbers.');
  if (lat < PAKISTAN_BOUNDS.lat[0] || lat > PAKISTAN_BOUNDS.lat[1] || lng < PAKISTAN_BOUNDS.lng[0] || lng > PAKISTAN_BOUNDS.lng[1]) {
    throw new ProError(400, 'OUTSIDE_PAKISTAN', 'That position is outside Pakistan. Latitude comes first (about 24 to 37), then longitude (about 61 to 77).');
  }
  const area = typeof value.area === 'string' ? value.area.replace(/\s+/g, ' ').trim() : '';
  if (area.length > 60 || /[\u0000-\u001f<>]/.test(area)) throw new ProError(400, 'INVALID_AREA', 'The area name can be at most 60 characters.');
  return { clubKey: value.clubKey, lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, area };
}

export function parseMapQuery(params: URLSearchParams): { filter: PinFilter; city: string } {
  const filter = params.get('plan');
  return { filter: (PIN_FILTERS as readonly string[]).includes(filter ?? '') ? (filter as PinFilter) : 'all', city: canonicalCity(params.get('city') ?? '') };
}
