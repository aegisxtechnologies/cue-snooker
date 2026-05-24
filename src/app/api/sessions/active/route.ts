import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';

export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // ALWAYS filter by clubId through the parent Table relationship
  const sessions = await prisma.session.findMany({
    where: {
      state: 'running',
      table: {
        clubId: context.clubId
      }
    },
    include: {
      table: true
    },
    orderBy: {
      startedAt: 'desc'
    }
  });

  return NextResponse.json(sessions);
}
