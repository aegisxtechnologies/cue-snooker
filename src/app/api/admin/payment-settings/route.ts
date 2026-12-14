import { adminWrite } from '@/lib/admin-write';
import { savePaymentSettings } from '@/lib/admin-settings';

export const dynamic = 'force-dynamic';

/** Saves the payment details clubs see on How to pay. Super admin only; the audit row keeps only the last 4 digits of a number. */
export async function PUT(request: Request) {
  return adminWrite(request, { maxBytes: 4096, failure: 'The payment details were not saved. Try again.' }, async (body, adminEmail) => {
    const result = await savePaymentSettings(body, adminEmail);
    return { changed: result.changed, message: result.message };
  });
}
