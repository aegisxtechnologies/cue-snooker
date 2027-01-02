// The Content-Security-Policy for website pages. A fresh nonce per request: Next.js reads it from the request's policy header and puts
// it on its own scripts, so no other inline script runs ('strict-dynamic' lets those scripts load the page's chunks).
// Styles keep 'unsafe-inline' because React writes style attributes, which a nonce cannot cover; styles cannot run code.
export interface CspOptions { nonce: string; supabaseUrl?: string; dev?: boolean }

export function pageContentSecurityPolicy({ nonce, supabaseUrl, dev }: CspOptions): string {
  let supabase = '';
  try { supabase = supabaseUrl ? new URL(supabaseUrl).origin : ''; } catch { supabase = ''; }
  const sockets = supabase ? supabase.replace(/^http/, 'ws') : '';
  return [
    "default-src 'self'",
    // The development server also needs eval for hot reloading.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
    "font-src 'self' data:",
    `connect-src 'self' ${supabase} ${sockets}`.replace(/\s+/g, ' ').trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** A random nonce, base64 of 16 random bytes. Uses Web Crypto so it works in the middleware runtime. */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
