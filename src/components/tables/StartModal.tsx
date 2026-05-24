'use client';

import { useState } from 'react';
import { GameType, GAME_TYPES, SnookerTable } from '@/lib/constants';
import { useTableStore } from '@/stores/useTableStore';

interface StartModalProps {
  table: SnookerTable;
  onClose: () => void;
}

export default function StartModal({ table, onClose }: StartModalProps) {
  const [selType, setSelType] = useState<GameType | null>(null);
  const startTimer = useTableStore(s => s.startTimer);

  const handleStart = () => {
    if (!selType) {
      alert('Please select a game type.');
      return;
    }
    startTimer(table.id, selType);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/45 flex items-center justify-center z-[100]">
      <div className="bg-primary rounded-xl p-5 w-[300px] border-0.5 border-border">
        <div className="text-[14px] font-medium mb-[3px]">Start — {table.name}</div>
        <div className="text-[12px] text-textTertiary mb-[14px]">Select game type to start timer</div>
        
        <div className="grid grid-cols-2 gap-[7px] mb-[14px]">
          {GAME_TYPES.map(tp => {
            const isSel = selType === tp;
            return (
              <div 
                key={tp}
                onClick={() => setSelType(tp)}
                className={`py-[11px] px-2 rounded-md border-0.5 cursor-pointer text-center transition-colors duration-100 ${
                  isSel ? 'border-[1.5px] border-green bg-greenLight' : 'border-border bg-secondary hover:border-[#888]'
                }`}
              >
                <div className="text-[12px] font-medium text-textPrimary">{tp}</div>
                <div className={`text-[11px] mt-[2px] ${isSel ? 'text-greenDark' : 'text-textTertiary'}`}>
                  PKR {table.rates[tp]}
                </div>
              </div>
            );
          })}
        </div>
        
        <button 
          onClick={handleStart}
          className="w-full p-[10px] rounded-md border-none bg-textPrimary text-white text-[13px] font-medium cursor-pointer hover:opacity-90 font-sans"
        >
          Start timer
        </button>
        <button 
          onClick={onClose}
          className="w-full p-[7px] rounded-md border-0.5 border-border bg-transparent text-[12px] text-textSecondary cursor-pointer hover:bg-secondary font-sans mt-[5px]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
