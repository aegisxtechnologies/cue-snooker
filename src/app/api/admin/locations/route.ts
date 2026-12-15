import { adminWrite } from '@/lib/admin-write';
import { saveLocation } from '@/lib/admin-areas';

export const dynamic = 'force-dynamic';

/** Saves a club's position and area for the Map. Super admin only; a position outside Pakistan is refused. */
export async function PUT(request: Request) {
  return adminWrite(request, { maxBytes: 1024, failure: 'The position was not saved. Try again.' }, async (body, adminEmail) => ({ ...(await saveLocation(body, adminEmail)) }));
}
