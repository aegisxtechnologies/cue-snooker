/** True on a staging or preview deployment, so search engines are told to stay away. Set APP_ENV=staging on the staging host. */
const notProduction = process.env.APP_ENV === 'staging' || process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'development';

// The sign-in service the browser talks to directly (https and the realtime websocket). Without it, only this site is allowed.
const supabaseOrigin = (() => {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').origin; } catch { return ''; }
})();
const supabaseSockets = supabaseOrigin ? supabaseOrigin.replace(/^http/, 'ws') : '';

// Where the page may load things from. Next.js writes small inline scripts and styles into every page, so 'unsafe-inline' stays for
// those two; everything else is closed: no plugins, no <base> tricks, forms only post to this site, and no other site can frame it.
// The development server also needs eval for hot reloading.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
  "font-src 'self' data:",
  `connect-src 'self' ${supabaseOrigin} ${supabaseSockets}`.trim(),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

// Sent with every response. frame-ancestors and X-Frame-Options stop another site from putting the console in a frame (click-jacking).
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  ...(notProduction ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Do not announce the framework in a response header.
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // `next build` runs the linter (see .eslintrc.json), so a lint error fails the build.
  typescript: {
    // `pnpm typecheck` passes, so the build enforces types too.
    ignoreBuildErrors: false,
  }
};

export default nextConfig;
