import { redeemDiscount } from '@/lib/discounts';
import { verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// An owner applies a discount code to their own plan. Signed in with a short-lived token; limited per caller so codes cannot be guessed.
export const OPTIONS = proOptions;
export async function POST(request: Request) {
  try {
    await enforceRateLimit(request, 'discount', 10, 10 * 60_000);
    const user = await verifiedOwner(request);
    return proJson(await redeemDiscount(user.id, await readJson(request, 256)));
  } catch (error) { return proError(error); }
}
