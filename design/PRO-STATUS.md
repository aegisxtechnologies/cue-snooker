# Pro and Owner console status

Legend: not started, in progress, built, verified. Updated at the end of every phase. See `PRO-PLAN.md`.

Phase 0 (plan): done, answers received.

Phase 1 (entitlements and the Pro shell): built, waiting for your "continue". Server rules and routes are tested without a database. The five screens were checked on the Cue_Free emulator in a development build against an in-memory fake, not against a real server. Evidence: `design/evidence/pro/phase1/` (mockup left, app right). Nothing is pushed.

Known limits of Phase 1:
- Docker was not running, so `prisma/pro.sql` has not been executed and the `/api/pro` route handlers have not been run against Postgres or Supabase. The rules behind them (`src/core`) are covered by tests.
- No real payments. Release builds show a disabled "Coming soon" button; the 14-day trial button exists only in development builds.
- The phone learns about Pro only when you subscribe or restore (password asked again each time). A lapsed cache (period end plus 7 days) has no way back to Billing until Phase 3 adds the device-token refresh.
- Owner sign-in for device sync now needs an active Pro plan (server refuses with 402).
- Pro hub shows only the plan card and Club settings. Club settings sub-screens go Back to the hub.
- ProWelcome set-up rows are dimmed "Coming soon" until their phases. The mockup says "is backed up"; the app does not say that yet because backup is Phase 5.
- Cancel sheet has no "which club stays active" picker yet (needs Phase 2 clubs). The server already accepts `activeClubId`.

| Phase | Screen | Mockup | Status | Commit | Notes |
|---|---|---|---|---|---|
| 1 | SettingsPro | P1 | built | 9b988ba | Only plan card and Club settings until later phases. Email line says "Pro" without "trial" so it does not wrap |
| 1 | ProUpgrade | P2 | built | 9b988ba | Prices, trial days and "Save N months" come from `/api/pro/plans`. "Example pricing" copy dropped. Release: disabled "Coming soon" |
| 3 | ProUploading | P3 | not started | | needs sync |
| 1 | ProWelcome | P4 | built | 9b988ba | Rows dimmed "Coming soon"; subtitle differs from mockup (see limits) |
| 1 | Billing | P5 | built | 9b988ba | Stub and manual providers, Google Play layout ready; no manual payment instructions shown; "Billing history" row replaced by the History list below it |
| 1 | CancelPro | P6 | built | 9b988ba | Cancel keeps Pro to period end, nothing deleted; Google Play shows "Cancel in Google Play", others ask the password |
| 2 | TablesPro | P7 | not started | | |
| 2 | ClubSwitcher | P8 | not started | | |
| 2 | ClubsOverview | P9 | not started | | |
| 2 | AddClub | P10 | not started | | |
| 2 | MyClubs | P11 | not started | | |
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
