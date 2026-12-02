'use client';
import View from '@/components/club/TableCardView';
import { useTableStore } from '@/stores/useTableStore';
import type { ComponentProps } from 'react';
export default function TableCard(props: Omit<ComponentProps<typeof View>, 'durations'>) {
  const durations = useTableStore(s => s.durations);
  return <View {...props} durations={durations} />;
}
