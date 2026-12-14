import { prisma } from './prisma';
import type { ProClubRecord, ProClubStore } from '../core/pro-clubs';

type Row = { id: string; ownerSupabaseId: string; name: string; city: string; address: string; archivedAt: Date | null; createdAt: Date; syncClub?: { id: string } | null };
const toRecord = (r: Row): ProClubRecord => ({
  id: r.id, ownerId: r.ownerSupabaseId, name: r.name, city: r.city, address: r.address,
  archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null, createdAt: r.createdAt.toISOString(), cloudLinked: !!r.syncClub,
});

/** Postgres-backed club registry (table from prisma/pro.sql). Server only. */
export const prismaClubStore: ProClubStore = {
  async list(ownerId) {
    return (await prisma.proClub.findMany({ where: { ownerSupabaseId: ownerId }, orderBy: { createdAt: 'asc' }, include: { syncClub: { select: { id: true } } } })).map(toRecord);
  },
  async find(id) {
    const row = await prisma.proClub.findUnique({ where: { id } });
    return row ? toRecord(row) : null;
  },
  async save(club) {
    const data = { name: club.name, city: club.city, address: club.address, archivedAt: club.archivedAt ? new Date(club.archivedAt) : null, updatedAt: new Date() };
    await prisma.proClub.upsert({ where: { id: club.id }, create: { id: club.id, ownerSupabaseId: club.ownerId, createdAt: new Date(club.createdAt), ...data }, update: data });
  },
};
