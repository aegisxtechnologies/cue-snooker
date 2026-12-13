/** @type {import('next').NextConfig} */
const nextConfig = {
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
