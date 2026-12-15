import { adminWrite } from '@/lib/admin-write';
import { addLead, moveLead } from '@/lib/admin-growth';

export const dynamic = 'force-dynamic';

/** Adds a lead. Super admin only. */
export async function POST(request: Request) {
  return adminWrite(request, { maxBytes: 2048, failure: 'The lead was not saved. Try again.' }, async (body, adminEmail) => ({ ...(await addLead(body, adminEmail)) }));
}

/** Moves a lead to another stage. */
export async function PUT(request: Request) {
  return adminWrite(request, { maxBytes: 512, failure: 'The lead was not changed. Try again.' }, async (body, adminEmail) => ({ ...(await moveLead(body, adminEmail)) }));
}
