import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { webClub } from '@/lib/web-club';

export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const club = await prisma.club.findUnique({
    where: { id: context.clubId },
    select: { name: true, suspended: true }
  });

  // 'synced': this website and the owner's phones share one club. 'paused': Pro lapsed. 'legacy': the website's own data.
  const sync = await webClub(context).then(web => web.mode, () => 'legacy' as const);

  return NextResponse.json({
    userId: context.userId,
    name: context.userName,
    role: context.userRole,
    clubName: club?.name || 'Snooker Club',
    suspended: club?.suspended || false,
    sync,
    isSuperAdmin: await checkSuperAdmin()
  });
}
