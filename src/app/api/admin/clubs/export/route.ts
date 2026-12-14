import { NextResponse } from 'next/server';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminClubRows } from '@/lib/admin-clubs';
import { clubsCsv, listClubs, parseClubQuery } from '@/core/admin-clubs';

export const dynamic = 'force-dynamic';

/** CSV of the clubs the list is showing: same tab and city filters, every page. */
export async function GET(request: Request) {
  if (!(await checkSuperAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const query = parseClubQuery(new URL(request.url).searchParams);
    const rows = await adminClubRows();
    const { rows: all } = listClubs(rows, { ...query, page: 1 }, Math.max(1, rows.length));
    return new NextResponse(clubsCsv(all), { headers: {
      'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="cuecloud-clubs.csv"', 'Cache-Control': 'no-store',
    } });
  } catch (error) {
    console.error('[API Admin Clubs Export Error]:', error);
    return NextResponse.json({ error: 'The export is unavailable. Try again shortly.' }, { status: 500 });
  }
}
