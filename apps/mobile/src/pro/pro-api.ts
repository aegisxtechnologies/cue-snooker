// Talks to the CueCloud server's /api/pro routes. Loaded only with the Pro screens (lazy chunk).
// Nothing here stores a token: the owner types the password again, it is traded for a short-lived
// Supabase token, the token is used for one request and dropped.
import type { Entitlement, PaymentDto, PlanConfig } from '../../../../src/core/entitlements';
import type { ProClubDto } from '../../../../src/core/pro-clubs';
import type { ProDeviceDto } from '../../../../src/core/pro-devices';
import type { PaymentInfoDto } from '../../../../src/core/pro-payments';
import { DEFAULT_SERVER_URL, ownerAccessToken } from '../club-signup';
import { DEV_TOOLS } from '../pro-gate';

export class ProApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
/** Who is asking. `token` is the short-lived Supabase access token (or 'dev-fake' in dev builds with no server). */
export interface ProAuth { token: string; ownerId: string }

/** Dev builds with no VITE_CUE_SERVER_URL run the Pro flow against an in-memory fake so the screens can be seen. */
export const usingFake = () => DEV_TOOLS && !DEFAULT_SERVER_URL;

export async function authorize(email: string, password: string, ownerId: string): Promise<ProAuth> {
  if (usingFake()) return { token: 'dev-fake', ownerId };
  return { token: await ownerAccessToken(email, password, undefined, ownerId), ownerId };
}

async function call<T>(path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', auth?: ProAuth, body?: object): Promise<T> {
  const base = DEFAULT_SERVER_URL.replace(/\/+$/, '');
  if (!base) throw new ProApiError(0, 'NO_SERVER', 'The CueCloud server isn’t set up in this build.');
  let response: Response;
  try {
    response = await fetch(base + path, {
      method, cache: 'no-store', signal: AbortSignal.timeout(20000),
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: `Bearer ${auth.token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ProApiError(0, 'OFFLINE', 'No connection. Connect to the internet and try again.'); }
  const json = await response.json().catch(() => ({})) as { error?: string; code?: string } & Record<string, unknown>;
  if (!response.ok) throw new ProApiError(response.status, json.code ?? 'REJECTED', json.error ?? 'Something went wrong. Try again.');
  return json as T;
}

async function fake() {
  // The only place the fake is loaded, behind the compile-time flag, so release bundles cannot contain it.
  if (typeof __CUE_DEV_TOOLS__ === 'undefined' || !__CUE_DEV_TOOLS__) throw new ProApiError(0, 'NO_SERVER', 'The CueCloud server isn’t set up in this build.');
  return import('./pro-dev-fake');
}

export async function fetchDevices(auth: ProAuth) {
  return call<{ devices: ProDeviceDto[]; limit: number }>('/api/pro/devices', 'GET', auth);
}
export async function renameDevice(auth: ProAuth, id: string, name: string) {
  return (await call<{ device: ProDeviceDto }>('/api/pro/devices/' + encodeURIComponent(id), 'PATCH', auth, { name })).device;
}
export async function revokeDevice(auth: ProAuth, id: string) {
  await call('/api/pro/devices/' + encodeURIComponent(id), 'DELETE', auth);
}

export async function fetchPlans(): Promise<PlanConfig[]> {
  if (usingFake()) return (await fake()).plans();
  return (await call<{ plans: PlanConfig[] }>('/api/pro/plans', 'GET')).plans;
}
export async function subscribePlan(auth: ProAuth, planKey: string): Promise<Entitlement> {
  if (usingFake()) return (await fake()).subscribe(auth.ownerId, planKey);
  return (await call<{ entitlement: Entitlement }>('/api/pro/subscribe', 'POST', auth, { planKey })).entitlement;
}
/** Where CueCloud activates Pro by hand after a payment: sends the owner's request to the support inbox, as the website does. */
export async function requestPro(auth: ProAuth, subject: string, body: string): Promise<void> {
  await call('/api/owner/support', 'POST', auth, { subject, body });
}
export async function cancelPro(auth: ProAuth, activeClubId?: string): Promise<Entitlement> {
  if (usingFake()) return (await fake()).cancel(auth.ownerId, activeClubId);
  return (await call<{ entitlement: Entitlement }>('/api/pro/cancel', 'POST', auth, activeClubId ? { activeClubId } : {})).entitlement;
}
/** Tells the server about a club (idempotent on the club id). The server refuses a club past the plan limit (LIMIT_REACHED). */
export async function fetchCloudClubs(auth: ProAuth): Promise<ProClubDto[]> {
  return (await call<{ clubs: ProClubDto[] }>('/api/pro/clubs', 'GET', auth)).clubs.filter(club => club.cloudLinked && !club.archived);
}

export async function registerClub(auth: ProAuth, club: { id: string; name: string; city: string; address: string }): Promise<void> {
  if (usingFake()) { await (await fake()).registerClub(auth.ownerId, club); return; }
  await call<{ club: unknown }>('/api/pro/clubs', 'POST', auth, club);
}
export async function resumePro(auth: ProAuth): Promise<Entitlement> {
  if (usingFake()) return (await fake()).resume(auth.ownerId);
  return (await call<{ entitlement: Entitlement }>('/api/pro/resume', 'POST', auth, {})).entitlement;
}
export async function restorePro(auth: ProAuth): Promise<Entitlement> {
  if (usingFake()) return (await fake()).restore(auth.ownerId);
  return (await call<{ entitlement: Entitlement }>('/api/pro/restore-purchase', 'POST', auth, {})).entitlement;
}
/** DEVELOPMENT ONLY (the fake exists only in development builds): puts the fake account on manual billing so the manual screens can be seen. */
export async function devManualBilling(ownerId: string, mode: 'active' | 'late' | 'paused'): Promise<Entitlement> {
  return (await fake()).devSimulateManual(ownerId, mode);
}
/** This owner's payment records, newest first. */
export async function fetchPayments(auth: ProAuth): Promise<PaymentDto[]> {
  if (usingFake()) return (await fake()).paymentList(auth.ownerId);
  return (await call<{ payments: PaymentDto[] }>('/api/pro/payments', 'GET', auth)).payments;
}
/** Applies a discount code to this owner's plan. The next payments cost less; the server counts the use. */
export async function redeemCode(auth: ProAuth, code: string): Promise<{ amountRs: number; description: string }> {
  if (usingFake()) throw new ProApiError(0, 'NO_SERVER', 'Discount codes need the CueCloud server.');
  return call<{ amountRs: number; description: string }>('/api/pro/discount', 'POST', auth, { code });
}
/** How to pay: amount, due date, code and the payment accounts. Only called in builds made with VITE_PAYMENT_UI="manual". */
export async function fetchPaymentInfo(auth: ProAuth): Promise<PaymentInfoDto> {
  if (usingFake()) return (await fake()).paymentInfo(auth.ownerId);
  return (await call<{ info: PaymentInfoDto }>('/api/pro/payment-info', 'GET', auth)).info;
}
