import { adminWrite } from '@/lib/admin-write';
import { endAnnouncement, sendAnnouncement } from '@/lib/admin-health';

export const dynamic = 'force-dynamic';

/** Publishes an announcement to all clubs, Pro clubs or one city. Super admin only. */
export async function POST(request: Request) {
  return adminWrite(request, { maxBytes: 2048, failure: 'The announcement was not sent. Try again.' }, async (body, adminEmail) => ({ ...(await sendAnnouncement(body, adminEmail)) }));
}

/** Ends a running announcement. */
export async function PUT(request: Request) {
  return adminWrite(request, { maxBytes: 256, failure: 'The announcement was not changed. Try again.' }, async (body, adminEmail) => ({ ...(await endAnnouncement(body, adminEmail)) }));
}
