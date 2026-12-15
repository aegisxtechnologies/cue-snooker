import { adminWrite } from '@/lib/admin-write';
import { changeTicketStatus, openRequest, replyToTicket } from '@/lib/admin-support';

export const dynamic = 'force-dynamic';

/** Adds a message to a request: a reply from you, or an owner's message you are logging. Super admin only. */
export async function POST(request: Request) {
  return adminWrite(request, { maxBytes: 4096, failure: 'The message was not saved. Try again.' }, async (body, adminEmail) => ({ ...(await replyToTicket(body, adminEmail)) }));
}

/** Sets a request to open, in progress or resolved. */
export async function PUT(request: Request) {
  return adminWrite(request, { maxBytes: 512, failure: 'The request was not changed. Try again.' }, async (body, adminEmail) => ({ ...(await changeTicketStatus(body, adminEmail)) }));
}

/** Logs a new request with the owner's first message. */
export async function PATCH(request: Request) {
  return adminWrite(request, { maxBytes: 4096, failure: 'The request was not saved. Try again.' }, async (body, adminEmail) => ({ ...(await openRequest(body, adminEmail)) }));
}
