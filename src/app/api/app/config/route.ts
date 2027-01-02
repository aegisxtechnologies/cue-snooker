import { loadAppConfig } from '@/lib/admin-health';
import { proError, proJson, proOptions } from '@/lib/pro-http';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Public and unauthenticated: it returns only the oldest allowed app version and messages written for clubs.
// The app passes its own version, plan and city so the right messages are chosen; nothing here identifies a club.
export const OPTIONS = proOptions;
export async function GET(request: Request) {
  try {
    await enforceRateLimit(request, 'app-config', 120, 60_000);
    const url = new URL(request.url);
    const clip = (name: string) => (url.searchParams.get(name) ?? '').slice(0, 60);
    return proJson(await loadAppConfig({ version: clip('version'), pro: url.searchParams.get('pro') === '1', city: clip('city') }), 200, { 'Cache-Control': 'no-store' });
  } catch (error) { return proError(error); }
}
