import { listDevices } from '@/core/pro-devices';
import { deviceDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The phones and tablets signed in to this owner's club. Pro only: Free and paused owners get 402 PRO_REQUIRED.
// The owner comes from supabase.auth.getUser(); another owner's devices are never returned.
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try {
    const user = await verifiedOwner(request);
    return proJson(await listDevices(deviceDeps(), user.id));
  } catch (error) { return proError(error); }
}
