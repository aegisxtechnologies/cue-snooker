// Pure rules behind the owner console Support page (A9). No I/O.
import { ProError } from './entitlements';

export const TICKET_STATUSES = ['open', 'in_progress', 'resolved'] as const;
export type TicketStatus = typeof TICKET_STATUSES[number];
export const STATUS_LABEL: Record<TicketStatus, string> = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved' };
export const isTicketStatus = (value: unknown): value is TicketStatus => (TICKET_STATUSES as readonly string[]).includes(value as string);

const text = (value: unknown, min: number, max: number, what: string) => {
  const clean = typeof value === 'string' ? value.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim() : '';
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/.test(clean)) throw new ProError(400, 'INVALID_TEXT', `${what} contains characters that are not allowed.`);
  if (clean.length < min || clean.length > max) throw new ProError(400, 'INVALID_TEXT', `${what} must be ${min} to ${max} characters.`);
  return clean;
};
const id = (value: unknown, what: string) => {
  if (typeof value !== 'string' || !value || value.length > 100) throw new ProError(400, 'INVALID_ID', `Choose ${what}.`);
  return value;
};

/** A message in a request: written by an administrator, or logged by one on behalf of the owner (from WhatsApp, a call). */
export function validateReply(body: unknown): { ticketId: string; author: 'admin' | 'owner'; body: string } {
  const value = body as { ticketId?: unknown; author?: unknown; body?: unknown } | null;
  if (!value || typeof value !== 'object') throw new ProError(400, 'INVALID_TEXT', 'Write a message.');
  if (value.author !== 'admin' && value.author !== 'owner') throw new ProError(400, 'INVALID_AUTHOR', 'Choose who wrote the message.');
  return { ticketId: id(value.ticketId, 'a request'), author: value.author, body: text(value.body, 1, 2000, 'The message') };
}

export function validateStatusChange(body: unknown): { ticketId: string; status: TicketStatus } {
  const value = body as { ticketId?: unknown; status?: unknown } | null;
  if (!value || typeof value !== 'object' || !isTicketStatus(value.status)) throw new ProError(400, 'INVALID_STATUS', 'Choose open, in progress or resolved.');
  return { ticketId: id(value.ticketId, 'a request'), status: value.status };
}

export function validateNewRequest(body: unknown): { clubId: string; subject: string; body: string } {
  const value = body as { clubId?: unknown; subject?: unknown; body?: unknown } | null;
  if (!value || typeof value !== 'object') throw new ProError(400, 'INVALID_TEXT', 'Choose a club and write the request.');
  return { clubId: id(value.clubId, 'a club'), subject: text(value.subject, 3, 120, 'The subject').replace(/\n/g, ' '), body: text(value.body, 1, 2000, 'The message') };
}

/** An owner's new request from the app: a subject and the first message. */
export function validateOwnerRequest(body: unknown): { subject: string; body: string } {
  const value = body as { subject?: unknown; body?: unknown } | null;
  if (!value || typeof value !== 'object') throw new ProError(400, 'INVALID_TEXT', 'Write what you need help with.');
  return { subject: text(value.subject, 3, 120, 'The subject').replace(/\n/g, ' '), body: text(value.body, 1, 2000, 'The message') };
}
/** An owner's reply in one of their own requests. */
export function validateOwnerReply(body: unknown): { ticketId: string; body: string } {
  const value = body as { ticketId?: unknown; body?: unknown } | null;
  if (!value || typeof value !== 'object') throw new ProError(400, 'INVALID_TEXT', 'Write a message.');
  return { ticketId: id(value.ticketId, 'a request'), body: text(value.body, 1, 2000, 'The message') };
}
export const MAX_OPEN_OWNER_REQUESTS = 5;

export interface TicketRow { id: string; subject: string; status: string; createdAt: string; clubId: string; club: string; ownerName: string; lastMessageAt: string }
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase() || '?';

/** Open and in-progress requests first (newest activity first), then resolved ones. */
export function sortTickets<T extends { status: string; lastMessageAt: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => Number(a.status === 'resolved') - Number(b.status === 'resolved') || b.lastMessageAt.localeCompare(a.lastMessageAt));
}
export const openCount = (rows: readonly { status: string }[]) => rows.filter(row => row.status !== 'resolved').length;

/** What the audit row says when an administrator opens a club's data as its owner. */
export const viewAsOwnerText = (club: string) => `Viewed ${club} as owner (read-only)`;
