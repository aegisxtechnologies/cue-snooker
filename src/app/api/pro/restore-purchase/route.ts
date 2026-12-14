import { restorePurchase } from '@/core/pro-service';
import { proDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Refreshes what the server knows for this owner. A real billing provider would also re-link a purchase here.
export const OPTIONS = proOptions;
export async function POST(request: Request) {
  try {
    const user = await verifiedOwner(request);
    return proJson({ entitlement: await restorePurchase(proDeps(), user.id) });
  } catch (error) { return proError(error); }
}
