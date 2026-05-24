import { ReactNode } from 'react';

type BadgeColor = 'green' | 'blue' | 'amber' | 'purple';

interface BadgeProps {
  children: ReactNode;
  color?: BadgeColor;
  className?: string;
}

export default function Badge({ children, color = 'green', className = '' }: BadgeProps) {
  const colorStyles = {
    green: 'bg-greenLight text-greenDark',
    blue: 'bg-blueLight text-blue',
    amber: 'bg-amberLight text-amber',
    purple: 'bg-purpleLight text-purple',
  };

  return (
    <span className={`text-[10px] px-2 py-[2px] rounded-full inline-block ${colorStyles[color]} ${className}`}>
      {children}
    </span>
  );
}
