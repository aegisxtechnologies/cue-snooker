import { notFound } from 'next/navigation';
import { displayTime, rupees } from '@/components/owner/OwnerViews';
import { ownerDirectory, ownerWebAccess } from '@/lib/owner-web';

const sections = {
  clubs: { title: 'Clubs', headers: ['Club', 'Tables', 'Sync status'], empty: 'No clubs are available yet.' },
  staff: { title: 'Staff', headers: ['Name', 'Club', 'Role', 'Access'], empty: 'No staff accounts are available yet.' },
  devices: { title: 'Devices', headers: ['Device', 'Club', 'Last seen'], empty: 'No devices are connected yet.' },
  billing: { title: 'Billing', headers: ['Date', 'Payment', 'Amount'], empty: 'No payments have been recorded.' },
} as const;
type Section = keyof typeof sections;
const isSection = (name: string): name is Section => Object.hasOwn(sections, name);

export default async function OwnerSection({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!isSection(section)) notFound();
  const { id, entitlement } = await ownerWebAccess();
  const view = sections[section];
  const rows = section === 'billing' ? entitlement.history.map(item => [displayTime(item.date), item.label, rupees(item.amountRs)]) : await ownerDirectory(id, section);
  return <>
    <header className="owner-heading"><h1>{view.title}</h1></header>
    {section === 'billing' && <div className="owner-card owner-billing">
      <h2>{entitlement.planName}</h2>
      <dl>
        <div><dt>Plan price</dt><dd>{rupees(entitlement.priceRs)}</dd></div>
        {entitlement.billedBy && <div><dt>Billed by</dt><dd>{entitlement.billedBy}</dd></div>}
        {entitlement.periodEnd && <div><dt>{entitlement.periodLabel ?? 'Period ends'}</dt><dd>{displayTime(entitlement.periodEnd)}</dd></div>}
      </dl>
    </div>}
    <section className="owner-card" aria-label={section === 'billing' ? 'Payment history' : view.title}>
      <div className="owner-table-scroll" role="region" tabIndex={0} aria-label={view.title + ' table'}>
        <table className="owner-table owner-directory"><thead><tr>{view.headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>
            {section === 'devices' && cell === 2 ? value ? displayTime(value) : 'Never' : value}
          </td>)}</tr>)}</tbody>
        </table>
      </div>
      {!rows.length && <p className="owner-empty">{view.empty}</p>}
    </section>
  </>;
}
