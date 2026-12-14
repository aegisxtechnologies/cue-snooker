# CueCloud Pro and Owner console: build plan (Phase 0, no code yet)

Branch `cue-v2`. Written 14 Dec 2026. Nothing in this file is built. Every item marked **(Q#)** is an open question at the bottom.

What I read: `docs/free-vs-pro.md`, `design/cuecloud-mockups/README.md`, `canvas.json`, the text of all 46 Pro, idea and admin mockups, `prisma/schema.prisma`, `prisma/device-sync.sql`, `src/app/api/device-sync/*`, `src/lib/{auth,adminAuth,device-sync,staff-auth,access-audit}.ts`, `src/core/staff-access.ts`, `src/middleware.ts`, `apps/mobile/src/{main,durable-club,sqlite-store,SyncPanel,club-repository}.ts*`, `tests/mobile-boundary.test.ts`, `docs/{staff-access,device-sync-development}.md`.
What I could not do: open the published design at claude.ai/artifact (no browser tool in this session). I worked from the exported `.dc.html` files only.

---

## 1. What already exists (and what I will reuse)

| Existing | Where | Use in Pro |
|---|---|---|
| Offline event-sourced club state, reducer, ledger | `src/core/club-sync.ts`, `accounting.ts`, `reconciliation.ts` | Untouched. Pro reports and backups read this state. |
| One-SQLite-per-phone repository with outbox, conflict preservation, archives, staff cache | `apps/mobile/src/durable-club.ts` (`pair`, `ownerSignIn`, `sync`, `adoptServer`, `archives`, `status`) | Reused as is. Multi-club = one repository instance per club (section 4.2). |
| Device sync API (one event per request, per-club row lock, receipts, revision, 409 on stale base) | `src/app/api/device-sync/route.ts` | Reused for all sync. I add an entitlement check in front and an `entitlement` block in the response. |
| Owner sign-in with Supabase token (`getUser(token)`), device registration, owner staff session | `src/app/api/device-sync/owner/route.ts` | This is the "AddDevice: sign in with the same email, no pairing codes" flow. Extended for several clubs and for the entitlement check. |
| Staff accounts, roles, sessions, scrypt hashing, login throttle, account audit | `src/lib/staff-auth.ts`, `src/app/api/device-sync/staff`, `.../admin/staff`, `DeviceSync*` tables, `access-audit.ts` | Extended with PIN sign-in (section 3.4). Role matrix in `src/core/staff-access.ts` already matches the Roles mockup. |
| Conflict review UI | `apps/mobile/src/ConflictReview.tsx` | Logic reused behind the new Conflicts/ConflictDetail screens. |
| Super-admin check (`SUPER_ADMIN_EMAIL`, `getUser()`, confirmed email, no default address) | `src/lib/adminAuth.ts`, `src/middleware.ts` (`/admin/*`) | Reused unchanged for the owner console. Every console API re-calls `checkSuperAdmin()`. |
| Existing admin API and pages (clubs, analytics, support, health, announcements, audit, whatsapp, devices) | `src/app/api/admin/*`, `src/app/admin/*` | Extended and restyled, not rewritten (Q9). |
| `Club.plan` (string per club), `Club.suspended`, `SupportTicket`, `AuditLog`, `WhatsAppLog`, `DailySummary` | `prisma/schema.prisma` | `Club.plan` becomes a read-only mirror of the owner's entitlement. Others extended. |
| WhatsApp send helper and route | `src/lib/whatsapp.ts`, `src/app/api/whatsapp/send` | Reused behind a provider stub for the nightly summary. No real sends in dev. |
| Free report text builder + share sheet | `src/core/report-share.ts`, `apps/mobile/src/share-report.ts` | Reused for AutoPreview text so Free share and Pro nightly summary read the same. |
| Phone skin, tokens, sheets | `apps/mobile/src/style.css`, `vite.config.ts`, `Settings.tsx`, `TableSheets.tsx` | Reused. Pro screens add classes with a `pro-` prefix to the same stylesheet. |
| Evidence tooling | `design/tools/capture.mjs`, `shot.mjs` | Extended for Pro phone screens and 1280x800 web screens. |

Important facts that shape the plan:

1. **Two club data models exist on the server.** The old website uses `Club/User/Table/Session/GameLog`. The phone sync uses `DeviceSyncClub.state` (JSON). Pro web pages (WebDashboard, WebReport) and the owner console must read the **DeviceSync state** (recomputed with `src/core/accounting.ts`), not the old tables. The old website dashboard keeps working untouched.
2. **One auth user = one club today.** `User.supabaseId` and `DeviceSyncStaff.supabaseId` are `@unique`, and `ensureClubUser` assumes one club. Several clubs per owner needs a membership table and these constraints relaxed (section 3.1).
3. **The phone never keeps a Supabase token** (by earlier decision). So the phone cannot call "who am I / what plan" on its own later. Plan: entitlement travels in every authenticated sync response (device token + staff session token are server-issued and already stored). First-time actions (upgrade, share-usage opt-in) need a fresh sign-in (Q2).
4. **Sync CORS and URL.** `staffHeaders` hard-codes `Access-Control-Allow-Origin: https://localhost`, and the pairing form asks a human to type a backend URL. Pro needs a baked-in public API base URL (`VITE_API_BASE`, public value) and a hosted HTTPS backend. The site is not deployed (hosting still open, free-vs-pro Q5).
5. Staff sign-in today is **username + 12 to 128 character password**. The mockups want **4-digit PIN on a shared phone**. A PIN is weak, so it will only work on a device the owner already registered, with server-side lockout (section 3.4).

---

## 2. Phases, files and screen map

Naming: **P** = phone (`apps/mobile/src/pro/…`), **S** = server (`src/…`), **W** = web in Next.js. Mockup file in brackets.

Shared pure code (usable by phone and server, must obey `tests/mobile-boundary.test.ts`): new `src/core/entitlements.ts`, `src/core/pro-features.ts`. No packages beyond the allowed list. If a Play Billing plugin is ever needed it is a new package and I will add it to the boundary test deliberately and tell you why (Q4).

### Phase 1: Entitlements and Pro shell
| Screen | Files |
|---|---|
| SettingsPro [P1] | P `pro/ProSettings.tsx` (hub; shown only when entitled; Free keeps current Settings) |
| ProUpgrade [P2] | P `pro/ProUpgrade.tsx`; reads plans and prices from `GET /api/pro/plans` (never hard-coded) |
| ProWelcome [P4] | P `pro/ProWelcome.tsx` (checklist links to later screens; items for unbuilt phases hidden until built) |
| Billing [P5] | P `pro/Billing.tsx` |
| CancelPro [P6] | P `pro/Billing.tsx` (sheet) |
| (ProUploading [P3]) | Built in Phase 3 (needs sync). Phase 1 shows ProWelcome right after a stub subscribe. |
| Server | S `src/core/entitlements.ts`, `src/lib/entitlements.ts` (`requireEntitlement(owner, feature)`), `src/lib/pro-auth.ts` (`getUser(token)` → owner), `prisma/pro.sql` (additive, dev DB only), routes in section 5 |
| Payment | `src/lib/billing-provider.ts`: interface `BillingProvider` with `StubProvider` (marked `// PAYMENT PROVIDER PLUGS IN HERE`). Dev stub flips a subscription row so the flow can be tested. No real payment. |
| Phone cache | P `pro/entitlement.ts`: `{plan,status,periodEnd,limits,checkedAt}` in SQLite settings, default = Free on any error or when offline with no cache. |

### Phase 2: Several clubs
| Screen | Files |
|---|---|
| TablesPro [P7] | P `pro/TablesPro.tsx` wraps `TableBoard` with the club chip, "Synced" chip, overtime banner (Q12) |
| ClubSwitcher [P8] | P `pro/ClubSwitcher.tsx` (sheet over the board) |
| ClubsOverview [P9] | P `pro/ClubsOverview.tsx` (Today/Week/Month, per club sales/unpaid from each club's local state; "12 min ago" from last sync) |
| AddClub [P10] | P `pro/AddClub.tsx` (copy tables and rates, or empty; never copies bills) |
| MyClubs [P11] | P `pro/MyClubs.tsx` (edit name/address, archive, never delete) |
| Server | S `POST/GET/PATCH /api/pro/clubs`, limit check (clubs per plan) |
| Phone storage | P `pro/club-registry.ts` (section 4.2) |

### Phase 3: Sync and devices
SyncStatus [P12], SyncOffline [P13], AddDevice [P14], DeviceDetail [P15], Conflicts [P16], ConflictDetail [P17], ProUploading [P3].
Files: P `pro/Devices.tsx`, `pro/Conflicts.tsx`, `pro/ProUploading.tsx`. S `GET/PATCH/DELETE /api/pro/devices`, device limit check in `/api/device-sync/owner`. Conflict detail needs both versions of the changed value; today the server returns only `{conflict:true}` and the phone keeps its queue, so I will add a **read-only** "what changed" projection computed by the phone from its own pending event and the server state (no change to the reducer).

### Phase 4: Staff
Staff [P18], AddStaff [P19], StaffDetail [P20], RemoveStaff [P21], Roles [P22], StaffSignIn [P23], ShiftReport [P24].
Files: P `pro/Team.tsx`, `pro/StaffSignIn.tsx`, `pro/ShiftReport.tsx`. S extends `/api/device-sync/staff` and adds `/api/pro/staff*`, `/api/pro/shifts*`. Permissions stay in `src/core/staff-access.ts` and are enforced server-side in the sync route (already true) and in every new route.

### Phase 5: Backup and WhatsApp summary
Backup [P25], Restore [P26], AutoSummary [P27], AddRecipient [P28], AutoPreview [P29].
Files: P `pro/Backup.tsx`, `pro/AutoSummary.tsx`. S `/api/pro/backups*`, `/api/pro/summary*`, `/api/cron/backup`, `/api/cron/summary` (guarded by a `CRON_SECRET`). Sending uses `src/lib/whatsapp.ts` through a provider stub that writes a `WhatsAppLog` row with status `dev-not-sent`. Restore first takes a "pre-restore" backup, then reuses the existing archive-and-adopt path on the phone.

### Phase 6: Club-owner web
WebDashboard [P33], WebReport [P34]: W `src/app/(owner)/overview`, `/reports` + `src/components/owner/*` (dark tokens, SVG bar chart, no new chart library; `recharts` already exists for the website but I will use plain SVG). Reads `DeviceSyncClub.state` for the signed-in owner's clubs, recomputed with `src/core/accounting.ts`. Export CSV reuses the existing CSV builder. Nav items in the mockup (Clubs, Staff, Devices, Billing) get simple pages that call the same `/api/pro/*` routes.

### Phase 7: Owner console (A1 to A12)
Shell: W `src/app/admin/layout.tsx` rebuilt with dark sidebar from the mockup. All pages are server components calling `checkSuperAdmin()` plus the API routes calling it again.

| Screen | Page | Data |
|---|---|---|
| AdminOverview [A1] | `/admin` | MRR from `Subscription` + `PaymentRecord`, active clubs by plan, "needs attention" derived rules |
| AdminClubs [A2] | `/admin/clubs` | owner, area, plan, health, last sync, tables, sales today (from DeviceSync state) |
| AdminClubDetail [A3] | `/admin/clubs/[id]` | health score, bills/day chart, private notes, activity, Message / View as owner / Extend trial / Suspend |
| AdminMap [A4] | `/admin/map` | `ClubLocation` (lat/lng + area). Leaflet + OSM tiles in a web-only client component (new web dependency, Q10) |
| AdminAreas [A5] | `/admin/areas` | `Territory` (city, target, rep) |
| AdminPlans [A6] | `/admin/plans` | edits `Plan` and `DiscountCode`; price changes apply to new subscribers only |
| AdminRevenue [A7] + AdminMarkPaid [A8] | `/admin/revenue` | `PaymentRecord`, manual payment dialog, extends `Subscription.currentPeriodEnd` |
| AdminSupport [A9] | `/admin/support` | `SupportThread/Message`; **View as owner is read-only and writes an `AuditLog` row on every open**, before any data is returned |
| AdminHealth [A10] | `/admin/health` | `AppRelease` (min supported version, force update), `Announcement`, recent problems |
| AdminGrowth [A11] | `/admin/growth` | funnel from `OwnerAccount`/events, `Lead` pipeline, import leads (CSV) |
| AdminSettings [A12] | `/admin/settings` | `AdminMember` team (Q8), audit log viewer, `PlatformSwitch` |

Free-app part of this phase: Settings > Account gets an "Share my area and basic usage with CueCloud" switch, **off by default**, stored server-side on `OwnerAccount.shareUsage` and sent only after an explicit sign-in (Q2). Only city, area, lat/lng and counts (tables, bills per day) are sent. Never customer names or phone numbers.

### Last, only if you confirm (Q13)
Alerts [P30], Customers [P31], TopUp [P32]. Customers and TopUp add ledger concepts (prepaid balance) that touch `src/core/accounting.ts`; I would not start without a separate design review.

Not built: `ProPlan.dc.html`.

---

## 3. Data model

All additions are **new tables** created with an additive SQL file `prisma/pro.sql` (same pattern as `device-sync.sql`), mirrored in `schema.prisma`. Dev database only. RLS enabled and forced on every new table, no client policies (all access through API routes with the server connection). I will run SQL only against the localhost dev database and the script refuses non-local URLs, same guard as the existing test script.

### 3.1 Owners, clubs, membership
- `OwnerAccount`: `supabaseId` (PK), `email`, `name`, `phone`, `shareUsage` (bool, default false), `area`, `createdAt`.
- `Club` (existing): add `ownerSupabaseId`, `area`, `lat`, `lng`, `archivedAt`, `currency` default PKR. Add a **`ClubMember`** table `(clubId, supabaseId, role)` and make owner lookups go through it. Existing `User.supabaseId @unique` stays for the old site (one club); new code never relies on it.
- `DeviceSyncClub.websiteClubId` stays `@unique`. `DeviceSyncStaff.supabaseId` unique index becomes `(clubId, supabaseId)` so one owner can be "owner" in three clubs.
- Phone side: one DeviceSync club per owner club, so an owner with 3 clubs has 3 device records (one per club on each phone). Device PK stays per-club.

### 3.2 Plans and entitlement
- `Plan`: `key` (`free|pro_monthly|pro_yearly`), `name`, `priceMinor` (PKR), `period`, `maxClubs`, `maxDevices`, `maxStaff`, `trialDays`, `active`, `updatedBy`, `updatedAt`. Seeded with the placeholders (Rs 2,500 / Rs 25,000, 3 clubs, 5 devices, 10 staff, 14 days). Edited only from AdminPlans.
- `Subscription` (the **entitlement**, one row per owner): `ownerSupabaseId`, `planKey`, `status` (`trialing|active|past_due|cancel_scheduled|paused|expired`), `trialEndsAt`, `currentPeriodEnd`, `provider` (`none|google_play|manual`), `providerRef`, `priceSnapshotMinor` (so price changes affect only new subscribers), `discountCode`, `cancelledAt`.
- Features are derived in `src/core/entitlements.ts`: `entitlementFor(subscription, plan, now)` returns `{pro: boolean, state: 'pro'|'paused'|'free', limits, features[]}`. **Paused** (default after cancel or expiry, Q6): Free behaviour on one club and one phone; extra clubs, phones, staff sign-ins and cloud backup refuse with `PRO_REQUIRED`; no row is deleted. One constant controls this behaviour so it is easy to change.
- `PaymentRecord`: `ownerSupabaseId`, `clubId?`, `method` (`google_play|jazzcash|easypaisa|bank|cash`), `amountMinor`, `receivedAt`, `reference`, `periodStart`, `periodEnd`, `recordedBy` (admin email), `createdAt`.
- `DiscountCode`: `code`, `percentOff|freeMonths`, `durationMonths`, `maxUses`, `used`, `active`.

### 3.3 Devices
Extend `DeviceSyncDevice`: `name`, `model`, `appVersion`, `createdAt`, `lastSyncAt` (reuse `lastSeen`). Revoking = existing `revoked` flag plus staff session revoke (already implemented).

### 3.4 Staff, PIN, shifts
- `DeviceSyncStaff` add: `phone`, `pinHash`, `pinSetAt`, `pinFailures`, `pinLockedUntil`. Passwords stay for owner-style logins.
- PIN rules: 4 digits, hashed with scrypt + per-row salt + **server pepper** (`PIN_PEPPER` env), never returned, never logged. Sign-in needs a valid device token (device already registered by the owner), and fails closed after 5 wrong tries (5 min lock, doubling to 1 hour, reset on success); a per-device cap as well. Every attempt writes `DeviceSyncAccessAudit`. A 4-digit PIN cannot resist an offline guess if the database leaks, so the PIN only works together with the device token, and the owner can force "password" role for managers (Q7).
- `StaffClub` `(staffId, clubId)` for "Works at" (staff at several clubs). `DeviceSyncStaff.clubId` stays the home club; assignments extend it.
- `Shift`: `clubId`, `staffId`, `deviceId`, `startedAt`, `endedAt`, `cashHandedOver`, `note`. Report totals are **derived** from sync events by actor and time window (no change to the reducer). Closing a shift is a server record, not a new reducer operation.

### 3.5 Backup and summary
- `ClubBackup`: `clubId`, `kind` (`auto|manual|pre_restore`), `revision`, `createdAt`, `sizeBytes`, `billCount`, `dayCount`, `sha256`, `payload` (gzip JSON of `DeviceSyncClub.state`, plus staff list without hashes). Keep last 7 auto plus last 3 manual (config). Only the owner can restore.
- `SummarySetting`: `clubId`, `enabled`, `sendAt` (HH:mm, Asia/Karachi), `includeSales`, `includeTables`, `includeShifts`.
- `SummaryRecipient`: `clubId`, `name`, `phoneE164`, `role`, `verified`. Sending uses `WhatsAppLog`.

### 3.6 Owner console
- `AuditLog` (existing): add `actorId`, `targetOwnerId`, `mode` (`read|write`), keep `details` free of customer data. Written for: view-as-owner (every open), trial extension, suspend, plan edit, manual payment, announcement, force update, discount code, admin invite.
- `AdminMember`: `email`, `role` (`owner|sales|support`), `invitedBy`, `createdAt`. The env `SUPER_ADMIN_EMAIL` is always the owner and is never stored as a bypass (Q8).
- `ClubLocation` (or columns on `Club`): `area`, `lat`, `lng`. No customer data.
- `Territory`: `city`, `targetClubs`, `repEmail`.
- `Lead`: `name`, `city`, `area`, `stage` (`planned|demo|trial|won|lost`), `repEmail`, `notes`.
- `SupportThread` + `SupportMessage` (extend existing `SupportTicket`).
- `Announcement` (audience: all/pro/city), `AppRelease` (`latest`, `minSupported`, `forceUpdateBelow`), `PlatformSwitch` (`proSignupsOpen`, `manualPayments`, `nudgeFree`, `maintenance`).
- `GrowthEvent` (anonymous funnel counts: installed, account created, first table, first bill, day-7 active) only for accounts that opted in.

---

## 4. Key design decisions

### 4.1 Server-decided entitlement
`requireEntitlement(ownerId, feature)` runs inside `/api/device-sync` (extra clubs, extra devices, staff sign-in, backups) and every `/api/pro/*` route. The check reads `Subscription` + `Plan` from the database each time. The phone's cached flag only decides what to **show**. If the phone is offline or the call fails it keeps the last cache until `periodEnd` + grace (Q5), then falls back to Free. Free code paths never call the network.

### 4.2 Several clubs on one phone
One SQLite database file per club (`cue_club_<clubId>`), one `DurableClubRepository` per club, plus a small registry (`cue_registry`, a separate DB) listing clubs, last-opened club and archived flag. The existing `cue_club_v1` becomes the first club's database, no data migration, rename only in the registry. Switching club swaps the active repository; sync runs for the active club and, in the background, for the others on the same 30 s timer. This keeps "each club keeps its own local records" trivially true and leaves the repository class unchanged.

### 4.3 Upgrade path (Free → Pro, no data loss)
Free phone signs in (re-auth, Q2) → server creates `Subscription` (stub provider) → `POST /api/device-sync/owner` registers this phone: today, `ownerSignIn` on an **empty** server club adopts the phone's queued work, and on a non-empty club archives local data. For the first upload I will use the existing "pair to an empty registered club retains and uploads local queue" behaviour, and add an explicit "upload existing local state as first state" step (a seed event batch) so ProUploading has real progress. I will test it with the 1,204-bill-style fixture before touching the UI.

### 4.4 Boundaries and secrets
Mobile imports only `src/core/*` and the allowed packages. Entitlement logic lives in `src/core`, server enforcement in `src/lib`. New env names (server only): `PIN_PEPPER`, `CRON_SECRET`, `BILLING_PROVIDER` (default `stub`). Mobile gets only `VITE_API_BASE` (public). I will add them to `.env.example` as names only. I will not read or edit `.env` or `.env.local`.

---

## 5. API routes

Phone (device token + staff session unless noted; owner-bearer routes verify with `supabase.auth.getUser(token)`):
| Route | Auth | Purpose |
|---|---|---|
| `GET /api/pro/plans` | none (public prices) | Plan list for ProUpgrade |
| `POST /api/pro/subscribe` | owner bearer | Start trial/subscription via `BillingProvider` (stub) |
| `GET /api/pro/entitlement` | device | Current entitlement + limits + usage (also embedded in sync responses) |
| `POST /api/pro/cancel` · `POST /api/pro/restore-purchase` | owner bearer | Cancel (pauses at period end) · re-link a purchase |
| `GET/POST/PATCH /api/pro/clubs` | owner | Clubs list/create/rename/archive, clubs-per-plan check |
| `GET/PATCH/DELETE /api/pro/devices` | owner | List, rename, sign out device |
| `GET/POST/PATCH/DELETE /api/pro/staff` | owner (manager read) | Staff CRUD, role change, PIN reset |
| `POST /api/device-sync/staff/pin` | device | PIN sign-in with lockout |
| `GET/POST /api/pro/shifts` | staff | Open/close shift, shift totals |
| `GET/POST /api/pro/backups`, `POST /api/pro/backups/[id]/restore` | owner | List, create, restore (pre-restore backup first) |
| `GET/PUT /api/pro/summary`, `POST /api/pro/summary/test` | owner | Settings, recipients, send test to the owner only (dev: logged, not sent) |
| `POST /api/cron/backup`, `POST /api/cron/summary` | `CRON_SECRET` | Scheduled jobs |

Existing and changed: `/api/device-sync` (adds entitlement check and response field), `/api/device-sync/owner` (multi-club, device-limit check), `/api/device-sync/staff` (PIN, assignments).

Club-owner web (Supabase cookie session, `getUser()`): `GET /api/owner/overview`, `GET /api/owner/reports`, `GET /api/owner/reports.csv`.

Owner console (each begins with `checkSuperAdmin()`): extends `/api/admin/{clubs,stats,support,health,announcements,audit}`; new `/api/admin/{overview,map,areas,plans,discounts,revenue,payments,growth,leads,settings,team,switches,view-as-owner}`.

---

## 6. Tests (added per phase)
- Entitlement: Free owner receives `PRO_REQUIRED` from every Pro route and from sync for the 2nd club, 2nd device, staff sign-in and backup; paused owner the same; Pro owner passes; limits enforced at N+1. Pure-function tests (`entitlements.test.ts`) plus the real Postgres integration script (extended `scripts/test-device-sync-postgres.ts` pattern, localhost-only guard).
- Cache: phone with no network and no cache is Free; expired cache falls back to Free; Free flows pass with network calls stubbed to throw.
- Staff: role matrix enforced server-side for each operation; PIN lockout, per-device cap, PIN never in responses or audit details; removed staff cannot sign in; bills keep their name.
- Audit: view-as-owner writes the audit row before returning data and is read-only (write attempts rejected); every console route returns 401/403 for a non-admin and for an admin email that is unconfirmed or different case-insensitively equal.
- Boundary test stays green (no new packages on the phone).

## 7. Verification each phase
`pnpm exec tsc --noEmit`, `pnpm test`, `pnpm --filter @cue/mobile build`, `cd apps/mobile && pnpm exec cap sync android` (it does not run from the repo root), Android Studio Gradle `:app:assembleDebug`, install on Cue_Free, screenshots in `design/evidence/pro/<phase>/` (mockup beside app, same size). Web screens captured headless at 1280x800. Anything I cannot run is reported plainly (for example the Postgres integration needs Docker running).

---

## 8. Risks
1. **Billing policy.** Play Billing is probably required for in-app digital subscriptions. Manual JazzCash/Easypaisa/bank (AdminMarkPaid) can conflict with Play policy if the app links to or advertises it. I will not show manual-payment instructions inside the app; they live in the console and in support chats. Needs your decision (Q3).
2. **Hosting.** Pro needs a hosted HTTPS API. Until then everything runs against the local dev stack and the emulator.
3. **Two data models** (old site tables vs DeviceSync state). Mixing them would double-count or miss data. The plan reads only DeviceSync state for Pro.
4. **One-owner-one-club constraints** in `User`, `DeviceSyncStaff`, `ensureClubUser`, `/api/me`. Changing them is the riskiest part of Phase 2; I will add the new membership path and keep the old one working for the existing site and tests.
5. **PIN strength.** See 3.4. Mitigations are device binding, lockout, pepper and audit. Not suitable as the only factor for owners.
6. **Whole-club JSON state per revision.** Dashboards and backups read one JSON blob per club. Fine for tens of clubs; it will need a normalized reporting table before hundreds.
7. **Conflict detail** needs the phone to explain both values. The server today only returns `{conflict:true}`. I compute the explanation locally; if events touch many fields the screen falls back to "Keep this phone / Keep the other".
8. **Free offline guarantee.** Every new import in the Free path must stay lazy, and Pro screens never load unless entitled. A test will assert Free boot makes no network call.
9. **Android storage.** Multiple SQLite files and backups are unencrypted app-private storage, as today (documented limitation). Backup payloads on the server contain full club data: stored per club, owner-only restore, no staff password hashes or PIN hashes inside.
10. **Admin console leaks.** "View as owner" returns real club data. Audit row first, read-only DTOs (no tokens, no hashes), rate-limited, never shows staff PINs or customer phone numbers.
11. **Scheduled jobs** depend on the host (Vercel cron or similar). Until hosting is decided I will build the routes and call them by hand in dev.
12. **Mockup copy** such as "Example pricing, to be confirmed" must not ship; I will drop it and show the configured price.

---

## 9. Questions for you
1. **Order and scope.** OK to proceed Phase 1 first as written? Should Phase 1 include a working dev "Start 14-day trial" button (stub provider, dev builds only) so you can see the whole Pro flow before payments exist? *(I recommend yes.)*
2. **Re-authentication.** The phone does not keep a Supabase token. For Subscribe, Share-usage opt-in and Add device I plan to ask the password again each time (no policy change). Or do you want a refresh token kept in the Android Keystore (`secure-secrets.ts`), which is smoother but reverses the earlier "never stored" rule? *(Recommend: ask again; revisit later.)*
3. **Billing.** Google Play Billing only for in-app purchase, with manual JazzCash/Easypaisa/bank handled outside the app by you recording payments? Or manual only for now? The "Billed by" row on Billing needs a manual variant in the design (for example "Billed by JazzCash, next payment due 14 Jan"), which the mockups do not show.
4. **Play Billing plugin.** When you pick Google Play, it needs a new Capacitor plugin and I will add it to the boundary allow-list. Confirm you accept that at that time, not now.
5. **Offline grace.** After the last successful entitlement check, how long should the phone keep showing Pro offline? *(Recommend: until period end plus 7 days; the server still refuses sync meanwhile.)*
6. **Cancel behaviour.** Confirm "paused, nothing deleted" and what a paused owner sees: the first club and this phone keep working, the other clubs and phones show "Paused. Upgrade to resume". Which club stays active, the first created or the one they pick?
7. **PIN.** OK that PINs only work on devices the owner has already registered, with the lockout above, and that managers can optionally require a password instead of a PIN?
8. **Admin team.** The console mockup shows Ali (sales) and Sara (support). Keep strictly to the single `SUPER_ADMIN_EMAIL` for now (team screen read-only, invites disabled), or build limited roles? Limited roles would need a second server-side rule set; the brief says the super admin is whoever matches the env var. *(Recommend: single super admin now.)*
9. **Console theme and old pages.** The existing `/admin` pages use the website theme. Replace them with the dark console (old pages removed once the new ones reach parity) or keep both under different paths? *(Recommend: replace in place, keep the API routes.)*
10. **New web dependency.** Leaflet (+ OSM tiles) for the Admin map is a new web-only package. OK? Tile servers are third-party requests from your browser; fine for an internal console. *(Recommend: yes.)*
11. **Owner web login.** Club-owner web pages (WebDashboard, WebReport) are for Pro owners at the same domain with the same Supabase account. Is `/overview` and `/reports` on the existing website domain right, or a separate subdomain?
12. **Overtime banner.** TablesPro shows an "over time, Log it" banner that the Free Live tables mockup does not have. Should Free get it too, or Pro only?
13. **Ideas (Alerts, Customers, TopUp).** Leave until the end and only start on your word, as written?
14. **Free usage opt-in.** What exactly may be shared: city, area (typed), lat/lng (picked on a map or "use my location"), table count, bills per day, app version? Anything to remove?
15. **Hosting and dev stack.** Is the local Docker Postgres (port 55439) and a DEV Supabase project available on this machine for integration tests? If Docker is not running I will only run the pure tests and say so.
16. **Branching.** Two mockup commits (`dc12022`, `e51ffb7`) are local and unpushed. Keep committing on `cue-v2` and push everything when you say so?
