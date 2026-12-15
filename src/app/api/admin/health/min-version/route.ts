import { adminWrite } from '@/lib/admin-write';
import { saveMinVersion } from '@/lib/admin-health';

export const dynamic = 'force-dynamic';

/** Sets the oldest app version allowed (empty removes it). Super admin only. */
export async function PUT(request: Request) {
  return adminWrite(request, { maxBytes: 256, failure: 'The version was not saved. Try again.' }, async (body, adminEmail) => ({ ...(await saveMinVersion(body, adminEmail)) }));
}
