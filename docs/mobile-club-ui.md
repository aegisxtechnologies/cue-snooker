# Cue DEV club UI — 2 December 2026

**Current operations milestone:** [Cash ledger, conflict recovery, reports/CSV and account security](club-operations.md). The UI history below describes the earlier memory-only slice.

**Later update:** Android now uses persistent SQLite and has device-sync infrastructure. See [current implementation and development setup](device-sync-development.md). The memory-only descriptions and reset results below are the historical UI milestone, retained as test evidence.

**Visual refresh — 13 December 2026:** see [Phone UI refresh](#phone-ui-refresh--13-december-2026) at the end of this document. Behaviour, data flow and text labels are unchanged except where listed there.

## Scope and architecture

The Android frontend now composes the existing CueCloud designs rather than the single-table timer sandbox. Capacitor continues to embed a Vite/React build. The Next.js routes, database, authentication, API routes and desktop shell remain in place.

Shared presentational components live in `src/components/club`. Dashboard, history, reports and table cards were extracted from their original client components; the website components now wrap these views with Next routing, refresh and the existing duration store. Badges, statistics cards, Recharts charts, constants, global styles and the Tailwind theme are reused directly. Android start/log dialogs and table settings adapt the existing markup; website start/log/settings handlers are retained separately. This is not a native Kotlin port.

The Android shell preserves the five club destinations, replaces the 200px sidebar with bottom navigation, stacks columns on phones and keeps wide records/rate tables scrollable inside panels. Controls have 44px minimum targets. Fonts currently fall back to the device sans/monospace because the Next font loader is server build infrastructure; font files are not bundled in this checkout.

## Data boundary

`apps/mobile/src/club-repository.ts` defines ClubRepository, ClubSnapshot, ClubTable, ClubSession and ClubLog. The demo adapter implements read/start/stop/log/saveSettings in memory, validates mutations, snapshots session rates and protects its read results from external mutation. It uses no network, website Zustand persistence or production configuration. Initial tables/rates come from the website's existing sample constants; logs start empty. Every screen displays a temporary-demo notice. PKR totals are illustrative, not verified billing.

A recursive import-boundary test checks the mobile/shared UI graph against an explicit allowlist. It rejects Next, Prisma, Supabase, website stores and server routes, including transitive imports. React view callbacks supply refresh/navigation and mutations; no fake HTTP interception or bundled server implementation is used.

## Existing screen dependencies and current coverage

| Screen | Website dependencies | Android slice now | Remaining work |
| --- | --- | --- | --- |
| Club navigation | Next Link/router/pathname, /api/me, Supabase getUser/signOut, suspension checks | Five local hash destinations; explicitly named demo club | Authenticated mobile identity, tenant and access checks |
| Tables | /api/tables/live, /api/sessions/active, POST/DELETE /api/sessions, POST /api/game-logs | Multiple sample tables, game selection, timestamp countdown, stop and demo log | SQLite migrations, atomic accounting, session recovery, outbox and sync |
| Dashboard | Dynamic server page, getClubContext, cached Prisma tables/logs; /api/revalidate | Original period tabs, statistics, charts and table breakdown from current demo logs | Durable records and verified data source; WhatsApp delivery is labeled unavailable |
| Log history | Dynamic server page, auth/cookies, cached Prisma tables/logs, /api/revalidate | Original filters, record table and totals from demo logs | SQLite query/pagination and durable logs |
| Reports | Dynamic server page, auth/cookies, cached Prisma tables/logs, /api/revalidate; window.print | Original statistics, charts and performance table from demo logs; PDF export disabled | Durable reporting source and native PDF export |
| Settings | Auth/Prisma club and tables, /api/tables, /api/club/data, persisted Zustand durations | Existing table name/rate and duration forms; add/remove tables; save to demo memory; club details read-only | SQLite settings and transactions, real club/profile editing, staff/auth, WhatsApp integration |
| Login/register/admin/suspended | Next middleware/redirects, cookies, Supabase, Prisma and protected API handlers | Not included in Android demo | Separate authenticated DEV backend and authorization review |

No authentication, billing, SQLite, cloud sync, tournaments or rankings have been implemented or certified. No production credentials or data were read, bundled or used.

## Validation

Tested on the existing Pixel_6 AVD, API 36 Google APIs x86_64, emulator-5554. No new system image was needed. Gradle 8.14.3 uses JDK 21.0.2; the earlier Java 25 failure is historical.

| Check | Actual result |
| --- | --- |
| Unit and recursive UI import-boundary tests | 9 passed |
| Website TypeScript | Passed after extraction and final UI edits |
| Mobile TypeScript, Vite and Capacitor sync | Passed |
| Android assembleDebug | Passed; final APK installed and launched |
| Club navigation | Dashboard, Tables, Log history, Reports and Settings opened |
| Table start/duration/countdown | VIP Table six-ball session counted down from 7 minutes; ten-ball session showed 09:51 and PKR 160/game |
| Background/resume | Home then Recents retained session; countdown moved from 06:51 to 06:06 including elapsed background time |
| Airplane-mode operation | Airplane mode=1, Wi-Fi=0; resumed timer, logging, navigation and settings worked |
| Demo log consistency | Saved one six-ball game for VIP Table; idle table showed one game; history/dashboard/reports showed illustrative PKR 120 |
| Stop without logging | Ten-ball Stop returned VIP Table to idle; existing one-game count stayed unchanged |
| Demo settings | Add table changed count from four to five; Save reported in-memory success; Table E appeared on live board |
| Force-close/reopen | Active final-build timer at 06:52 reset to Idle, Start and zero games on cold reopening; previous added table/log state also reset during prior cold launch |
| Visual inspection | Portrait phone tables, dashboard chart, history and settings inspected; desktop record/rate designs retained in horizontal panels |
| Mechanical design detector | No findings returned |
| Final network state | Restored airplane mode=0 and Wi-Fi=1 |

Failures/warnings observed: the initial import-boundary test rejected newly shared UI until its allowlist was extended recursively; server/package bans remain enforced. A period-tab button edit briefly failed TypeScript and was corrected before final build. Offline lockfile resolution lacked cached package metadata; online lockfile-only resolution succeeded and changed only mobile importer entries, with no dependency version upgrades.

Logcat: the initial broken APK recorded React-not-defined errors and one safe-area injection error; corrected builds rendered. Recharts emitted transient width/height=-1 startup warnings, then rendered charts correctly. Final process logs showed Chromium seed-signature/cache-index messages but no app JavaScript exception or app fatal crash. During final force-close inspection, the external UiAutomation process crashed with Bad file descriptor (PID 8240); Cue DEV remained running (PID 8372) and a direct screenshot verified the reset. This is a tooling failure, not evidence of a Cue app crash.

Untested: physical devices, landscape/tablets, TalkBack, full-duration overtime/audio, prolonged Doze/low-memory behavior, comprehensive website browser regression and a fresh Next production build. Rate/name editing and table removal have unit-level repository coverage but were not individually exercised through emulator text input. Authentication, SQLite persistence, accounting, staff, delivery, PDF export, cloud sync and competitive features remain unimplemented. Fonts use device fallbacks until the existing font families are bundled locally.

Work remains local on cue-v2; existing IDE folders were preserved. Nothing was committed or pushed.


The first new UI APK displayed a blank WebView. Vite needed an explicit automatic JSX transform for shared TSX outside the mobile directory. The CSP also needs inline styles for existing Recharts geometry; scripts remain restricted to self. This configuration was corrected before final validation.

## Phone UI refresh — 13 December 2026

Presentation-only pass over the Android shell so the board reads as a club product rather than a form. No repository, sync, accounting, staff or routing behaviour changed, and every label the emulator tests assert on is unchanged.

### What changed

| Area | Change |
| --- | --- |
| `apps/mobile/src/style.css` | Rewritten as a design layer: felt-green gradient app bar with a cue-ball mark, tokenised colour/radius/elevation scale, card and sheet styling, bottom-nav pill, animations, and the existing phone layout fixes carried over |
| `apps/mobile/src/main.tsx` | Live summary strip (running / games today / sales today), overtime attention bar, success toasts after start, log and stop, vibration feedback on primary taps, staff initials in the header, a styled empty state, and a confirmation sheet that replaces the browser `confirm()` on Stop |
| `src/components/club/TableCardView.tsx` | Status rail element, compact idle layout (the big em dash is gone; `aria-label="No active session"` is retained for screen readers), “ends HH:MM” on running frames, `tc-btn*` class hooks for the mobile skin, and plural-correct “1 game today” |

Dialogs are bottom sheets on phones and stay centred cards from 600px up. Timer, money and count figures use tabular sans figures; the earlier monospace stack fell back to Courier on devices with no bundled font. Card actions are now one solid primary with a quiet ghost secondary. The Settings duration control is pinned to 124px so the unit picker no longer clips at the right edge.

### Validation

Pixel_6 AVD, API 36, emulator-5554.

| Check | Actual result |
| --- | --- |
| `pnpm typecheck` (website) and `apps/mobile` `tsc --noEmit` | Both passed |
| `pnpm test` | 26 passed, 0 failed, including the Android UI import-boundary test |
| Mobile Vite production build and `cap copy android` | Passed |
| Debug APK install and launch | Passed; staff sign-in screen rendered with the new app bar, SQLite opened, no app JavaScript errors in logcat |
| Idle board, start sheet, running card, log sheet, stop sheet, overtime | Each inspected on device; start/log/stop toasts appeared and the summary strip tracked 1/4 running, 1 game, PKR 120 |
| Overtime state | With 6 Ball temporarily set to 1 minute, the card turned red with `+00:05`, and the attention bar read “VIP Table is in overtime — log the games to bill it” |

Untested: physical devices, landscape and tablet widths, TalkBack, dark mode, and the website’s own rendering of the edited shared card (only its TypeScript was checked).

### Previewing the UI without the durable database

The installed app requires staff sign-in on a provisioned device, so iteration used the Vite dev server in the emulator’s Chrome, where `Capacitor.getPlatform()` is not `android` and the in-memory demo repository runs. Serve it through `adb reverse tcp:5173 tcp:5173` and open `http://localhost:5173`, not `http://10.0.2.2:5173`: the demo repository calls `crypto.randomUUID`, which Chrome only exposes in a secure context, and `localhost` qualifies while `10.0.2.2` does not. Over `10.0.2.2` every start fails with “Error starting session.”
