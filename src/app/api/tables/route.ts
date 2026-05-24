import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClubContext } from '@/lib/auth';

export async function GET() {
  const context = await getClubContext();
  if (!context) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // ALWAYS filter by clubId
  const tables = await prisma.table.findMany({
    where: { 
      clubId: context.clubId, 
      isActive: true 
    },
    orderBy: {
      name: 'asc'
    }
  });

  return NextResponse.json(tables);
}
