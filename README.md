# Cue Snooker

The existing Next.js club management website remains at the repository root.
`cue-v2` adds an isolated Android/static frontend and shared timer logic.

## Cue v2 development

Use Node 24 and the pinned pnpm version (`pnpm@12.30.1`). From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm typecheck
pnpm mobile:build
pnpm mobile:dev
```

The mobile app is a **temporary timer sandbox**. It does not save club data, use
SQLite, authenticate players, sync to Supabase or calculate rankings yet.

Read the [architecture/security audit](docs/cue-v2-audit.md) and
[Android setup and validation](docs/mobile-development.md) before connecting data.
The previously committed environment credentials need rotation; removing `.env`
from the new branch does not erase Git history. Never reuse them for development.

For website development, copy `.env.example` to `.env.local` and configure only a
separate DEV project. Resolve the audit's mock-auth bypass before exposing it to
other users. Do not run the seed script or database migrations against production.

## Website development

After configuring a safe development environment:

```sh
pnpm exec prisma generate
pnpm dev
```

The website opens at [localhost:3000](http://localhost:3000). Its fonts use
`next/font/google` (DM Sans and JetBrains Mono), so a production build needs
network access for those downloads. Run `pnpm typecheck` and `pnpm lint`
independently: the existing Next configuration skips both checks during build.
