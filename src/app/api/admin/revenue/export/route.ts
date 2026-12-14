import { NextResponse } from 'next/server';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminRevenue } from '@/lib/admin-revenue';
import { revenueCsv } from '@/core/admin-revenue';

export const dynamic = 'force-dynamic';

/** CSV of the payments and overdue clubs on the Revenue page for one month. */
export async function GET(request: Request) {
  if (!(await checkSuperAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { revenue } = await adminRevenue(new URL(request.url).searchParams.get('month'));
    return new NextResponse(revenueCsv(revenue), { headers: {
      'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="cuecloud-revenue-${revenue.window.key}.csv"`, 'Cache-Control': 'no-store',
    } });
  } catch (error) {
    console.error('[API Admin Revenue Export Error]:', error);
    return NextResponse.json({ error: 'The export is unavailable. Try again shortly.' }, { status: 500 });
  }
}
