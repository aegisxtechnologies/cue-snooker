import { NextResponse } from 'next/server';
import { checkSuperAdmin, superAdminEmail } from '@/lib/adminAuth';
import { savePlans } from '@/lib/admin-plans';
import { ProError } from '@/core/entitlements';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, code: string, message: string) => NextResponse.json({ error: message, code }, { status, headers });

/** Saves plan prices, limits, trial days and whether each Pro plan is on sale. Super admin only. */
export async function PUT(request: Request) {
  if (!(await checkSuperAdmin())) return fail(401, 'UNAUTHORIZED', 'Unauthorized');
  // The sign-in cookie is sent automatically, so a write must come from this site and be JSON.
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return fail(403, 'CROSS_SITE', 'Requests must come from the console.');
  if (!request.headers.get('content-type')?.includes('application/json')) return fail(415, 'JSON_REQUIRED', 'Send JSON.');
  try {
    const text = await request.text();
    if (text.length > 4096) throw new ProError(413, 'TOO_LARGE', 'Request too large.');
    let body: unknown;
    try { body = JSON.parse(text); } catch { throw new ProError(400, 'INVALID_JSON', 'Invalid request.'); }
    const result = await savePlans(body, superAdminEmail() ?? 'super-admin');
    return NextResponse.json({ ok: true, changed: result.changed, message: result.audit }, { headers });
  } catch (error) {
    if (error instanceof ProError) return fail(error.status, error.code, error.message);
    console.error('[API Admin Plans PUT Error]:', error);
    return fail(500, 'SERVER_ERROR', 'The plans were not saved. Try again.');
  }
}
