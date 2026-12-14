# Pro and Owner console status

Legend: not started, in progress, built, verified. Updated at the end of every phase. See `PRO-PLAN.md`.

Phase 0 (plan): done, answers received.

Phase 1 (entitlements and the Pro shell): done and committed. Evidence: `design/evidence/pro/phase1/` (mockup left, app right).

Phase 2 (several clubs): built, waiting for your "continue". Server rules and routes are tested without a database. The five screens were checked on the Cue_Free emulator in a development build against an in-memory fake, not against a real server. Evidence: `design/evidence/pro/phase2/` (mockup left, app right, `-side.png` has both). Nothing is pushed.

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
- The phone learns about Pro only when you subscribe or restore (password asked again each time). A lapsed cache (period end plus 7 days) has no way back to Billing until Phase 3 adds the device-token refresh.
- Owner sign-in for device sync now needs an active Pro plan (server refuses with 402).
- Pro hub shows only the plan card and Club settings. Club settings sub-screens go Back to the hub.
- ProWelcome set-up rows are dimmed "Coming soon" until their phases. The mockup says "is backed up"; the app does not say that yet because backup is Phase 5.
- Cancel sheet "which club stays active" picker: added in Phase 2.

| Phase | Screen | Mockup | Status | Commit | Notes |
|---|---|---|---|---|---|
| 1 | SettingsPro | P1 | built | 9b988ba | Only plan card and Club settings until later phases. Email line says "Pro" without "trial" so it does not wrap |
| 1 | ProUpgrade | P2 | built | 9b988ba | Prices, trial days and "Save N months" come from `/api/pro/plans`. "Example pricing" copy dropped. Release: disabled "Coming soon" |
| 3 | ProUploading | P3 | not started | | needs sync |
| 1 | ProWelcome | P4 | built | 9b988ba | Rows dimmed "Coming soon"; subtitle differs from mockup (see limits) |
| 1 | Billing | P5 | built | 9b988ba | Stub and manual providers, Google Play layout ready; no manual payment instructions shown; "Billing history" row replaced by the History list below it |
| 1 | CancelPro | P6 | built | 9b988ba | Cancel keeps Pro to period end, nothing deleted; Google Play shows "Cancel in Google Play", others ask the password |
| 2 | TablesPro | P7 | built | 21bc3ce | Header shows club name and city with a chevron that opens the switcher. Chip says "On this phone" until sync. Overtime banner is the same component as Free (mockup only shows it because of its sample data) |
| 2 | ClubSwitcher | P8 | built | 21bc3ce | Clubs listed in the order they were added (mockup puts the open club first). Subtitle shows live running count and today's sales read from each club's database, without "· N phones" |
| 2 | ClubsOverview | P9 | built | 21bc3ce | Today, This week and Month with real totals per club (net sales, games, unpaid). "On this phone" replaces the sync status per club |
| 2 | AddClub | P10 | built | 21bc3ce | Name, city, locked currency, copy tables and rates or start empty. The copy option only appears when the open club has tables. Bills and history are never copied. Over the plan limit it says "Your plan allows 3 clubs. Archive one to add another." |
| 2 | MyClubs | P11 | built | 21bc3ce | Tap another club to edit name, city and address in a sheet; the open club goes to Club settings. Archive asks to confirm; archived clubs sit in an Archived section and tap to restore (restore respects the limit) |
| 3 | SyncStatus | P12 | not started | | |
| 3 | SyncOffline | P13 | not started | | |
| 3 | AddDevice | P14 | not started | | |
| 3 | DeviceDetail | P15 | not started | | |
| 3 | Conflicts | P16 | not started | | |
| 3 | ConflictDetail | P17 | not started | | |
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
| 7 | AdminMarkPaid | A8 | not started | | |
| 7 | AdminSupport | A9 | not started | | view as owner is read-only and audited |
| 7 | AdminHealth | A10 | not started | | |
| 7 | AdminGrowth | A11 | not started | | |
| 7 | AdminSettings | A12 | not started | | |
| last | Alerts | P30 | on hold | | idea, needs your word |
| last | Customers | P31 | on hold | | idea, needs your word |
| last | TopUp | P32 | on hold | | idea, needs your word |
| - | ProPlan | 21 | will not build | | marked DO NOT BUILD |
