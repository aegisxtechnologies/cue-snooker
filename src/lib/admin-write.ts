import { NextResponse } from 'next/server';
import { checkSuperAdmin, superAdminEmail } from './adminAuth';
import { ProError } from '../core/entitlements';

const headers = { 'Cache-Control': 'no-store' };
export const adminFail = (status: number, code: string, message: string) => NextResponse.json({ error: message, code }, { status, headers });
export const adminOk = (body: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...body }, { headers });

/**
 * For the older admin routes that read their own body: refuses a request from another site, or one that is not JSON, with a response to
 * return. The sign-in cookie is sent automatically, so a write must come from this site. Returns null when the request is fine.
 */
export function crossSiteBlock(request: Request): Response | null {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return adminFail(403, 'CROSS_SITE', 'Requests must come from the console.');
  if (request.method !== 'DELETE' && !request.headers.get('content-type')?.includes('application/json')) return adminFail(415, 'JSON_REQUIRED', 'Send JSON.');
  return null;
}

/**
 * The checks every console write shares: the super admin, a request from this site (the sign-in cookie is sent
 * automatically), JSON, and a size limit. `handle` gets the parsed body and the admin's address; a ProError becomes its
 * own status, anything else a plain 500 so internals never leak.
 */
export async function adminWrite(request: Request, options: { maxBytes: number; failure: string },
  handle: (body: unknown, adminEmail: string) => Promise<Record<string, unknown>>) {
  if (!(await checkSuperAdmin())) return adminFail(401, 'UNAUTHORIZED', 'Unauthorized');
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return adminFail(403, 'CROSS_SITE', 'Requests must come from the console.');
  if (!request.headers.get('content-type')?.includes('application/json')) return adminFail(415, 'JSON_REQUIRED', 'Send JSON.');
  try {
    const text = await request.text();
    if (text.length > options.maxBytes) throw new ProError(413, 'TOO_LARGE', 'Request too large.');
    let body: unknown;
    try { body = JSON.parse(text); } catch { throw new ProError(400, 'INVALID_JSON', 'Invalid request.'); }
    return adminOk(await handle(body, superAdminEmail() ?? 'super-admin'));
  } catch (error) {
    if (error instanceof ProError) return adminFail(error.status, error.code, error.message);
    console.error('[Admin write]', request.method, new URL(request.url).pathname, error);
    return adminFail(500, 'SERVER_ERROR', options.failure);
  }
}
