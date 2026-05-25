import { NextResponse } from 'next/server';
import { revalidateTag, revalidatePath } from 'next/cache';
import { getClubContext } from '@/lib/auth';

/**
 * POST /api/revalidate
 * Manual cache buster triggered by the client-side "Refresh" button.
 * Clears the server-side Prisma data tags and Next.js page segment caches.
 */
export async function POST() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Bust both server-side Prisma cache tags
  revalidateTag('tables-tag');
  revalidateTag('logs-tag');

  // Bust Next.js page caches
  revalidatePath('/dashboard');
  revalidatePath('/log');
  revalidatePath('/reports');
  revalidatePath('/settings');

  return NextResponse.json({ success: true });
}
