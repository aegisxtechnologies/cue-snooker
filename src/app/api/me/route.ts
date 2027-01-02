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

  // Independent lookups, run together. 'synced': this website and the owner's phones share one club. 'paused': Pro lapsed.
  // 'legacy': the website's own data.
  const [club, web, isSuperAdmin] = await Promise.all([
    prisma.club.findUnique({ where: { id: context.clubId }, select: { name: true, city: true, suspended: true } }),
    webClub(context).catch(() => ({ mode: 'legacy' as const })),
    checkSuperAdmin(),
  ]);
  const sync = web.mode;
  // An owner with several clubs may be looking at an extra club picked on this browser (Clubs page).
  const extra = web.mode === 'synced' ? web.extra : undefined;

  return NextResponse.json({
    userId: context.userId,
    name: context.userName,
    role: context.userRole,
    clubName: extra?.name || club?.name || 'Snooker Club',
    extraClub: !!extra,
    // Lets the website pick the CueCloud messages written for this city.
    city: extra?.city || club?.city || '',
    suspended: club?.suspended || false,
    sync,
    isSuperAdmin
  });
}
