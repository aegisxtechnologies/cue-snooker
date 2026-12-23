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

    // 1. Game Type Popularity
    const gameLogs = await prisma.gameLog.findMany({
      select: {
        gameType: true,
        gamesCount: true,
        cashAmount: true
      }
    });

    const gameTypeCounts: Record<string, { sessions: number; totalGames: number; totalCash: number }> = {};
    gameLogs.forEach(log => {
      const type = log.gameType || 'Standard';
      if (!gameTypeCounts[type]) {
        gameTypeCounts[type] = { sessions: 0, totalGames: 0, totalCash: 0 };
      }
      gameTypeCounts[type].sessions += 1;
      gameTypeCounts[type].totalGames += log.gamesCount;
      gameTypeCounts[type].totalCash += log.cashAmount;
    });

    const gameTypePopularity = Object.entries(gameTypeCounts).map(([type, stats]) => ({
      name: type,
      sessions: stats.sessions,
      games: stats.totalGames,
      cash: stats.totalCash
    })).sort((a, b) => b.games - a.games);

    // 2. Club Revenue & Activity Ranking
    const clubs = await prisma.club.findMany({
      select: {
        id: true,
        name: true,
        city: true,
        _count: {
          select: {
            tables: true,
            users: true
          }
        },
        dailySummaries: {
          select: {
            totalGames: true,
            totalCash: true
          }
        }
      }
    });

    const clubRankings = clubs.map(club => {
      const totalGames = club.dailySummaries.reduce((sum, s) => sum + s.totalGames, 0);
      const totalCash = club.dailySummaries.reduce((sum, s) => sum + s.totalCash, 0);
      return {
        id: club.id,
        name: club.name,
        city: club.city,
        tablesCount: club._count.tables,
        usersCount: club._count.users,
        totalGames,
        totalCash
      };
    }).sort((a, b) => b.totalCash - a.totalCash);

    // 3. System Peak Hours Analysis
    const peakHourAggregates = await prisma.dailySummary.groupBy({
      by: ['peakHour'],
      _count: {
        id: true
      },
      where: {
        peakHour: {
          not: null
        }
      }
    });

    const peakHours = peakHourAggregates
      .map(item => {
        const hour = item.peakHour as number;
        const period = hour >= 12 ? 'PM' : 'AM';
        const displayHour = hour % 12 === 0 ? 12 : hour % 12;
        return {
          hour,
          displayHour: `${displayHour} ${period}`,
          count: item._count.id
        };
      })
      .sort((a, b) => a.hour - b.hour);

    return NextResponse.json({
      gameTypePopularity,
      clubRankings,
      peakHours
    });
  } catch (error) {
    console.error('[API Admin Analytics GET Error]:', error);
    return NextResponse.json({ error: errorMessage(error) || 'Internal server error.' }, { status: 500 });
  }
}
