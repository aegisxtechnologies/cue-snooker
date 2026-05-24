'use client';

import { SnookerTable } from '@/lib/constants';
import { formatTime } from '@/lib/utils';
import { useTableStore } from '@/stores/useTableStore';
import { IconPlayerPlay, IconCheck } from '@tabler/icons-react';

interface TableCardProps {
  table: SnookerTable;
  onStartClick: (id: string) => void;
  onLogClick: (id: string) => void;
}

export default function TableCard({ table, onStartClick, onLogClick }: TableCardProps) {
  const stopTable = useTableStore((s) => s.stopTable);
  const isRun = table.state === 'running';
  const isOT = table.state === 'overtime';
  const sec = isRun ? table.rem : isOT ? -table.ot : 0;

  return (
    <div className={`bg-primary border-0.5 border-border rounded-lg p-3 transition-colors duration-200 ${
      isRun ? 'border-[1.5px] border-green' : isOT ? 'border-[1.5px] border-red' : ''
    }`}>
      <div className="flex justify-between items-start mb-[7px]">
        <div>
          <div className="text-[13px] font-medium">{table.name}</div>
          <span className={`text-[10px] px-2 py-[2px] rounded-full mt-[3px] inline-block ${
            table.type ? 'bg-greenLight text-greenDark' : 'bg-secondary text-textTertiary'
          }`}>
            {table.type || 'idle'}
          </span>
        </div>
        <span className={`w-[7px] h-[7px] rounded-full mt-1 shrink-0 ${
          isRun ? 'bg-green' : isOT ? 'bg-red' : 'bg-border'
        }`} />
      </div>

      {table.state === 'idle' ? (
        <>
          <div className="text-[22px] font-medium text-border my-[6px] mb-[2px]">—</div>
          <div className="text-[10px] text-textTertiary mb-[7px]">idle</div>
        </>
      ) : (
        <>
          <div className={`text-[24px] font-medium my-[6px] mb-[1px] ${isOT ? 'text-red animate-pulse-fast' : ''}`}>
            {formatTime(sec)}
          </div>
          <div className="text-[10px] text-textTertiary mb-[7px]">
            {isOT ? 'overtime' : 'remaining'}
          </div>
        </>
      )}

      <div className="text-[11px] text-textSecondary mb-1">{table.games} games today</div>
      <div className="text-[10px] text-textTertiary mb-2">
        {table.type ? `PKR ${table.rates[table.type]}/game` : ''}
      </div>

      {table.state === 'idle' ? (
        <button 
          onClick={() => onStartClick(table.id)}
          className="w-full p-[7px] rounded-md text-[12px] font-medium border-0.5 border-green bg-greenLight text-greenDark hover:bg-[#9FE1CB] flex items-center justify-center gap-1 font-sans"
        >
          <IconPlayerPlay size={11} /> Start
        </button>
      ) : isOT ? (
        <>
          <button 
            onClick={() => onLogClick(table.id)}
            className="w-full p-[7px] rounded-md text-[12px] font-medium border border-red bg-redLight text-redDark hover:bg-[#F7C1C1] flex items-center justify-center gap-1 font-sans mb-1"
          >
            <IconCheck size={11} /> Log game
          </button>
          <button 
            onClick={() => stopTable(table.id)}
            className="w-full p-[6px] rounded-md text-[11px] border-0.5 border-border bg-transparent text-textSecondary hover:bg-secondary font-sans mt-[3px]"
          >
            Stop without logging
          </button>
        </>
      ) : (
        <>
          <button 
            onClick={() => onLogClick(table.id)}
            className="w-full p-[6px] rounded-md text-[11px] border-0.5 border-border bg-transparent text-textSecondary hover:bg-secondary font-sans mt-[3px]"
          >
            Log early
          </button>
          <button 
            onClick={() => stopTable(table.id)}
            className="w-full p-[6px] rounded-md text-[11px] border-0.5 border-border bg-transparent text-textSecondary hover:bg-secondary font-sans mt-[3px]"
          >
            Stop
          </button>
        </>
      )}
    </div>
  );
}
