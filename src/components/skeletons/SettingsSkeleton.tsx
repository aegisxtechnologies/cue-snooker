export default function SettingsSkeleton() {
  return (
    <div className="animate-pulse">
      {/* Title */}
      <div className="h-[20px] w-[90px] bg-secondary rounded mb-[14px]" />

      {/* Card 1: Club details */}
      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="h-[14px] w-[80px] bg-secondary rounded mb-4" />
        {[...Array(3)].map((_, i) => (
          <div key={i} className="flex justify-between py-[12px] border-b-0.5 border-border last:border-0">
            <div className="h-[13px] w-[100px] bg-secondary rounded" />
            <div className="h-[24px] w-[120px] bg-secondary rounded" />
          </div>
        ))}
      </div>

      {/* Card 2: Table names & rates */}
      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2">
            <div className="h-[14px] w-[150px] bg-secondary rounded" />
            <div className="h-[11px] w-[120px] bg-secondary rounded" />
          </div>
          <div className="h-[24px] w-[80px] bg-secondary rounded" />
        </div>
        <div className="h-[200px] bg-secondary/20 rounded" />
      </div>

      {/* Card 3: Game durations */}
      <div className="bg-primary border-0.5 border-border rounded-lg p-[14px] mb-[10px]">
        <div className="h-[14px] w-[110px] bg-secondary rounded mb-4" />
        {[...Array(4)].map((_, i) => (
          <div key={i} className="flex justify-between py-[12px] border-b-0.5 border-border last:border-0">
            <div className="h-[13px] w-[90px] bg-secondary rounded" />
            <div className="h-[24px] w-[95px] bg-secondary rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}
