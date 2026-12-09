# Cue v2 architecture audit — 1 December 2026

Current implementation: [club operations milestones 1–4](club-operations.md), including local cash accounting, reviewed conflict recovery, reports/CSV and account security. The baseline findings below are historical.

Baseline: `origin/main` at `5d27482`. This is a source audit and local build check,
not a production penetration test. No production database or credential was used.

## Checkout and existing product

The Desktop `cue-snooker-main/cue-snooker-main` folder has application files,
dependencies and a local environment file but no Git metadata. It was left untouched.
A clean clone was created in the Codex task workspace. The remote advertised only
`main`; neither `android-offline` nor `cue-v2` existed. Work started on `cue-v2`.

The existing site is Next.js 14.2.35 App Router, React 18, TypeScript, Tailwind,
Zustand, Recharts, Prisma 5.22, Supabase Auth and PostgreSQL. The root scripts
continue to run the website. The mobile frontend is an additional workspace.

| Area | Source evidence and behavior |
| --- | --- |
| Club operations | `/tables`, sessions, game logs, table rates and settings; API-backed live board polls every five seconds |
| Reports | Dashboard, history and revenue reports query PostgreSQL through Prisma |
| Account access | Supabase cookie helpers, middleware redirects, `getClubContext()` maps Auth ID to local User/Club |
| SaaS administration | Club onboarding, suspension/plans, support, announcements, audit, analytics and health routes |
| WhatsApp | Logs/configuration exist; `/api/whatsapp/send` is a stub, not verified delivery |
| Local state | Zustand persists settings/mock table data to browser localStorage; this is not a durable offline club database |
| Database | Club → User/Table; Session → Table/User; GameLog → Session/Table/User; summaries, support, WhatsApp and audit records |
| Schema lifecycle | Schema and seed script exist; no committed Prisma migration history found |
| Missing ecosystem | No player identity model, tournaments, verified matches, Elo/CRP ledger, sync outbox or telemetry pipeline |
| Tests | No baseline automated test suite found; build explicitly skips type and lint checks |

## Offline and Android constraints

`next/headers` cookies, middleware, Prisma, authenticated server pages, request-time
API handlers and revalidation require a server. Static-exporting the whole site
would break those functions. A WebView pointed at the deployed site would still
require connectivity. Neither is an offline solution.

The first milestone adds `apps/mobile`, a Vite/React static frontend with a
Capacitor 8 Android project (`com.aegisx.cue.dev`). No remote `server.url`, Auth,
Prisma, credentials, billing or production endpoint is bundled. The original
Next.js deployment stays intact. Both frontends import `src/core/timer.ts`.
The mobile session repository is deliberately temporary memory storage. It is a
test seam, not SQLite or a complete club repository.

Timing is derived from `startedAt` and the current timestamp, so missed ticks do
not accumulate while backgrounded. This does not guarantee background audio,
survival after process death, resistance to device clock changes or continued
execution while Android suspends the app. Those require native/device testing.

## Mobile UI audit

The website currently uses a fixed 200px sidebar, a fixed three-column table grid,
compact text, small table actions and desktop report structures. These need a
mobile navigation and touch-target pass before reusing the screens on Android.
The existing website was not redesigned in this milestone.

The sandbox follows the existing warm white/green palette, uses native labeled
selection, 48px controls, keyboard focus and safe-area padding. Desktop and 360px
browser layouts were inspected. Start, countdown, stop, duration selection and
reload reset were exercised; browser console had no warnings/errors. This is
browser evidence, not a physical Android device or touch-gesture certification.

## Security findings requiring follow-up

1. **Rotate exposed database credentials.** `.env` was tracked, including a
   credential-bearing PostgreSQL URL and JWT configuration. The new branch removes
   it and ignores local environment files. Git history still contains the old
   values. Rotation/revocation and coordinated history cleanup are separate work;
   no force push was performed. The heuristic scan found no service-role JWT or
   private key, which is not a guarantee that every secret format was detected.
2. **Mock authentication is unsafe for real data.** `src/lib/adminAuth.ts` returns
   admin access for a client-controlled `cuecloud-mock-session=true` cookie without
   a development guard. `src/lib/auth.ts` selects the first user under the same
   cookie. Middleware also accepts it. Remove these bypasses before connecting DEV
   accounts or deploying. They were documented, not silently treated as secure.
3. Replace server-side `getSession()` authorization decisions with verified user
   identity and explicit roles; remove default/hardcoded administrator identity
   and seeded-owner email linking. Test tenant isolation on every API method.
4. Registration writes directly into Supabase's `auth.users` and `auth.identities`
   with a privileged database connection. Move to supported Auth administration
   on a trusted server; add validation, rate limits and controlled provisioning.
5. Session start and result submission use check-then-write flows without a
   database uniqueness/idempotency guarantee. Concurrent requests can race.
   Validate game types, finite integer quantities, rates and atomic session close.
6. No RLS policies or policy tests are committed. Do not infer security from
   Supabase branding; Prisma uses database privileges and application filtering.
7. Registry production-dependency audit reported 33 advisories: 3 critical,
   14 high, 14 moderate and 2 low. Most concern the existing Next.js dependency;
   reports also include its transitive CSS tooling. Applicability is unverified.
   Plan a supported Next.js upgrade and regression testing before deployment.
   This milestone does not claim those vulnerabilities are fixed.
8. `next.config.mjs` skips type/lint validation. Separate explicit checks remain
   required; a successful Next build is not proof that lint passed.

`scripts/check-secrets.mjs` scans indexed blobs by default and reachable history
with `--history`, printing only paths and categories. It is a heuristic with false
positives/negatives, not a substitute for a maintained secret scanner or rotation.

## Target data boundaries and migration plan (not implemented)

| Responsibility | Authority and adapter |
| --- | --- |
| Club tables, timers, bills, inventory, khata, expenses | Android SQLite with versioned migrations and transactions; browser adapter selected separately |
| Players, Cue IDs, friends, tournament enrollment | Separate Supabase DEV first; production project later |
| Verified match submissions | Local pending outbox → authenticated server verification, immutable result ID and idempotency key |
| Elo and CRP | Trusted server transaction/function only; client reads cached projections, never writes rating totals |
| Telemetry | Minimal consent-based, versioned events in a retryable queue; no credentials or unnecessary personal data |

Keep platform SDK imports in adapters; core/domain logic must not import Next.js,
Prisma, Capacitor, Supabase or browser globals. Expand the timer-only port into
separate transactional club/session/billing ports when the SQLite vertical slice
is designed, rather than pretending a memory adapter satisfies accounting.

Local writes must atomically persist both the club operation and its outbox event.
Use device/event UUIDs, club ownership, schema version, retry counts, tombstones
and server acknowledgments. Duplicate delivery must not duplicate bills or ratings.
Keep original records and audited corrections rather than last-write-wins money.
Snapshot rates and integer money units when a session begins. Establish backup,
restore, database encryption/key storage and tenant-switch behavior before pilot use.

For DEV: create a distinct Supabase project with fake players/clubs, least-privilege
server credentials, migrations and deny-by-default RLS. Test cross-club access,
duplicate results, disputes and concurrent confirmations. Never migrate a local
claim of Elo/CRP into authoritative totals. Server validates approved organizers,
participants, match format, confirmations and competition eligibility, then writes
an immutable rating/points ledger. Rules and CRP values remain product proposals.

## Milestones and acceptance gates

1. **Foundation (this branch):** shared tested timer, temporary mobile preview,
   static build, generated/synced Android project, audit and honest build status.
2. **Security and durable offline slice:** rotate the exposed credential; remove
   mock bypasses, verify roles/tenancy, resolve dependency risks; install compatible
   Android tooling; add SQLite migrations, one-table start/stop and restart recovery.
   Require airplane-mode, process-death, background/resume and backup tests on device.
3. **Club operations:** atomic billing and outbox, inventory/khata/expenses,
   concurrency/idempotency tests, import/export and browser storage decision.
4. **Supabase DEV integration:** supported Auth, RLS tests, device/club provisioning,
   sync conflict/retry/duplicate handling with dummy accounts on multiple devices.
5. **Competitive ecosystem:** verified matches, tournament flow, server-only Elo/CRP
   ledgers and disputes, then opt-in telemetry and subscriptions.
6. **Release:** security review, migration rehearsal, clean production environment,
   signed APK/AAB, physical-device accessibility/offline tests and staged rollout.

## References

- [Next.js static export limitations](https://nextjs.org/docs/app/guides/static-exports)
- [Capacitor 8 environment setup](https://capacitorjs.com/docs/v8/getting-started/environment-setup)
- [Capacitor target SDK](https://capacitorjs.com/docs/v8/android/setting-target-sdk)

See [mobile development](mobile-development.md) for commands and observed tooling.
