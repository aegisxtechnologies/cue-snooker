import { assertWithinLimit, ProError, type Entitlement } from './entitlements';
import { requireEntitlement, type ProDeps } from './pro-service';

// The phones and tablets signed in to an owner's club (Pro). Pure rules over a small store interface, like
// pro-clubs.ts, so the same code runs against Postgres, in tests and in the development-only phone preview.
// Signing a device out never deletes anything: its token stops working and its sessions end. The data on the
// device stays on the device.

export interface ProDeviceRecord {
  id: string; clubId: string; name: string; model: string; appVersion: string;
  createdAt: string; lastSeenAt: string | null; revoked: boolean;
  /** Who is signed in on it right now, for example "Hamza Ali (Staff)", or null. */
  signedInAs: string | null;
}
export interface ProDeviceDto {
  id: string; clubId: string; name: string; model: string; appVersion: string; addedAt: string; lastSeenAt: string | null; online: boolean; signedInAs: string | null;
}

export interface ProDeviceStore {
  /** Devices of the club(s) this owner owns, newest first. Never another owner's devices. */
  list(ownerId: string): Promise<ProDeviceRecord[]>;
  /** The device with this id, only if it belongs to one of this owner's clubs. */
  find(ownerId: string, id: string): Promise<ProDeviceRecord | null>;
  rename(ownerId: string, id: string, name: string): Promise<void>;
  /** Stops the device token and ends every session on it. */
  revoke(ownerId: string, id: string): Promise<void>;
}
export interface DeviceDeps extends ProDeps { devices: ProDeviceStore }

export class InMemoryDeviceStore implements ProDeviceStore {
  /** ownerId -> devices of that owner's club. */
  rows = new Map<string, ProDeviceRecord[]>();
  async list(ownerId: string) { return (this.rows.get(ownerId) ?? []).map(d => ({ ...d })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
  async find(ownerId: string, id: string) { const d = (this.rows.get(ownerId) ?? []).find(x => x.id === id); return d ? { ...d } : null; }
  async rename(ownerId: string, id: string, name: string) { const d = (this.rows.get(ownerId) ?? []).find(x => x.id === id); if (d) d.name = name; }
  async revoke(ownerId: string, id: string) { const d = (this.rows.get(ownerId) ?? []).find(x => x.id === id); if (d) { d.revoked = true; d.signedInAs = null; } }
}

/** A phone that synced in the last 90 seconds counts as online (the app syncs every 30 seconds; same window as the existing admin page). */
export const ONLINE_WINDOW_MS = 90_000;

const toDto = (d: ProDeviceRecord, now: number): ProDeviceDto => ({
  id: d.id, clubId: d.clubId, name: d.name, model: d.model, appVersion: d.appVersion, addedAt: d.createdAt, lastSeenAt: d.lastSeenAt, signedInAs: d.signedInAs,
  online: !!d.lastSeenAt && now - Date.parse(d.lastSeenAt) <= ONLINE_WINDOW_MS,
});

/** Device names are short, plain text. A blank name is refused when renaming; at sign-in it falls back to the model. */
export function cleanDeviceName(input: unknown): string {
  const name = typeof input === 'string' ? input.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  if (name.length < 1 || name.length > 40) throw new ProError(400, 'INVALID_NAME', 'Name the device (1 to 40 characters).');
  return name;
}
/** Model and app version are only labels; anything odd is dropped rather than refused. */
export const cleanLabel = (input: unknown, max: number) => typeof input === 'string' ? input.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';

/** Active devices are the ones that have not been signed out. Only they count against the plan. */
export const activeDevices = (devices: { revoked: boolean }[]) => devices.filter(d => !d.revoked).length;

/**
 * The device limit for signing in a phone. A phone that is already active in the club never counts twice
 * (it just signs in again). A new one past the limit is refused with HTTP 402 LIMIT_REACHED.
 */
export function assertDeviceSlot(entitlement: Entitlement, active: number, thisDeviceIsActive: boolean) {
  if (!thisDeviceIsActive) assertWithinLimit(entitlement, 'devices', active);
}

export async function listDevices(deps: DeviceDeps, ownerId: string): Promise<{ devices: ProDeviceDto[]; limit: number }> {
  const entitlement = await requireEntitlement(deps, ownerId, 'sync');
  const now = deps.now();
  return { devices: (await deps.devices.list(ownerId)).filter(d => !d.revoked).map(d => toDto(d, now)), limit: entitlement.limits.devices };
}

export async function renameDevice(deps: DeviceDeps, ownerId: string, id: string, input: { name?: unknown }): Promise<ProDeviceDto> {
  await requireEntitlement(deps, ownerId, 'sync');
  const name = cleanDeviceName(input.name);
  const device = await deps.devices.find(ownerId, id);
  if (!device || device.revoked) throw new ProError(404, 'NOT_FOUND', 'That device was not found.');
  await deps.devices.rename(ownerId, id, name);
  return toDto({ ...device, name }, deps.now());
}

export async function signOutDevice(deps: DeviceDeps, ownerId: string, id: string): Promise<void> {
  await requireEntitlement(deps, ownerId, 'sync');
  const device = await deps.devices.find(ownerId, id);
  if (!device || device.revoked) throw new ProError(404, 'NOT_FOUND', 'That device was not found.');
  await deps.devices.revoke(ownerId, id);
}
