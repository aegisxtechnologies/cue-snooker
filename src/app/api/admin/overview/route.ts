import { NextResponse } from 'next/server';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminOverview } from '@/lib/admin-overview';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await checkSuperAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await adminOverview(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[API Admin Overview GET Error]:', error);
    return NextResponse.json({ error: 'The overview is unavailable. Try again shortly.' }, { status: 500 });
  }
}
