import { ProError } from '../core/entitlements';
import { staffHeaders } from './staff-auth';

// Same CORS and no-store headers as the device-sync routes: the Android WebView origin only.
export const proHeaders = { ...staffHeaders, 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' };
export const proOptions = () => new Response(null, { status: 204, headers: proHeaders });

export function proJson(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { ...proHeaders, ...extra } });
}

/** Maps errors to a JSON body with a stable `code`. Unexpected errors never leak details. */
export function proError(error: unknown) {
  if (error instanceof ProError) return proJson({ error: error.message, code: error.code }, error.status);
  return proJson({ error: 'Request rejected', code: 'REJECTED' }, 400);
}

export async function readJson(request: Request, limit = 2048): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > limit) throw new ProError(413, 'TOO_LARGE', 'Request too large.');
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { throw new ProError(400, 'INVALID_JSON', 'Invalid request.'); }
}
