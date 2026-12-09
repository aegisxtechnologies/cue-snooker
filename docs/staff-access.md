# Local staff access (development)

Implemented on cue-v2 on 2 December 2026, using the existing React/Capacitor UI, native SQLite and the local Next.js/PostgreSQL device-sync backend. Hosting remains deferred. These accounts are independent of the website's existing Supabase/mock sign-in.

Current milestone: [cash ledger, conflict recovery, reporting and account security](club-operations.md). The verification records below retain the earlier staff milestone.

## Permissions

| Action | Owner | Manager | Staff |
| --- | --- | --- | --- |
| Start, stop and log table games | Yes | Yes | Yes |
| View log history / collect unpaid cash | Yes | Yes | Yes |
| Discount, correct game count or refund with reason | Yes | Yes | No |
| Change own password / view and revoke own sessions | Yes | Yes | Yes |
| Inspect and revoke another account's sessions / view audit | Yes | No | No |
| Dashboard and reports navigation | Yes | Yes | No |
| Edit tables, rates and durations | Yes | Yes | No |
| Online designated-device handover | Yes | Yes | No |
| Create accounts, change roles, disable accounts, reset passwords | Yes | No | No |
| Review legacy unsigned work or adopt/archive conflicts | Yes | No | No |

Handover still requires the current designated device, no running session and no unacknowledged changes. Offline operation remains restricted to designated devices.

Staff history includes cash amounts and totals. The current role implementation controls screens and write permissions; it does not provide field-level financial secrecy. A signed-in device holds the full club state.

## Sign-in and offline work

First sign-in needs the local development backend. A successful sign-in grants a device-bound session lasting 12 hours; that cached session permits the role's offline actions until expiry. Offline first-time sign-in, a local password verifier, PIN unlock and biometric unlock are not implemented.

Sign-out locks the operational screens. SQLite retains data and queued work. An offline sign-out retains only credentials needed to upload the original queued actor's work. Signing in as a different person never assigns that work to the new person. After upload, unused cached credentials are pruned.

The backend checks the current role, device/club binding, expiry, disabled flag and authorization version. Role changes, password resets and disabling an account revoke that person's server sessions. Disconnected devices learn revocation on reconnect; revocation cannot instantly stop a disconnected device. Rejected changes remain queued for review or appropriate reauthentication. Currently permitted actions may be uploaded after the same original staff member signs in again.

Table sessions and logs display their original staff attribution. Receipts retain Staff ID, session ID and action. The newer account-audit table additionally records device/account administration, authentication and conflict reviews; see the current milestone for coverage and limitations.

An active owner cannot demote or disable the club's last active owner. Owner account administration is in Settings > Staff accounts. Passwords use 12–128 characters and are hashed server-side with salted scrypt (N=32768, r=8, p=3, 64-byte key); password hashes and session tokens never appear in the roster/status UI. Eight failed device sign-ins trigger a persisted 60-second cooldown.

## Development setup and upgrade

Use [the persistent local backend](persistent-development-backend.md), not production data. The schema/SQL migration is additive: staff tables, device login-throttle fields, club staff-required flag and optional receipt attribution.

The trusted administrator provisions the first owner via POST /api/device-sync/admin/staff with an independent server-side admin bearer token, club ID and expected revision. Existing device-only clubs remain legacy until explicitly enabled. Owners create subsequent accounts through Android. Website mock cookies cannot authorize this API.

For this laptop's two-emulator development club, scripts/provision-staff-dev.cjs has already provisioned the first owner. Do not run it to reset accounts. Its generated development account file is outside Git at %LOCALAPPDATA%/CueSyncDevelopment/staff-test-accounts.json. Never print, commit or embed its passwords. scripts/test-staff-emulators.cjs reads them internally to operate Android forms.

Upgrade all devices before enabling staff access. Protected clubs now require sync protocol 3 for the cash-ledger milestone; an old client receives HTTP 426 before any state is returned. Anonymous protocol-3 heartbeats return metadata only, with no club state.

Unsigned changes saved before staff access require explicit owner review/approval. Their event UUIDs and payloads stay unchanged for idempotency. Archives are copied independently from the working queue. Protected-club archive previews require an Owner and matching club ID; historical archives with unknown club ID remain saved but hidden rather than guessed to belong to the current club.

## Verification record

- 21 automated tests passed, including actual temporary SQLite persistence, permissions, expiry, queue actor continuity, legacy approval and cross-club archive privacy.
- Root TypeScript check passed. Mobile TypeScript/Vite build, Capacitor sync and JDK 21 debug Gradle build passed.
- Real HTTP tests against isolated temporary DEV clubs passed: bootstrap authorization, protocol compatibility, incorrect credentials, role enforcement, Manager settings, actor/session spoof denial, cross-device/club isolation, duplicate charge protection, original actor reauthentication, disable/reset/demotion, last-owner protection and persisted login throttling. Fixtures were removed afterward.
- Two API 36 emulators passed wrong-password rejection; Owner creation of Manager/Staff through Android forms; Manager rate edit and restoration; Staff navigation restrictions; offline logging and sign-out; force-close with queued work; reconnect with original Staff attribution; account disable/re-enable across devices; last-owner protection.
- Two distinct synthetic offline runs each added PKR 100 to the existing development club. The first run's UI test timed out waiting for network readiness after the queued work had already uploaded. After waiting for native connectivity, the retry passed. These are two separate test logs, not a duplicate retry or production revenue.
- The rebuilt APK was installed with data-preserving upgrades on both emulators. Final native screenshots cover both sign-in sizes, Owner administration, Manager Settings, restricted Staff navigation and original-actor history. Crash-buffer and application-exit checks found no crash/ANR entries during the test run.
- A populated staff/account/session backup was restored into a separate scratch database and fingerprint-verified. PostgreSQL restart preserved the same data and authorization records. Both Android sessions continued without signing in again: Owner on A, Staff on B; identical revision 28 state, six test log entries / eight games / PKR 840, with zero pending changes on both.
- Restore-tested archive: %LOCALAPPDATA%/CueSyncDevelopment/backups/2026-12-02T18-26-46-834Z-8d618f28-36fd-4456-96c9-a7eea9bb2b4b.dump. SHA-256: 8020135acd36afbb8f643aa5e204d0180cbc5352ca58fbf813c73aea66aa3d0a.
- Visual detector returned no findings. The finish review requested Android staff controls use a 48 CSS px minimum target; that scoped fix was applied. After December 6 recapture, the reviewer returned disposition ship: the target-size finding is resolved and affected form fit is clear. This verdict covers that fix batch, not a whole-app security certification. The documenter confirmed the extension preserves the incumbent Cue system; no replacement design/tokens were introduced.
- Not tested: physical phones, tablet/rotation layouts, TalkBack/IME interaction, real 12-hour wall-clock expiry (expiry is simulated in automated/HTTP tests), or an entire laptop power-loss recovery with active staff sessions. The local database restart and scratch restore were actually run.

## Resumed validation (6 December 2026)

The laptop restart stopped Docker and both emulators. The expired local certificate was renewed through 13 December and the JDK 21 debug APK rebuilt and installed on both devices without clearing SQLite.

Windows now excludes TCP 55436–55535, preventing Docker from binding the old DEV database port 55439. Docker/container/network restarts did not repair that host restriction. The stopped container was replaced with a 127.0.0.1:35439 binding and the same named volume; no database restore/reset or volume deletion was used. All staff, sessions, device hashes, receipts and club state matched the independently restored backup afterward.

Recovery backup: %LOCALAPPDATA%/CueSyncDevelopment/backups/2026-12-06T10-25-09-358Z-8f8cb220-01bd-4961-9990-56434337f85b.dump; SHA-256 4bf334a61e0e15484f13d1709afb914b34ba62678096d8eb93aaf9708c2498aa. The development service is running again through the unchanged emulator HTTPS URL. API and isolated DEV HTTP authorization tests passed on the new database port.

Final resumed comparison: both devices hold identical revision 31 state, PKR 840 in development logs and zero pending uploads. The recovery compared the actual December 6 backup snapshot; the revision 28 record above is the earlier December 2 test result.

Both devices required fresh sign-in after the four-day interruption, as their 12-hour grants had expired. Fresh captures exercise Owner, Manager and Staff on the rebuilt APK. The capture harness checks all visible new staff controls and checkbox-label targets measure at least 48 CSS px. The corrected crash/exit-history regex checks found no crash/ANR entries. December 2 history is captured using All time; Today's totals correctly show zero for December 6 before any new games.

The development launcher now reports the failing setup stage and exits nonzero on setup failure, without exposing credentials. The guarded rebind-port recovery action validates a protected backup, permits only a stopped DEV container, keeps the named volume and compares its data fingerprint.

## Remaining limits

Financial SQLite remains app-private and unencrypted. The newer milestone moves bearer tokens into Android Keystore encrypted files, adds session/password management and account audit, and provides administrator-assisted Owner recovery. Rooted-device resistance, MFA, biometric unlock, automatic email recovery and production security review remain future work. First-owner provisioning remains an administrator API/script, not public self-registration.

Staff accounts do not implement subscription billing, tournament/ranking workflows or public hosting. App sync runs while the app can execute and on resume; it is not a guaranteed Android background service. Club-wide revision conflicts still require review rather than automatic financial merging. The local debug certificate was renewed on 6 December and expires on 13 December 2026 at 10:14 UTC.

Reference: [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [Node scrypt API](https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback).
