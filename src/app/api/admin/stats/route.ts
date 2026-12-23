import { NextResponse } from 'next/server';
import { errorMessage } from '@/lib/error-message';
import { prisma } from '@/lib/prisma';
import { checkSuperAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const isAuthorized = await checkSuperAdmin();
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 1. Gather count metrics
    const totalClubs = await prisma.club.count();
    const suspendedClubs = await prisma.club.count({ where: { suspended: true } });
    const activeClubs = totalClubs - suspendedClubs;

    const totalTables = await prisma.table.count();
    const activeTables = await prisma.table.count({ where: { isActive: true } });

    const totalUsers = await prisma.user.count();
    
    const totalSessions = await prisma.session.count();
    const activeSessions = await prisma.session.count({ where: { state: 'running' } });

    const totalGameLogs = await prisma.gameLog.count();
    const totalWhatsAppLogs = await prisma.whatsAppLog.count();
    
    const openSupportTickets = await prisma.supportTicket.count({ where: { status: 'open' } });
    const totalSupportTickets = await prisma.supportTicket.count();

    // 2. Fetch the 5 most recent audit logs
    const recentAuditLogs = await prisma.auditLog.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: {
        club: {
          select: { name: true }
        }
      }
    });

    // 3. Fetch clubs onboarding history (last 6 months)
    const rawClubs = await prisma.club.findMany({
      select: { createdAt: true }
    });

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyGrowth: Record<string, number> = {};

    rawClubs.forEach(c => {
      const date = new Date(c.createdAt);
      const key = `${monthNames[date.getMonth()]} ${date.getFullYear()}`;
      monthlyGrowth[key] = (monthlyGrowth[key] || 0) + 1;
    });

    const growthChartData = Object.entries(monthlyGrowth).map(([name, count]) => ({
      name,
      clubs: count
    })).slice(-6); // Last 6 months

    // 4. Fetch daily activity aggregate (last 7 days of daily summaries across all clubs)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const summaries = await prisma.dailySummary.findMany({
      where: {
        summaryDate: {
          gte: sevenDaysAgo
        }
      },
      select: {
        summaryDate: true,
        totalGames: true,
        totalCash: true
      },
      orderBy: { summaryDate: 'asc' }
    });

    const dailyActivity: Record<string, { games: number; cash: number }> = {};
    summaries.forEach(s => {
      const key = new Date(s.summaryDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      if (!dailyActivity[key]) {
        dailyActivity[key] = { games: 0, cash: 0 };
      }
      dailyActivity[key].games += s.totalGames;
      dailyActivity[key].cash += s.totalCash;
    });

    const activityChartData = Object.entries(dailyActivity).map(([name, data]) => ({
      name,
      games: data.games,
      cash: data.cash
    }));

    return NextResponse.json({
      metrics: {
        totalClubs,
        activeClubs,
        suspendedClubs,
        totalTables,
        activeTables,
        totalUsers,
        activeSessions,
        totalSessions,
        totalGameLogs,
        totalWhatsAppLogs,
        openSupportTickets,
        totalSupportTickets
      },
      recentAuditLogs: recentAuditLogs.map(log => ({
        id: log.id,
        actorEmail: log.actorEmail,
        action: log.action,
        clubName: log.club?.name || null,
        details: log.details,
        createdAt: log.createdAt
      })),
      growthChartData,
      activityChartData
    });
  } catch (error) {
    console.error('[API Admin Stats GET Error]:', error);
    return NextResponse.json({ error: errorMessage(error) || 'Internal server error.' }, { status: 500 });
  }
}
