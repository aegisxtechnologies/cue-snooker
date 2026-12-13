# Supabase connection and website auth hardening — 12 December 2026

Work on `cue-v2`. This covers the Next.js website's authentication and its API
routes. The mobile app, its local SQLite store and the device-sync backend are
unchanged; they use their own staff tokens, not Supabase Auth.

## Project

`cuecloud`, ref `asgxldgemaerindctled`. The dashboard labels it **PRODUCTION**.
The owner approved testing against it in preference to a separate DEV project,
after the risk was put to them. The audit's recommendation of a separate DEV
project still stands for anything destructive.

`.env.local` holds the project URL and publishable key. It is gitignored and
untracked. The database password was not available, so nothing in this round
touched the database directly; every change is application code or SQL prepared
for someone who has that password.

## Fixed

### Authentication bypasses

A client-controlled cookie granted full access. Sending
`cuecloud-mock-session=true` with any request returned the first user in the
database from `getClubContext()`, passed middleware as `ahmed@gmail.com`, and
satisfied `checkSuperAdmin()` outright. No development guard limited it. The
login page set that cookie for a hardcoded email and password.

Removed from `src/lib/adminAuth.ts`, `src/lib/auth.ts`, `src/middleware.ts`,
the login page, `Sidebar.tsx`, `AdminSidebar.tsx` and `suspended/page.tsx`.

Identity now comes from `supabase.auth.getUser()`, which validates the token
against the Auth server, instead of `getSession()`, which only decodes a cookie
and was the basis for authorization decisions.

### Super-admin identity

`SUPER_ADMIN_EMAIL` fell back to a hardcoded address when unset, so an
unconfigured deployment granted that address administrator rights. There is no
fallback now: unset means nobody is a super admin. The address must also be
confirmed. `Sidebar.tsx` took the same decision in the browser from a hardcoded
string; it now reads a server-verified `isSuperAdmin` flag from `/api/me`.

### Registration

`POST /api/auth/register` inserted directly into `auth.users` and
`auth.identities` with raw SQL over a privileged connection, setting
`email_confirmed_at = now()`. That self-confirmed every account, so anyone could
register an address they did not control and sign in as it immediately. It also
bypassed GoTrue's password policy and rate limits, and would break on any
upstream schema change.

The endpoint now returns 410. Registration uses `supabase.auth.signUp()` with
the club details as user metadata. `getClubContext()` already provisions the
club, its two starter tables and the owner record on the first authenticated
request, so that path is unchanged. The register page's "Check your inbox"
screen was unreachable dead code and now runs.

### Concurrency and input validation

- `POST /api/sessions` checked for a running session and then created one in a
  separate statement. Two concurrent starts both passed the check and both
  created a running session on one table. It now runs in a serializable
  transaction, and a serialization failure returns 409.
- `DELETE /api/sessions` checked and then updated, so a second stop overwrote
  the first one's `endedAt`. It is now a single conditional `updateMany`.
- `POST /api/game-logs` had the same shape, which meant a double-submitted stop
  could bill one session twice. Closing the session is now the idempotency
  guard: `updateMany` with `state: 'running'` in the WHERE clause, inside the
  transaction that writes the log.
- `gamesCount` was rejected only by `<= 0`. Fractions, `Infinity` and `NaN` all
  passed and produced a corrupt charge. It must now be a whole number from 1 to
  1000.
- `gameType` was not checked against `GAME_TYPES`.
- Table names and rates were written unvalidated, so a negative or non-numeric
  rate could be stored and would then price every bill on that table. Names are
  1–60 characters; rates must be whole numbers from 0 to 1,000,000 keyed by a
  known game type.
- `PUT` and `DELETE /api/tables` read the row, compared `clubId`, then wrote.
  Ownership is now part of the WHERE clause.

### Destructive reset

`DELETE /api/club/data` erases every game log, session and daily summary for the
club. Any signed-in member could call it, including staff. It now requires the
owner role.

### Error responses

Several routes returned `error.message` to the client, which leaks database and
internal detail. They return a generic message and log the detail server-side.

### Build

`next.config.mjs` skipped TypeScript errors during builds. `pnpm typecheck`
passes, so the build enforces types now. ESLint stays off: repository-wide lint
still fails on pre-existing issues inherited from `main`, and that is tracked
separately rather than fixed silently here.

## Verified

Probes against a local dev server configured with the live project:

| Probe | Before | After |
| --- | --- | --- |
| `/api/me` with mock cookie | first user's club data | 401 |
| `/dashboard` with mock cookie | full access | 307 to `/login` |
| `/admin` with mock cookie | full super-admin access | 307 to `/login` |
| `/settings` with mock cookie | full access | 307 to `/login` |
| `POST /api/auth/register` | created a confirmed user | 410 |
| `/login` anonymous | 200 | 200 |

Against the Supabase project, by `scripts/test-supabase-auth.cjs`:

- Auth settings reachable; email sign-in enabled, `mailer_autoconfirm` off,
  `disable_signup` false.
- An unconfirmed account cannot sign in.
- A wrong password is refused.
- `Club`, `User`, `Session`, `GameLog` and `AuditLog` return no rows to the
  publishable key.

Local checks: root TypeScript, 26 unit tests, `pnpm build` with type checking
on, the mobile TypeScript/Vite build, and `git diff --check`.

## Row-level security: resolved

Settled on 13 December through the dashboard, which can read the catalogue and
run SQL without the database password.

**RLS was already enabled**, on all nine tables, with no policies. The `200 []`
responses recorded above were RLS denying every row, not empty tables. The
tables do hold live data: Club 5 rows, User 6, Table 15, AuditLog 8, Session 1.
Nothing was exposed. The earlier entry in this document treated the ambiguity as
a possible leak; that was over-stated, and this paragraph supersedes it.

`prisma/rls-policies.sql` was applied anyway and still earned its place. It adds
`FORCE ROW LEVEL SECURITY`, so a future non-superuser application role cannot
sidestep the rule, and it revokes the `anon` and `authenticated` grants, so the
tables are refused before the row filter is consulted. The result is now
provable rather than inferred: `scripts/test-supabase-auth.cjs` reports 401 with
Postgres error 42501 on every club table, where it previously reported `200 []`.

**Only nine of the fifteen tables exist in Supabase.** The six `DeviceSync*`
tables live in the separate local development Postgres instance, not here. The
script skips absent tables by design and logged no error.

## Not done, and why

**Registration is broken for everyone on this project.** Sign-up returns
`over_email_send_rate_limit`. Custom SMTP is not configured, so the project is
on the built-in email service, which is capped at **2 emails per hour** and
cannot be raised until custom SMTP exists. Confirmed against both a reserved
domain and an ordinary one, so it is not an artefact of the test address.
No test user was created, and none needs cleaning up.

**Security Advisor, resolved 13 December: now 0 errors, 1 warning.**

- `public.rls_auto_enable()` was flagged as executable by `public` and by
  `authenticated`. Inspected: it is a `SECURITY DEFINER` event-trigger function
  owned by `postgres`, with `search_path` pinned to `pg_catalog`. On every
  `CREATE TABLE`, `CREATE TABLE AS` or `SELECT INTO` in `public`, it enables RLS
  on the new table, via the enabled event trigger `ensure_rls`. It writes no
  data, reads no auth data and grants nothing. It is a useful guardrail, not a
  risk. The only fault was that it could be called directly over the API, so
  `EXECUTE` was revoked from `public`, `anon` and `authenticated`. Its ACL is now
  `{postgres=X/postgres, service_role=X/postgres}`. Event triggers run with the
  owner's rights, so `ensure_rls` is unaffected; this was not exercised by
  creating a table on production. Both warnings cleared.
- **Leaked-password protection remains off.** Supabase restricts it to the Pro
  plan; the organisation is on Free, and the save was rejected. Upgrading is a
  billing decision for the owner. On Free, the available mitigation is the
  password policy: the minimum length is Supabase's floor of 6 and no character
  requirements are set. Raising the minimum to 8 or more and requiring
  character classes is a dashboard change under Authentication → Sign In /
  Providers → Email. The register page's client-side check also says 6 and
  should be raised to match whatever is chosen.

**Seven auth users exist**, one of which, `test-prisma-…@test.com`, looks like a
leftover test account. It was left alone.

**Sign-ups remain open** (`disable_signup` false). Enforced email confirmation
makes this far less dangerous than it was, but anyone with a working mailbox can
still create a club. Whether that is wanted is a product decision.

**Exposed credentials in git history are unrotated.** Unchanged from the audit.

**No sign-in was exercised end to end.** No account credentials were available
and no user could be created, so the positive path — a confirmed user signing in
and reaching their own club's data — is untested. Tenant isolation was reviewed
in code on every club route but not demonstrated against the database.

## Dependency upgrade: 33 advisories to 0

`pnpm audit --prod` reported 33 advisories: 3 critical (unauthenticated remote
code execution through the image optimiser, and on Windows-hosted servers), 14
high, 14 moderate and 2 low. No 14.x release fixes them; every Next.js advisory
is patched only in 15.5.29 or later. After the changes below, the audit reports
**no known vulnerabilities**.

- **Next.js 14.2.35 to 15.5.29**, `eslint-config-next` to match.
- **React 18 to 19** in both the website and the mobile app. The Next 15 App
  Router requires React 19. The mobile app shares components with the website,
  and keeping it on 18 broke its type check (icon components carried React 19
  types). One React version across the workspace is also the only safe runtime
  arrangement. Capacitor does not depend on React; Recharts 3 supports 19.
- **`@supabase/auth-helpers-nextjs` replaced by `@supabase/ssr` 0.12.7.** The
  helpers are deprecated and read `cookies()` synchronously, which Next 15 makes
  asynchronous. New `src/lib/supabase-server.ts` and `src/lib/supabase-browser.ts`
  wrap the two client kinds; all nine call sites moved to them. Middleware uses
  the `@supabase/ssr` request/response cookie pattern, and redirects now carry
  any refreshed session cookie, which the old code silently dropped.
- **`@supabase/supabase-js` 2.106 to 2.120**, the peer that `@supabase/ssr`
  requires.
- **Route `params` are Promises in Next 15.** The three `[id]` admin routes now
  await them.
- **The remaining seven advisories** were all in PostCSS bundled inside Next
  (`next > postcss`, pinned at 8.4.31 even in 15.5.29), and its `nanoid` and
  `source-map-js` dependencies. These are build-time CSS-processing issues.
  `pnpm-workspace.yaml` now overrides them to fixed 8.x releases. Remove the
  overrides once Next ships a fixed pin.

Along the way, `admin/devices/page.tsx` stopped running its own super-admin
comparison, which skipped the confirmed-email and case-insensitive rules, and
now calls the shared `checkSuperAdmin()`. `auth/callback` no longer redirects a
missing or rejected confirmation code into the app; it returns to `/login` with
an error marker.

**Verified after the upgrade:** root TypeScript, 26 tests, the Next production
build, the mobile TypeScript/Vite build and Capacitor sync, `pnpm peers check`,
and `git diff --check`. On a live Next 15 dev server, twelve probes behaved
correctly, including a new one: a forged `sb-<ref>-auth-token` cookie is
rejected on `/api/me`, `/dashboard` and `/admin/devices`, which shows that
`getUser()` validates against the Auth server rather than trusting the cookie.
The server log showed no un-awaited dynamic-API warnings. The mobile browser
demo renders on React 19.

**Not verified:** the Android APK has not been rebuilt and run on an emulator
or device with React 19. The web assets are synced; run the Gradle build and
open the app before relying on it.

## Connection details

Region `ap-northeast-1`. Pooled host
`aws-1-ap-northeast-1.pooler.supabase.com:6543`, user
`postgres.asgxldgemaerindctled`. The direct host
`db.asgxldgemaerindctled.supabase.co:5432` is IPv6-only without the paid IPv4
add-on; on an IPv4-only network use the session pooler for `DIRECT_URL`. Both
strings are templated in `.env.local` with the password left blank.

## Next

1. Configure custom SMTP. This fixes the live registration outage and unblocks
   every remaining sign-in test.
2. Raise the password minimum to 8 or more (Free plan), or upgrade to Pro for
   leaked-password protection.
3. Sign in as a real confirmed user and confirm one club cannot read another's
   tables, sessions or logs. This is the last untested path.
4. Rebuild the APK and smoke-test the mobile app on React 19.
5. Rotate the credentials exposed in git history.
