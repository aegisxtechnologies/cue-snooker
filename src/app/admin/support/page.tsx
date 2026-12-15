import Link from 'next/link';
import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminSupport } from '@/lib/admin-support';
import { initials, STATUS_LABEL, type TicketStatus } from '@/core/admin-support';
import { whatsappLink } from '@/core/admin-clubs';
import SupportThread from '@/components/admin/SupportThread';
import NewRequestForm from '@/components/admin/NewRequestForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Support' };

export default async function AdminSupportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await checkSuperAdmin())) redirect('/login');
  const raw = await searchParams;
  const ticket = typeof raw.ticket === 'string' ? raw.ticket : null;
  const now = Date.now();
  let data: Awaited<ReturnType<typeof adminSupport>>;
  try { data = await adminSupport(ticket); } catch (error) {
    console.error('[Admin support]', error);
    return <><header className="owner-heading"><div><h1>Support</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">Support is unavailable. Check the database connection and try again.</section></>;
  }
  const { selected, owner, thread } = data;
  const wa = owner ? whatsappLink(owner.phone) : null;
  return <>
    <header className="owner-heading"><div><h1>Support</h1><p>{data.open} open {data.open === 1 ? 'request' : 'requests'}</p></div><NewRequestForm clubs={data.clubChoices}/></header>
    {!data.rows.length ? <section className="owner-card"><p className="owner-empty">No support requests yet. Log one when an owner contacts you.</p></section> :
    <div className="admin-support">
      <section className="owner-card" aria-label="Requests"><ul className="admin-requests">{data.rows.map(row => <li key={row.id}>
        <Link href={'/admin/support?ticket=' + row.id} aria-current={selected?.id === row.id ? 'true' : undefined}>
          <span className="owner-avatar" aria-hidden="true">{initials(row.ownerName || row.club)}</span>
          <span><strong>{row.ownerName || row.club}</strong><small>{row.club} · {row.subject}</small></span>
          <span className={'owner-status ' + (row.status === 'resolved' ? 'owner-status-good' : 'owner-status-due')}>{STATUS_LABEL[row.status as TicketStatus] ?? row.status}</span></Link></li>)}</ul></section>
      {selected && <section className="owner-card admin-ticket" aria-label="Request">
        <div className="admin-ticket-head"><div><h2>{selected.subject}</h2>
          <p className="owner-muted">{owner ? `Owner of ${owner.club}${owner.phone ? ' · ' + owner.phone : ''}` : selected.club}</p></div>
          <div className="owner-actions">
            {/* A plain link on purpose: opening it writes an audit row, so it must never be prefetched. */}
            {owner && <a className="owner-button owner-primary" href={'/admin/clubs/' + owner.clubId + '/view'}>View as owner</a>}
            {wa && <a className="owner-button" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}</div></div>
        <p className="admin-preview">View as owner is read-only. Every time you open a club&apos;s data it is written to the audit log.</p>
        {thread && <SupportThread key={selected.id} ticketId={selected.id} status={selected.status} messages={thread.messages} owner={owner?.name || 'Owner'} now={now}/>}
      </section>}
    </div>}
  </>;
}
