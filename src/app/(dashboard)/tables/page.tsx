'use client';

import { useState } from 'react';
import TableCard from '@/components/tables/TableCard';
import StartModal from '@/components/tables/StartModal';
import LogModal from '@/components/tables/LogModal';
import Toast from '@/components/Toast';
import { useTableStore } from '@/stores/useTableStore';

export default function TablesPage() {
  const tables = useTableStore(s => s.tables);
  
  const [startModalId, setStartModalId] = useState<string | null>(null);
  const [logModalId, setLogModalId] = useState<string | null>(null);
  
  const [toastMsg, setToastMsg] = useState('');
  const [showToast, setShowToast] = useState(false);

  const handleLogged = (msg: string) => {
    setToastMsg(msg);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);
  };

  const startTable = startModalId ? tables.find(t => t.id === startModalId) : null;
  const logTable = logModalId ? tables.find(t => t.id === logModalId) : null;

  return (
    <div>
      <div className="flex items-center justify-between mb-[14px]">
        <div className="text-[15px] font-medium">Live tables</div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {tables.map(table => (
          <TableCard 
            key={table.id} 
            table={table} 
            onStartClick={setStartModalId}
            onLogClick={setLogModalId}
          />
        ))}
      </div>

      {startTable && (
        <StartModal 
          table={startTable} 
          onClose={() => setStartModalId(null)} 
        />
      )}

      {logTable && (
        <LogModal 
          table={logTable} 
          onClose={() => setLogModalId(null)}
          onLogged={handleLogged}
        />
      )}

      <Toast message={toastMsg} show={showToast} />
    </div>
  );
}
