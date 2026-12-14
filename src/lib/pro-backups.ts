import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { DeviceSyncClub, Prisma, ProCloudBackup } from '../generated/client';
import { clubDay } from '../core/accounting';
import type { State } from '../core/club-sync';
import { ProError } from '../core/entitlements';
import type { CloudBackup } from '../core/pro-cloud';

const MAX_STATE_BYTES = 24 * 1024 * 1024;
const checksum = (payload: Buffer) => createHash('sha256').update(payload).digest('hex');
export const backupFields = { id: true, kind: true, createdAt: true, revision: true, sizeBytes: true, billCount: true, dayCount: true } as const;
export const backupDto = (row: Pick<ProCloudBackup, keyof typeof backupFields>): CloudBackup => ({
  ...row, kind: row.kind as CloudBackup['kind'], createdAt: row.createdAt.toISOString(),
});

export async function storeBackup(tx: Prisma.TransactionClient, club: DeviceSyncClub, kind: CloudBackup['kind'], dayKey?: string) {
  if (dayKey) {
    const existing = await tx.proCloudBackup.findUnique({ where: { clubId_dayKey: { clubId: club.id, dayKey } }, select: backupFields });
    if (existing) return null;
  }
  const state = club.state as unknown as State;
  const staff = await tx.deviceSyncStaff.findMany({ where: { clubId: club.id }, select: {
    id: true, name: true, username: true, role: true, disabled: true,
  } });
  const encoded = Buffer.from(JSON.stringify({ version: 1, state, staff }));
  if (encoded.length > MAX_STATE_BYTES) throw new ProError(413, 'BACKUP_TOO_LARGE', 'This club is too large to back up.');
  const payload = gzipSync(encoded);
  const days = new Set(state.logs.map(row => clubDay(row.timestamp)));
  const backup = await tx.proCloudBackup.create({ data: {
    clubId: club.id, kind, dayKey, revision: club.revision, sizeBytes: payload.length, billCount: state.logs.length,
    dayCount: days.size, checksum: checksum(payload), payload,
  }, select: backupFields });
  if (kind !== 'pre_restore') {
    const excess = await tx.proCloudBackup.findMany({ where: { clubId: club.id, kind }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: kind === 'auto' ? 7 : 3, select: { id: true } });
    if (excess.length) await tx.proCloudBackup.deleteMany({ where: { id: { in: excess.map(row => row.id) } } });
  }
  return backupDto(backup);
}

function decodeBackup(row: ProCloudBackup): State {
  try {
    if (checksum(row.payload) !== row.checksum) throw new Error('Checksum mismatch');
    const { version, state } = JSON.parse(gunzipSync(row.payload, { maxOutputLength: MAX_STATE_BYTES }).toString());
    if (version !== 1 || !Array.isArray(state?.logs) || !Array.isArray(state?.tables) ||
        !Array.isArray(state?.sessions) || !state?.durations) throw new Error('Unsupported backup');
    return state;
  } catch {
    throw new ProError(422, 'BACKUP_INVALID', 'This backup could not be verified. Your records are safe.');
  }
}

export async function restoreBackup(tx: Prisma.TransactionClient, club: DeviceSyncClub, id: string, expectedRevision: unknown) {
  if (expectedRevision !== club.revision) throw new ProError(409, 'REVISION_CHANGED', 'The club changed since you opened the backup. Sync again before restoring.');
  const chosen = await tx.proCloudBackup.findFirst({ where: { id, clubId: club.id } });
  if (!chosen) throw new ProError(404, 'BACKUP_NOT_FOUND', 'This backup is unavailable.');
  const state = decodeBackup(chosen);
  await storeBackup(tx, club, 'pre_restore');
  const restored = await tx.deviceSyncClub.update({
    where: { id: club.id }, data: { state: JSON.parse(JSON.stringify(state)), revision: { increment: 1 } },
    select: { id: true, revision: true },
  });
  return { clubId: restored.id, state, revision: restored.revision };
}
