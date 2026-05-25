export default function ReportsSkeleton() {
  return (
    <div className="animate-pulse">
      {/* Title & export button */}
      <div className="flex items-center justify-between mb-[14px]">
        <div className="h-[20px] w-[90px] bg-secondary rounded" />
        <div className="h-[28px] w-[100px] bg-secondary rounded" />
      </div>

      {/* 3 Stat Cards */}
      <div className="grid grid-cols-3 gap-2 mb-[14px]">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="bg-secondary rounded-md p-3">
            <div className="h-[11px] w-[70px] bg-border rounded mb-[8px]" />
            <div className="h-[21px] w-[95px] bg-border rounded mb-[6px]" />
            <div className="h-[11px] w-[110px] bg-border rounded" />
          </div>
        ))}
      </div>

      {/* 2 column graphs */}
      <div className="grid grid-cols-2 gap-[10px] mb-[10px]">
        {/* Left: Last 7 Days Chart */}
        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px]">
          <div className="h-[13px] w-[130px] bg-secondary rounded mb-4" />
          <div className="flex items-end gap-[6px] h-[90px]">
            {[45, 75, 60, 95, 80, 100, 65].map((h, i) => (
              <div key={i} className="flex-1 bg-secondary rounded-t-[3px]" style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>

        {/* Right: Revenue by game type */}
        <div className="bg-primary border-0.5 border-border rounded-lg p-[14px]">
          <div className="h-[13px] w-[150px] bg-secondary rounded mb-4" />
          {[...Array(4)].map((_, i) => (
            <div key={i} className="mb-[10px]">
              <div className="flex justify-between mb-[3px]">
                <div className="h-[11px] w-[45px] bg-secondary rounded" />
                <div className="h-[11px] w-[25px] bg-secondary rounded" />
              </div>
              <div className="bg-secondary rounded-[3px] h-[6px] w-full" />
            </div>
          ))}
        </div>
      </div>

      {/* Table breakdown */}
      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="h-[13px] w-[120px] bg-secondary rounded mb-4" />
        <div className="border-b-0.5 border-border py-[7px] px-[10px] flex justify-between bg-secondary/30">
          <div className="h-[11px] w-[12%] bg-border rounded" />
          <div className="h-[11px] w-[10%] bg-border rounded" />
          <div className="h-[11px] w-[10%] bg-border rounded" />
          <div className="h-[11px] w-[12%] bg-border rounded" />
          <div className="h-[11px] w-[8%] bg-border rounded" />
        </div>
        {[...Array(4)].map((_, i) => (
          <div key={i} className="border-b-0.5 border-border py-[11px] px-[10px] flex justify-between">
            <div className="h-[12px] w-[15%] bg-secondary rounded" />
            <div className="h-[12px] w-[8%] bg-secondary rounded" />
            <div className="h-[12px] w-[12%] bg-secondary rounded" />
            <div className="h-[16px] w-[10%] bg-secondary rounded-full" />
            <div className="h-[12px] w-[5%] bg-secondary rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}
