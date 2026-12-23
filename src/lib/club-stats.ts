import { after } from 'next/server';
import { clubStats, currentStats, type ClubStats } from '../core/club-stats';
import type { State } from '../core/club-sync';
import { prisma } from './prisma';

// The "stats" column comes from prisma/device-sync.sql and is not a Prisma model field, so it is read and written with raw SQL.
// Until that SQL is applied the column is missing: reads fall back to the full club data and writes are skipped.
const RETRY_MS = 5 * 60_000;
let missingSince = 0;
const columnMissing = (error: unknown) => {
  const e = error as { code?: string; meta?: { code?: string }; message?: string } | null;
  return e?.meta?.code === '42703' || /column "stats" does not exist/i.test(e?.message ?? '');
};
function noteMissing(error: unknown) {
  if (!columnMissing(error)) return false;
  if (!missingSince) console.warn('[Club stats] The "stats" column is missing. Apply prisma/device-sync.sql; using full club data meanwhile.');
  missingSince = Date.now();
  return true;
}
const mayUseColumn = () => Date.now() - missingSince > RETRY_MS;

/** Runs work after the response is sent inside a Next.js request, or straight away elsewhere (scripts and tests). */
export async function afterResponse(task: () => Promise<void>) {
  try { after(task); } catch { await task(); }
}

/** Saves figures only while the club is still at their revision; a newer sync saves its own. Never throws. */
export async function saveClubStats(clubId: string, stats: ClubStats) {
  if (!mayUseColumn()) return;
  try {
    await prisma.$executeRaw`UPDATE "DeviceSyncClub" SET "stats" = ${JSON.stringify(stats)}::jsonb WHERE "id" = ${clubId} AND "revision" = ${stats.revision}`;
  } catch (error) {
    if (!noteMissing(error)) console.error('[Club stats] Not saved for', clubId, error instanceof Error ? error.message : error);
  }
}

/** Computes and saves the figures for a cloud copy that just changed, after the response is sent. */
export function refreshClubStats(clubId: string, state: State, revision: number) {
  return afterResponse(() => saveClubStats(clubId, clubStats(state, revision, Date.now())));
}

const LINKED = { OR: [{ websiteClubId: { not: null } }, { proClubId: { not: null } }] };

/**
 * Current figures for every cloud copy linked to a website or Pro club, keyed by DeviceSyncClub id. Saved figures are used when they
 * match the club's revision; the rest are computed from the full club data, read only for those clubs, and saved for next time.
 */
export async function loadClubStats(now = Date.now()): Promise<Map<string, ClubStats>> {
  const result = new Map<string, ClubStats>();
  let stale: { id: { in: string[] } } | null = null;
  if (mayUseColumn()) {
    try {
      const saved = await prisma.$queryRaw<{ id: string; revision: number; stats: unknown }[]>`
        SELECT "id", "revision", "stats" FROM "DeviceSyncClub" WHERE "websiteClubId" IS NOT NULL OR "proClubId" IS NOT NULL`;
      const missing: string[] = [];
      for (const row of saved) {
        const stats = currentStats(row.stats, row.revision);
        if (stats) result.set(row.id, stats); else missing.push(row.id);
      }
      if (!missing.length) return result;
      stale = { id: { in: missing } };
    } catch (error) {
      if (!noteMissing(error)) throw error;
    }
  }
  const rows = await prisma.deviceSyncClub.findMany({ where: stale ?? LINKED, select: { id: true, revision: true, state: true } });
  const computed = rows.map(row => [row.id, clubStats(row.state as unknown as State, row.revision, now)] as const);
  for (const [id, stats] of computed) result.set(id, stats);
  if (mayUseColumn()) await afterResponse(async () => { await Promise.all(computed.map(([id, stats]) => saveClubStats(id, stats))); });
  return result;
}
