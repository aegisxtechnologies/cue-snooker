import { NextResponse } from 'next/server';
import { getClubContext } from '@/lib/auth';
import { syncedCustomer, whenSynced } from '@/lib/web-club-api';

export const dynamic = 'force-dynamic';

/**
 * POST /api/club/customer  { logId, customer: { name, phone? } | null }
 * Puts who owes a bill on it (the Dues list), changes it, or takes it off. No money changes. As on the phone, anyone who can log
 * games may name a bill. Only a Pro owner's synced club keeps unpaid bills; a Free club's own website data has none.
 */
export async function POST(req: Request) {
  const context = await getClubContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  const synced = await whenSynced(context, club => syncedCustomer(club, body));
  if (synced) return synced;
  return NextResponse.json({ error: 'Pay later and the Dues list are part of CueCloud Pro.', code: 'PRO_REQUIRED' }, { status: 403 });
}
