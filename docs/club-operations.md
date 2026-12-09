# Club operations: milestones 1–4

Development implementation on cue-v2. The Next.js website, shared React UI and Capacitor Android architecture remain in place. Hosting, payment gateways, subscriptions, tournaments and rankings are outside this milestone.

## Cash, games and bills

All amounts are whole PKR. Staff may start/stop sessions, log games and record full or partial cash received. Owners and Managers may set a total discount, correct a game count or record a refund, with a reason of 3–300 characters.

A session captures its rate and duration at start. Logging creates an immutable original charge, original game count, captured rate and initial cash received. Subsequent entries form a separate ledger with author, device, time and reason. Older logs without an initial-payment field retain their previous paid-in-full meaning.

- Sales = captured rate × corrected game count − total discount.
- Net cash = initial payment + later collections − recorded refunds.
- Unpaid is the positive difference between sales and net cash.
- Refund credit is excess cash held after reducing the sale.

A refund records cash returned; it does not reduce the sale. Correct or discount the bill first when the sale was reduced. Otherwise a refund makes the bill unpaid again. Setting a discount replaces the total discount; it does not add another discount. A zero game-count correction can reverse a synthetic or erroneous bill without deleting its history.

Collections cannot exceed unpaid balances; refunds cannot exceed recorded net cash. Fractional/negative amounts, duplicate IDs and adjustments dated before their bill history are rejected. The server rejects events more than five minutes ahead of its clock. Stop asks for confirmation and records no game or charge; Log early creates the bill.

This is cash bookkeeping. No bank transfer, card capture, gateway refund, tax invoice or statutory accounting certification is implemented.

## Several devices and offline work

SQLite commits the operational state and outbox together. The existing online designated-device handover and offline ownership rules still apply. A signed-in Staff member can collect cash offline on the designated device, within the cached session's lifetime.

Club-wide revision conflicts require an Owner to compare pending work with a fresh server snapshot. Review shows original authors, event IDs, table/session/bill context, saved financial inputs, server status and projected totals. The Owner selects retry or archive for each unapplied event and supplies a reason.

Retries retain the original event body, ID, time, Staff identity, rate and offline ownership constraints. Approval uses a separate current Owner session on that same device. It cannot override the original Staff member's current access, device binding or the safe domain checks. Already-applied receipts are not charged again.

Unreplayable changes stay in a club-scoped local archive. Exporting an archive does not merge it or count it as server revenue. Earlier queued starts without an explicit saved rate/duration cannot be safely repriced: keep them archived and enter any reconciled bill separately after review. Upgrade all paired devices together: protected clubs now require sync protocol 3; old clients receive 426 before club state is returned.

Synchronization runs while the app can execute and on resume. It is not a guaranteed Android background service, and two disconnected devices cannot instantly learn each other's writes or revocations.

## Dashboard, reports and export

Mobile Dashboard/Reports and the website's device-sync report view use the shared accounting calculations. The website's unrelated legacy/demo dashboards are not converted to this club ledger.

Periods use Asia/Karachi: Today, Monday–Sunday week, calendar month, all time and inclusive custom date ranges. Internally the upper bound is exclusive. Future events are excluded. A late collection or adjustment belongs to the date it was recorded, rather than silently rewriting the earlier day's cash. Unpaid and credit are balances across all qualifying bills as of the range end, not just bills opened within the selected period.

CSV contains the period, generation time, summary and ledger rows. Text cells are quoted and escaped; untrusted formula prefixes are neutralized. Android uses the system document picker; cancellation changes no records. Exports contain financial/Staff data and should be handled as club records. They contain no password or bearer-token fields.

## Account security and recovery

Every role can change its own password and inspect/revoke its own active sessions. Owners may inspect/revoke other Staff sessions and view the club's paginated account audit. Password changes end all sessions for that account. Existing role/password-reset/disable rules and last-active-Owner protection remain enforced.

Audit entries record sign-ins/denials, account administration, session revocation, password changes, device administration and conflict review/retry. Details are explicitly selected metadata, not raw request bodies, passwords, password hashes or bearer tokens.

First Owner setup and recovery require the independent deployment-administrator API. There is no public recovery endpoint or automatic email reset. The administrator must verify the club before resetting an Owner. The DEV recovery helper is scripts/recover-dev-owner.cjs; it requires explicit confirmation and a reason, and stores a newly generated DEV password in the protected local development directory rather than printing it.

Android device and Staff bearer tokens now live in AES-GCM encrypted files using an Android Keystore key. SQLite stores opaque references and redacted token fields. A new encrypted generation is written before the SQLite checkpoint commits; the old generation remains usable on a failed commit. Existing checkpoints migrate without clearing records; WAL truncation and VACUUM remove the legacy logical plaintext checkpoint from the active database.

This protects stored bearer tokens, not the entire financial SQLite database. No hardware-backed-key, biometric-unlock, rooted-device-resistance or forensic-erasure guarantee is made. Historical backups/copies may contain earlier plaintext credentials. Loss of the Keystore key causes a preserving error instead of silently resetting data.

## Verification record

The December 6 implementation run passed:

- 26 automated tests: accounting limits, immutable logs, calendar boundaries, late collections, CSV escaping, actual temporary SQLite/outbox persistence, original-actor conflict recovery and credential-migration/failed-commit behavior.
- Root TypeScript, mobile TypeScript/Vite, Capacitor sync and JDK 21 debug Gradle builds.
- Isolated temporary DEV HTTP fixtures: partial/unpaid cash, Manager adjustments, idempotency, Owner-reviewed original events, role/session isolation, password changes, independent administrator recovery and sanitized audit pagination. Temporary HTTP clubs were removed.
- Two API 36 emulators: data-preserving upgrade, partial bills, Staff collection-only controls, Manager discount/count correction/refund, exact cross-device totals, original-price Staff retry after a remote rate change and archive of an already-stopped session.
- An isolated synthetic Staff account changed its password; the old password failed, the new password worked, and an Owner revoked its other-device session. Records survived the lock. The synthetic account was disabled afterward.
- Native Android document-picker CSV save and cancellation. The saved report's summary/ledger matched the app.
- Staff collected synthetic cash offline; force-stop/reopen retained the exact queued event and author; reconnect applied it once. Both applications separately reopened with unchanged data and decrypted sessions.

A first native migration attempt failed because row-returning SQLite PRAGMAs were sent through execute. It was fixed to use query; both emulators then upgraded without a data reset. Some test-driver confirmations left stale native overlays; the driver now taps actual native dialog buttons, and conflict tests were repeated successfully. Capture timing/roster waits were also corrected; failed captures are not treated as product passes.

The finish review requested fuller per-event conflict context and intact report headings/dates/currency. Both corrections were rebuilt and tested after the December 9 resume. A fresh replacement reviewer (the original session was no longer available) returned disposition ship, scoring both fixes resolved. This verdict covers those two fixes, not whole-app security. The read-only documenter confirmed the extension preserves the incumbent palette, typography, shared components and React/Capacitor architecture; it introduced no replacement design or token artifacts.

December 9 final automated checks again passed all 26 tests, root TypeScript and git diff --check. The mobile TypeScript/Vite/Capacitor build and JDK 21 Gradle APK build passed. Existing Vite use-client directive and bundle-size notices remain warnings, not test failures.

December 9 resumed validation retained both SQLite stores and the persistent DEV database. Expired 12-hour grants required fresh sign-in. The APK rebuilt with JDK 21 and installed with data-preserving upgrades on both API 36 emulators. Conflict retry/archive and force-stop/reopen checks passed again. New visible feature controls fit the tested viewports at 48 CSS px; report columns remain horizontally scrollable.

One cold-boot run was covered by an Android System UI ANR dialog (com.android.systemui). Those screenshots were rejected. After allowing System UI to recover and reopening Cue, strict native-confirmation tests passed and clean captures were taken. The driver now retries briefly for the actual native button and fails visibly if it cannot tap it, rather than silently substituting a CDP acceptance.

Final Cue-specific checks on both devices found no crash-buffer entry, crash/ANR exit reason, fatal Java log or uncaught WebView script error. This does not erase or reclassify the separate System UI incident.

The synthetic bill was reversed using reasoned ledger entries; no history was deleted, and the original DEV sales/cash totals were restored. Final comparison: identical revision 77 state, PKR 840 net sales, and zero pending uploads on both emulators. The synthetic security account remains disabled. A populated backup including ledger, Staff/session and audit records was restored into a separate scratch database and fingerprint-verified: %LOCALAPPDATA%/CueSyncDevelopment/backups/2026-12-09T13-48-40-951Z-2df751c9-ea43-485e-8420-499cfb3d9db6.dump. SHA-256: 5f5ca6bb19fad0ba50851360ec0b6ee246211676978a6f1ccbba73b5863e6bd0.

## Remaining limits

Physical-device, TalkBack/IME, tablet/rotation, large-history/performance and full laptop-power-loss tests remain deferred. Twelve-hour expiry is covered by simulated/HTTP cases; no claim is made of a continuous real-time 12-hour test. Account data on a disconnected device remains available until the cached grant expires or the device reconnects and learns revocation.

No production credentials or production records are used. The persistent DEV service, generated account passwords, TLS key and backups stay outside Git. The current local public certificate expires December 13, 2026. See [staff access](staff-access.md), [local backend setup](persistent-development-backend.md) and [two-emulator testing](two-emulator-sync-test.md).
