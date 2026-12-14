import { resume } from '@/core/pro-service';
import { proDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// "Keep Pro": undo a scheduled cancel before the period ends.
export const OPTIONS = proOptions;
export async function POST(request: Request) {
  try {
    const user = await verifiedOwner(request);
    return proJson({ entitlement: await resume(proDeps(), user.id) });
  } catch (error) { return proError(error); }
}
