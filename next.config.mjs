/** True on a staging or preview deployment, so search engines are told to stay away. Set APP_ENV=staging on the staging host. */
const notProduction = process.env.APP_ENV === 'staging' || process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'development';

// Pages get their Content-Security-Policy from src/middleware.ts (src/core/csp.ts), with a fresh script nonce per request.
// API answers are JSON and never run in a page, so they get a policy that allows nothing at all.
const apiContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Sent with every response. X-Frame-Options stops another site from putting the console in a frame (click-jacking).
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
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
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/api/:path*', headers: [{ key: 'Content-Security-Policy', value: apiContentSecurityPolicy }] },
    ];
  },
  // `next build` runs the linter (see .eslintrc.json), so a lint error fails the build.
  typescript: {
    // `pnpm typecheck` passes, so the build enforces types too.
    ignoreBuildErrors: false,
  }
};

export default nextConfig;
