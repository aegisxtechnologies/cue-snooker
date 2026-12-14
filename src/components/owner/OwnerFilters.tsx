'use client';
import { useState } from 'react';
import { IconCalendar, IconChevronDown } from '@tabler/icons-react';
import type { OwnerPeriod, OwnerRange } from '@/core/owner-report';

const periods: { value: OwnerPeriod; label: string }[] = [
  { value: 'today', label: 'Today' }, { value: 'week', label: 'This week' },
  { value: 'month', label: 'Month' }, { value: 'custom', label: 'Custom' },
];

export default function OwnerFilters({ action, clubs, club, range }: {
  action: string; clubs: { id: string; name: string }[]; club: string; range: OwnerRange;
}) {
  const [period, setPeriod] = useState(range.period);
  return <form className="owner-filters" action={action} method="get" aria-label="Report filters">
    <label className="owner-select">
      <span className="sr-only">Club</span>
      <select name="club" defaultValue={club}><option value="all">All clubs</option>
        {clubs.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select>
      <IconChevronDown size={15} aria-hidden="true"/>
    </label>
    <label className="owner-select">
      <IconCalendar size={18} aria-hidden="true"/><span className="sr-only">Period</span>
      <select name="period" value={period} onChange={event => setPeriod(event.target.value as OwnerPeriod)}>
        {periods.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
      <IconChevronDown size={15} aria-hidden="true"/>
    </label>
    {period === 'custom' && <div className="owner-custom">
      <label>From <input type="date" name="from" required defaultValue={range.first}/></label>
      <label>To <input type="date" name="to" required defaultValue={range.last}/></label>
    </div>}
    <button className="owner-button owner-apply">Apply</button>
  </form>;
}
