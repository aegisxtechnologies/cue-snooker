export default function TablesSkeleton() {
  return (
    <div className="animate-pulse">
      {/* Title */}
      <div className="flex items-center justify-between mb-[14px]">
        <div className="h-[20px] w-[100px] bg-secondary rounded" />
      </div>

      {/* Grid of 3 Table Card Placeholders */}
      <div className="grid grid-cols-3 gap-2">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="bg-primary border-0.5 border-border rounded-lg p-[14px] flex flex-col justify-between min-h-[148px]">
            <div>
              {/* Header: dot, table name, games count */}
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-[6px]">
                  <div className="w-[6px] h-[6px] rounded-full bg-secondary" />
                  <div className="h-[14px] w-[70px] bg-secondary rounded" />
                </div>
                <div className="h-[11px] w-[40px] bg-secondary rounded" />
              </div>

              {/* Game type & dynamic duration timer */}
              <div className="text-center py-[2px] mb-3">
                <div className="h-[10px] w-[50px] bg-secondary rounded mx-auto mb-[6px]" />
                <div className="h-[22px] w-[80px] bg-secondary rounded mx-auto" />
              </div>
            </div>

            {/* Bottom Actions button */}
            <div className="h-[28px] w-full bg-secondary rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}
