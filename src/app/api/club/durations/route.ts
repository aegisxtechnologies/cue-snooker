import { NextResponse } from 'next/server';
import { getClubContext } from '@/lib/auth';
import { syncedDurations, whenSynced } from '@/lib/web-club-api';

/**
 * PUT /api/club/durations
 * Game timer lengths (seconds per game type). For a Pro owner they are club-wide: phones and the website use the same lengths.
 * A club on the website's own data keeps them in the browser, so there is nothing to save here.
 */
export async function PUT(req: Request) {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const synced = await whenSynced(context, club => syncedDurations(club, body ?? {}));
  if (synced) return synced;
  return NextResponse.json({ success: true, synced: false });
}
