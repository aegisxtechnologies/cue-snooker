import { cancel } from '@/core/pro-service';
import { proDeps, verifiedOwner } from '@/lib/pro-auth';
import { proError, proJson, proOptions, readJson } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Pro keeps running to the end of the paid period; nothing is deleted. Afterwards the owner is paused.
export const OPTIONS = proOptions;
export async function POST(request: Request) {
  try {
    const user = await verifiedOwner(request);
    return proJson({ entitlement: await cancel(proDeps(), user.id, await readJson(request)) });
  } catch (error) { return proError(error); }
}
