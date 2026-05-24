'use client';

import { useState, useEffect } from 'react';
import Badge from '@/components/Badge';
import { useTableStore } from '@/stores/useTableStore';
import { GameType } from '@/lib/constants';

const TYPE_COLORS: Record<GameType, 'green' | 'blue' | 'purple' | 'amber'> = {
  '6 Ball': 'green',
  '10 Ball': 'blue',
  'Full Frame': 'purple',
  'Century': 'amber'
};

export default function LogPage() {
  const [mounted, setMounted] = useState(false);
  const [selTable, setSelTable] = useState('All tables');
  const [selType, setSelType] = useState('All game types');
  const [selPeriod, setSelPeriod] = useState('Today');

  const logs = useTableStore(s => s.logs);
  const tables = useTableStore(s => s.tables);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="text-[12px] text-textTertiary py-10 animate-pulse text-center">Loading log history...</div>;
  }

  // --- Date boundaries ---
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);

  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - 7);

  const monthStart = new Date(todayStart);
  monthStart.setDate(1);

  // --- Filtering ---
  const filteredLogs = logs.filter(l => {
    // 1. Table filter
    if (selTable !== 'All tables' && l.tableName !== selTable) {
      return false;
    }
    // 2. Game type filter
    if (selType !== 'All game types' && l.gameType !== selType) {
      return false;
    }
    // 3. Period filter
    const logDate = new Date(l.timestamp);
    if (selPeriod === 'Today') {
      return logDate >= todayStart;
    } else if (selPeriod === 'Yesterday') {
      return logDate >= yesterdayStart && logDate < todayStart;
    } else if (selPeriod === 'This week') {
      return logDate >= weekStart;
    } else if (selPeriod === 'This month') {
      return logDate >= monthStart;
    }
    return true; // All time
  });

  // --- Dynamic calculations for filtered logs ---
  const totalGames = filteredLogs.reduce((sum, l) => sum + l.gamesCount, 0);
  const totalCash = filteredLogs.reduce((sum, l) => sum + l.cashAmount, 0);

  // --- Time Formatter ---
  const formatTimeStr = (isoStr: string) => {
    const d = new Date(isoStr);
    let hrs = d.getHours();
    const mins = d.getMinutes().toString().padStart(2, '0');
    const ampm = hrs >= 12 ? 'PM' : 'AM';
    hrs = hrs % 12 === 0 ? 12 : hrs % 12;
    
    const isToday = d.toDateString() === new Date().toDateString();
    if (isToday) {
      return `${hrs}:${mins} ${ampm}`;
    } else {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${d.getDate()} ${months[d.getMonth()]}, ${hrs}:${mins} ${ampm}`;
    }
  };

  return (
    <div>
      <div className="text-[15px] font-medium mb-3">Log history</div>
      
      <div className="flex gap-[7px] mb-3 items-center flex-wrap">
        <select 
          value={selTable}
          onChange={(e) => setSelTable(e.target.value)}
          className="font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] cursor-pointer"
        >
          <option>All tables</option>
          {tables.map(t => (
            <option key={t.id} value={t.name}>{t.name}</option>
          ))}
        </select>
        
        <select 
          value={selType}
          onChange={(e) => setSelType(e.target.value)}
          className="font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] cursor-pointer"
        >
          <option>All game types</option>
          <option>6 Ball</option>
          <option>10 Ball</option>
          <option>Full Frame</option>
          <option>Century</option>
        </select>
        
        <select 
          value={selPeriod}
          onChange={(e) => setSelPeriod(e.target.value)}
          className="font-sans text-[12px] px-[10px] py-[5px] rounded-md border-0.5 border-border bg-primary text-textPrimary outline-none focus:border-[#888] cursor-pointer"
        >
          <option>Today</option>
          <option>Yesterday</option>
          <option>This week</option>
          <option>This month</option>
          <option>All time</option>
        </select>
        
        <div className="ml-auto text-[11px] text-textTertiary">
          {filteredLogs.length} entr{filteredLogs.length === 1 ? 'y' : 'ies'}
        </div>
      </div>

      <div className="bg-primary border-0.5 border-border rounded-lg mb-[10px] overflow-hidden">
        <table className="w-full border-collapse text-[12px] table-fixed">
          <thead>
            <tr>
              <th className="w-[20%] text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Table</th>
              <th className="w-[20%] text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Game type</th>
              <th className="w-[30%] text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Logged at</th>
              <th className="w-[12%] text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Games</th>
              <th className="w-[18%] text-left py-[7px] px-[10px] text-[11px] font-medium text-textTertiary border-b-0.5 border-border">Cash</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-textTertiary text-[12px] bg-primary">
                  No games logged yet for these filters.
                </td>
              </tr>
            ) : (
              filteredLogs.map((entry, i) => (
                <tr key={entry.id}>
                  <td className={`py-[8px] px-[10px] text-textPrimary font-medium ${i !== filteredLogs.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                    {entry.tableName}
                  </td>
                  <td className={`py-[8px] px-[10px] text-textSecondary ${i !== filteredLogs.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                    <Badge color={TYPE_COLORS[entry.gameType]}>{entry.gameType}</Badge>
                  </td>
                  <td className={`py-[8px] px-[10px] text-textTertiary ${i !== filteredLogs.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                    {formatTimeStr(entry.timestamp)}
                  </td>
                  <td className={`py-[8px] px-[10px] text-textSecondary ${i !== filteredLogs.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                    {entry.gamesCount}
                  </td>
                  <td className={`py-[8px] px-[10px] text-textSecondary ${i !== filteredLogs.length - 1 ? 'border-b-0.5 border-border' : ''}`}>
                    PKR {entry.cashAmount.toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-secondary border-0.5 border-border rounded-lg p-[10px] px-[14px]">
        <div className="flex justify-between text-[12px]">
          <span className="text-textSecondary">{selPeriod}&apos;s total</span>
          <span className="font-medium text-textPrimary">
            {totalGames} game{totalGames !== 1 ? 's' : ''} · PKR {totalCash.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}
