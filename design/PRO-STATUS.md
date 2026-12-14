# Pro and Owner console status

Legend: not started, in progress, built, verified. Updated at the end of every phase. See `PRO-PLAN.md`.

Phase 3 (devices and sync) is in progress. The Android Settings flow now connects the primary club, reports upload progress and waiting changes, loads and manages signed-in devices, and opens a comparison before applying conflict choices. The server checks the plan on cloud sync and returns the current entitlement. The device keeps its local history and outbox.

Cloud setup currently uses the server’s primary club link. Additional clubs in the phone registry still work locally. Device management asks for the owner’s password and keeps the device list in memory. The install share button needs a configured HTTPS URL in `VITE_ANDROID_INSTALL_URL`. Paused accounts can reopen Billing even after their staff session expires. Local operation after session expiry still needs a separate retained-device flow.

Phase 3 verification: Capacitor sync and the Android debug build passed. On the emulator, the simulated trial opened Pro Welcome and the Devices and sync setup screen. This build has no cloud server configured, so live Android registration, remote device actions and conflict resolution still need an end-to-end check. The repository tests cover first upload, interrupted upload, preservation of existing cloud history, and logging while changes upload.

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
- ProWelcome set-up rows are dimmed "Coming soon" until their phases. The mockup says "is backed up"; the app does not say that yet because backup is Phase 5.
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
| 4 | Staff | P18 | not started | | |
| 4 | AddStaff | P19 | not started | | |
| 4 | StaffDetail | P20 | not started | | |
| 4 | RemoveStaff | P21 | not started | | |
| 4 | Roles | P22 | not started | | |
| 4 | StaffSignIn | P23 | not started | | PIN |
| 4 | ShiftReport | P24 | not started | | |
| 5 | Backup | P25 | not started | | |
| 5 | Restore | P26 | not started | | |
| 5 | AutoSummary | P27 | not started | | |
| 5 | AddRecipient | P28 | not started | | |
| 5 | AutoPreview | P29 | not started | | |
| 6 | WebDashboard | P33 | not started | | |
| 6 | WebReport | P34 | not started | | |
| 7 | AdminOverview | A1 | not started | | |
| 7 | AdminClubs | A2 | not started | | |
| 7 | AdminClubDetail | A3 | not started | | |
| 7 | AdminMap | A4 | not started | | |
| 7 | AdminAreas | A5 | not started | | |
| 7 | AdminPlans | A6 | not started | | |
| 7 | AdminRevenue | A7 | not started | | |
| 7 | AdminMarkPaid | A8 | not started | | Must also create the payment record (`ProPayment`) that P35/P36 list. The rule (`applyManualPayment` in `src/core/billing.ts`) exists from Phase 1 and `listOwnerPayments` reads the records; the screen and the write of the record are Phase 7 |
| 7 | AdminSupport | A9 | not started | | view as owner is read-only and audited |
| 7 | AdminHealth | A10 | not started | | |
| 7 | AdminGrowth | A11 | not started | | |
| 7 | AdminSettings | A12 | not started | | Gets an "Edit payment details" link next to the "Accept manual payments" switch (= `PlatformSwitch.manualPayments`, already on the server) |
| 7 | AdminPayMethods | A13 | planned | | `src/app/(owner)/owner/settings/payments`, SUPER_ADMIN_EMAIL only. Edit Easypaisa, JazzCash, Bank, WhatsApp number, message template, with a live "What clubs see" preview. Validation (03XXXXXXXXX or +923XXXXXXXXX, IBAN PK + 24 chars, template up to 300 chars with only {amount} {club} {code}) and the audit log helper (who, which method, last 4 digits only) already exist in `src/core/pro-payments.ts` with tests |
| last | Alerts | P30 | on hold | | idea, needs your word |
| last | Customers | P31 | on hold | | idea, needs your word |
| last | TopUp | P32 | on hold | | idea, needs your word |
| - | ProPlan | 21 | will not build | | marked DO NOT BUILD |
