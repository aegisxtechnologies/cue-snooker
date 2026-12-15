import { appConfig, clubsBelow, offlineOver24h, recentProblems, validateAnnouncement, validateMinVersion, versionUsage, type Announcement, type Audience } from '../core/admin-health';
import { ProError } from '../core/entitlements';
import { adminClubRows } from './admin-clubs';
import { prisma } from './prisma';

const MIN_VERSION_KEY = 'minAppVersion';
const toAnnouncement = (row: { id: string; message: string; audience: string; city: string; createdAt: Date; endsAt: Date | null }): Announcement => ({
  id: row.id, message: row.message, audience: row.audience as Audience, city: row.city, createdAt: row.createdAt.toISOString(), endsAt: row.endsAt?.toISOString() ?? null });

/** Versions in use, sync problems, the version floor and recent announcements. Super admin only. */
export async function adminHealth(now = Date.now()) {
  const started = performance.now();
  const [devices, rows, setting, announcements] = await Promise.all([
    prisma.deviceSyncDevice.findMany({ where: { revoked: false, appVersion: { not: '' } }, select: { appVersion: true, club: { select: { id: true, websiteClubId: true, proClubId: true } } } }),
    adminClubRows(now),
    prisma.consoleSetting.findUnique({ where: { key: MIN_VERSION_KEY } }),
    prisma.consoleAnnouncement.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
  ]);
  let database: 'ok' | 'down' = 'ok';
  try { await prisma.$queryRawUnsafe('SELECT 1'); } catch { database = 'down'; }
  const latencyMs = Math.round(performance.now() - started);
  const usage = versionUsage(devices.map(device => ({ clubKey: device.club.websiteClubId ?? device.club.proClubId ?? device.club.id, appVersion: device.appVersion })));
  const minVersion = setting?.value ?? '';
  return {
    usage: { rows: usage.rows, total: usage.total, newest: usage.newest, newestShare: usage.newestShare },
    minVersion, clubsBelowFloor: minVersion ? clubsBelow(usage.byClub, minVersion) : 0,
    offline24h: offlineOver24h(rows, now), problems: recentProblems(rows),
    announcements: announcements.map(toAnnouncement).map(a => ({ ...a, active: !a.endsAt || Date.parse(a.endsAt) > now })),
    database, latencyMs, cities: [...new Set(rows.map(row => row.city).filter(Boolean))].sort(),
  };
}

export async function saveMinVersion(body: unknown, adminEmail: string) {
  const version = validateMinVersion(body);
  const message = version ? `Block app versions older than ${version}` : 'Removed the oldest allowed app version';
  await prisma.$transaction(async tx => {
    await tx.consoleSetting.upsert({ where: { key: MIN_VERSION_KEY }, create: { key: MIN_VERSION_KEY, value: version, updatedBy: adminEmail }, update: { value: version, updatedBy: adminEmail, updatedAt: new Date() } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'SET_MIN_VERSION', details: message } });
  });
  return { message };
}

export async function sendAnnouncement(body: unknown, adminEmail: string) {
  const input = validateAnnouncement(body);
  const who = input.audience === 'all' ? 'all clubs' : input.audience === 'pro' ? 'Pro clubs' : input.city;
  const message = `Announcement to ${who}: ${input.message.length > 80 ? input.message.slice(0, 77) + '...' : input.message}`;
  const row = await prisma.$transaction(async tx => {
    const created = await tx.consoleAnnouncement.create({ data: { ...input, createdBy: adminEmail } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'SEND_ANNOUNCEMENT', details: message } });
    return created;
  });
  return { id: row.id, message };
}

/** Stops showing an announcement. It stays in the list as ended. */
export async function endAnnouncement(body: unknown, adminEmail: string, now = Date.now()) {
  const id = (body as { id?: unknown } | null)?.id;
  if (typeof id !== 'string' || !id || id.length > 100) throw new ProError(400, 'INVALID_ID', 'Choose an announcement.');
  const ended = await prisma.consoleAnnouncement.updateMany({ where: { id, OR: [{ endsAt: null }, { endsAt: { gt: new Date(now) } }] }, data: { endsAt: new Date(now) } });
  if (!ended.count) throw new ProError(404, 'NOT_FOUND', 'That announcement is not running.');
  await prisma.auditLog.create({ data: { actorEmail: adminEmail, action: 'SEND_ANNOUNCEMENT', details: 'Ended an announcement' } });
  return { message: 'Ended' };
}

/** What the app reads at start-up. Public: only a version floor and messages meant for clubs. */
export async function loadAppConfig(input: { version: string; pro: boolean; city: string }, now = Date.now()) {
  const [setting, rows] = await Promise.all([
    prisma.consoleSetting.findUnique({ where: { key: MIN_VERSION_KEY } }),
    prisma.consoleAnnouncement.findMany({ where: { OR: [{ endsAt: null }, { endsAt: { gt: new Date(now) } }] }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);
  return appConfig({ minVersion: setting?.value ?? '', version: input.version, announcements: rows.map(toAnnouncement), club: { pro: input.pro, city: input.city }, now });
}
