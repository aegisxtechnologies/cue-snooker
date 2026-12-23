import { areaGroups, buildAreas, buildMap, describeTerritory, filterPins, PIN_FILTERS, validateLocation, validateTerritory, canonicalCity, type Location, type PinFilter } from '../core/admin-areas';
import { adminClubContext, buildClubRows } from '../core/admin-clubs';
import { ProError } from '../core/entitlements';
import { loadClubRecords } from './admin-clubs';
import { loadSubscriptionData } from './admin-plans';
import { prisma } from './prisma';

const sharedOwners = () => prisma.ownerShare.findMany({ where: { shareUsage: true }, select: { ownerSupabaseId: true, clubName: true, city: true, area: true, lat: true, lng: true } });

/** Clubs and income per city with each city's target and rep. Super admin only. */
export async function adminAreas(now = Date.now()) {
  const [records, subscriptions, territories, shares] = await Promise.all([loadClubRecords({ withState: false }), loadSubscriptionData(), prisma.consoleTerritory.findMany(), sharedOwners()]);
  const context = adminClubContext(subscriptions.records, subscriptions.plans, now);
  const rows = buildAreas({ clubs: records, entitlements: context.entitlements, territories, shares: shares.map(share => ({ ownerId: share.ownerSupabaseId, city: share.city })) });
  return { rows, totals: { clubs: rows.reduce((sum, row) => sum + row.clubs, 0), mrrRs: rows.reduce((sum, row) => sum + row.mrrRs, 0), target: rows.reduce((sum, row) => sum + row.target, 0) } };
}

export async function saveTerritory(body: unknown, adminEmail: string) {
  const row = validateTerritory(body);
  const message = describeTerritory(row);
  await prisma.$transaction(async tx => {
    await tx.consoleTerritory.upsert({ where: { city: row.city }, create: { ...row, updatedBy: adminEmail }, update: { target: row.target, rep: row.rep, updatedBy: adminEmail, updatedAt: new Date() } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_TERRITORY', details: message } });
  });
  return { message };
}

/** Pins for the Map page, with counts for the filter chips and the areas of the chosen city. Super admin only. */
export async function adminMap(query: { filter: PinFilter; city: string }, now = Date.now()) {
  const [records, subscriptions, locations, shares] = await Promise.all([loadClubRecords(), loadSubscriptionData(), prisma.clubLocation.findMany(), sharedOwners()]);
  const rows = buildClubRows(records, adminClubContext(subscriptions.records, subscriptions.plans, now));
  const saved = new Map<string, Location>(locations.map(row => [row.clubKey, { lat: row.lat, lng: row.lng, area: row.area }]));
  const knownOwners = new Set(records.map(club => club.ownerId).filter((id): id is string => !!id));
  const all = buildMap({ rows, locations: saved, knownOwners,
    shares: shares.map(share => ({ ownerId: share.ownerSupabaseId, city: share.city, name: share.clubName, area: share.area, lat: share.lat, lng: share.lng })) });
  const counts = Object.fromEntries(PIN_FILTERS.map(filter => [filter, filterPins(all.pins, filter, '').length])) as Record<PinFilter, number>;
  const cityCounts = new Map<string, number>();
  for (const pin of all.pins) cityCounts.set(pin.city, (cityCounts.get(pin.city) ?? 0) + 1);
  const cities = [...cityCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([city, clubs]) => ({ city, clubs }));
  const chosen = query.city || cities[0]?.city || '';
  return {
    pins: filterPins(all.pins, query.filter, query.city), counts, cities, unplaced: all.unplaced, chosenCity: chosen,
    areas: chosen ? areaGroups(filterPins(all.pins, query.filter, ''), chosen) : [],
    clubChoices: rows.map(row => ({ key: row.id, name: row.name, city: canonicalCity(row.city), located: saved.has(row.id) })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Saves a club's position and area, with an audit row. The club must exist. */
export async function saveLocation(body: unknown, adminEmail: string) {
  const location = validateLocation(body);
  const records = await loadClubRecords({ withState: false });
  const club = records.find(row => row.id === location.clubKey);
  if (!club) throw new ProError(404, 'CLUB_NOT_FOUND', 'That club was not found.');
  const message = `Set position for ${club.name}${location.area ? ' (' + location.area + ')' : ''}`;
  await prisma.$transaction(async tx => {
    await tx.clubLocation.upsert({ where: { clubKey: location.clubKey }, create: { ...location, source: 'admin', updatedBy: adminEmail },
      update: { lat: location.lat, lng: location.lng, area: location.area, source: 'admin', updatedBy: adminEmail, updatedAt: new Date() } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'SET_LOCATION', details: message, targetClubId: club.source === 'website' ? club.id : null } });
  });
  return { message };
}
