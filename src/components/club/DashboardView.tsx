'use client';

import { useState } from 'react';
import StatCard from '@/components/dashboard/StatCard';
import BarChart from '@/components/dashboard/BarChart';
import Badge from '@/components/Badge';
import { GameType } from '@/lib/constants';
import { IconBrandWhatsapp } from '@tabler/icons-react';
import { IconRefresh } from '@tabler/icons-react';

type DashboardTab = 'daily' | 'weekly' | 'monthly';

export interface LogEntry {
  id: string;
  tableId: string;
  tableName: string;
  gameType: string;
  gamesCount: number;
  cashAmount: number;
  timestamp: string;
}

export interface TableEntry {
  id: string;
  name: string;
}

interface DashboardClientProps {
  onRefresh: () => Promise<void>;
  onNavigate?: (path: string) => void;
  demo?: boolean;
  initialTables: TableEntry[];
  initialLogs: LogEntry[];
}

export default function DashboardClient({ initialTables, initialLogs, onRefresh, onNavigate, demo = false }: DashboardClientProps) {
  const [tab, setTab] = useState<DashboardTab>('daily');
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

  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);

  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - 7);

  const lastWeekStart = new Date(weekStart);
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);

  const monthStart = new Date(todayStart);
  monthStart.setDate(1);

  const lastMonthStart = new Date(monthStart);
  lastMonthStart.setMonth(lastMonthStart.getMonth() - 1);

  // --- Dynamic Dashboard Config Calculations ---
  const getDashboardConfig = () => {
    let currentLogs: LogEntry[] = [];
    let compareLogs: LogEntry[] = [];
    let label = '';
    let totalLabel = '';
    let dataSlots: { name: string; value: number }[] = [];
    let peakIndex = 0;
    let peakHourText = '—';
    let topName = '—';
    let topSub = '0 games';

    if (tab === 'daily') {
      label = 'Revenue today';
      currentLogs = initialLogs.filter(l => new Date(l.timestamp) >= todayStart);
      compareLogs = initialLogs.filter(l => {
        const d = new Date(l.timestamp);
        return d >= yesterdayStart && d < todayStart;
      });

      const slots = [
        { name: '10 AM', minH: 0, maxH: 10, value: 0 },
        { name: '12 PM', minH: 11, maxH: 12, value: 0 },
        { name: '2 PM', minH: 13, maxH: 14, value: 0 },
        { name: '4 PM', minH: 15, maxH: 16, value: 0 },
        { name: '6 PM', minH: 17, maxH: 18, value: 0 },
        { name: '8 PM', minH: 19, maxH: 20, value: 0 },
        { name: '10 PM', minH: 21, maxH: 24, value: 0 },
      ];

      currentLogs.forEach(l => {
        const hour = new Date(l.timestamp).getHours();
        const slot = slots.find(s => hour >= s.minH && hour <= s.maxH);
        if (slot) slot.value += l.cashAmount;
      });

      dataSlots = slots.map(s => ({ name: s.name, value: s.value }));

      const hoursCount: Record<number, number> = {};
      currentLogs.forEach(l => {
        const hr = new Date(l.timestamp).getHours();
        hoursCount[hr] = (hoursCount[hr] || 0) + l.gamesCount;
      });
      let maxHr = -1;
      let maxGames = 0;
      Object.entries(hoursCount).forEach(([hrStr, count]) => {
        if (count > maxGames) {
          maxGames = count;
          maxHr = Number(hrStr);
        }
      });
      if (maxHr !== -1) {
        const start = maxHr % 12 === 0 ? 12 : maxHr % 12;
        const startAmPm = maxHr >= 12 ? 'PM' : 'AM';
        const endHr = (maxHr + 1) % 24;
        const end = endHr % 12 === 0 ? 12 : endHr % 12;
        const endAmPm = endHr >= 12 ? 'PM' : 'AM';
        peakHourText = `${start} ${startAmPm} – ${end} ${endAmPm}`;
      }

      let maxVal = -1;
      dataSlots.forEach((s, idx) => {
        if (s.value > maxVal) {
          maxVal = s.value;
          peakIndex = idx;
        }
      });

      const tableGames: Record<string, { name: string; count: number }> = {};
      currentLogs.forEach(l => {
        if (!tableGames[l.tableId]) {
          tableGames[l.tableId] = { name: l.tableName, count: 0 };
        }
        tableGames[l.tableId].count += l.gamesCount;
      });
      let maxTableGames = 0;
      Object.values(tableGames).forEach(tg => {
        if (tg.count > maxTableGames) {
          maxTableGames = tg.count;
          topName = tg.name;
          topSub = `${tg.count} game${tg.count > 1 ? 's' : ''}`;
        }
      });

    } else if (tab === 'weekly') {
      label = 'Revenue this week';
      currentLogs = initialLogs.filter(l => new Date(l.timestamp) >= weekStart);
      compareLogs = initialLogs.filter(l => {
        const d = new Date(l.timestamp);
        return d >= lastWeekStart && d < weekStart;
      });

      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const slots = [
        { name: 'Mon', dayIdx: 1, value: 0 },
        { name: 'Tue', dayIdx: 2, value: 0 },
        { name: 'Wed', dayIdx: 3, value: 0 },
        { name: 'Thu', dayIdx: 4, value: 0 },
        { name: 'Fri', dayIdx: 5, value: 0 },
        { name: 'Sat', dayIdx: 6, value: 0 },
        { name: 'Sun', dayIdx: 0, value: 0 },
      ];

      currentLogs.forEach(l => {
        const dayIdx = new Date(l.timestamp).getDay();
        const slot = slots.find(s => s.dayIdx === dayIdx);
        if (slot) slot.value += l.cashAmount;
      });

      dataSlots = slots.map(s => ({ name: s.name, value: s.value }));

      let maxVal = -1;
      let peakDay = '—';
      dataSlots.forEach((s, idx) => {
        if (s.value > maxVal) {
          maxVal = s.value;
          peakIndex = idx;
          peakDay = s.name;
        }
      });
      if (maxVal > 0) {
        peakHourText = peakDay;
      }

      const dayGames: Record<string, number> = {};
      currentLogs.forEach(l => {
        const dayName = dayNames[new Date(l.timestamp).getDay()];
        dayGames[dayName] = (dayGames[dayName] || 0) + l.gamesCount;
      });
      let maxDayGames = 0;
      Object.entries(dayGames).forEach(([dayName, count]) => {
        if (count > maxDayGames) {
          maxDayGames = count;
          topName = dayName;
          topSub = `${count} game${count > 1 ? 's' : ''}`;
        }
      });

    } else {
      label = 'Revenue this month';
      currentLogs = initialLogs.filter(l => new Date(l.timestamp) >= monthStart);
      compareLogs = initialLogs.filter(l => {
        const d = new Date(l.timestamp);
        return d >= lastMonthStart && d < monthStart;
      });

      const slots = [
        { name: 'Wk 1', minD: 1, maxD: 7, value: 0 },
        { name: 'Wk 2', minD: 8, maxD: 14, value: 0 },
        { name: 'Wk 3', minD: 15, maxD: 21, value: 0 },
        { name: 'Wk 4', minD: 22, maxD: 31, value: 0 },
      ];

      currentLogs.forEach(l => {
        const dayOfMonth = new Date(l.timestamp).getDate();
        const slot = slots.find(s => dayOfMonth >= s.minD && dayOfMonth <= s.maxD);
        if (slot) slot.value += l.cashAmount;
      });

      dataSlots = slots.map(s => ({ name: s.name, value: s.value }));

      let maxVal = -1;
      let peakWk = '—';
      dataSlots.forEach((s, idx) => {
        if (s.value > maxVal) {
          maxVal = s.value;
          peakIndex = idx;
          peakWk = s.name;
        }
      });
      if (maxVal > 0) {
        peakHourText = peakWk;
      }

      const wkGames: Record<string, number> = {};
      currentLogs.forEach(l => {
        const dayOfMonth = new Date(l.timestamp).getDate();
        const wk = slots.find(s => dayOfMonth >= s.minD && dayOfMonth <= s.maxD)?.name || 'Wk 4';
        wkGames[wk] = (wkGames[wk] || 0) + l.gamesCount;
      });
      let maxWkGames = 0;
      Object.entries(wkGames).forEach(([wkName, count]) => {
        if (count > maxWkGames) {
          maxWkGames = count;
          topName = wkName;
          topSub = `${count} game${count > 1 ? 's' : ''}`;
        }
      });
    }

    const currentCash = currentLogs.reduce((sum, l) => sum + l.cashAmount, 0);
    const compareCash = compareLogs.reduce((sum, l) => sum + l.cashAmount, 0);
    const currentGames = currentLogs.reduce((sum, l) => sum + l.gamesCount, 0);

    totalLabel = `PKR ${currentCash.toLocaleString()}`;

    let vsText = '';
    let vsType: 'up' | 'down' = 'up';
    if (compareCash === 0) {
      vsText = currentCash > 0 ? `↑ 100% vs last period` : '0% vs last period';
      vsType = 'up';
    } else {
      const diff = currentCash - compareCash;
      const pct = Math.round((Math.abs(diff) / compareCash) * 100);
      if (diff >= 0) {
        vsText = `↑ ${pct}% vs last period`;
        vsType = 'up';
      } else {
        vsText = `↓ ${pct}% vs last period`;
        vsType = 'down';
      }
    }

    const divisor = initialTables.length || 1;
    const avgText = `Avg ${Math.round(currentGames / divisor)} per table`;

    const typeSums: Record<GameType, number> = {
      '6 Ball': 0,
      '10 Ball': 0,
      'Full Frame': 0,
      'Century': 0,
    };
    currentLogs.forEach(l => {
      if (l.gameType in typeSums) {
        typeSums[l.gameType as GameType] += l.cashAmount;
      }
    });

    const typeBadges = [
      { label: '6Ball', value: `PKR ${typeSums['6 Ball'].toLocaleString()}`, color: 'green' as const },
      { label: '10Ball', value: `PKR ${typeSums['10 Ball'].toLocaleString()}`, color: 'blue' as const },
      { label: 'Full Frame', value: `PKR ${typeSums['Full Frame'].toLocaleString()}`, color: 'purple' as const },
      { label: 'Century', value: `PKR ${typeSums['Century'].toLocaleString()}`, color: 'amber' as const }
    ];

    const tableBreakdown = initialTables.map(t => {
      const tLogs = currentLogs.filter(l => l.tableId === t.id);
      const gCount = tLogs.reduce((sum, l) => sum + l.gamesCount, 0);
      const cAmt = tLogs.reduce((sum, l) => sum + l.cashAmount, 0);
      return {
        t: t.name,
        g: gCount,
        c: `PKR ${cAmt.toLocaleString()}`,
      };
    });

    return {
      cash: currentCash.toLocaleString(),
      vs: vsText,
      vsType,
      games: currentGames.toLocaleString(),
      avg: avgText,
      top: topName,
      tsub: topSub,
      peak: peakHourText,
      lbl: label,
      total: totalLabel,
      data: dataSlots,
      peakIndex,
      typeBadges,
      tableBreakdown,
    };
  };

  const cfg = getDashboardConfig();

  return (
    <div>
      <div className="flex gap-[5px] mb-[14px] items-center">
        {(['daily', 'weekly', 'monthly'] as DashboardTab[]).map(t => (
          <button type="button"
            key={t}
            onClick={() => setTab(t)}
            className={`px-[13px] py-[5px] rounded-md text-[12px] border-0.5 cursor-pointer select-none transition-colors duration-100 capitalize ${
              tab === t
                ? 'bg-textPrimary text-white border-textPrimary font-medium'
                : 'border-border text-textSecondary bg-primary hover:bg-secondary'
            }`}
          >
            {t}
          </button>
        ))}

        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="ml-auto flex items-center gap-[4px] text-[11px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-transparent text-textSecondary cursor-pointer font-sans hover:bg-secondary disabled:opacity-50"
        >
          <IconRefresh size={12} className={refreshing ? 'animate-spin' : ''} />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2 mb-[14px]">
        <StatCard label="Total cash (PKR)" value={cfg.cash} subValue={cfg.vs} subType={cfg.vsType} />
        <StatCard label="Games played" value={cfg.games} subValue={cfg.avg} />
        <StatCard label={tab === 'daily' ? 'Top table' : 'Top day'} value={cfg.top} subValue={cfg.tsub} valueSize="normal" />
        <StatCard label="Peak hour" value={cfg.peak} subValue={`${cfg.games} games total`} valueSize="normal" />
      </div>

      <div className="grid grid-cols-2 gap-[10px] mb-[10px]">
        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px]">
          <div className="flex justify-between items-center mb-3">
            <span className="text-[13px] font-medium">{cfg.lbl}</span>
            <span className="text-[11px] text-textTertiary">{cfg.total}</span>
          </div>
          <BarChart data={cfg.data} peakIndex={cfg.peakIndex} />
          <div className="flex flex-wrap gap-[5px] mt-[10px]">
            {cfg.typeBadges.map((b, i) => (
              <Badge key={i} color={b.color} className="px-2 py-[3px]">
                {b.label} {b.value}
              </Badge>
            ))}
          </div>
        </div>

        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px]">
          <div className="flex justify-between items-center mb-3">
            <span className="text-[13px] font-medium">Table breakdown</span>
          </div>
          <table className="w-full border-collapse text-[12px] table-fixed">
            <thead>
              <tr>
                <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Table</th>
                <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Games</th>
                <th className="text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Cash</th>
              </tr>
            </thead>
            <tbody>
              {cfg.tableBreakdown.map((row, i, arr) => (
                <tr key={i}>
                  <td className={`py-[8px] px-[10px] text-textPrimary font-medium ${i !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>{row.t}</td>
                  <td className={`py-[8px] px-[10px] text-textSecondary ${i !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>{row.g}</td>
                  <td className={`py-[8px] px-[10px] text-textSecondary ${i !== arr.length - 1 ? 'border-b-0.5 border-border' : ''}`}>{row.c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-greenLight border-0.5 border-[#5DCAA5] rounded-lg p-3 px-[14px]">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-[10px]">
            <IconBrandWhatsapp size={20} className="text-green" />
            <div>
              <div className="text-[12px] font-medium text-greenDark">{demo ? 'WhatsApp delivery unavailable' : 'Daily summary scheduled'}</div>
              <div className="text-[11px] text-green mt-[1px]">
                {demo ? 'Demo only · no messages are scheduled or sent' : `Sends to +92 300 xxxxxxx at 11:00 PM · Currently ${cfg.games} games logged`}
              </div>
            </div>
          </div>
          <button onClick={() => onNavigate?.("/settings")} className="text-[11px] text-greenDark cursor-pointer hover:underline">
            Edit →
          </button>
        </div>
      </div>
    </div>
  );
}
