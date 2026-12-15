import { adminWrite } from '@/lib/admin-write';
import { createDiscount, setDiscountActive } from '@/lib/discounts';

export const dynamic = 'force-dynamic';

/** Creates a discount code. Super admin only. */
export async function POST(request: Request) {
  return adminWrite(request, { maxBytes: 1024, failure: 'The code was not saved. Try again.' }, async (body, adminEmail) => ({ ...(await createDiscount(body, adminEmail)) }));
}

/** Turns a code on or off. A code already applied by an owner keeps working for that owner. */
export async function PUT(request: Request) {
  return adminWrite(request, { maxBytes: 512, failure: 'The code was not changed. Try again.' }, async (body, adminEmail) => ({ ...(await setDiscountActive(body, adminEmail)) }));
}
