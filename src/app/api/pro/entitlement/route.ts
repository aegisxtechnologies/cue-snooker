import { currentEntitlement } from '@/core/pro-service';
import { ownerIdForDevice, proDeps } from '@/lib/pro-auth';
import { proError, proJson, proOptions } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Entitlement refresh for a registered device (device token, no Supabase token). The phone caches the answer;
// the server re-checks on every Pro action regardless.
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try { return proJson({ entitlement: await currentEntitlement(proDeps(), await ownerIdForDevice(request), false) }); } catch (error) { return proError(error); }
}
