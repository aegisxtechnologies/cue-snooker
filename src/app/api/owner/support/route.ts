import { ownerOpenRequest, ownerReply, ownerRequests } from '@/lib/owner-support';
import { verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The owner's own support requests and the replies. Signed in with a short-lived token; only the owner's own club is ever read or written.
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-support-read', 60, 10 * 60_000);
    const user = await verifiedOwner(request);
    return proJson(await ownerRequests(user.id));
  } catch (error) { return proError(error); }
}

/** With a `ticketId` it replies to that request, otherwise it opens a new one. */
export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, 'owner-support-write', 20, 10 * 60_000);
    const user = await verifiedOwner(request);
    const body = await readJson(request, 4096);
    return proJson(body.ticketId !== undefined ? await ownerReply(user.id, body) : await ownerOpenRequest(user.id, body));
  } catch (error) { return proError(error); }
}
