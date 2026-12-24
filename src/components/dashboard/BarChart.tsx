'use client';

import { BarChart as RechartsBarChart, Bar, ResponsiveContainer, Cell } from 'recharts';

interface DataPoint {
  name: string;
  value: number;
}

interface BarChartProps {
  data: DataPoint[];
  peakIndex?: number;
  height?: number;
}

export default function BarChart({ data, peakIndex, height = 90 }: BarChartProps) {
  return (
    <div className="w-full mt-2">
      <div style={{ height }}>
        {/* A minimum size stops the chart measuring itself at -1 x -1 before the page has laid out. */}
        <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={height}>
          <RechartsBarChart data={data} margin={{ top: 0, right: 0, left: 0, bottom: 0 }} barGap={3} barCategoryGap={3}>
            <Bar dataKey="value" radius={[3, 3, 0, 0]}>
              {data.map((entry, index) => (
                <Cell 
                  key={`cell-${index}`} 
                  fill={index === peakIndex ? 'rgb(var(--c-green))' : 'rgb(var(--c-text-tertiary))'}
                  className="transition-all duration-300"
                />
              ))}
            </Bar>
          </RechartsBarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex justify-between mt-[5px] text-[10px] text-textTertiary">
        {data.map((d, i) => (
          <div key={i} className="flex-1 text-center">{d.name}</div>
        ))}
      </div>
    </div>
  );
}
