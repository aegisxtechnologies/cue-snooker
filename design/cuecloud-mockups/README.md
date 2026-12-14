# CueCloud phone app - design handoff

Mockups for the Free-plan owner/staff phone app (dark UI, snooker/pool club management, PKR, Asia/Karachi).
Source of truth: the published design "CueCloud mobile app mockups" (35 screens). These files are an export of it.

## How to read the files
- `screens/*.dc.html` are one 390x844 phone screen each. All styling is **inline CSS**, so you can read exact colours, sizes, spacing and copy straight from the markup. Ignore the `support.js` script tag and the `<x-dc>` wrapper; they belong to the design viewer.
- `canvas.json` gives each screen its number, title and position on the canvas (the flow order).
- Prototype links between screens are `href`s inside the markup.

## Design tokens (already applied in `apps/mobile/src/style.css` + `apps/mobile/vite.config.ts`, commit ecebc79)
bg #0A0A0A, surface #141414, surface-2 #1E1E1E, line #2C2C2C, text #FFFFFF, muted #A0A0A0,
brand green #2FCB5E (deep #0E5A2B), amber #F2A24E (overtime/unpaid), coral #F0846C (stop/remove/refund), blue #86B7F2 (reserved).
Inter, scale 12/14/16/18/22/28. Radii 12/14/16/24. Touch targets >= 48dp. Material-3 bottom nav with a pill indicator.
Primary buttons are white with dark text; the green button is the table Start action.

## Screen map
| # / title | file | closest existing code |
|---|---|---|
| 1 Sign in | `screens/Main.dc.html` | apps/mobile/src/OwnerSignIn.tsx |
| 2 Email code | `screens/Verify.dc.html` | apps/mobile/src/SignUpPanel.tsx (email code step) |
| 3 First run | `screens/FirstRun.dc.html` | apps/mobile/src/FreeWelcome.tsx |
| 4 Live tables | `screens/Tables.dc.html` | apps/mobile/src/main.tsx (board) + src/components/club/TableCardView.tsx |
| 5 Start a table | `screens/StartSheet.dc.html` | src/components/club/StartDialog.tsx |
| 6 Stop and log | `screens/LogSheet.dc.html` | src/components/club/LogDialog.tsx |
| 7 Stop without a bill | `screens/StopConfirm.dc.html` | ConfirmSheet in apps/mobile/src/main.tsx |
| 8 Log history | `screens/History.dc.html` | src/components/club/LogView.tsx |
| 9 Manage bill | `screens/Bill.dc.html` | apps/mobile/src/PaymentsPanel.tsx |
| 10 Reports | `screens/Reports.dc.html` | src/components/club/ReportsView.tsx / AccountingView.tsx |
| 11 Settings | `screens/Settings.dc.html` | src/components/club/SettingsView.tsx + FreeAccountCard |
| 12 Club profile | `screens/ClubProfile.dc.html` | SettingsView (club details) - needs persistence of club name |
| 13 Tables | `screens/TablesList.dc.html` | SettingsView (tables) |
| 14 Edit table | `screens/EditTable.dc.html` | new |
| 15 Add table | `screens/AddTable.dc.html` | new (SettingsView has + Add table) |
| 16 Remove table | `screens/RemoveConfirm.dc.html` | new |
| 17 Rates | `screens/Rates.dc.html` | SettingsView rate grid |
| 18 Game durations | `screens/Durations.dc.html` | SettingsView durations |
| 19 Account | `screens/Account.dc.html` | apps/mobile/src/FreeWelcome.tsx (FreeAccountCard) / AccountSecurity.tsx |
| 20 Change password | `screens/ChangePassword.dc.html` | apps/mobile/src/AccountSecurity.tsx |
| 21 CueCloud Pro | `screens/ProPlan.dc.html` | DO NOT BUILD - Pro is out of scope for now |
| 22 Running table | `screens/RunSheet.dc.html` | new (running-table sheet) |
| 23 Collect payment | `screens/CollectSheet.dc.html` | PaymentsPanel (collect) |
| 24 Refund | `screens/RefundSheet.dc.html` | PaymentsPanel (refund) |
| 25 Discount | `screens/DiscountSheet.dc.html` | PaymentsPanel (discount) |
| 26 Correct games | `screens/CorrectSheet.dc.html` | PaymentsPanel (correct games) |
| 27 Create account | `screens/Register.dc.html` | apps/mobile/src/SignUpPanel.tsx |
| 28 Sign in error | `screens/SignInError.dc.html` | OwnerSignIn.tsx error state |
| 29 Wrong code | `screens/VerifyError.dc.html` | SignUpPanel.tsx error state |
| 30 Forgot password | `screens/ForgotPassword.dc.html` | new |
| 31 History, empty | `screens/HistoryEmpty.dc.html` | LogView empty state |
| 32 WhatsApp preview | `screens/WhatsAppPreview.dc.html` | apps/mobile/src/share-report.ts + new preview sheet |
| 33 Custom range | `screens/DateRange.dc.html` | AccountingView date range |
| 34 CSV exported | `screens/ExportDone.dc.html` | saveCsv result sheet |
| 35 Report breakdown | `screens/ReportDetails.dc.html` | ReportsView per-table breakdown |

## Rules for the port (from the project brief)
- Free plan only. Do not build Pro screens (multi-club, sync UI, staff roles, web dashboard, backup).
- The files under `src/components/club/` are shared with the website: do not rewrite their markup in place. Restyle for the phone in `apps/mobile/src/style.css`, or add a phone-only component in `apps/mobile/src/` that reuses the same data and repository functions.
- Keep offline-first logic, `src/core/*`, event sourcing, conflict and staff logic untouched. Ledger actions (collect, refund, discount, correct games) each need a reason and never overwrite earlier entries.
- The mobile app may only import packages listed in `tests/mobile-boundary.test.ts`.
- Never put secrets in the client bundle. Never touch the production Supabase project.
- Small logical commits, one screen group at a time. After each: `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm --filter @cue/mobile build`, `pnpm exec cap sync android`, then run on the Cue_Free emulator.

## Suggested order
1. Live tables + Start / Log / Stop sheets + running-table sheet
2. History + bill and ledger sheets
3. Reports (+ date range, CSV export, WhatsApp preview, per-table breakdown)
4. Settings (club profile, tables list, edit/add/remove table, rates, durations, account, change password)
5. Sign-in screens (sign in, email code, register, forgot password, error states)

## Pro screens (later, paid tier, NOT part of the Free port)

These 34 screens (P1 to P34 on the canvas, below the Free screens) design the Pro plan from `docs/free-vs-pro.md`.
Do not build them into the Free app. Build them behind a server-checked Pro flag when Pro starts.

| Area | Screens |
|---|---|
| Hub and billing | SettingsPro, ProUpgrade, ProUploading, ProWelcome, Billing, CancelPro |
| Several clubs | TablesPro, ClubSwitcher, ClubsOverview, AddClub, MyClubs |
| Sync and devices | SyncStatus, SyncOffline, AddDevice, DeviceDetail, Conflicts, ConflictDetail |
| Staff and roles | Staff, AddStaff, StaffDetail, RemoveStaff, Roles, StaffSignIn, ShiftReport |
| Cloud backup | Backup, Restore |
| WhatsApp summary | AutoSummary, AddRecipient, AutoPreview |
| Web (1280x800) | WebDashboard, WebReport |
| Ideas, not in the plan yet | Alerts, Customers, TopUp |

Placeholders to confirm before building: prices (Rs 2,500 per month, Rs 25,000 per year), plan limits, and the downgrade
behaviour (assumed: extra clubs, phones, staff and cloud backup pause on cancel, nothing is deleted).

## Owner console (platform admin, web, NOT part of the phone app)

12 desktop screens (A1 to A12 on the canvas, 1280x800) for the platform owner: AdminOverview, AdminClubs, AdminClubDetail,
AdminMap, AdminAreas, AdminPlans, AdminRevenue, AdminMarkPaid, AdminSupport, AdminHealth, AdminGrowth, AdminSettings.
Build as a web console behind the existing super-admin check (`SUPER_ADMIN_EMAIL`), never in the phone app.
Rules to keep: opening a club's data ("view as owner") is read-only and written to an audit log; Free clubs are offline, so
they only appear here once the owner has an account and opts in to share area and basic usage. Maps in the design are
illustrative; use OpenStreetMap in the real build. All names, prices and numbers are made up.

## Manual payment billing (alternative to Google Play billing, NOT part of the Free port)

Used only if Pro is sold by hand (Easypaisa, JazzCash, bank transfer) instead of Google Play billing. Not decided yet.

| Screen | What it is |
|---|---|
| `BillingManual` (P35) | Plan and billing, manual payment, active |
| `BillingOverdue` (P36) | Same screen when a payment is late (amber banner, Pro pauses after 7 days) |
| `HowToPay` (P37) | Amount, payment code (CC-xxxx), Easypaisa / JazzCash / Bank details with copy buttons, "I have paid, send screenshot" opens WhatsApp |
| `AdminPayMethods` (A13) | Owner console: where the platform owner enters the numbers, WhatsApp number and message template that clubs see |

Notes for the build:
- All numbers, names and amounts are placeholders. The real values come from `AdminPayMethods`, never hard-coded in the app.
- Google Play's payments policy says Play-distributed apps selling in-app features must use Play billing and must not lead users to other payment methods from inside the app. Pakistan is not in the alternative-billing countries I found. So `HowToPay` should sit behind the manual billing provider and be switchable off per build (a Play build can hide it, a direct APK can show it). Decide before the first Play release.
