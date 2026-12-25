import type { Event } from '../core/club-sync';
import type { Prisma } from '../generated/client';
import { accessAudit } from './access-audit';

// A sync conflict lives on the phone: the server refuses a change that was made against an older copy of the club, and the phone keeps
// it until the owner compares it with the cloud copy on that phone (Devices > Review changes). The server leaves a trail so the owner
// can see from the website which phones have changes waiting, and what earlier reviews decided. No change contents are stored here.

export const CONFLICT_DETECTED = 'conflict.detected';
export const CONFLICT_REVIEWED = 'conflict.reviewed';

/** One trail row per refused change (the phone retries the same change, so repeats are skipped). */
export async function noteConflict(tx: Prisma.TransactionClient, clubId: string, deviceId: string, actorId: string | null, event: Event, revision: number) {
  if (typeof event?.id !== 'string' || !event.id || event.id.length > 100) return;
  const seen = await tx.deviceSyncAccessAudit.findFirst({ where: { clubId, action: CONFLICT_DETECTED, deviceId, targetId: event.id }, select: { id: true } });
  if (seen) return;
  const kind = typeof event.operation?.kind === 'string' ? event.operation.kind.slice(0, 20) : 'change';
  await accessAudit(tx, clubId, actorId, deviceId, CONFLICT_DETECTED, event.id, { kind, baseRevision: event.baseRevision, revision });
}

export interface WaitingPhone { deviceId: string; name: string; signedOut: boolean; count: number; since: string; kinds: string[] }
export interface ConflictReviewRow { id: string; at: string; phone: string; reviewer: string; reason: string; keptPhone: number; keptCloud: number }
export interface ClubConflicts { waiting: WaitingPhone[]; reviews: ConflictReviewRow[] }

const WINDOW_DAYS = 60;
const phoneName = (device: { name: string; model: string } | undefined) => device?.name || device?.model || 'A phone';
const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);

/**
 * Phones with refused changes not yet sorted out, and the latest reviews. A refused change is settled once the server has it
 * (a receipt for its id) or the same phone has recorded a review since.
 */
export async function clubConflicts(db: Prisma.TransactionClient, clubId: string, now = Date.now()): Promise<ClubConflicts> {
  const from = new Date(now - WINDOW_DAYS * 86_400_000);
  const [detected, reviewsSince, latest] = await Promise.all([
    db.deviceSyncAccessAudit.findMany({ where: { clubId, action: CONFLICT_DETECTED, createdAt: { gte: from } }, orderBy: { createdAt: 'asc' }, take: 500, select: { deviceId: true, targetId: true, createdAt: true, details: true } }),
    db.deviceSyncAccessAudit.findMany({ where: { clubId, action: CONFLICT_REVIEWED, createdAt: { gte: from } }, select: { deviceId: true, createdAt: true } }),
    db.deviceSyncAccessAudit.findMany({ where: { clubId, action: CONFLICT_REVIEWED }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 20, select: { id: true, deviceId: true, actorId: true, createdAt: true, details: true } }),
  ]);
  const ids = detected.map(row => row.targetId).filter((id): id is string => !!id);
  const received = new Set(ids.length ? (await db.deviceSyncReceipt.findMany({ where: { clubId, eventId: { in: ids } }, select: { eventId: true } })).map(row => row.eventId) : []);
  const lastReview = new Map<string, number>();
  for (const row of reviewsSince) if (row.deviceId) lastReview.set(row.deviceId, Math.max(lastReview.get(row.deviceId) ?? 0, row.createdAt.getTime()));
  const open = new Map<string, { count: number; since: Date; kinds: Set<string> }>();
  for (const row of detected) {
    if (!row.deviceId || !row.targetId || received.has(row.targetId)) continue;
    if ((lastReview.get(row.deviceId) ?? 0) >= row.createdAt.getTime()) continue;
    const entry = open.get(row.deviceId) ?? { count: 0, since: row.createdAt, kinds: new Set<string>() };
    entry.count++;
    const kind = (row.details as { kind?: unknown } | null)?.kind;
    if (typeof kind === 'string') entry.kinds.add(kind);
    open.set(row.deviceId, entry);
  }
  const deviceIds = [...new Set([...open.keys(), ...latest.map(row => row.deviceId).filter((id): id is string => !!id)])];
  const devices = new Map((deviceIds.length ? await db.deviceSyncDevice.findMany({ where: { id: { in: deviceIds }, clubId }, select: { id: true, name: true, model: true, revoked: true } }) : []).map(d => [d.id, d]));
  const actorIds = [...new Set(latest.map(row => row.actorId).filter((id): id is string => !!id))];
  const staff = new Map((actorIds.length ? await db.deviceSyncStaff.findMany({ where: { id: { in: actorIds }, clubId }, select: { id: true, name: true } }) : []).map(s => [s.id, s.name]));
  return {
    waiting: [...open.entries()].map(([deviceId, entry]) => ({
      deviceId, name: phoneName(devices.get(deviceId)), signedOut: !!devices.get(deviceId)?.revoked,
      count: entry.count, since: entry.since.toISOString(), kinds: [...entry.kinds],
    })).sort((a, b) => a.since.localeCompare(b.since)),
    reviews: latest.map(row => {
      const details = (row.details ?? {}) as { reason?: unknown; retriedIds?: unknown; archivedIds?: unknown };
      return {
        id: row.id, at: row.createdAt.toISOString(), phone: phoneName(row.deviceId ? devices.get(row.deviceId) : undefined),
        reviewer: (row.actorId && staff.get(row.actorId)) || 'Owner', reason: typeof details.reason === 'string' ? details.reason : '',
        keptPhone: count(details.retriedIds), keptCloud: count(details.archivedIds),
      };
    }),
  };
}
