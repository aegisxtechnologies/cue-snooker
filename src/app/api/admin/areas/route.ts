import { adminWrite } from '@/lib/admin-write';
import { saveTerritory } from '@/lib/admin-areas';

export const dynamic = 'force-dynamic';

/** Saves a city's target and sales rep. Super admin only. */
export async function PUT(request: Request) {
  return adminWrite(request, { maxBytes: 1024, failure: 'The territory was not saved. Try again.' }, async (body, adminEmail) => ({ ...(await saveTerritory(body, adminEmail)) }));
}
