import { subscribe } from '@/core/pro-service';
import { proDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Owner bearer token (Supabase access token, verified with getUser). The provider decides how the plan starts:
// the stub (development) begins a free trial, the manual provider refuses (an admin records the payment instead).
export const OPTIONS = proOptions;
export async function POST(request: Request) {
  try {
    const user = await verifiedOwner(request);
    return proJson({ entitlement: await subscribe(proDeps(), user.id, await readJson(request)) });
  } catch (error) { return proError(error); }
}
