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
    select: { name: true, city: true, suspended: true }
  });

  // 'synced': this website and the owner's phones share one club. 'paused': Pro lapsed. 'legacy': the website's own data.
  const web = await webClub(context).catch(() => ({ mode: 'legacy' as const }));
  const sync = web.mode;
  // An owner with several clubs may be looking at an extra club picked on this browser (Clubs page).
  const extra = web.mode === 'synced' ? web.extra : undefined;

  return NextResponse.json({
    userId: context.userId,
    // A Free club is kept in the browser, one copy per club: the browser keys its saved data by this id.
    clubId: context.clubId,
    name: context.userName,
    role: context.userRole,
    clubName: extra?.name || club?.name || 'Snooker Club',
    extraClub: !!extra,
    // Lets the website pick the CueCloud messages written for this city.
    city: extra?.city || club?.city || '',
    suspended: club?.suspended || false,
    sync,
    isSuperAdmin: await checkSuperAdmin()
  });
}
