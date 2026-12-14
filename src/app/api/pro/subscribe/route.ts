import { currentEntitlement, subscribe } from '@/core/pro-service';
import { assertSignupsOpen } from '@/lib/admin-settings';
import { proDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Owner bearer token (Supabase access token, verified with getUser). The provider decides how the plan starts:
// the stub (development) begins a free trial, the manual provider refuses (an admin records the payment instead).
// The "Pro sign-ups open" switch in the owner console pauses new upgrades; an owner who already has Pro is not blocked.
export const OPTIONS = proOptions;
export async function POST(request: Request) {
  try {
    const user = await verifiedOwner(request);
    const deps = proDeps();
    await assertSignupsOpen((await currentEntitlement(deps, user.id, false)).pro);
    return proJson({ entitlement: await subscribe(deps, user.id, await readJson(request)) });
  } catch (error) { return proError(error); }
}
