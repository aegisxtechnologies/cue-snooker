export default function LogSkeleton() {
  return (
    <div className="animate-pulse">
      {/* Title */}
      <div className="h-[20px] w-[120px] bg-secondary rounded mb-4" />

      {/* Filter selects row */}
      <div className="flex gap-[7px] mb-3 items-center flex-wrap">
        <div className="h-[28px] w-[120px] rounded-md bg-secondary" />
        <div className="h-[28px] w-[130px] rounded-md bg-secondary" />
        <div className="h-[28px] w-[100px] rounded-md bg-secondary" />
        <div className="ml-auto h-[12px] w-[60px] bg-secondary rounded" />
      </div>

      {/* Table */}
      <div className="bg-primary border-0.5 border-border rounded-lg mb-[10px] overflow-hidden">
        <div className="border-b-0.5 border-border py-[7px] px-[10px] flex justify-between bg-secondary/30">
          <div className="h-[11px] w-[10%] bg-border rounded" />
          <div className="h-[11px] w-[10%] bg-border rounded" />
          <div className="h-[11px] w-[15%] bg-border rounded" />
          <div className="h-[11px] w-[5%] bg-border rounded" />
          <div className="h-[11px] w-[8%] bg-border rounded" />
        </div>
        {[...Array(6)].map((_, i) => (
          <div key={i} className="border-b-0.5 border-border py-[11px] px-[10px] flex justify-between">
            <div className="h-[12px] w-[15%] bg-secondary rounded" />
            <div className="h-[16px] w-[12%] bg-secondary rounded-full" />
            <div className="h-[12px] w-[20%] bg-secondary rounded" />
            <div className="h-[12px] w-[5%] bg-secondary rounded" />
            <div className="h-[12px] w-[8%] bg-secondary rounded" />
          </div>
        ))}
      </div>

      {/* Stats total block */}
      <div className="bg-secondary/40 border-0.5 border-border rounded-lg p-[10px] px-[14px]">
        <div className="flex justify-between">
          <div className="h-[12px] w-[100px] bg-secondary rounded" />
          <div className="h-[12px] w-[180px] bg-secondary rounded" />
        </div>
      </div>
    </div>
  );
}
