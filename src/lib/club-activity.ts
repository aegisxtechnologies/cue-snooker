import type { Prisma } from '../generated/client';
import { activityLabel, activitySummary, type ClubActivity } from '../core/club-activity';
import { isWebDevice } from '../core/web-club-view';

const PAGE = 50;

/** One page of the club's audit trail, newest first. `before` is the id of the last row of the previous page. */
export async function clubActivity(db: Prisma.TransactionClient, clubId: string, before?: string | null): Promise<ClubActivity> {
  if (before && !await db.deviceSyncAccessAudit.findFirst({ where: { id: before, clubId }, select: { id: true } })) return { entries: [], hasMore: false, last: null };
  const rows = await db.deviceSyncAccessAudit.findMany({
    where: { clubId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: PAGE + 1,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
  });
  const page = rows.slice(0, PAGE);
  const personIds = [...new Set(page.flatMap(row => [row.actorId, row.targetId]).filter((id): id is string => !!id))];
  const deviceIds = [...new Set(page.map(row => row.deviceId).filter((id): id is string => !!id))];
  const [staff, devices] = await Promise.all([
    personIds.length ? db.deviceSyncStaff.findMany({ where: { id: { in: personIds }, clubId }, select: { id: true, name: true } }) : [],
    deviceIds.length ? db.deviceSyncDevice.findMany({ where: { id: { in: deviceIds }, clubId }, select: { id: true, name: true, model: true } }) : [],
  ]);
  const people = new Map(staff.map(row => [row.id, row.name]));
  const phones = new Map(devices.map(row => [row.id, row.name || row.model || 'A phone']));
  return {
    entries: page.map(row => ({
      id: row.id,
      at: row.createdAt.toISOString(),
      label: activityLabel(row.action),
      by: (row.actorId && people.get(row.actorId)) || (row.actorId ? 'Someone who has since left' : 'Not signed in'),
      // A change made on the website carries the website's own device id: it names no phone.
      phone: row.deviceId && !isWebDevice(row.deviceId) ? phones.get(row.deviceId) ?? 'A phone' : null,
      // A staff account the row is about; the id of a change or a record is not a name, so it is left out.
      subject: (row.targetId && people.get(row.targetId)) || null,
      summary: activitySummary(row.details),
    })),
    hasMore: rows.length > PAGE,
    last: page.length ? page[page.length - 1].id : null,
  };
}
