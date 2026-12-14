import { NextResponse } from 'next/server';
import { checkSuperAdmin, superAdminEmail } from '@/lib/adminAuth';
import { recordManualPayment } from '@/lib/admin-revenue';
import { validatePaymentRequest } from '@/core/admin-revenue';
import { ProError } from '@/core/entitlements';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
const fail = (status: number, code: string, message: string) => NextResponse.json({ error: message, code }, { status, headers });

/** Records a manual payment (JazzCash, Easypaisa, bank, cash) and extends the owner's Pro period. Super admin only. */
export async function POST(request: Request) {
  if (!(await checkSuperAdmin())) return fail(401, 'UNAUTHORIZED', 'Unauthorized');
  // The sign-in cookie is sent automatically, so a write must come from this site and be JSON.
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return fail(403, 'CROSS_SITE', 'Requests must come from the console.');
  if (!request.headers.get('content-type')?.includes('application/json')) return fail(415, 'JSON_REQUIRED', 'Send JSON.');
  try {
    const text = await request.text();
    if (text.length > 2048) throw new ProError(413, 'TOO_LARGE', 'Request too large.');
    let body: unknown;
    try { body = JSON.parse(text); } catch { throw new ProError(400, 'INVALID_JSON', 'Invalid request.'); }
    const now = Date.now();
    const result = await recordManualPayment(validatePaymentRequest(body, now), superAdminEmail() ?? 'super-admin', now);
    return NextResponse.json({ ok: true, periodEnd: result.subscription.currentPeriodEnd, message: result.audit }, { headers });
  } catch (error) {
    if (error instanceof ProError) return fail(error.status, error.code, error.message);
    console.error('[API Admin Payments POST Error]:', error);
    return fail(500, 'SERVER_ERROR', 'The payment was not saved. Try again.');
  }
}
