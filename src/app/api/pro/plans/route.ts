import { listPlans } from '@/core/pro-service';
import { proDeps } from '@/lib/pro-auth';
import { proError, proJson, proOptions } from '@/lib/pro-http';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Public: prices and limits are configuration, edited in the owner console. Nothing about any owner is returned.
export const OPTIONS = proOptions;
export async function GET() {
  try { return proJson({ plans: await listPlans(proDeps()) }); } catch (error) { return proError(error); }
}
