'use client';

import React, { useEffect, useState } from 'react';
import { 
  IconChartBar, 
  IconDeviceGamepad, 
  IconBuildingStore, 
  IconClock, 
  IconCoins 
} from '@tabler/icons-react';

interface GamePopularity {
  name: string;
  sessions: number;
  games: number;
  cash: number;
}

interface ClubRanking {
  id: string;
  name: string;
  city: string;
  tablesCount: number;
  usersCount: number;
  totalGames: number;
  totalCash: number;
}

interface PeakHour {
  hour: number;
  displayHour: string;
  count: number;
}

export default function UsageAnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [gamePopularity, setGamePopularity] = useState<GamePopularity[]>([]);
  const [clubRankings, setClubRankings] = useState<ClubRanking[]>([]);
  const [peakHours, setPeakHours] = useState<PeakHour[]>([]);

  useEffect(() => {
    fetch('/api/admin/analytics')
      .then(res => res.json())
      .then(data => {
        if (!data.error) {
          setGamePopularity(data.gamePopularity || []);
          setClubRankings(data.clubRankings || []);
          setPeakHours(data.peakHours || []);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching analytics:', err);
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="flex flex-col items-center gap-2">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-red border-t-transparent" />
          <p className="text-sm text-textSecondary font-sans">Compiling usage patterns...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Page Header */}
      <div>
        <h1 className="text-xl font-bold text-textPrimary font-sans">System Intelligence</h1>
        <p className="text-xs text-textSecondary font-sans">
          Analyze relative club performance, game preference trends, and historical usage peak metrics.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Game Types Popularity */}
        <div className="bg-primary border border-border rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-secondary pb-3">
            <IconDeviceGamepad className="text-red" size={20} />
            <h3 className="font-bold text-textPrimary text-xs uppercase tracking-wider font-mono">
              Game Mode Popularity
            </h3>
          </div>

          <div className="space-y-4">
            {gamePopularity.length > 0 ? (
              gamePopularity.map((game, index) => {
                const totalGamesPlayed = gamePopularity.reduce((sum, g) => sum + g.games, 0);
                const percentage = Math.round((game.games / (totalGamesPlayed || 1)) * 100);
                return (
                  <div key={index} className="space-y-1">
                    <div className="flex justify-between text-xs font-sans">
                      <span className="font-bold text-textPrimary">{game.name}</span>
                      <span className="text-textSecondary font-mono">{game.games} games ({percentage}%)</span>
                    </div>
                    <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                      <div className="h-full bg-red rounded-full" style={{ width: `${percentage}%` }} />
                    </div>
                    <div className="text-[10px] text-textTertiary flex justify-between font-mono">
                      <span>{game.sessions} sessions</span>
                      <span>PKR {game.cash.toLocaleString()} cash</span>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-textTertiary text-center py-6">No historical matches registered.</p>
            )}
          </div>
        </div>

        {/* System Peak Hours */}
        <div className="bg-primary border border-border rounded-xl p-5 shadow-sm space-y-4 lg:col-span-2">
          <div className="flex items-center gap-2 border-b border-secondary pb-3">
            <IconClock className="text-red" size={20} />
            <h3 className="font-bold text-textPrimary text-xs uppercase tracking-wider font-mono">
              Peak Traffic Hours Analysis
            </h3>
          </div>

          {peakHours.length > 0 ? (
            <div className="flex items-end justify-between h-[180px] pt-4 px-2">
              {peakHours.map((hour, idx) => {
                const maxCount = Math.max(...peakHours.map(h => h.count || 1));
                const percentage = Math.round((hour.count / maxCount) * 100);
                return (
                  <div key={idx} className="flex flex-col items-center flex-1 group">
                    <div className="relative w-5 bg-secondary rounded-t group-hover:bg-red/20 transition-all duration-200" style={{ height: `${percentage}%` }}>
                      <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-textPrimary text-white text-[9px] py-0.5 px-1.5 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap font-mono">
                        {hour.count} peaks
                      </div>
                    </div>
                    <span className="text-[9px] text-textSecondary font-mono mt-2 origin-center -rotate-45">{hour.displayHour}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex h-[180px] items-center justify-center bg-secondary/50 rounded-lg">
              <span className="text-xs text-textTertiary font-sans">No peak hour aggregates recorded yet.</span>
            </div>
          )}
        </div>

      </div>

      {/* Club Rankings */}
      <div className="bg-primary border border-border rounded-xl shadow-sm overflow-hidden">
        <div className="p-5 border-b border-secondary flex items-center gap-2">
          <IconBuildingStore className="text-red" size={20} />
          <h3 className="font-bold text-textPrimary text-xs uppercase tracking-wider font-mono">
            SaaS Club Leaderboard & Revenue Ranking
          </h3>
        </div>

        {clubRankings.length > 0 ? (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-secondary/50 border-b border-border text-textSecondary font-mono uppercase">
                <th className="p-4 pl-6">Rank</th>
                <th className="p-4">Club name</th>
                <th className="p-4">City</th>
                <th className="p-4 text-center">Tables Online</th>
                <th className="p-4 text-center">Matches Played</th>
                <th className="p-4 pr-6 text-right">Cash Revenue Generated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-textSecondary">
              {clubRankings.map((club, idx) => (
                <tr key={club.id} className="hover:bg-secondary/20 transition-colors">
                  <td className="p-4 pl-6 font-mono font-bold text-textPrimary">
                    #{idx + 1}
                  </td>
                  <td className="p-4 font-bold text-textPrimary">
                    {club.name}
                  </td>
                  <td className="p-4">
                    {club.city}
                  </td>
                  <td className="p-4 text-center font-mono">
                    {club.tablesCount}
                  </td>
                  <td className="p-4 text-center font-mono font-semibold text-textPrimary">
                    {club.totalGames}
                  </td>
                  <td className="p-4 pr-6 text-right font-mono font-bold text-green flex justify-end items-center gap-1.5">
                    <IconCoins size={14} />
                    PKR {club.totalCash.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-xs text-textTertiary text-center py-12">No onboarded clubs recorded in the ledger.</p>
        )}
      </div>

    </div>
  );
}
