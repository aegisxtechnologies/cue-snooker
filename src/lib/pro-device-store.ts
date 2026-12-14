import { prisma } from './prisma';
import type { ProDeviceRecord, ProDeviceStore } from '../core/pro-devices';

const ROLE: Record<string, string> = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };

/** The device-sync clubs this owner owns: the clubs where their Supabase account is the owner login. */
async function clubIdsOf(ownerId: string): Promise<string[]> {
  const rows = await prisma.deviceSyncStaff.findMany({ where: { supabaseId: ownerId, role: 'owner', disabled: false }, select: { clubId: true } });
  return rows.map(r => r.clubId);
}

type Row = {
  id: string; clubId: string; name: string; model: string; appVersion: string; createdAt: Date; lastSeen: Date | null; revoked: boolean;
  staffSessions: { staff: { name: string; role: string } }[];
};
const toRecord = (d: Row): ProDeviceRecord => {
  const session = d.staffSessions[0];
  return {
    id: d.id, clubId: d.clubId, name: d.name, model: d.model, appVersion: d.appVersion,
    createdAt: d.createdAt.toISOString(), lastSeenAt: d.lastSeen ? d.lastSeen.toISOString() : null, revoked: d.revoked,
    signedInAs: session ? `${session.staff.name} (${ROLE[session.staff.role] ?? session.staff.role})` : null,
  };
};
// Built on every call: "not expired" must be judged against now, not against the moment the server started.
const sessions = () => ({ where: { revoked: false, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' as const }, take: 1, include: { staff: { select: { name: true, role: true } } } });

/** Postgres-backed device list (columns from prisma/pro.sql). Server only. Every query is scoped to this owner's clubs. */
export const prismaDeviceStore: ProDeviceStore = {
  async list(ownerId) {
    const ids = await clubIdsOf(ownerId);
    if (!ids.length) return [];
    return (await prisma.deviceSyncDevice.findMany({ where: { clubId: { in: ids } }, orderBy: { createdAt: 'desc' }, include: { staffSessions: sessions() } })).map(toRecord);
  },
  async find(ownerId, id) {
    const ids = await clubIdsOf(ownerId);
    if (!ids.length) return null;
    const row = await prisma.deviceSyncDevice.findFirst({ where: { id, clubId: { in: ids } }, include: { staffSessions: sessions() } });
    return row ? toRecord(row) : null;
  },
  async rename(ownerId, id, name) {
    const ids = await clubIdsOf(ownerId);
    await prisma.deviceSyncDevice.updateMany({ where: { id, clubId: { in: ids } }, data: { name } });
  },
  async revoke(ownerId, id) {
    const ids = await clubIdsOf(ownerId);
    await prisma.$transaction([
      prisma.deviceSyncDevice.updateMany({ where: { id, clubId: { in: ids } }, data: { revoked: true } }),
      prisma.deviceSyncStaffSession.updateMany({ where: { deviceId: id, device: { clubId: { in: ids } } }, data: { revoked: true } }),
    ]);
  },
};
