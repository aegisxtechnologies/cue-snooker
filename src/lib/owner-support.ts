import { MAX_OPEN_OWNER_REQUESTS, validateOwnerReply, validateOwnerRequest } from '../core/admin-support';
import { ProError } from '../core/entitlements';
import { prisma } from './prisma';

/** The website club an owner's requests belong to. Requests are tied to a club, so an account with no club cannot use support. */
async function ownerClubId(ownerId: string): Promise<string> {
  // Oldest club first, so an owner with several clubs always lands on the same one.
  const member = await prisma.user.findFirst({ where: { supabaseId: ownerId, role: 'owner', club: { suspended: false } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { clubId: true } });
  if (!member) throw new ProError(409, 'NO_CLUB', 'Support is available once your club is set up on CueCloud.');
  return member.clubId;
}

/** The owner's own requests and the replies, newest request first. Only this owner's club is ever read. */
export async function ownerRequests(ownerId: string) {
  const clubId = await ownerClubId(ownerId);
  const tickets = await prisma.supportTicket.findMany({ where: { clubId }, orderBy: { createdAt: 'desc' }, take: 20,
    select: { id: true, subject: true, status: true, createdAt: true, messages: { orderBy: { createdAt: 'asc' }, take: 100, select: { id: true, author: true, body: true, createdAt: true } } } });
  return { tickets: tickets.map(ticket => ({ id: ticket.id, subject: ticket.subject, status: ticket.status, createdAt: ticket.createdAt.toISOString(),
    messages: ticket.messages.map(m => ({ id: m.id, author: m.author, body: m.body, at: m.createdAt.toISOString() })) })) };
}

export async function ownerOpenRequest(ownerId: string, body: unknown) {
  const input = validateOwnerRequest(body);
  const clubId = await ownerClubId(ownerId);
  return prisma.$transaction(async tx => {
    const open = await tx.supportTicket.count({ where: { clubId, status: { not: 'resolved' } } });
    if (open >= MAX_OPEN_OWNER_REQUESTS) throw new ProError(409, 'TOO_MANY_OPEN', 'You already have several open requests. Reply in one of them, or wait for an answer.');
    const ticket = await tx.supportTicket.create({ data: { clubId, subject: input.subject, status: 'open' } });
    await tx.supportMessage.create({ data: { ticketId: ticket.id, author: 'owner', body: input.body, createdBy: 'owner' } });
    return { id: ticket.id };
    // Serializable, so parallel requests cannot all pass the open-request count before any of them is saved.
  }, { isolationLevel: 'Serializable' });
}

export async function ownerReply(ownerId: string, body: unknown) {
  const input = validateOwnerReply(body);
  const clubId = await ownerClubId(ownerId);
  return prisma.$transaction(async tx => {
    // The club check is part of the lookup, so another club's request id looks the same as one that does not exist.
    const ticket = await tx.supportTicket.findFirst({ where: { id: input.ticketId, clubId }, select: { id: true, status: true } });
    if (!ticket) throw new ProError(404, 'TICKET_NOT_FOUND', 'That request was not found.');
    await tx.supportMessage.create({ data: { ticketId: ticket.id, author: 'owner', body: input.body, createdBy: 'owner' } });
    if (ticket.status === 'resolved') await tx.supportTicket.update({ where: { id: ticket.id }, data: { status: 'open', resolvedAt: null } });
    return { id: ticket.id };
  });
}
