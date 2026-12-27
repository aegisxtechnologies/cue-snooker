// Pure rule behind the website's cross-site request check (middleware). No I/O.

export interface WriteRequest {
  method: string;
  /** The Origin header, if the browser sent one. */
  origin: string | null;
  /** The Sec-Fetch-Site header, if the browser sent one. */
  fetchSite: string | null;
  /** The host this server was reached on. */
  host: string;
  /** Whether the request carries an Authorization header (the phone app and the cron jobs do; a page in a browser does not). */
  hasAuthorization: boolean;
}

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * True when a request should be refused: it changes data and came from a page on another site. The website signs people in with a
 * cookie that the browser attaches by itself, so a write has to come from this site. The phone app and the scheduled jobs send an
 * Authorization header instead of a cookie, and another site cannot add that header without the server's permission, so they pass.
 * A request with neither an Origin nor a Sec-Fetch-Site header is not from a browser page and passes.
 */
export function isCrossSiteWrite(request: WriteRequest): boolean {
  if (!WRITES.has(request.method.toUpperCase()) || request.hasAuthorization) return false;
  if (request.fetchSite === 'cross-site') return true;
  if (!request.origin) return false;
  try { return new URL(request.origin).host !== request.host; } catch { return true; }
}
