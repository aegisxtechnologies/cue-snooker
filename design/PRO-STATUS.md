# Pro and Owner console status

Legend: not started, in progress, built, verified. Updated at the end of every phase. See `PRO-PLAN.md`.

Phase 3 (devices and sync) is in progress. The Android Settings flow now connects the primary club, reports upload progress and waiting changes, loads and manages signed-in devices, and opens a comparison before applying conflict choices. The server checks the plan on cloud sync and returns the current entitlement. The device keeps its local history and outbox.

Each linked club has its own cloud projection and device registrations. In Devices and sync, an owner can find their other cloud clubs, open each one in its own local database and connect the phone for that club. Device management asks for the owner’s password and displays registrations for the open club. The install share button uses `VITE_ANDROID_INSTALL_URL`. Club profile edits and archiving from the phone still use the local registry. The phone syncs the open club while the app runs.

When the server confirms a pause, the oldest eligible device in the retained club can continue recording on its designated tables after the owner session expires. This requires a previously signed-in local owner on that device. If the selected club has no cloud link, the primary cloud club is used for the server’s retention decision. Changes made during the pause stay in the outbox until the server plan is active and the owner signs in again.

Phase 3 verification: The local Postgres suites exercised the production route handlers with a simulated Supabase identity. Two device registrations shared the extra club, the primary club stayed isolated, a conflicting settings update was reviewed and applied, and rename, retention and revocation worked. The repository tests cover first upload, interrupted upload, recording during upload, and retained local access across a restart. Android Studio built and deployed the debug app. On the emulator I switched to a second club and opened its Devices and sync screen. The emulator build has no live cloud server configured. A two-device Android run with real Supabase sign-in remains open.

Phase 4 (staff and shifts) is built. Owners can add staff to one or several connected clubs, set a PIN or require a manager password, review each role’s permissions and remove a staff member from the open club. Role and credential changes apply to that club’s account. PINs require a registered device and the server-only `PIN_PEPPER`. Account and device lockouts are separate. PIN sign-in opens or resumes the staff member’s shift on the shared phone. Shift reports use uploaded movements attributed by staff ID and device. Closing a shift records the cash handed over after the phone uploads the staff member’s waiting changes.

Phase 4 verification: both local Postgres integration suites passed. The Pro suite used the production HTTP handlers with simulated Supabase auth, covering cross-club assignment, independent PIN lockouts, shift cash attribution and handover, credential revocation, and keeping bills under removed staff. The SQL was applied to local development Postgres. The Android debug build opened Staff and roles and the role matrix on the emulator. A live PIN sign-in and shift handover on Android still need a configured dev backend.

Phase 5 (backup and daily summaries) is built. Each connected club keeps up to seven nightly backups and three manual backups. Restore checks the current revision, creates a cloud backup before replacement, and saves a local archive on the initiating phone. It restores club records while keeping current staff access. CSV export is available from Cloud backup.

Owners can set a Karachi send time, choose sales, tables and shifts, record each recipient’s consent, preview the report and run a test to their owner number. Both cron endpoints require `CRON_SECRET`. The summary provider only records `dev-not-sent` statuses in the device-sync club’s delivery log. A host scheduler and live WhatsApp provider are needed for real delivery.

Phase 5 verification: all 118 tests and both local Postgres integration suites passed. The Pro suite verified club isolation, owner-only access, backup retention, corrupt and stale restore rejection, the pre-restore snapshot, summary consent and duplicate prevention. A SQLite test verified that a failed restore leaves its local archive intact. Android Studio deployed the debug app, and both new screens opened on the emulator. The emulator had no live cloud backend configured. The schema was applied to local development Postgres.

Phase 6 (owner web) is built and committed (c4f50a4): `/overview` and `/overview/reports` on the website domain, `/api/owner/overview`, `/api/owner/reports` and `reports.csv`, Pro owners only. Verified: `scripts/test-owner-web-postgres.ts` passes against the dev Postgres (cookie sign-in, plan gates, club isolation, filters, pagination, CSV, workspace pages), and the pages were captured at 1280x800 and compared side by side with mockups P33 and P34 (`design/evidence/pro/phase6/*-side.png`). Layout, dark theme, stat cards, bar chart, By club table and bills table match; the differences are fixture data and the screenshot's custom date range, which shows date inputs where the mockup shows preset chips. Unit tests, typecheck and `pnpm build` pass.

Phase 7 (owner console) decisions: single super admin only (team screen read-only), existing `/admin` pages replaced in place, Leaflet approved for the map. Built so far: the dark console shell, Overview (A1), Clubs (A2), Club detail (A3), Plans and pricing (A6), Revenue (A7) and Record payment (A8). These were run against the dev Postgres on 14 Dec 2026 (see "Admin console Postgres test" below).
- The shell (`src/app/admin/layout.tsx`, `src/components/admin/AdminShell.tsx`) re-checks `checkSuperAdmin()` besides the middleware. Pages not yet rebuilt (Clubs, Support, System health and the rest) keep their website styling on a light panel inside the shell, listed under "Existing tools". The old `AdminSidebar` is removed.
- Overview figures come from `src/core/admin-overview.ts` (pure, 8 tests): MRR is paying owners' plan price with yearly divided by 12 (trials and paused owners add nothing); clubs take their owner's plan; "Needs attention" lists late manual payments, Pro clubs not synced for 7 days and trials ending in 7 days. `src/lib/admin-overview.ts` reads the rows and `/api/admin/overview` serves them (super admin only).
- Differences from the mockup: the chart shows payments received per month (the app stores payments, not MRR snapshots), the percentage under MRR is replaced by the number of paying owners (there is no earlier MRR to compare with), the search box and the Open, Record and Message actions are left out until the Clubs, Revenue and Support pages exist, and "4 clubs are on an old app version" waits for A10 (app releases). "Free" clubs are website clubs without a live plan; clubs that only exist on a phone are not visible to the server.
- Not verified: the Overview was not opened in a browser or run against Postgres (needs the dev DB password and a signed-in super admin). Typecheck, 128 tests and `pnpm build` pass.
- Clubs list (A2) and Club detail (A3) are built on the same basis. `/admin/clubs` lists every website club and extra Pro club with tabs (All, Pro, Trial, Free, At risk), a city filter, 25 per page and a CSV export of the filtered list (`/api/admin/clubs/export`, spreadsheet-formula safe). `/admin/clubs/[id]` shows health, bills per day (this week against last week), last sync and device, plan and renewal, a 14-day bills chart, owner and devices, staff count and recent activity (payments, console changes, device check-ins). Message owner opens WhatsApp with the owner's number; Suspend and Reactivate ask to confirm and write the audit row.
- Health is a score out of 100 that the screen explains: 60 off for no sync in 7 days or never, 25 off for 2 to 7 days, 15 off for no bills in 7 days after syncing, 30 to 40 off for a late payment. 70 and over is Healthy, 40 to 69 Watch, below 40 At risk. Free clubs work offline and show "Not tracked". The mockup's "down from 82 two weeks ago" is left out because no score history is stored.
- Left out of A2 and A3 until their data exists: the Area filter and area column (no area is stored until the Map and Areas work), Private notes (needs a notes table), Extend trial (needs an audited write), View as owner (A9 owns the audit-first read-only view), and "sync failed" events (only successful check-ins are stored).
- The previous Clubs page with Suspend, Delete and Reset password now lives at `/admin/clubs/manage` ("Manage accounts") until those actions are rebuilt. The four admin routes that wrote a hard-coded actor email to the audit log (club update, club delete, reset password, support update) now write the signed-in super admin's address.
- Verification: typecheck, 140 tests (12 new for these rules) and `pnpm build` pass. The pages have not been opened in a browser or against Postgres.
- Plans and pricing (A6) at `/admin/plans`: the two Pro plans' price, clubs, devices, staff, trial days and on-sale switch are edited and saved together (PUT `/api/admin/plans`, super admin, JSON, same origin, at most 4 KB). Rules are in `src/core/admin-plans.ts` (whole numbers inside fixed bounds, Free cannot be edited, at least one Pro plan stays on sale, only changed plans are written). One serializable transaction updates the rows and writes one audit row such as `Pro monthly: price Rs 2,500 to Rs 3,000, trial days 14 to 7`. Existing subscribers keep their `priceSnapshotRs`; the Postgres test checks this. Left out: Discount codes (no table and nothing applies a code at payment yet) and editable feature switches (features are gated in code, so the page lists them for reference). The mockup's "Most chosen" badge is replaced by the number of clubs on the plan.
- Admin console Postgres test: `pnpm exec tsx scripts/test-admin-console-postgres.ts [--screens]` (needs `DATABASE_URL` and `DIRECT_URL` for the isolated dev database). It signs in as a fake super admin, checks that a club owner and signed-out visitors are refused, loads every rebuilt page and both CSV exports, saves plans (validation, 403 for another origin, 415, 413, audit row, unchanged save writes nothing, the off-sale guard), records a payment (period extended, payment and audit rows, repeat refused, unknown owner 404, zero amount 400) and then removes every fixture and puts the plan rows back as they were. Screens go to `design/evidence/pro/phase7/`. Typecheck and 159 unit tests pass.
- Revenue (A7) and Record payment (A8) are built the same way. `/admin/revenue` shows MRR (the same function the Overview uses), yearly run rate, collected in the chosen month, overdue, a payments table with month navigation, how clubs pay (share of money by method), clubs renewing in the next 7 days and a CSV export. Overdue means a manually billed owner whose paid period has ended and who has not paid again, including owners whose Pro has already paused (marked "Overdue, paused"). The "Rs 25,000 from yearly plans" line in the mockup is replaced by the payment count, because a payment does not store which plan it was for.
- Record payment (`/admin/revenue?record=<owner>`, POST `/api/admin/payments`): JazzCash, Easypaisa, Bank transfer or Cash, whole rupees up to Rs 1,000,000, a date that is not in the future or older than 400 days, an optional reference of up to 60 characters. The server stores the payment, extends the subscription with the existing `applyManualPayment` rule (one period from the later of the payment date and the current end, price kept) and writes an audit row naming the club, amount and method but not the reference, all in one serializable transaction. The same owner, method, amount and date saved twice within ten minutes is refused. The write checks the super admin, requires JSON and rejects another origin. The dialog previews "Pro will run until" with the same rule. The mockup's "The club is told once you save" is worded as "The club sees it the next time it opens Billing", because no push message exists.
- Not verified: the transaction has not run against Postgres and the dialog has not been used in a browser. 9 new tests cover the rules; typecheck, 149 tests and `pnpm build` pass. Google Play payments are not recorded here (they renew automatically).

Phase 0 (plan): done, answers received.

Phase 1 (entitlements and the Pro shell): done and committed. Evidence: `design/evidence/pro/phase1/` (mockup left, app right).

Phase 2 (several clubs): built, waiting for your "continue". Server rules and routes are tested without a database. The five screens were checked on the Cue_Free emulator in a development build against an in-memory fake, not against a real server. Evidence: `design/evidence/pro/phase2/` (mockup left, app right, `-side.png` has both). Nothing is pushed.

Phase 1b (manual payment billing): built, waiting for your "continue" (then Phase 3). Server: e3f36d7. Phone: dc031ae, 65bca07, 4125591. Evidence: `design/evidence/pro/phase1b/` (`-mockup`, `-app`, `-side` for P35, P36, P37). The three screens were checked on the Cue_Free emulator in a development build against the in-memory fake. Nothing is pushed.

Build flag decision (yours to make): `VITE_PAYMENT_UI` is `manual` or `off`, set at build time.
- `manual`: P35, P36 and P37 as drawn. Default for development builds (`pnpm mobile:sync:dev`).
- `off`: P35 and P36 have no "How to pay" button, no "Last paid with" row, no "Already paid?" note and no "Message CueCloud support" row; P37 has no route. This is also the value when the variable is missing or misspelled, so every release build is `off` until you say otherwise (a misspelling prints a warning).
- Proof on fresh builds: with `off` and with the variable unset, `apps/mobile/dist` contains none of "Easypaisa", "JazzCash", "IBAN", "How to pay", "Last paid with", "Already paid", "payment-info" (case-insensitive too). No HowToPay chunk is emitted and the main bundle is identical for `off` and unset (`index-Be_nYFKF.js`). A control build with `manual` does contain them (`HowToPay-*.js`, `ProRoutes-*.js`). `tests/pro-payment-ui.test.ts` guards the source rules.
- Nothing was submitted to Play. Which value goes into a Play release build is your decision.

Known limits of Phase 1b:
- The `/api/pro/payment-info` and `/api/pro/payments` HTTP handlers were not called: no development Supabase sign-in is configured. Their rules are unit tested (manualPayments off, no enabled method, other owner refused, payment code created once) and the stores were run against the local development Postgres, which is the only database touched. `prisma/pro.sql` was not applied anywhere else. `prisma/rls-policies.sql` gained three table names but the earlier version was already applied to production on 13 Dec 2026: the new version has NOT been applied to production.
- Refreshing and loading payment details ask for the password again (the phone stores no token, as decided in Phase 1). Development builds skip the prompt because they use the fake.
- The payments list and payment details are cached in localStorage so the screens and copy buttons open offline, with "Last updated" after a day. The offline path is covered by unit tests; I did not toggle the emulator network, and the emulator fake never calls a server.
- "Message CueCloud support" needs the WhatsApp number, which only comes with the payment details. It is hidden until they have been loaded once, and always hidden in `off` builds.
- "How to pay" shows before the first load and disappears once the server says no method is enabled or manual payments are switched off.
- The WhatsApp links open outside the app (Chrome on the emulator, which has no WhatsApp and no route to it). The message text and number were checked in the opened URL. Copy buttons work through `navigator.clipboard` in the WebView with a selection fallback, so no plugin is needed.
- Manual billing keeps Pro for 7 days after the due date; the phone works this out offline. "Pro pauses on 18 Dec" is the due date plus 7 days. Data is never deleted.
- Phase 3 adds a Billing entry point for owners who have a cached Pro plan, including on the staff sign-in screen.
- Owner console is not built here: A13 (payment details page), the A12 "Edit payment details" link and A8 creating the payment record are Phase 7. The validation, audit and payment-record rules for them exist and are tested now.
- All payment numbers in the development seed are obviously fake (0300 0000001, Dev Account, PK00 DEVB...). The mockup numbers were not copied.

States not in the mockups (no new layouts; existing components with the closest wording):
- Manual, trial: P35 with badge "Trial" and "Trial ends".
- Manual, cancel scheduled: P35 with badge "Ending", an amber "Pro ends on ..." note and a Keep Pro row; no How to pay.
- Manual, paused: P36 with badge "Paused", "Pro is paused. We did not receive your payment. Your data stays safe." and How to pay.
- Google Play: P5 as built in Phase 1 ("Google Play variant").
- Error while refreshing: the message shows above the cards.

Known limits of Phase 2:
- Database: `prisma/pro.sql` (including `ProClub`) was applied twice to the local development Postgres and is re-runnable. The club rules were then run through the real Prisma stores against that database (create, limit of 3, idempotent re-send, other owner refused, archive and restore, cancel keeps the chosen club): 15 checks passed and the test rows were removed. The `/api/pro/clubs` HTTP handlers themselves were not called, because they need a real Supabase sign-in token and no Supabase is configured for development.
- Club edits, archives and new clubs made on the phone are local until Phase 3 sync. The `PATCH` route exists but the phone does not call it for edits yet. A new club is registered on the server when it is created (that is where the club limit is enforced).
- Each club is its own SQLite database on the phone. The list of clubs and which one is open are kept in localStorage; the per-club secret references are kept in localStorage too. Clearing app data removes all of it together.
- Switching clubs reloads the app (it takes a second or two). The old club's data stays untouched.
- The board chip says "On this phone" where the mockup says "Synced", and club rows do not say "N running" for other clubs on other phones. Both need Phase 3.
- There is no delete. A club can only be archived, and an archived club's records stay on the phone.
- A paused or cancelled owner keeps one club and one phone. The cancel sheet now asks which club stays active; the other clubs show "Paused. Upgrade to resume" on the upgrade screen. When Pro lapses the phone opens the club saved as the active one (or the first club if none was saved). The other clubs stay on the phone but cannot be reached from Free until Pro resumes.
- Free is unchanged: it never writes the active-club key, always opens `cue_club_v1`, and makes no network call.
- Dev-only: the boot-failure screen shows the database name and error in development builds only. The release bundle was checked and has no dev fake or trial strings.

Known limits of Phase 1:
- `prisma/pro.sql` is now applied to the local development Postgres (see Phase 2). The `/api/pro` route handlers have still not been called over HTTP against Supabase, because no development Supabase sign-in is configured. The rules behind them (`src/core`) are covered by tests.
- No real payments. Release builds show a disabled "Coming soon" button; the 14-day trial button exists only in development builds.
- The phone learns about Pro only when you subscribe or restore (password asked again each time). Phase 3 refreshes the cache on authenticated cloud sync and gives past subscribers a Billing entry point.
- Owner sign-in for device sync now needs an active Pro plan (server refuses with 402).
- Pro hub shows only the plan card and Club settings. Club settings sub-screens go Back to the hub.
- ProWelcome links to Devices and sync and Staff and roles. The mockup says "is backed up"; the app does not say that yet because backup is Phase 5.
- Cancel sheet "which club stays active" picker: added in Phase 2.

| Phase | Screen | Mockup | Status | Commit | Notes |
|---|---|---|---|---|---|
| 1 | SettingsPro | P1 | built | 9b988ba | Only plan card and Club settings until later phases. Email line says "Pro" without "trial" so it does not wrap |
| 1 | ProUpgrade | P2 | built | 9b988ba | Prices, trial days and "Save N months" come from `/api/pro/plans`. "Example pricing" copy dropped. Release: disabled "Coming soon" |
| 3 | ProUploading | P3 | built | | Progress tracks acknowledged outbox changes |
| 1 | ProWelcome | P4 | built | 9b988ba | Rows dimmed "Coming soon"; subtitle differs from mockup (see limits) |
| 1 | Billing | P5 | built (Google Play variant) | 9b988ba | Layout for Google Play and the dev stub. Manual billing now uses P35/P36 instead. "Billing history" row replaced by the History list below it |
| 1b | BillingManual | P35 | built | 65bca07 | Active manual plan: next payment due, last paid with, How to pay, payments list, pull to refresh. Dev-only block under it is not in the mockup. With `VITE_PAYMENT_UI=off` the How to pay button, Last paid with row and note are gone |
| 1b | BillingOverdue | P36 | built | 65bca07 | "N days late" from the period end; "Pro pauses on" = period end + 7 days. Amber for late. Support row appears after the payment details have loaded once |
| 1b | HowToPay | P37 | built | 65bca07 | Lazy route behind the flag. Amount due, due date, payment code, tab per enabled method, 48 dp copy buttons, 3 steps, WhatsApp button. Unreachable in `off` builds |
| 1 | CancelPro | P6 | built | 9b988ba | Cancel keeps Pro to period end, nothing deleted; Google Play shows "Cancel in Google Play", others ask the password |
| 2 | TablesPro | P7 | built | 21bc3ce | Header shows club name and city with a chevron that opens the switcher. Chip says "On this phone" until sync. Overtime banner is the same component as Free (mockup only shows it because of its sample data) |
| 2 | ClubSwitcher | P8 | built | 21bc3ce | Clubs listed in the order they were added (mockup puts the open club first). Subtitle shows live running count and today's sales read from each club's database, without "· N phones" |
| 2 | ClubsOverview | P9 | built | 21bc3ce | Today, This week and Month with real totals per club (net sales, games, unpaid). "On this phone" replaces the sync status per club |
| 2 | AddClub | P10 | built | 21bc3ce | Name, city, locked currency, copy tables and rates or start empty. The copy option only appears when the open club has tables. Bills and history are never copied. Over the plan limit it says "Your plan allows 3 clubs. Archive one to add another." |
| 2 | MyClubs | P11 | built | 21bc3ce | Tap another club to edit name, city and address in a sheet; the open club goes to Club settings. Archive asks to confirm; archived clubs sit in an Archived section and tap to restore (restore respects the limit) |
| 3 | SyncStatus | P12 | built | | Device list requires owner reauthentication |
| 3 | SyncOffline | P13 | built | | Shows waiting changes and the time sync was lost |
| 3 | AddDevice | P14 | built | | Install share link requires build configuration |
| 3 | DeviceDetail | P15 | built | | Rename and revoke use the existing device API |
| 3 | Conflicts | P16 | built | | Uses the current server copy and the saved local changes |
| 3 | ConflictDetail | P17 | built | | Saving choices uses the existing archive and review flow |
| 4 | Staff | P18 | built | | Owner team list |
| 4 | AddStaff | P19 | built | | Assign to connected clubs at creation |
| 4 | StaffDetail | P20 | built | | Edit the open club’s staff account |
| 4 | RemoveStaff | P21 | built | | Revokes access and preserves history |
| 4 | Roles | P22 | built | | Uses the server role rules |
| 4 | StaffSignIn | P23 | built | | Uses Android’s numeric keyboard |
| 4 | ShiftReport | P24 | built | | Totals use uploaded activity |
| 5 | Backup | P25 | built | | Nightly and manual snapshots with CSV export |
| 5 | Restore | P26 | built | | Creates a cloud backup and local archive before adopting |
| 5 | AutoSummary | P27 | built | | Karachi schedule and per-club settings |
| 5 | AddRecipient | P28 | built | | Records consent before scheduling |
| 5 | AutoPreview | P29 | built | | Shared report text and owner-only stub test |
| 6 | WebDashboard | P33 | verified | c4f50a4 | Postgres test passes; side-by-side `overview-side.png` |
| 6 | WebReport | P34 | verified | c4f50a4 | Postgres test passes; side-by-side `reports-side.png` |
| 7 | AdminOverview | A1 | verified | | Postgres test passes; `design/evidence/pro/phase7/overview-side.png`. See Phase 7 notes above |
| 7 | AdminClubs | A2 | verified | | Postgres test passes; `clubs-side.png`. No Area filter yet; Add club opens the existing onboarding page |
| 7 | AdminClubDetail | A3 | verified | | Page renders against Postgres (no screenshot comparison yet). No private notes, Extend trial or View as owner yet |
| 7 | AdminMap | A4 | verified, partly built | d938d86 | Leaflet on OpenStreetMap tiles; pins by plan and health, city and plan filters, areas of the chosen city, and a form (or a click on the map) to place a club. Clubs with no saved position sit on their city centre, drawn dashed. No "good places to visit next" list: nothing stores it |
| 7 | AdminAreas | A5 | verified | d938d86 | Clubs, MRR, rep and target per city, editable in the row; add a city |
| 7 | AdminPlans | A6 | verified, partly built | | Postgres test passes; `plans-side.png`. Price, limits, trial days and on-sale are editable and audited. Discount codes are not built (needs a table and checkout wiring); the Free/Pro feature list is read-only because features are fixed in code |
| 7 | AdminRevenue | A7 | verified | | Postgres test passes; `revenue-side.png`. Payments in the chosen month, overdue clubs and renewals |
| 7 | AdminMarkPaid | A8 | verified | | Creates the `ProPayment` record that P35/P36 list and extends the subscription with `applyManualPayment`, with an audit row, in one transaction. Run against Postgres, including the duplicate guard |
| 7 | AdminSupport | A9 | verified | | Postgres test passes; `support-side.png`. Requests with a conversation, status, WhatsApp, log a request, and View as owner (read-only; the test checks one audit row per open, none for a refused or unknown club). Replies are saved here, not sent to the owner. No "Send reset email": password resets stay in Manage accounts |
| 7 | AdminHealth | A10 | verified | | Postgres test passes; `health-side.png`. Versions in use, offline clubs, problems from club health, force-update floor, announcements, and the public rate-limited `GET /api/app/config`, which the phone app now reads at start-up (update screen when older than the floor, dismissable announcements). The floor is remembered offline; an app with no readable version is never locked |
| 7 | AdminGrowth | A11 | verified | | Postgres test passes; `growth-side.png`. Funnel (from account, installs are not recorded) and leads board with add, move and CSV import. No "where sign-ups come from" card: nothing records the source |
| 7 | AdminSettings | A12 | verified | e3308be | Single super admin (invites off), audit log, switches: Pro sign-ups open (enforced on subscribe) and Accept manual payments. "Nudge Free clubs" and "Maintenance mode" are left out because nothing in the app would read them |
| 7 | AdminPayMethods | A13 | verified | e3308be | `/admin/settings/payments`; audit row keeps only the last 4 digits (checked against Postgres) |
| 7 | Free app share switch | | built, not verified | | Settings > Account on a Free phone: off by default, password required to turn on or off, sends club name, city, a typed area, table count and bills per day. `PUT /api/owner/share`; off deletes the row. The server endpoint is verified against Postgres (needs a sign-in, stores only the allowed fields, off deletes). The phone screen passes the mobile typecheck and the production mobile build but has not been run on a device |
| last | Alerts | P30 | on hold | | idea, needs your word |
| last | Customers | P31 | on hold | | idea, needs your word |
| last | TopUp | P32 | on hold | | idea, needs your word |
| - | ProPlan | 21 | will not build | | marked DO NOT BUILD |
