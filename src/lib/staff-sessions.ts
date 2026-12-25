import type { DeviceSyncClub, DeviceSyncStaff, Prisma } from '../generated/client';
import { accessAudit } from './access-audit';
import { AccessError } from './staff-auth';

export interface StaffSessionRow { id: string; phone: string; since: string; expires: string }

/** Where one staff member is signed in right now: each phone with a live session (not revoked, not expired, not from before a credential change). */
export async function listStaffSessions(tx: Prisma.TransactionClient, club: DeviceSyncClub, staffId: unknown): Promise<{ sessions: StaffSessionRow[] }> {
  const target = typeof staffId === 'string' && staffId.length > 0 && staffId.length <= 100
    ? await tx.deviceSyncStaff.findFirst({ where: { id: staffId, clubId: club.id } }) : null;
  if (!target) throw new AccessError(404, 'NOT_FOUND', 'Staff member was not found.');
  const rows = await tx.deviceSyncStaffSession.findMany({
    where: { staffId: target.id, revoked: false, authVersion: target.authVersion, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, deviceId: true, createdAt: true, expiresAt: true },
  });
  const deviceIds = [...new Set(rows.map(row => row.deviceId))];
  const devices = new Map((deviceIds.length ? await tx.deviceSyncDevice.findMany({ where: { id: { in: deviceIds }, clubId: club.id }, select: { id: true, name: true, model: true } }) : []).map(d => [d.id, d.name || d.model || 'A phone']));
  return { sessions: rows.map(row => ({ id: row.id, phone: devices.get(row.deviceId) ?? 'A phone', since: row.createdAt.toISOString(), expires: row.expiresAt.toISOString() })) };
}

/** Signs one person out of one phone. Their other phones, and their account, are not touched. The caller holds the club row lock. */
export async function revokeStaffSession(tx: Prisma.TransactionClient, club: DeviceSyncClub, owner: DeviceSyncStaff, sessionId: unknown) {
  const session = typeof sessionId === 'string' && sessionId.length > 0 && sessionId.length <= 100
    ? await tx.deviceSyncStaffSession.findUnique({ where: { id: sessionId }, include: { staff: { select: { clubId: true } } } }) : null;
  if (!session || session.staff.clubId !== club.id) throw new AccessError(404, 'NOT_FOUND', 'That sign-in was not found.');
  if (!session.revoked) {
    await tx.deviceSyncStaffSession.update({ where: { id: session.id }, data: { revoked: true } });
    await accessAudit(tx, club.id, owner.id, null, 'session.revoked', session.id, { staffId: session.staffId });
  }
  return { revoked: true };
}
