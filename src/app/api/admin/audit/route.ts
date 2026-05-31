import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { checkSuperAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

// GET: Retrieve system audit logs
export async function GET(req: Request) {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action');

    const whereClause: any = {};
    if (action) whereClause.action = action;

    const logs = await prisma.auditLog.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      take: 100, // Safety cap
      include: {
        club: {
          select: { name: true }
        }
      }
    });

    const formattedLogs = logs.map(log => ({
      id: log.id,
      actorEmail: log.actorEmail,
      action: log.action,
      clubName: log.club?.name || null,
      details: log.details,
      createdAt: log.createdAt
    }));

    return NextResponse.json({ logs: formattedLogs });
  } catch (error: any) {
    console.error('[API Admin Audit GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal server error.' }, { status: 500 });
  }
}
