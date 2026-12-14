import type { Prisma } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import { ProError } from '../core/entitlements';
import { currentEntitlement, requireEntitlement, type ProDeps } from '../core/pro-service';
import type { ProFeature } from '../core/entitlements';
import { activeProvider } from './billing-config';
import { prisma } from './prisma';
import { digest } from './device-sync';
import { createProStore, prismaProStore } from './pro-store';
import { prismaClubStore } from './pro-club-store';
import type { ClubDeps } from '../core/pro-clubs';
import type { PaymentDeps } from '../core/pro-payments';
import { prismaPaymentStore } from './pro-payment-store';
import type { DeviceDeps } from '../core/pro-devices';
import { prismaDeviceStore } from './pro-device-store';

export const proDeps = (): ProDeps => ({ store: prismaProStore, provider: activeProvider(), now: () => Date.now() });
export const clubDeps = (): ClubDeps => ({ ...proDeps(), clubs: prismaClubStore });
export const paymentDeps = (): PaymentDeps => ({ ...proDeps(), settings: prismaPaymentStore });
export const deviceDeps = (): DeviceDeps => ({ ...proDeps(), devices: prismaDeviceStore });

/**
 * The owner behind a Supabase access token. Identity comes only from supabase.auth.getUser(token),
 * which the Auth server validates; the token is never stored and never logged.
 */
export async function verifiedOwner(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!token || token.length > 4096) throw new ProError(401, 'AUTH_REQUIRED', 'Sign in with your club email and password.');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new ProError(503, 'AUTH_UNAVAILABLE', 'Sign-in is not configured on this server.');
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw new ProError(401, 'AUTH_REJECTED', 'Your sign-in expired. Sign in again.');
  if (!data.user.email_confirmed_at) throw new ProError(403, 'EMAIL_UNCONFIRMED', 'Confirm your email with the code we sent, then sign in.');
  return data.user;
}

/** The owner of the club a registered device belongs to (for entitlement refresh without any Supabase token). */
export async function ownerIdForDevice(request: Request): Promise<string> {
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!token || token.length > 256) throw new ProError(401, 'DEVICE_REQUIRED', 'Register this device first.');
  const device = await prisma.deviceSyncDevice.findUnique({ where: { tokenHash: digest(token) }, include: { club: true } });
  if (!device || device.revoked) throw new ProError(401, 'DEVICE_REQUIRED', 'Device access was rejected.');
  if (device.club.proClubId) {
    const extra = await prisma.proClub.findUnique({ where: { id: device.club.proClubId } });
    if (extra) return extra.ownerSupabaseId;
  }
  if (!device.club.websiteClubId) throw new ProError(401, 'DEVICE_REQUIRED', 'Device access was rejected.');
  const owner = await prisma.user.findFirst({ where: { clubId: device.club.websiteClubId, role: 'owner', supabaseId: { not: null } } });
  if (!owner?.supabaseId) throw new ProError(401, 'DEVICE_REQUIRED', 'Device access was rejected.');
  return owner.supabaseId;
}

/** Use at the top of any server code that serves a Pro feature. Free and paused owners get HTTP 402. */
export const requireProFeature = (ownerId: string, feature: ProFeature) => requireEntitlement(proDeps(), ownerId, feature);
export const entitlementOf = (ownerId: string) => currentEntitlement(proDeps(), ownerId);
export const syncEntitlementOf = (ownerId: string, tx: Prisma.TransactionClient) =>
  currentEntitlement({ ...proDeps(), store: createProStore(tx) }, ownerId, false);
