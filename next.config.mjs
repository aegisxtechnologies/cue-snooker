/** True on a staging or preview deployment, so search engines are told to stay away. Set APP_ENV=staging on the staging host. */
const notProduction = process.env.APP_ENV === 'staging' || process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'development';

// Sent with every response. frame-ancestors and X-Frame-Options stop another site from putting the console in a frame (click-jacking).
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ...(notProduction ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  eslint: {
    // Repository-wide lint still fails on pre-existing issues inherited from main
    // (explicit any, unused variables, JSX apostrophes, hook dependencies).
    // Run `pnpm lint` separately; this does not make the build a lint gate.
    ignoreDuringBuilds: true,
  },
  typescript: {
    // `pnpm typecheck` passes, so the build enforces types too.
    ignoreBuildErrors: false,
  }
};

export default nextConfig;
