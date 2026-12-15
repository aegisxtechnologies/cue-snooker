import { adminWrite } from '@/lib/admin-write';
import { importLeads } from '@/lib/admin-growth';
import { IMPORT_MAX_CHARS } from '@/core/admin-growth';

export const dynamic = 'force-dynamic';

/** Imports leads from the text of a CSV file (up to 500 clubs). Super admin only. */
export async function POST(request: Request) {
  return adminWrite(request, { maxBytes: IMPORT_MAX_CHARS + 1024, failure: 'The import failed. Nothing was saved.' }, async (body, adminEmail) => ({ ...(await importLeads(body, adminEmail)) }));
}
