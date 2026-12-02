'use client';

import { useState } from 'react';
import StatCard from '@/components/dashboard/StatCard';
import BarChart from '@/components/dashboard/BarChart';
import Badge from '@/components/Badge';
import { GameType } from '@/lib/constants';
import { IconDownload, IconRefresh } from '@tabler/icons-react';

const TYPE_COLORS: Record<GameType, 'green' | 'blue' | 'purple' | 'amber'> = {
  '6 Ball': 'green',
  '10 Ball': 'blue',
  'Full Frame': 'purple',
  'Century': 'amber'
};

export interface LogEntry {
  id: string;
  tableId: string;
  tableName: string;
  gameType: GameType;
  gamesCount: number;
  cashAmount: number;
  timestamp: string;
}

export interface TableEntry {
  id: string;
  name: string;
}

interface ReportsClientProps {
  onRefresh: () => Promise<void>;
  onNavigate?: (path: string) => void;
  demo?: boolean;
  initialTables: TableEntry[];
  initialLogs: LogEntry[];
}

export default function ReportsClient({ initialTables, initialLogs, onRefresh, onNavigate, demo = false }: ReportsClientProps) {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } catch (e) {
      console.error(e);
    } finally {
      setTimeout(() => setRefreshing(false), 500);
    }
  };
  // --- Date Range Definitions ---
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const thisMonthStart = new Date(todayStart);
  thisMonthStart.setDate(1);

  const lastMonthStart = new Date(thisMonthStart);
  lastMonthStart.setMonth(lastMonthStart.getMonth() - 1);

  // --- Monthly Cash ---
  const monthLogs = initialLogs.filter(l => new Date(l.timestamp) >= thisMonthStart);
  const monthCash = monthLogs.reduce((sum, l) => sum + l.cashAmount, 0);

  const lastMonthLogs = initialLogs.filter(l => {
    const d = new Date(l.timestamp);
    return d >= lastMonthStart && d < thisMonthStart;
  });
  const lastMonthCash = lastMonthLogs.reduce((sum, l) => sum + l.cashAmount, 0);

  let vsText = '';
  let vsType: 'up' | 'down' = 'up';
  if (lastMonthCash === 0) {
    vsText = monthCash > 0 ? '↑ 100% vs last month' : '0% vs last month';
    vsType = 'up';
  } else {
    const diff = monthCash - lastMonthCash;
    const pct = Math.round((Math.abs(diff) / lastMonthCash) * 100);
    if (diff >= 0) {
      vsText = `↑ ${pct}% vs last month`;
      vsType = 'up';
    } else {
      vsText = `↓ ${pct}% vs last month`;
      vsType = 'down';
    }
  }

  const daysSoFar = Math.max(1, todayStart.getDate());
  const avgDaily = Math.round(monthCash / daysSoFar);

  const monthTypeRevenue: Record<GameType, number> = {
    '6 Ball': 0, '10 Ball': 0, 'Full Frame': 0, 'Century': 0,
  };
  monthLogs.forEach(l => {
    if (l.gameType in monthTypeRevenue) {
      monthTypeRevenue[l.gameType] += l.cashAmount;
    }
  });

  let bestType: GameType = 'Full Frame';
  let bestCash = 0;
  Object.entries(monthTypeRevenue).forEach(([t, cash]) => {
    if (cash > bestCash) {
      bestCash = cash;
      bestType = t as GameType;
    }
  });
  const bestPct = monthCash > 0 ? Math.round((bestCash / monthCash) * 100) : 0;
  const bestSub = monthCash > 0 ? `${bestPct}% of revenue` : '0% of revenue';

  // --- Last 7 Days Chart ---
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const chartData = [];
  let peakIndex = 0;
  let maxDayCash = -1;

  for (let i = 6; i >= 0; i--) {
    const d = new Date(todayStart);
    d.setDate(d.getDate() - i);
    const start = new Date(d);
    const end = new Date(d);
    end.setDate(end.getDate() + 1);

    const dayLogs = initialLogs.filter(l => {
      const logDate = new Date(l.timestamp);
      return logDate >= start && logDate < end;
    });
    const dayAmt = dayLogs.reduce((sum, l) => sum + l.cashAmount, 0);
    if (dayAmt > maxDayCash) {
      maxDayCash = dayAmt;
      peakIndex = 6 - i;
    }
    chartData.push({ name: dayNames[start.getDay()], value: dayAmt });
  }

  // --- Revenue By Game Type All-Time ---
  const totalTypeRevenue: Record<GameType, number> = {
    '6 Ball': 0, '10 Ball': 0, 'Full Frame': 0, 'Century': 0,
  };
  initialLogs.forEach(l => {
    if (l.gameType in totalTypeRevenue) {
      totalTypeRevenue[l.gameType] += l.cashAmount;
    }
  });
  const totalCashAllTime = Object.values(totalTypeRevenue).reduce((sum, v) => sum + v, 0);
  const gameTypeRevenueList = (Object.keys(totalTypeRevenue) as GameType[]).map(gt => {
    const cash = totalTypeRevenue[gt];
    const pct = totalCashAllTime > 0 ? Math.round((cash / totalCashAllTime) * 100) : 0;
    return { label: gt, percent: pct };
  }).sort((a, b) => b.percent - a.percent);

  // --- Table Performance ---
  const uniqueDays = new Set(initialLogs.map(l => new Date(l.timestamp).toDateString())).size;
  const divisor = Math.max(1, uniqueDays);

  const tablePerformanceList = initialTables.map(t => {
    const tLogs = initialLogs.filter(l => l.tableId === t.id);
    const gCount = tLogs.reduce((sum, l) => sum + l.gamesCount, 0);
    const cAmt = tLogs.reduce((sum, l) => sum + l.cashAmount, 0);

    const tableTypeRev: Record<GameType, number> = {
      '6 Ball': 0, '10 Ball': 0, 'Full Frame': 0, 'Century': 0,
    };
    tLogs.forEach(l => {
      if (l.gameType in tableTypeRev) {
        tableTypeRev[l.gameType] += l.cashAmount;
      }
    });
    let topGt: GameType = '6 Ball';
    let maxGtAmt = -1;
    Object.entries(tableTypeRev).forEach(([gt, amt]) => {
      if (amt > maxGtAmt) {
        maxGtAmt = amt;
        topGt = gt as GameType;
      }
    });

    return {
      t: t.name,
      g: gCount,
      c: `PKR ${cAmt.toLocaleString()}`,
      tp: gCount > 0 ? topGt : '—' as string,
      tc: gCount > 0 ? TYPE_COLORS[topGt] : undefined,
      a: Number((gCount / divisor).toFixed(1))
    };
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-[14px]">
        <div className="text-[15px] font-medium">Reports</div>
        <div className="flex items-center gap-[6px]">
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-[4px] text-[11px] px-3 py-[5px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary disabled:opacity-50"
          >
            <IconRefresh size={12} className={refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>

          <button
            disabled={demo} title={demo ? "PDF export is not implemented on Android" : undefined} onClick={() => window.print()}
            className="flex items-center gap-[4px] text-[11px] px-3 py-[5px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary"
          >
            <IconDownload size={12} /> Export PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-[14px]">
        <StatCard label="This month" value={monthCash.toLocaleString()} subValue={vsText} subType={vsType} valueSize="normal" />
        <StatCard label="Avg daily" value={avgDaily.toLocaleString()} subValue="PKR per day" valueSize="normal" />
        <StatCard label="Best game type" value={monthCash > 0 ? bestType : '—'} subValue={bestSub} valueSize="normal" />
      </div>

      <div className="grid grid-cols-2 gap-[10px] mb-[10px]">
        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[13px] font-medium">Revenue — last 7 days</span>
          </div>
          <BarChart data={chartData} peakIndex={peakIndex} />
        </div>

        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[13px] font-medium">Revenue by game type</span>
          </div>
          <div>
            {gameTypeRevenueList.map((gt, i) => (
              <div key={i} className="mb-[10px]">
                <div className="flex justify-between mb-[3px]">
                  <span className="text-[11px] text-textSecondary">{gt.label}</span>
                  <span className="text-[11px] font-medium">{gt.percent}%</span>
                </div>
                <div className="bg-secondary rounded-[3px] h-[6px]">
                  <div
                    className="h-full rounded-[3px] bg-green transition-all"
                    style={{ width: `${gt.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[13px] font-medium">Table performance</span>
        </div>
        <table className="w-full border-collapse text-[12px] table-fixed">
          <thead>
            <tr>
              <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Table</th>
              <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Total games</th>
              <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Total cash</th>
              <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Top game type</th>
              <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Avg/day</th>
            </tr>
          </thead>
          <tbody>
            {tablePerformanceList.map((row, i, arr) => (
              <tr key={i}>
                <td className={`py-[8px] px-[10px] text-textPrimary font-medium ${i !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>{row.t}</td>
                <td className={`py-[8px] px-[10px] text-textSecondary ${i !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>{row.g}</td>
                <td className={`py-[8px] px-[10px] text-textSecondary ${i !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>{row.c}</td>
                <td className={`py-[8px] px-[10px] text-textSecondary ${i !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                  {row.g > 0 ? (
                    <Badge color={row.tc}>{row.tp}</Badge>
                  ) : (
                    <span className="text-textTertiary">—</span>
                  )}
                </td>
                <td className={`py-[8px] px-[10px] text-textSecondary ${i !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>{row.a}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
