import { NextResponse } from 'next/server';
import { getClubContext } from '@/lib/auth';
import { syncedFinance, whenSynced } from '@/lib/web-club-api';

export const dynamic = 'force-dynamic';

/**
 * POST /api/club/finance  { logId, action: 'collect' | 'refund' | 'discount' | 'correct', amount?, gamesCount?, reason? }
 * Collects the unpaid part of a bill, refunds, discounts it, or corrects its games, with the same rules the phone app applies.
 * Only a Pro owner's synced club keeps this ledger; a Free club's own website data has none.
 */
export async function POST(req: Request) {
  const context = await getClubContext();
  if (!context) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (context.userRole !== 'owner') return NextResponse.json({ error: 'Only the club owner can adjust a bill' }, { status: 403 });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  const synced = await whenSynced(context, club => syncedFinance(club, body));
  if (synced) return synced;
  return NextResponse.json({ error: 'Bill adjustments (payments, refunds, discounts) are part of CueCloud Pro.', code: 'PRO_REQUIRED' }, { status: 403 });
}
