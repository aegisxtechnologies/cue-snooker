import { getPaymentInfo } from '@/core/pro-payments';
import { paymentDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// How a manually billed owner pays: the amount due, the due date, their payment code and the payment accounts.
// Only for the signed-in owner (identity from supabase.auth.getUser), only their own data. With the platform switch
// off the answer carries no methods and the app hides "How to pay".
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try {
    const user = await verifiedOwner(request);
    return proJson({ info: await getPaymentInfo(paymentDeps(), user.id) });
  } catch (error) { return proError(error); }
}
