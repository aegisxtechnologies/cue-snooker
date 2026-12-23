import { buildOwnerReport, ownerRange } from '../core/owner-report';
import { openCount, sortTickets, validateNewRequest, validateReply, validateStatusChange, viewAsOwnerText, STATUS_LABEL } from '../core/admin-support';
import { ProError } from '../core/entitlements';
import { loadClubRecords } from './admin-clubs';
import { ownerClubStates } from './owner-web';
import { prisma } from './prisma';

/** Requests with the club and owner, and the conversation of the chosen one. Super admin only. */
export async function adminSupport(selectedId: string | null) {
  const [tickets, records] = await Promise.all([
    prisma.supportTicket.findMany({ take: 300, orderBy: { createdAt: 'desc' }, select: { id: true, subject: true, status: true, createdAt: true, clubId: true, club: { select: { name: true, city: true } }, messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } } } }),
    loadClubRecords({ withState: false }),
  ]);
  const byClub = new Map(records.map(club => [club.id, club]));
  const rows = sortTickets(tickets.map(ticket => ({
    id: ticket.id, subject: ticket.subject, status: ticket.status, createdAt: ticket.createdAt.toISOString(), clubId: ticket.clubId, club: ticket.club.name,
    ownerName: byClub.get(ticket.clubId)?.ownerName || '', lastMessageAt: (ticket.messages[0]?.createdAt ?? ticket.createdAt).toISOString(),
  })));
  const selected = rows.find(row => row.id === selectedId) ?? rows[0] ?? null;
  const detail = selected ? await prisma.supportTicket.findUnique({ where: { id: selected.id }, select: { notes: true, messages: { orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, author: true, body: true, createdAt: true, createdBy: true } } } }) : null;
  const club = selected ? byClub.get(selected.clubId) : undefined;
  return {
    rows, open: openCount(rows), selected,
    owner: club ? { name: club.ownerName, phone: club.ownerPhone, club: club.name, clubId: club.id } : null,
    thread: detail ? { notes: detail.notes, messages: detail.messages.map(m => ({ id: m.id, author: m.author as 'admin' | 'owner', body: m.body, at: m.createdAt.toISOString(), by: m.createdBy })) } : null,
    clubChoices: records.filter(record => record.source === 'website').map(record => ({ id: record.id, name: record.name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export async function replyToTicket(body: unknown, adminEmail: string) {
  const reply = validateReply(body);
  return prisma.$transaction(async tx => {
    const ticket = await tx.supportTicket.findUnique({ where: { id: reply.ticketId }, select: { subject: true, clubId: true, status: true } });
    if (!ticket) throw new ProError(404, 'TICKET_NOT_FOUND', 'That request was not found.');
    await tx.supportMessage.create({ data: { ticketId: reply.ticketId, author: reply.author, body: reply.body, createdBy: adminEmail } });
    // A reply to a resolved request reopens it; the first reply moves an open one to in progress.
    const next = ticket.status === 'open' || ticket.status === 'resolved' ? 'in_progress' : null;
    if (next && reply.author === 'admin') await tx.supportTicket.update({ where: { id: reply.ticketId }, data: { status: next, resolvedAt: null } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'SUPPORT_REPLY', targetClubId: ticket.clubId,
      details: reply.author === 'admin' ? `Replied to "${ticket.subject}"` : `Logged an owner message on "${ticket.subject}"` } });
    return { message: 'Sent' };
  });
}

export async function changeTicketStatus(body: unknown, adminEmail: string) {
  const { ticketId, status } = validateStatusChange(body);
  return prisma.$transaction(async tx => {
    const ticket = await tx.supportTicket.findUnique({ where: { id: ticketId }, select: { subject: true, clubId: true, status: true, resolvedAt: true } });
    if (!ticket) throw new ProError(404, 'TICKET_NOT_FOUND', 'That request was not found.');
    if (ticket.status === status) return { message: 'Already ' + STATUS_LABEL[status].toLowerCase() };
    await tx.supportTicket.update({ where: { id: ticketId }, data: { status, resolvedAt: status === 'resolved' ? new Date() : null } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_TICKET', targetClubId: ticket.clubId, details: `Set request "${ticket.subject}" to ${STATUS_LABEL[status].toLowerCase()}` } });
    return { message: STATUS_LABEL[status] };
  });
}

/** Logs a request that reached you outside the app (WhatsApp, a call) with the owner's first message. */
export async function openRequest(body: unknown, adminEmail: string) {
  const input = validateNewRequest(body);
  const club = await prisma.club.findUnique({ where: { id: input.clubId }, select: { name: true } });
  if (!club) throw new ProError(404, 'CLUB_NOT_FOUND', 'That club was not found.');
  const ticket = await prisma.$transaction(async tx => {
    const created = await tx.supportTicket.create({ data: { clubId: input.clubId, subject: input.subject, status: 'open' } });
    await tx.supportMessage.create({ data: { ticketId: created.id, author: 'owner', body: input.body, createdBy: adminEmail } });
    await tx.auditLog.create({ data: { actorEmail: adminEmail, action: 'UPDATE_TICKET', targetClubId: input.clubId, details: `Logged request "${input.subject}" for ${club.name}` } });
    return created;
  });
  return { id: ticket.id, message: 'Request logged' };
}

/**
 * Read-only view of what a club's owner sees. The audit row is written FIRST and the data is read only after it is stored,
 * so a view can never happen without a record of it. Every call writes one row. Nothing here changes club data.
 */
export async function viewAsOwner(clubId: string, adminEmail: string, now = Date.now()) {
  const club = (await loadClubRecords({ withState: false })).find(row => row.id === clubId);
  if (!club) return null;
  await prisma.auditLog.create({ data: { actorEmail: adminEmail, action: 'VIEW_AS_OWNER', details: viewAsOwnerText(club.name), targetClubId: club.source === 'website' ? club.id : null } });
  if (!club.ownerId) return { club: club.name, report: null, clubs: [] as { id: string; name: string }[] };
  const range = ownerRange(new URLSearchParams({ period: 'week' }), now);
  const states = await ownerClubStates(club.ownerId, now);
  return { club: club.name, report: buildOwnerReport(states, range, now), clubs: states.map(({ id, name }) => ({ id, name })) };
}
