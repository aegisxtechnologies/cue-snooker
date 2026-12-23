import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { accessAudit } from '@/lib/access-audit';
import { ensureClubUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { digest, newDeviceToken } from '@/lib/device-sync';
import { AccessError, accessResponse, hashPassword, publicGrant, staffHeaders } from '@/lib/staff-auth';
import { requireProFeature } from '@/lib/pro-auth';
import { ProError } from '@/core/entitlements';
import { assertDeviceSlot, cleanLabel } from '@/core/pro-devices';
import { emptyState, type State } from '@/core/club-sync';
import { isWebDevice } from '@/core/web-club-view';
import { seedState } from '@/lib/club-seed';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Owner sign-in from the phone with the website (Supabase Auth) account.
//
// The phone sends the Supabase access token it just obtained with the owner's email and
// password. This route verifies it with the Auth server, provisions the website club if
// needed, links (or creates) the device-sync club for it, registers this device and opens
// an owner staff session. The response has the same shape as pairing + staff login, so the
// rest of the offline/conflict/staff flow is unchanged. The Supabase token is not stored.

const SESSION_HOURS = 12;

async function verifiedOwner(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!token || token.length > 4096) throw new AccessError(401, 'AUTH_REQUIRED', 'Sign in with your club email and password.');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new AccessError(503, 'AUTH_UNAVAILABLE', 'Owner sign-in is not configured on this server.');
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw new AccessError(401, 'AUTH_REJECTED', 'Your sign-in expired. Sign in again.');
  if (!data.user.email_confirmed_at) throw new AccessError(403, 'EMAIL_UNCONFIRMED', 'Confirm your email with the code we sent, then sign in.');
  return data.user;
}

export async function OPTIONS() { return new Response(null, { status: 204, headers: staffHeaders }); }

export async function POST(request: Request) {
  try {
    const text = await request.text();
    if (text.length > 4096) throw new AccessError(413, 'TOO_LARGE', 'Request too large.');
    const body = JSON.parse(text);
    if (typeof body.deviceId !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(body.deviceId)) throw new AccessError(400, 'INVALID_DEVICE', 'Invalid device ID.');
    if (body.proClubId !== undefined && (typeof body.proClubId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(body.proClubId))) throw new AccessError(400, 'INVALID_CLUB', 'Invalid club ID.');
    const authUser = await verifiedOwner(request);
    // Syncing phones is a Pro feature. The server decides; the phone's cached flag only hides screens.
    let entitlement;
    try { entitlement = await requireProFeature(authUser.id, 'sync'); } catch (error) { if (error instanceof ProError) throw new AccessError(error.status, error.code, error.message); throw error; }
    // Labels only (shown on the owner's Devices screen). They never grant access and anything odd is dropped.
    const label = { model: cleanLabel(body.model, 60), appVersion: cleanLabel(body.appVersion, 20) };
    const deviceName = cleanLabel(body.deviceName, 40) || label.model;
    const member = await ensureClubUser(authUser);
    if (!member) throw new AccessError(404, 'NO_CLUB', 'No club is registered to this account. Sign up first.');
    if (member.role !== 'owner') throw new AccessError(403, 'OWNER_REQUIRED', 'Only the club owner can sign in here. Staff use their username.');
    const website = await prisma.club.findUniqueOrThrow({ where: { id: member.clubId }, include: { tables: { where: { isActive: true }, orderBy: { createdAt: 'asc' } } } });
    if (website.suspended) throw new AccessError(403, 'CLUB_SUSPENDED', 'This club is suspended. Contact support.');

    const deviceToken = newDeviceToken(), staffToken = randomBytes(32).toString('base64url');
    // Owners authenticate through Supabase; this local password is random and never shown.
    const unusablePassword = await hashPassword(randomBytes(24).toString('base64url'));

    const result = await prisma.$transaction(async tx => {
      // Serialize club creation for this owner, including the first registration on two phones.
      await tx.$queryRaw`SELECT id FROM "Club" WHERE id=${website.id} FOR UPDATE`;
      const extra = body.proClubId ? await tx.proClub.findFirst({ where: { id: body.proClubId, ownerSupabaseId: authUser.id, archivedAt: null } }) : null;
      if (body.proClubId && !extra) throw new AccessError(404, 'NO_CLUB', 'This club is unavailable.');
      const clubKey = extra ? { proClubId: extra.id } : { websiteClubId: website.id };
      let club = await tx.deviceSyncClub.findUnique({ where: clubKey });
      // True when this club was set up before this sign-in (for example by the owner on the website). The phone uses it to decide
      // whether its own empty starter tables should give way to the club's tables.
      const clubExisted = !!club;
      if (!club) {
        if (extra) {
          const activeExtraClubs = await tx.deviceSyncClub.count({ where: { proClub: { ownerSupabaseId: authUser.id, archivedAt: null } } });
          if (activeExtraClubs >= entitlement.limits.clubs - 1) throw new AccessError(402, 'LIMIT_REACHED', 'This plan has reached its cloud club limit.');
        }
        const state = extra ? emptyState() : seedState(website.tables, body.deviceId);
        club = await tx.deviceSyncClub.create({ data: { name: (extra?.name ?? website.name).slice(0, 100), ...clubKey, staffRequired: true, state: JSON.parse(JSON.stringify(state)) } });
        await accessAudit(tx, club.id, null, body.deviceId, 'club.linked', extra?.id ?? website.id, { source: 'owner-sign-in' });
      }
      await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${club.id} FOR UPDATE`;
      if (!club.staffRequired) club = await tx.deviceSyncClub.update({ where: { id: club.id }, data: { staffRequired: true } });

      let owner = await tx.deviceSyncStaff.findUnique({ where: { clubId_supabaseId: { clubId: club.id, supabaseId: authUser.id } } });
      if (!owner) {
        let login = 'owner', n = 1;
        while (await tx.deviceSyncStaff.findUnique({ where: { clubId_username: { clubId: club.id, username: login } } })) login = 'owner' + (++n);
        owner = await tx.deviceSyncStaff.create({ data: { clubId: club.id, username: login, name: (member.name || 'Owner').slice(0, 80), role: 'owner', passwordHash: unusablePassword, supabaseId: authUser.id } });
        await accessAudit(tx, club.id, owner.id, body.deviceId, 'owner.provisioned', owner.id, { source: 'owner-sign-in' });
      }
      if (owner.role !== 'owner' || owner.disabled) throw new AccessError(403, 'OWNER_DISABLED', 'This owner account is disabled.');

      // The plan's device limit. A phone that is already signed in to this club signs in again without using a second slot.
      const active = await tx.deviceSyncDevice.findMany({ where: { clubId: club.id, revoked: false }, select: { id: true } });
      try { assertDeviceSlot(entitlement, active.length, active.some(d => d.id === body.deviceId)); }
      catch (error) { if (error instanceof ProError) throw new AccessError(error.status, error.code, error.message); throw error; }
      const existing = await tx.deviceSyncDevice.findUnique({ where: { id: body.deviceId } });
      if (existing) {
        // Every local club has its own device ID. Reusing a different club's ID would move its token.
        if (existing.clubId !== club.id) throw new AccessError(409, 'DEVICE_CLUB_MISMATCH', 'This device registration belongs to another club.');
        await tx.deviceSyncStaffSession.updateMany({ where: { deviceId: existing.id }, data: { revoked: true } });
        await tx.deviceSyncDevice.update({ where: { id: existing.id }, data: { clubId: club.id, tokenHash: digest(deviceToken), revoked: false, loginFailures: 0, loginLockedUntil: null, ...(deviceName ? { name: deviceName } : {}), ...(label.model ? { model: label.model } : {}), ...(label.appVersion ? { appVersion: label.appVersion } : {}) } });
      } else {
        await tx.deviceSyncDevice.create({ data: { id: body.deviceId, clubId: club.id, tokenHash: digest(deviceToken), name: deviceName, model: label.model, appVersion: label.appVersion } });
      }
      await accessAudit(tx, club.id, owner.id, body.deviceId, 'device.registered', body.deviceId, { source: 'owner-sign-in' });

      // A club first opened on the website has its tables held by the website. The first phone to join takes them over,
      // so that phone can start and log them while offline (the website itself is always online and needs no ownership).
      if (!active.some(d => d.id !== body.deviceId)) {
        // Read again under the lock: a website edit may have been committed since the club was first read above.
        club = await tx.deviceSyncClub.findUniqueOrThrow({ where: { id: club.id } });
        const current = club.state as unknown as State;
        if (current.tables.some(t => isWebDevice(t.ownerDeviceId))) {
          const claimed: State = { ...current, tables: current.tables.map(t => isWebDevice(t.ownerDeviceId) ? { ...t, ownerDeviceId: body.deviceId } : t) };
          // The revision stays as it is: this phone is the only device and receives the state below, and an untouched revision 0
          // lets a Free club's saved history move up to this club instead of being archived.
          club = await tx.deviceSyncClub.update({ where: { id: club.id }, data: { state: JSON.parse(JSON.stringify(claimed)) } });
          await accessAudit(tx, club.id, owner.id, body.deviceId, 'tables.claimed', body.deviceId, { source: 'owner-sign-in' });
        }
      }

      const session = await tx.deviceSyncStaffSession.create({ data: { id: randomUUID(), staffId: owner.id, deviceId: body.deviceId, tokenHash: digest(staffToken), authVersion: owner.authVersion, expiresAt: new Date(Date.now() + SESSION_HOURS * 3600 * 1000) }, include: { staff: true } });
      await accessAudit(tx, club.id, owner.id, body.deviceId, 'login.succeeded', session.id, { method: 'supabase' });
      return { clubId: club.id, proClubId: club.proClubId, clubName: club.name, revision: club.revision, state: club.state, staffRequired: true, clubExisted, session: publicGrant(session) };
    }, { timeout: 15000 });

    return Response.json({ ...result, deviceToken, staffToken }, { headers: staffHeaders });
  } catch (error) { return accessResponse(error); }
}
