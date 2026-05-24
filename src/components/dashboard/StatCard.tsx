interface StatCardProps {
  label: string;
  value: string;
  subValue: string;
  subType?: 'up' | 'down' | 'neutral';
  valueSize?: 'normal' | 'large';
}

export default function StatCard({ 
  label, 
  value, 
  subValue, 
  subType = 'neutral',
  valueSize = 'large'
}: StatCardProps) {
  return (
    <div className="bg-secondary rounded-md p-3">
      <div className="text-[11px] text-textTertiary mb-[5px]">{label}</div>
      <div className={`font-medium text-textPrimary ${valueSize === 'large' ? 'text-[21px]' : 'text-[15px] mt-[3px]'}`}>
        {value}
      </div>
      <div className={`text-[11px] mt-[3px] ${
        subType === 'up' ? 'text-green' : 
        subType === 'down' ? 'text-red' : 
        'text-textTertiary'
      }`}>
        {subValue}
      </div>
    </div>
  );
}
