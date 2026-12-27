import { randomBytes, randomUUID } from 'node:crypto';
import type { DeviceSyncClub, DeviceSyncDevice, DeviceSyncShift, DeviceSyncStaff, Prisma } from '../generated/client';
import { mayManageStaff, mayViewReports, isStaffRole, type StaffRole } from '../core/staff-access';
import { shiftTotals, type ShiftDto, type TeamMember } from '../core/staff-shifts';
import type { State } from '../core/club-sync';
import { accessAudit } from './access-audit';
import { applyClubProfile, checkProfile, isProblem } from './club-profile';
import { digest } from './device-sync';
import { syncEntitlementOf } from './pro-auth';
import { AccessError, displayName, hashPassword, publicGrant, staffFor, username } from './staff-auth';
import { clearPinFailures, hashPin, pinFailure, randomStaffPassword, verifyPin } from './staff-pin';

const staffActions = new Set(['pin-directory', 'pin-login', 'team-list', 'team-create', 'team-update', 'team-remove', 'shift-list', 'shift-open', 'shift-close', 'shift-close-owner', 'profile-update']);
export const isProStaffAction = (action: unknown): action is string => typeof action === 'string' && staffActions.has(action);
const answer = (data: object, status = 200) => ({ status, data });
const rejectedPin = () => answer({ code: 'INVALID_PIN', error: 'PIN was not accepted.' }, 401);
const lockedPin = () => answer({ code: 'PIN_LOCKED', error: 'Too many attempts. Wait before trying again.' }, 429);

const teamMember = (row: DeviceSyncStaff): TeamMember => ({
  id: row.id, name: row.name, username: row.username, phone: row.phone,
  role: isStaffRole(row.role) ? row.role : 'staff', disabled: row.disabled, hasPin: !!row.pinHash,
});
const publicShift = (row: DeviceSyncShift, name: string): ShiftDto => ({
  id: row.id, staffId: row.staffId, staffName: name, deviceId: row.deviceId,
  startedAt: row.startedAt.toISOString(), endedAt: row.endedAt?.toISOString() ?? null, cashHandedOver: row.cashHandedOver,
});
function phoneNumber(value: unknown) {
  if (typeof value !== 'string') return '';
  const clean = value.replace(/[\s()-]/g, '');
  if (clean && !/^\+?\d{10,15}$/.test(clean)) throw new AccessError(400, 'INVALID_PHONE', 'Enter a phone number with 10 to 15 digits.');
  return clean;
}
const isEmployee = (row: DeviceSyncStaff | null): row is DeviceSyncStaff =>
  !!row && (row.role === 'manager' || row.role === 'staff');

async function openShift(tx: Prisma.TransactionClient, device: DeviceSyncDevice, staff: DeviceSyncStaff) {
  const where = { clubId: device.clubId, deviceId: device.id, staffId: staff.id, endedAt: null };
  const existing = await tx.deviceSyncShift.findFirst({ where });
  if (existing) return publicShift(existing, staff.name);
  const shift = await tx.deviceSyncShift.create({ data: where });
  await accessAudit(tx, device.clubId, staff.id, device.id, 'shift.opened', shift.id);
  return publicShift(shift, staff.name);
}

export async function cloudStaffAccess(tx: Prisma.TransactionClient, clubId: string) {
  const club = await tx.deviceSyncClub.findUniqueOrThrow({ where: { id: clubId } });
  if (!club.proClubId && !club.websiteClubId) return null;
  const extra = club.proClubId ? await tx.proClub.findUnique({ where: { id: club.proClubId } }) : null;
  const website = club.websiteClubId ? await tx.club.findUnique({ where: { id: club.websiteClubId }, select: {
    suspended: true, users: { where: { role: 'owner', supabaseId: { not: null } }, take: 1, select: { supabaseId: true } },
  } }) : null;
  const ownerId = extra?.ownerSupabaseId ?? website?.users[0]?.supabaseId;
  if (!ownerId || !club.staffRequired || extra?.archivedAt || website?.suspended) throw new AccessError(403, 'CLUB_UNAVAILABLE', 'Connect an active Pro club to manage staff.');
  const plan = await syncEntitlementOf(ownerId, tx);
  if (!plan.features.includes('staff')) throw new AccessError(402, 'PRO_REQUIRED', 'An active Pro plan is required for staff features.');
  return { club, plan, ownerId };
}

/** The route holds the club row lock across each action, including throttle updates and shift close. */
export async function handleProStaff(tx: Prisma.TransactionClient, device: DeviceSyncDevice, request: Request, body: Record<string, unknown>) {
  const access = await cloudStaffAccess(tx, device.clubId);
  if (!access) throw new AccessError(403, 'CLUB_UNAVAILABLE', 'Connect an active Pro club to manage staff.');
  const { club } = access;
  if (body.action === 'pin-directory') {
    const staff = await tx.deviceSyncStaff.findMany({
      where: { clubId: club.id, disabled: false, role: { in: ['staff', 'manager'] }, pinHash: { not: null } },
      orderBy: { name: 'asc' }, select: { id: true, name: true, role: true },
    });
    return answer({ staff });
  }
  if (body.action === 'pin-login') {
    const now = Date.now();
    const staff = typeof body.staffId === 'string' && body.staffId.length <= 100
      ? await tx.deviceSyncStaff.findFirst({ where: { id: body.staffId, clubId: club.id, disabled: false } }) : null;
    if ((device.pinLockedUntil?.getTime() ?? 0) > now || (staff?.pinLockedUntil?.getTime() ?? 0) > now) {
      await accessAudit(tx, club.id, null, device.id, 'pin.locked');
      return lockedPin();
    }
    const eligible = isEmployee(staff) && !!staff.pinHash;
    if (!(await verifyPin(body.pin, eligible ? staff.pinHash : null)) || !eligible) {
      await tx.deviceSyncDevice.update({ where: { id: device.id }, data: pinFailure(device.pinFailures, device.pinLockedUntil, device.pinLockLevel, now, 8) });
      if (eligible) await tx.deviceSyncStaff.update({ where: { id: staff.id }, data: pinFailure(staff.pinFailures, staff.pinLockedUntil, staff.pinLockLevel, now, 5) });
      await accessAudit(tx, club.id, null, device.id, 'pin.denied');
      return rejectedPin();
    }
    const token = randomBytes(32).toString('base64url');
    const session = await tx.deviceSyncStaffSession.create({ data: {
      id: randomUUID(), staffId: staff.id, deviceId: device.id, tokenHash: digest(token), authVersion: staff.authVersion,
      expiresAt: new Date(now + 12 * 3600_000),
    }, include: { staff: true } });
    await tx.deviceSyncDevice.update({ where: { id: device.id }, data: clearPinFailures });
    await tx.deviceSyncStaff.update({ where: { id: staff.id }, data: clearPinFailures });
    await accessAudit(tx, club.id, staff.id, device.id, 'pin.succeeded', session.id);
    return answer({ token, session: publicGrant(session), shift: await openShift(tx, device, staff) });
  }

  const actor = await staffFor(tx, device, request.headers.get('X-Cue-Staff-Token'));
  const role = publicGrant(actor).user.role;
  if (body.action === 'profile-update') {
    // The owner changed the club's name or city on the phone: CueCloud (and so the website) is told as well.
    if (!mayManageStaff(role)) throw new AccessError(403, 'OWNER_REQUIRED', 'Only an owner can change the club details.');
    const profile = checkProfile(body);
    if (isProblem(profile)) throw new AccessError(400, profile.code, profile.message);
    await applyClubProfile(tx, { syncClubId: club.id, websiteClubId: club.websiteClubId, proClubId: club.proClubId }, profile, actor.staffId, device.id);
    return answer(profile);
  }
  if (body.action === 'shift-close-owner') {
    // The owner closes someone else's open shift from their phone (as on the website), recording the cash handed over.
    if (!mayManageStaff(role)) throw new AccessError(403, 'OWNER_REQUIRED', 'Only an owner can close another person’s shift.');
    return answer(await closeShiftAsOwner(tx, club, actor.staff, body.shiftId, body.cashHandedOver, device.id));
  }
  if (body.action === 'shift-list') return answer({ shifts: await listShifts(tx, club, actor.staffId, role) });
  if (body.action === 'shift-open') return answer({ shift: await openShift(tx, device, actor.staff) });
  if (body.action === 'shift-close') {
    const cash = body.cashHandedOver;
    if (typeof cash !== 'number' || !Number.isInteger(cash) || cash < 0 || cash > 2_000_000_000) throw new AccessError(400, 'INVALID_CASH', 'Enter the cash handed over in whole rupees.');
    const shift = await tx.deviceSyncShift.findFirst({ where: { id: String(body.shiftId), clubId: club.id, deviceId: device.id, staffId: actor.staffId } });
    if (!shift) throw new AccessError(404, 'SHIFT_NOT_FOUND', 'Only the staff member who opened the shift can close it on this phone.');
    if (shift.endedAt) return answer({ shift: publicShift(shift, actor.staff.name) });
    const closed = await tx.deviceSyncShift.update({ where: { id: shift.id }, data: { endedAt: new Date(), cashHandedOver: cash } });
    await accessAudit(tx, club.id, actor.staffId, device.id, 'shift.closed', shift.id, { cashHandedOver: cash });
    return answer({ shift: publicShift(closed, actor.staff.name) });
  }
  return manageTeam(tx, access, actor.staff, device.id, body);
}

/**
 * The owner closes someone's open shift from the website (for example when a person went home without closing it) and records
 * the cash they handed over. A shift that is already closed is left exactly as it was. The caller holds the club row lock.
 */
export async function closeShiftAsOwner(tx: Prisma.TransactionClient, club: DeviceSyncClub, owner: DeviceSyncStaff, shiftId: unknown, cashHandedOver: unknown, deviceId: string | null = null) {
  if (typeof cashHandedOver !== 'number' || !Number.isInteger(cashHandedOver) || cashHandedOver < 0 || cashHandedOver > 2_000_000_000) {
    throw new AccessError(400, 'INVALID_CASH', 'Enter the cash handed over in whole rupees.');
  }
  const shift = typeof shiftId === 'string' && shiftId.length > 0 && shiftId.length <= 100
    ? await tx.deviceSyncShift.findFirst({ where: { id: shiftId, clubId: club.id } }) : null;
  if (!shift) throw new AccessError(404, 'SHIFT_NOT_FOUND', 'That shift was not found.');
  if (shift.endedAt) return { closed: false };
  await tx.deviceSyncShift.update({ where: { id: shift.id }, data: { endedAt: new Date(), cashHandedOver } });
  await accessAudit(tx, club.id, owner.id, deviceId, 'shift.closed', shift.id, { cashHandedOver, closedBy: deviceId ? 'the owner on a phone' : 'the owner on the website' });
  return { closed: true };
}

/** The shifts this viewer may see (owners and managers see everyone's), open ones first, each with totals from the uploaded records. */
export async function listShifts(tx: Prisma.TransactionClient, club: DeviceSyncClub, viewerId: string, role: StaffRole) {
  const shifts = await tx.deviceSyncShift.findMany({
    where: { clubId: club.id, ...(mayViewReports(role) ? {} : { staffId: viewerId }) },
    orderBy: [{ endedAt: { sort: 'asc', nulls: 'first' } }, { startedAt: 'desc' }], take: 30,
    include: { staff: { select: { name: true } } },
  });
  const state = club.state as unknown as State;
  return shifts.map(row => {
    const shift = publicShift(row, row.staff.name);
    return { ...shift, totals: shiftTotals(state, shift) };
  });
}

type StaffAccess = NonNullable<Awaited<ReturnType<typeof cloudStaffAccess>>>;

/**
 * The owner's team actions: team-list, team-create, team-update and team-remove. The phone passes the device the owner is
 * signed in on; the website passes null, and the audit log then shows the change came from no device.
 * The caller holds the club row lock.
 */
export async function manageTeam(tx: Prisma.TransactionClient, access: StaffAccess, actor: DeviceSyncStaff, deviceId: string | null, body: Record<string, unknown>) {
  const { club, plan, ownerId } = access;
  const role: StaffRole = isStaffRole(actor.role) ? actor.role : 'staff';
  if (!mayManageStaff(role)) throw new AccessError(403, 'OWNER_REQUIRED', 'Only an owner can manage staff.');
  const ownerClubs = actor.supabaseId === ownerId ? await tx.deviceSyncClub.findMany({
    where: { OR: [
      { id: club.id },
      { proClub: { ownerSupabaseId: ownerId, archivedAt: null } },
      { websiteClubId: { in: (await tx.user.findMany({ where: { supabaseId: ownerId, role: 'owner', club: { suspended: false } }, select: { clubId: true } })).map(row => row.clubId) } },
    ] },
    orderBy: { id: 'asc' }, select: { id: true, name: true },
  }) : [{ id: club.id, name: club.name }];
  if (body.action === 'team-list') {
    const staff = await tx.deviceSyncStaff.findMany({ where: { clubId: club.id }, orderBy: [{ disabled: 'asc' }, { createdAt: 'asc' }] });
    const groups = staff.flatMap(row => row.teamGroupId ? [row.teamGroupId] : []);
    const assignments = groups.length ? await tx.deviceSyncStaff.findMany({ where: {
      teamGroupId: { in: groups }, disabled: false, clubId: { in: ownerClubs.map(row => row.id) },
    }, select: { teamGroupId: true, club: { select: { name: true } } } }) : [];
    return answer({ clubId: club.id, clubs: ownerClubs, staff: staff.map(row => ({
      ...teamMember(row), clubs: row.teamGroupId ? assignments.filter(item => item.teamGroupId === row.teamGroupId).map(item => item.club.name) : [club.name],
    })) });
  }
  if (body.action === 'team-create') {
    if (body.role !== 'manager' && body.role !== 'staff') throw new AccessError(400, 'INVALID_ROLE', 'Choose Manager or Staff.');
    if (body.clubIds !== undefined && (!Array.isArray(body.clubIds) || body.clubIds.length > ownerClubs.length || body.clubIds.some(id => typeof id !== 'string'))) {
      throw new AccessError(400, 'INVALID_CLUBS', 'Choose available clubs.');
    }
    const requested = new Set([club.id, ...((body.clubIds ?? []) as string[])]);
    const assigned = ownerClubs.filter(row => requested.has(row.id));
    if (assigned.length !== requested.size) throw new AccessError(403, 'CLUB_UNAVAILABLE', 'A selected club is unavailable.');
    for (const other of assigned) {
      if (other.id !== club.id) await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${other.id} FOR UPDATE`;
      const count = await tx.deviceSyncStaff.count({ where: { clubId: other.id, disabled: false, role: { in: ['staff', 'manager'] } } });
      if (count >= plan.limits.staff) throw new AccessError(402, 'STAFF_LIMIT', other.name + ' has reached its staff limit.');
    }
    if (body.role === 'staff' && !body.pin) throw new AccessError(400, 'INVALID_PIN', 'Set a four-digit PIN.');
    if (!body.pin && !body.password) throw new AccessError(400, 'SIGN_IN_REQUIRED', 'Set a PIN or password.');
    const name = displayName(body.name), login = username(body.username), phone = phoneNumber(body.phone);
    const teamGroupId = randomUUID();
    const pinHash = body.pin ? await hashPin(body.pin) : null;
    const passwordHash = body.password ? await hashPassword(body.password) : await randomStaffPassword();
    let person: DeviceSyncStaff | undefined;
    for (const other of assigned) {
      const row = await tx.deviceSyncStaff.create({ data: {
        clubId: other.id, name, username: login, phone, role: body.role, teamGroupId,
        pinHash, passwordHash,
      } });
      await accessAudit(tx, other.id, actor.id, deviceId, 'staff.created', row.id, { role: row.role, sourceClubId: club.id });
      if (other.id === club.id) person = row;
    }
    if (!person) throw new AccessError(409, 'CLUB_UNAVAILABLE', 'This club is unavailable.');
    return answer({ staff: { ...teamMember(person), clubs: assigned.map(row => row.name) } }, 201);
  }

  const target = await tx.deviceSyncStaff.findFirst({ where: { id: String(body.staffId), clubId: club.id } });
  if (!isEmployee(target)) throw new AccessError(404, 'NOT_FOUND', 'Staff member was not found.');
  if (body.action === 'team-remove') {
    if (!target.disabled) {
      await tx.deviceSyncStaff.update({ where: { id: target.id }, data: { disabled: true, authVersion: { increment: 1 } } });
      await tx.deviceSyncStaffSession.updateMany({ where: { staffId: target.id }, data: { revoked: true } });
      await tx.deviceSyncShift.updateMany({ where: { staffId: target.id, endedAt: null }, data: { endedAt: new Date() } });
      await accessAudit(tx, club.id, actor.id, deviceId, 'staff.removed', target.id);
    }
    return answer({ removed: true });
  }
  const nextRole = body.role ?? target.role;
  if (nextRole !== 'manager' && nextRole !== 'staff') throw new AccessError(400, 'INVALID_ROLE', 'Choose Manager or Staff.');
  if (target.disabled) throw new AccessError(409, 'STAFF_REMOVED', 'This account was removed from the club.');
  if (body.passwordOnly && (nextRole !== 'manager' || !body.password)) throw new AccessError(400, 'SIGN_IN_REQUIRED', 'Set a password for password-only manager sign-in.');
  if (body.passwordOnly && body.pin) throw new AccessError(400, 'INVALID_PIN', 'Choose either PIN or password-only sign-in.');
  if (nextRole === 'staff' && !target.pinHash && !body.pin) throw new AccessError(400, 'INVALID_PIN', 'Set a four-digit PIN.');
  const revoke = nextRole !== target.role || !!body.pin || !!body.password;
  const person = await tx.deviceSyncStaff.update({ where: { id: target.id }, data: {
    role: nextRole, phone: body.phone === undefined ? undefined : phoneNumber(body.phone),
    name: body.name === undefined ? undefined : displayName(body.name),
    pinHash: body.passwordOnly ? null : body.pin ? await hashPin(body.pin) : undefined,
    passwordHash: body.password ? await hashPassword(body.password) : undefined,
    ...(body.pin || body.passwordOnly ? clearPinFailures : {}),
    ...(revoke ? { authVersion: { increment: 1 } } : {}),
  } });
  if (revoke) await tx.deviceSyncStaffSession.updateMany({ where: { staffId: target.id }, data: { revoked: true } });
  await accessAudit(tx, club.id, actor.id, deviceId, 'staff.updated', target.id, { role: nextRole, credentialsChanged: revoke });
  return answer({ staff: teamMember(person) });
}
