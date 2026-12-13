import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';
import { checkSuperAdmin } from '@/lib/adminAuth';

export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const club = await prisma.club.findUnique({
    where: { id: context.clubId },
    select: { name: true, suspended: true }
  });

  return NextResponse.json({
    name: context.userName,
    role: context.userRole,
    clubName: club?.name || 'Snooker Club',
    suspended: club?.suspended || false,
    isSuperAdmin: await checkSuperAdmin()
  });
}
