# Deploying CueCloud (staging, then production)

This is a runbook, not a deployment. Nothing here has been run against a real host. Do it first on a **staging** project that has no real
users, run the checks at the bottom, and only then repeat on production.

## What you need
- A Postgres database. Supabase is the assumed one (it also provides sign-in).
- A host for the Next.js server (Node 20+). Any Node host works; the cron routes need a scheduler that can call a URL with a header.
- A domain with HTTPS.

## 1. Environment variables (website server)
Set these on the host. Never commit them. `.env.example` lists them with comments.

| Variable | Notes |
|---|---|
| `DATABASE_URL` | Pooled connection string for the app |
| `DIRECT_URL` | Direct connection string (used by Prisma for migrations and `db execute`) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public by design. Also baked into the phone app |
| `SUPER_ADMIN_EMAIL` | The one console administrator. **Unset means nobody is an admin** |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase, Project Settings, API, `service_role` key. **Secret, server only: never prefix it with `NEXT_PUBLIC_`.** The console's add club, reset owner password and delete club use the Supabase admin API with it. Unset, they write the auth tables directly instead |
| `BILLING_PROVIDER` | `manual` for now. In production there is no default, and an unset value refuses to sell Pro |
| `PIN_PEPPER` | Random, 32+ characters. Enables staff PINs. Changing it later invalidates every PIN |
| `CRON_SECRET` | Random, 32+ characters, different from the others |
| `CUE_SYNC_ADMIN_TOKEN` | Only if you use the device-sync admin routes |
| `APP_ENV` | Set to `staging` on the staging host. It adds `noindex` (page tag, `X-Robots-Tag` header and a `robots.txt` that blocks everything) so search engines skip it. Vercel preview deployments get the same without setting it. Read at **build** time. Leave it unset in production |
| `NEXT_PUBLIC_PRIVACY_CONTACT` | Email shown on `/privacy` for deletion requests. Public, and read at **build** time: set it before `pnpm build` |

Phone app build (`apps/mobile`): `VITE_CUE_SERVER_URL` (your server), `VITE_AUTH_REDIRECT_URL` (optional), and `VITE_PAYMENT_UI`
(`off` for a Play release). The app version comes from `apps/mobile/package.json`; raise it for every release.

## 2. Database
The website tables (`Club`, `User`, `Table`, ...) already exist in production. Apply the additive SQL **in this order** with the guarded script:

```
node scripts/apply-production-sql.mjs                         # dry run: shows the host and the files
node scripts/apply-production-sql.mjs --apply --confirm-host=<host shown by the dry run>
```
It runs `prisma/device-sync.sql`, `prisma/pro.sql`, `prisma/pro-console.sql`. All three are re-runnable and only add. `pro-dev-seed.sql` is
**development only** (fake payment numbers); never run it. Real payment details are typed into the console at `/admin/settings/payments`.

Take a database backup (Supabase: Database, Backups, or `pg_dump`) **before** the first apply, and confirm you can restore it.

Row-level security: each new table enables and forces RLS with no client policies, so only the server connection can read it. After applying,
check in the Supabase dashboard (Table Editor, each new table) that RLS shows as enabled and that the `anon` and `authenticated` roles
have no grants. The app never uses the Supabase REST API for these tables.

## 3. Supabase project settings (dashboard, by hand)
- Authentication, Providers, Email: **confirm email on** (the app refuses unconfirmed accounts).
- Authentication, URL Configuration: Site URL = your domain; add the mobile redirect URL if you set `VITE_AUTH_REDIRECT_URL`.
- Authentication, Email Templates: the phone app asks for a **6-digit code**, not a link. Put `{{ .Token }}` in the **Confirm signup** and
  **Reset password** templates (the default templates only contain `{{ .ConfirmationURL }}`, so new owners get a link and the app's code
  screen can never be completed). A link still confirms the address, but the owner then has to sign in again by hand.
- Phone app builds take the Supabase project from `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the environment or the
  repo-root `.env*` files. Set them to the **same** project as the server you point `VITE_CUE_SERVER_URL` at, or sign-in goes to one project
  and sync to another.
- Create the `SUPER_ADMIN_EMAIL` user, confirm its email, and use a strong unique password. Turn on MFA for that account if available.
- Authentication, Rate limits: keep the defaults or tighter.
- Do not put the service-role key in any environment variable the app reads. It is not used.

## 4. Build and run
```
pnpm install --frozen-lockfile
pnpm exec prisma generate
pnpm build
pnpm start
```
Behind a proxy, make sure it sets `X-Forwarded-For` (the rate limiter keys on it). The limiter is per process: with several instances
each counts separately.

## 5. Scheduled jobs
Call these on a schedule with `Authorization: Bearer <CRON_SECRET>`:
- `GET /api/cron/backup` once a day (cloud backups)
- `GET /api/cron/summary` every 5 to 15 minutes (daily WhatsApp summaries; sending needs a real provider, see `src/lib/whatsapp.ts`, which today only logs)

## 6. After deploying: checks
1. `/login` loads over HTTPS; `/privacy` loads without signing in.
2. Signed out, `/admin` redirects to `/login`. Signed in as a normal owner, `/admin` redirects too.
3. Signed in as the super admin: Overview, Clubs, Plans, Revenue, Settings, App health open without errors.
4. Settings: switch "Accept manual payments" on only after you have entered real payment details; check "How to pay" on a test phone.
5. Plans and pricing shows your **real** prices (the seed values are placeholders: Rs 2,500 monthly, Rs 25,000 yearly).
6. `GET /api/app/config?version=1.0.0` returns JSON; hammering it returns 429.
7. Record a test payment for a test owner, then delete the test owner.
8. Run `node scripts/check-secrets.mjs`.
9. `curl -I https://<your domain>/login` shows `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy`. On staging it also shows `X-Robots-Tag: noindex, nofollow`.
10. An address that does not exist (for example `/nope`) shows the CueCloud "Page not found" screen with a link home.

## 7. Monitoring and backups (not set up here)
Nothing in this repo sends alerts. Before launch choose: an uptime check on `/login`, error reporting for the server, database backups with
a restore test, and log retention. The console's App health page shows versions, offline clubs and a database ping, not server errors.

## 8. Rollback
Code: redeploy the previous build. Database: the SQL is additive, so an older build keeps working against the newer schema. Restore the
backup only for data damage.
