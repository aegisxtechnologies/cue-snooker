# CueCloud: Free vs Pro product split

Product direction agreed on 13 December 2026. Free comes first; Pro is the paid tier.

## Context (current state of the codebase)
- Monorepo: Next.js 15 website (`src/`) + Capacitor 8 Android app (`apps/mobile`, React 19, Vite).
- Auth: Supabase Auth (project `cuecloud`), email/password sign-up confirmed with a 6-digit
  emailed OTP. Website auth uses `@supabase/ssr`; the app calls Supabase Auth REST directly
  with the publishable key only.
- App storage: local SQLite via `DurableClubRepository` (`apps/mobile/src/durable-club.ts`),
  an event-sourced club state (`src/core/club-sync.ts`) with tables, sessions, game logs and
  an accounting ledger. Works fully offline.
- Multi-device sync already exists: `/api/device-sync` (Next.js + Prisma + Postgres), with
  device registration, staff accounts and roles (owner/manager/staff), offline queue,
  conflict review, and owner sign-in that links a Supabase account to a sync club
  (`/api/device-sync/owner`).
- The website is not deployed yet; sync is only tested against the local dev backend.

## Goal
Ship a **Free** tier that is fully useful on one phone with no server dependency for daily
use, and move cloud features into a **Pro** (paid) tier.

## Free tier (build first)
1. **Sign-in**
   - "Continue with Google" via Supabase Auth Google OAuth (native Android flow: Credential
     Manager / Google ID token → `signInWithIdToken`, or OAuth with a deep-link redirect back
     to the app).
   - Keep email + password + OTP as a fallback. No Apple sign-in.
   - First sign-in asks for club name and city (replaces the sign-up form metadata for Google users).
   - Account is used for identity and the future Pro upgrade; daily operation must not need
     the network after sign-in.
2. **Single club, single device, local-only**
   - All data lives in on-device SQLite (existing `DurableClubRepository`, never paired).
   - No device pairing, staff accounts, sync panel or conflict UI visible in Free.
   - The owner manages everything: tables, rates, game durations, start/stop timers, log games,
     payments/ledger, daily history and reports.
3. **Share report via WhatsApp**
   - From Reports/History: "Share today's report" (and a chosen date range).
   - Generates a readable text summary (club name, date, games per table and type, totals,
     cash collected, outstanding) and opens the Android share sheet / `whatsapp://send`
     intent with the text. Optional: attach the CSV/PDF export too.
   - Works offline (the share sheet handles delivery).
4. **Data safety**
   - Local data survives app restarts and updates (already true).
   - Optional manual export/backup file, so a Free user doesn't lose data when changing phones.

## Pro tier (paid, later)
1. **Multiple clubs per owner**
   - One Supabase account → many clubs. A club switcher in the app header.
   - Data model: owner ↔ clubs is one-to-many (today it's one `User` row per club; this needs
     a membership table or an owner-scoped club list).
2. **Multi-device sync**
   - Uses the existing `/api/device-sync` stack: devices register under the owner's club via
     owner sign-in (no pairing tokens), offline queue, conflict review.
3. **Staff accounts and roles** (owner / manager / staff), already built in the sync stack.
4. **Website that runs the same club as the phones**: a Pro owner signs in to the website with
   the same account and sees and runs the same tables, games, bills, rates and timer lengths
   as the phones (see [web-sync.md](web-sync.md)). Plus cloud reports, backup and automatic
   daily WhatsApp summaries. A Free account's website keeps its own standalone data and is
   not connected to the phone.
5. **Billing / entitlement**
   - A plan flag per owner (e.g. `free` | `pro`), checked server-side on every sync and staff
     endpoint. The app hides Pro UI unless entitled.
   - Payment provider is TBD (Google Play Billing for Android in-app purchase is likely required
     for digital subscriptions sold in the app).
   - Upgrading Free → Pro uploads the existing local club as the first synced state (no data loss).

## Constraints
- Never ship secrets in the app: publishable Supabase key only. Service-role key and DB
  password stay server-side.
- RLS stays locked (no direct table access from clients); all cloud data goes through
  server routes.
- Free must work with no backend deployed. Pro requires the website to be deployed (hosting TBD).
- Keep existing offline/conflict/staff logic intact; gate it behind the Pro entitlement
  instead of deleting it.

## Acceptance criteria (Free)
- New user: install → "Continue with Google" → enter club name → add tables → run games
  offline → share today's report to WhatsApp. No server needed after sign-in.
- Email/password + OTP sign-up still works.
- No sync, pairing or staff UI is visible on a Free account.
- Local data persists across restarts and app updates.

## Open questions
1. Should Free work with no account at all (sign-in optional), or is sign-in required?
2. WhatsApp report: plain text only, or also a PDF/image?
3. Pro pricing and payment provider (Google Play Billing vs. external)?
4. Pro limits: number of clubs, devices and staff per plan?
5. Where will the website/backend be hosted for Pro (Vercel + Supabase)?
