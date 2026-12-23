import { NextResponse } from 'next/server';
import { errorMessage } from '@/lib/error-message';
import type { Prisma } from '../../../../generated/client';
import { prisma } from '@/lib/prisma';
import { checkSuperAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

// GET: Fetch system WhatsApp logs
export async function GET(req: Request) {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const clubId = searchParams.get('clubId');
    const status = searchParams.get('status');

    const whereClause: Prisma.WhatsAppLogWhereInput = {};
    if (clubId) whereClause.clubId = clubId;
    if (status) whereClause.status = status;

    const logs = await prisma.whatsAppLog.findMany({
      where: whereClause,
      orderBy: { sentAt: 'desc' },
      take: 100, // Safety cap
      include: {
        club: {
          select: { name: true }
        }
      }
    });

    const formattedLogs = logs.map(log => ({
      id: log.id,
      clubName: log.club?.name || 'Unknown Club',
      messageType: log.messageType,
      content: log.content,
      status: log.status,
      sentAt: log.sentAt,
      cost: log.cost || 0
    }));

    return NextResponse.json({ logs: formattedLogs });
  } catch (error) {
    console.error('[API Admin WhatsApp GET Error]:', error);
    return NextResponse.json({ error: errorMessage(error) || 'Internal server error.' }, { status: 500 });
  }
}
