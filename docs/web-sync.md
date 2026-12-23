# One account on phone and website (Pro)

A Pro owner signs in with the same email and password on the phone app and on the website. The website's Live tables,
Dashboard, Log, Reports and Settings pages then read and write the same club the phones sync with. A game started on a
phone is on the website board within seconds, and a game stopped or billed on the website reaches the phones on their
next sync.

## Who gets what

| Account | Phone | Website |
| --- | --- | --- |
| Free | Everything stays on the phone (one club, one device). | The website keeps its own standalone data. It is not connected to the phone. |
| Pro, plan live (trial or paid) | Syncs through the server (up to the plan's device limit). | Runs the same club as the phones. Header shows "Synced with your phones". |
| Pro lapsed, club already linked | Cloud sync pauses ("Your changes stay on this phone"). | Shows "CueCloud Pro is paused for this club" instead of a stale copy. Header shows "Pro paused". Everything returns on renewal. |
| Staff logins on the website | Not affected. | Keep the website's standalone data (staff sign in on phones with their username). |

## How it works

There is one store for a synced club: `DeviceSyncClub.state` (tables, running games, bills, ledger, timer lengths) with a
club-wide revision. Phones upload one event at a time under a row lock. The website does exactly the same thing from the
server:

1. `webClub()` (`src/lib/web-club.ts`) decides which store a signed-in user reads: `synced`, `paused` or `legacy`. The
   club id always comes from the signed-in owner's own website club, never from the request.
2. `applyWebOperations()` locks the club row, checks the owner's plan, applies each operation with the shared
   `applyEvent()` rules (`src/core/club-sync.ts`) as an online event from the device id `web-<owner id>`, writes a receipt
   and bumps the revision. The website is always online, so it may control any table without being its designated device.
3. The existing website routes (`/api/tables/live`, `/api/sessions`, `/api/game-logs`, `/api/tables`, `/api/club/data`,
   `/api/sessions/active`, plus the new `/api/club/durations`) call `whenSynced()` first. A club on the standalone data
   falls through to the original code untouched.
4. `src/core/web-club-view.ts` holds the pure mapping between the synced state and the shapes the website screens read.
   It has no database or network code and is unit-tested (`tests/web-club-view.test.ts`).

First visit of a Pro owner who never used a phone: the website links a cloud club seeded from their website tables, held by
the website. The first phone that signs in takes those tables over (`tables.claimed` in the access audit) so it can run
them offline.

A table added on the website is handed over to the most recently active phone, so that phone can start it while offline.
Settings changes need every running game to be stopped first (the shared sync rule); the website now shows that reason
instead of saying "saved".

Timer lengths are club-wide for a synced club. The website saves them with the club and the board uses the club's values.

## What is deliberately not supported from the website

- Erasing history. A synced club's history is shared with phones and the owner console, so the website refuses (HTTP 409).
- Staff accounts, devices and handover screens. Those stay on the phone and in the owner console (`/overview`).
- Bringing the website's old standalone history (bills made before the club was linked) into the synced club. Only the
  tables are copied, once, at first link.

## Conflicts

A website change counts like a change from any other device: a phone that is still on the previous revision gets the same
conflict a second phone would, pulls the new state (its normal 30-second sync does this) and retries. Different tables do
not avoid it because the revision is club-wide.

## Checking it

```powershell
pnpm exec tsx scripts/test-web-sync-postgres.ts          # 25 checks against a throwaway PostgreSQL 16 in Docker
pnpm exec tsx scripts/test-web-sync-postgres.ts --serve  # leave the backend + fixture owners up for emulators and browsers
```

The script uses its own Docker container (`cue-websync-e2e`, loopback port 35441), a fake Supabase Auth on loopback and the
Next.js dev server. It never uses an `.env` database, the persistent development database, staging or a real Supabase
project. The "phone" in it speaks the app's real wire protocol (owner sign-in, event upload, pull, revisions); the Android
and browser UIs are checked separately.
