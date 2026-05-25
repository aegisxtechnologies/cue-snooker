export default function DashboardSkeleton() {
  return (
    <div className="animate-pulse">
      {/* Tab pills */}
      <div className="flex gap-[5px] mb-[14px]">
        <div className="h-[28px] w-[65px] rounded-md bg-secondary" />
        <div className="h-[28px] w-[65px] rounded-md bg-secondary" />
        <div className="h-[28px] w-[65px] rounded-md bg-secondary" />
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-4 gap-2 mb-[14px]">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-secondary rounded-md p-3">
            <div className="h-[11px] w-[60px] bg-border rounded mb-[8px]" />
            <div className="h-[21px] w-[80px] bg-border rounded mb-[6px]" />
            <div className="h-[11px] w-[90px] bg-border rounded" />
          </div>
        ))}
      </div>

      {/* Chart + Table */}
      <div className="grid grid-cols-2 gap-[10px] mb-[10px]">
        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px]">
          <div className="h-[13px] w-[100px] bg-secondary rounded mb-4" />
          <div className="flex items-end gap-[6px] h-[90px]">
            {[40, 65, 50, 80, 90, 100, 75].map((h, i) => (
              <div key={i} className="flex-1 bg-secondary rounded-t-[3px]" style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px]">
          <div className="h-[13px] w-[110px] bg-secondary rounded mb-4" />
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex justify-between py-[8px]">
              <div className="h-[12px] w-[60px] bg-secondary rounded" />
              <div className="h-[12px] w-[30px] bg-secondary rounded" />
              <div className="h-[12px] w-[70px] bg-secondary rounded" />
            </div>
          ))}
        </div>
      </div>

      {/* WhatsApp bar */}
      <div className="bg-greenLight/50 border-0.5 border-green/20 rounded-lg p-3 px-[14px]">
        <div className="h-[14px] w-[200px] bg-green/20 rounded" />
      </div>
    </div>
  );
}
