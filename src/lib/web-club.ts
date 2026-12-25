import { randomBytes, randomUUID } from 'node:crypto';
import { accessAudit } from './access-audit';
import type { ClubContext } from './auth';
import { chosenClubCookie, chosenSyncClub } from './club-choice';
import { refreshClubStats } from './club-stats';
import { seedState } from './club-seed';
import { digest } from './device-sync';
import { prisma } from './prisma';
import { proDeps, syncEntitlementOf } from './pro-auth';
import { currentEntitlement } from '../core/pro-service';
import type { Prisma } from '../generated/client';
import { hashPassword } from './staff-auth';
import { applyEvent, type Event, type Operation, type State } from '../core/club-sync';
import { WebEditError, mergeRates, webDeviceId } from '../core/web-club-view';

/**
 * Which copy of the club the website should show.
 *  - synced: a Pro owner with a live plan. The website uses the same cloud club the phones sync with.
 *  - paused: the owner's cloud club exists but Pro is not live. Phones keep working on their own; the website must not show a stale copy.
 *  - legacy: everyone else (Free accounts, staff logins). The website keeps its own standalone data.
 */
export type WebClub =
  | { mode: 'legacy' }
  | { mode: 'paused' }
  | { mode: 'synced'; clubId: string; ownerId: string; extra?: { proClubId: string; name: string; city: string } };

export type SyncedWebClub = Extract<WebClub, { mode: 'synced' }>;

/** Prisma's "table/column does not exist" codes: a database that was never given the cloud-sync tables. Any other failure is a real fault. */
const isMissingSchema = (error: unknown) => ['P2021', 'P2022'].includes((error as { code?: string } | null)?.code ?? '');

/**
 * `choice` is the extra club picked on this browser (see club-choice.ts); left out, it is read from the request cookies.
 * A pick that is not this owner's live, cloud-linked club is ignored and the main club is shown.
 */
export async function webClub(context: ClubContext, choice?: string | null): Promise<WebClub> {
  if (context.userRole !== 'owner' || !context.supabaseId) return { mode: 'legacy' };
  const ownerId = context.supabaseId;
  let linked: { id: string } | null;
  try { linked = await prisma.deviceSyncClub.findUnique({ where: { websiteClubId: context.clubId }, select: { id: true } }); }
  // A database that was never given the cloud-sync tables has no synced clubs: the website keeps its own data, as it always did.
  catch (error) {
    // A timeout or dropped connection must not quietly send a Pro owner's writes to the website's old data.
    if (isMissingSchema(error)) return { mode: 'legacy' };
    throw error;
  }
  let entitlement;
  // The payment history is not needed to decide on features, and this runs on every board refresh.
  try { entitlement = await currentEntitlement(proDeps(), ownerId, false); }
  catch (error) {
    // Without the plan we cannot say the cloud copy is the right one. A linked club must not fall back to stale website data.
    if (linked || !isMissingSchema(error)) throw error;
    return { mode: 'legacy' };
  }
  if (!entitlement.features.includes('sync') || !entitlement.features.includes('web')) return linked ? { mode: 'paused' } : { mode: 'legacy' };
  const chosen = await chosenSyncClub(ownerId, choice === undefined ? await chosenClubCookie() : choice, entitlement);
  if (chosen) return { mode: 'synced', clubId: chosen.syncClubId, ownerId, extra: { proClubId: chosen.proClubId, name: chosen.name, city: chosen.city } };
  return { mode: 'synced', clubId: linked?.id ?? await provisionSyncedClub(context, ownerId), ownerId };
}

/** First website visit of a Pro owner who never signed in on a phone: link a cloud club seeded from the website's tables. */
async function provisionSyncedClub(context: ClubContext, ownerId: string): Promise<string> {
  const website = await prisma.club.findUniqueOrThrow({ where: { id: context.clubId }, include: { tables: { where: { isActive: true }, orderBy: { createdAt: 'asc' } } } });
  const unusablePassword = await hashPassword(randomBytes(24).toString('base64url'));
  return prisma.$transaction(async tx => {
    // Two page loads can race to the first visit; the lock makes the second one find the first one's club.
    await tx.$queryRaw`SELECT id FROM "Club" WHERE id=${website.id} FOR UPDATE`;
    const existing = await tx.deviceSyncClub.findUnique({ where: { websiteClubId: website.id }, select: { id: true } });
    if (existing) return existing.id;
    const deviceId = webDeviceId(ownerId);
    const state = seedState(website.tables, deviceId);
    for (const table of state.tables) table.rates = mergeRates(table.rates);
    const club = await tx.deviceSyncClub.create({ data: { name: website.name.slice(0, 100), websiteClubId: website.id, staffRequired: true, state: JSON.parse(JSON.stringify(state)) } });
    await accessAudit(tx, club.id, null, deviceId, 'club.linked', website.id, { source: 'website' });
    const owner = await tx.deviceSyncStaff.create({ data: { clubId: club.id, username: 'owner', name: (context.userName || 'Owner').slice(0, 80), role: 'owner', passwordHash: unusablePassword, supabaseId: ownerId } });
    await accessAudit(tx, club.id, owner.id, deviceId, 'owner.provisioned', owner.id, { source: 'website' });
    return club.id;
  }, { timeout: 15000 });
}

export const WEB_EDIT_ACTION = 'web.edit';

/**
 * True when every revision after `base` up to `current` was written by the website (each website operation leaves one
 * `web.edit` audit row named after the revision it produced). A phone that is merely behind such edits is not in conflict.
 */
export async function onlyWebEditsSince(tx: Prisma.TransactionClient, clubId: string, base: number, current: number): Promise<boolean> {
  const gap = current - base;
  if (!Number.isSafeInteger(base) || base < 0 || gap < 1 || gap > 100) return false;
  const revisions = Array.from({ length: gap }, (_, i) => String(base + 1 + i));
  return await tx.deviceSyncAccessAudit.count({ where: { clubId, action: WEB_EDIT_ACTION, targetId: { in: revisions } } }) === gap;
}

export async function readSynced(club: SyncedWebClub) {
  const row = await prisma.deviceSyncClub.findUniqueOrThrow({ where: { id: club.clubId }, select: { state: true, revision: true, name: true } });
  return { state: row.state as unknown as State, revision: row.revision, name: row.name };
}

/**
 * Applies website edits to the synced club exactly as a phone's upload would: under the club's row lock, through the shared
 * rules in applyEvent, with a receipt and a new revision per operation. The website is always online, so it may control any table.
 * `build` sees the current state and the most recently active phone (or null) and returns the operations to apply in order.
 */
export async function applyWebOperations(club: SyncedWebClub, build: (state: State, phoneDeviceId: string | null) => Operation[]) {
  let changed = null as { id: string; state: State; revision: number } | null;
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${club.clubId} FOR UPDATE`;
    const row = await tx.deviceSyncClub.findUniqueOrThrow({ where: { id: club.clubId } });
    const entitlement = await syncEntitlementOf(club.ownerId, tx);
    if (!entitlement.features.includes('sync')) throw new WebEditError('CueCloud Pro is paused for this club. Renew Pro to change it from the website.', 402);
    const staff = await tx.deviceSyncStaff.findFirst({ where: { clubId: row.id, supabaseId: club.ownerId, role: 'owner', disabled: false } });
    const phone = await tx.deviceSyncDevice.findFirst({ where: { clubId: row.id, revoked: false }, orderBy: [{ lastSeen: { sort: 'desc', nulls: 'last' } }, { createdAt: 'asc' }], select: { id: true } });
    const deviceId = webDeviceId(club.ownerId);
    const actor = staff ? { id: staff.id, name: staff.name.trim().slice(0, 80) || 'Owner', sessionId: 'web-' + staff.id } : undefined;
    let state = row.state as unknown as State, revision = row.revision;
    for (const operation of build(state, phone?.id ?? null)) {
      const event: Event = { ...(actor ? { actor } : {}), id: randomUUID(), deviceId, baseRevision: revision, occurredAt: new Date().toISOString(), offline: false, operation };
      state = applyEvent(state, event, deviceId);
      revision++;
      await tx.deviceSyncReceipt.create({ data: { clubId: row.id, eventId: event.id, deviceId, digest: digest(JSON.stringify(event)), actorId: staff?.id, staffSessionId: actor?.sessionId, action: operation.kind } });
      // The trail that lets a phone which is only behind these edits upload without a conflict review (see onlyWebEditsSince).
      await accessAudit(tx, row.id, staff?.id ?? null, deviceId, WEB_EDIT_ACTION, String(revision), { kind: operation.kind });
    }
    if (revision !== row.revision) {
      await tx.deviceSyncClub.update({ where: { id: row.id }, data: { state: JSON.parse(JSON.stringify(state)), revision } });
      changed = { id: row.id, state, revision };
    }
    return { state, revision };
  }, { timeout: 15000 });
  // Owner console figures for the new revision, computed after the website has its response (same as a phone upload).
  if (changed) await refreshClubStats(changed.id, changed.state, changed.revision);
  return result;
}
