import { listOwnerPayments } from '@/core/pro-payments';
import { paymentDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The signed-in owner's own payment records (date, method, amount), newest first. Never another owner's.
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try {
    const user = await verifiedOwner(request);
    return proJson({ payments: await listOwnerPayments(paymentDeps(), user.id) });
  } catch (error) { return proError(error); }
}
