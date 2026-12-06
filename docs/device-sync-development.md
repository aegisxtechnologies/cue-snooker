# Local SQLite and multi-device synchronization

Staff milestone: [staff sign-in, roles, original actor attribution and validation](staff-access.md). Managers can edit tables/rates; Owners manage staff accounts. The legacy setup notes below remain historical.

Current setup: [persistent development backend, backup/recovery and native connectivity](persistent-development-backend.md). The active local service now retains its PostgreSQL volume and credentials; Android uses native network detection. Earlier verification: [two-emulator HTTPS/SQLite/PostgreSQL test results, 2 December 2026](two-emulator-sync-test.md). The earlier verification and service-status notes below describe the implementation milestone; the linked report records the resumed end-to-end run and current limitations.

## Implemented code

Android uses @capacitor-community/sqlite 8.1.1 with a versioned SQLite checkpoint. One atomic statement writes both operational state and the ordered upload queue. Writes are serialized; failed disk writes leave UI state unchanged. Tables/settings, active sessions, game logs, device identity and pending events survive process death. New Android databases start empty; add tables in Settings. The browser preview remains an explicitly temporary demo.

This first database format stores the club state/outbox as a JSON checkpoint inside SQLite. It is a transactional foundation, not a normalized accounting database or an unlimited event warehouse. It needs data-volume testing and normalized/indexed migrations before large deployments. Existing temporary demo data is not migrated because it was never durable.

The shared reducer in src/core/club-sync.ts validates rates/counts/durations, snapshots rate/duration at session start, enforces one active session per table and rejects offline changes by non-designated devices. IDs are device-generated UUIDs. An online handover must originate on the current designated device, with no active session or unacknowledged local changes; the receiving device must be registered to the same club.

The server applies one event at a time under a PostgreSQL per-club row lock. State, revision and event receipts commit together. A retry with the same event ID is acknowledged rather than billed twice; reusing an ID with changed content is rejected. A stale base revision produces a conflict. Both devices may create tentative online changes; only a server-acknowledged version is shared authority. An offline heartbeat cannot prove whether a club is operating.

Conflict policy is deliberately conservative: the revision is club-wide, so even simultaneous edits on different tables may require review. Pending local data is retained; it is never silently merged into money totals. Archive-and-adopt stores a local snapshot/queue before replacing the working view. Manual reconciliation/replay and archive export are further work; archiving is not an automatic accounting correction or external backup.

Synchronization runs every 30 seconds while the app can execute, on resume and online events, and via Sync now. It is not an Android background service; no upload is guaranteed while Android suspends or terminates the app. Operations continue locally. Online presence expires after 90 seconds without a server check-in. Last-seen status can be stale.

## Separate development backend

No production database has been connected or migrated. compose.sync-dev.yml provisions a new loopback-only PostgreSQL database on port 55439. Docker Desktop's Linux engine must be running first. Docker Desktop was started during implementation and the PostgreSQL 16 image was downloaded (~166 MB compressed). An isolated loopback-only database was created for integration tests and then removed; no long-lived DEV service or hosted endpoint is running.

1. Set CUE_DEV_DB_PASSWORD in your local terminal to a development-only password. Do not commit it.
2. Start Docker Desktop, then run `docker compose -f compose.sync-dev.yml up -d`.
3. Set DATABASE_URL and DIRECT_URL locally to your new PostgreSQL database (user cue_dev, database cue_sync_dev, localhost port 55439). URL-encode the password. Use a separate terminal/environment from production.
4. Generate CUE_SYNC_ADMIN_TOKEN locally as at least 32 random characters. Keep it server-side. The admin API is disabled if it is absent/short.
5. Run `pnpm exec prisma generate`, then `pnpm exec prisma db execute --file prisma/device-sync.sql --schema prisma/schema.prisma` against that DEV database only. The additive SQL creates only the three DeviceSync tables. Do not run schema push/reset/migrate commands against an existing production database.
6. Run the existing Next application with `pnpm dev`. Deploy this DEV backend behind HTTPS for Android pairing. No hosted service or HTTPS endpoint was provisioned in this task.
7. For /admin/devices, configure a distinct DEV Supabase Auth project and SUPER_ADMIN_EMAIL, then sign in as that verified administrator. The new page checks getUser and never accepts mock cookies as authorization. It uses the existing Cue visual components; it does not replace the website’s existing database-driven club dashboard.
8. The protected admin API also exposes device/club reports without requiring a browser session: GET /api/device-sync/admin with the server-side admin bearer token. Never place that admin token in an APK.

### Register devices

Expand Device & sync in Android to obtain its device ID. From a trusted admin client, POST JSON to /api/device-sync/admin using the admin bearer token.

- First device: `{ "deviceId": "<device UUID>", "clubName": "Test club" }`
- Other devices: `{ "deviceId": "<other UUID>", "clubId": "<returned club UUID>" }`

The response returns a device-scoped token once. Enter that device token and the HTTPS development backend URL in Android's pairing form. Do not use the admin token there. Pairing is tied to the device UUID; another device cannot reuse the credential under a different UUID. The server stores only a SHA-256 token hash. DELETE on the admin API with a deviceId revokes that device.

Pair the first device to an empty registered club to retain and upload its locally queued records. Pairing into an existing nonempty club archives the device's previous local working data and adopts that club; the UI asks before doing so. Verify these archives before importing unrelated clubs. All devices for one club must register with the same club UUID; similarly named independent local clubs are not automatically merged.

Android permits HTTPS pairing; localhost exceptions in URL validation are for development, but HTTP is not enabled in the shipped CSP/manifest. Use a trusted HTTPS development endpoint for an emulator/device. No production endpoint is embedded.

## Privacy and limits

The development SQLite database is currently unencrypted inside Android app-private storage. Device pairing tokens reside there. Automatic cloud backup/device transfer are excluded to prevent duplicated device identities. A Keystore-backed credential store, database encryption/key recovery and explicit backup/restore are required before a real-data rollout. Uninstalling the app can delete unsynced data; reports are not a complete backup.

The server projection stores full table/session/log data needed for reports. It recomputes totals from unique logs rather than adding device dashboard snapshots. Device-submitted records are reported operational data, not independently audited financial records. Staff roles, inventory, expenses, khata, payment/billing workflows, billing corrections and authoritative competitive ratings are outside this slice.

New sync routes use independent device/admin credentials rather than the website's existing mock-auth bypasses. Those historical website security issues still need remediation before any production rollout. Add request rate limiting, pagination/retention, proper audit trails, token rotation and comprehensive tenant/role testing before hosting publicly.

## Verification

Android emulator verification passed for table creation/save, timestamp countdown recovery after force-close in airplane mode, and offline logging. The recovered timer showed 04:41 instead of resetting to 07:00. SQLite retained the saved table, active session and two queued operations. Logging one game added a third queued operation; dashboard/log persistence was rechecked after reopening. The APK initially failed to open the database because a combined initialization statement was only partially executed by the native plugin; splitting initialization into separate statements fixed it. Automated tests use real temporary SQLite files and an in-process transport exercising the shared reducer. They cover persistence, atomic failed writes, two-device delivery, response-loss retries, conflict preservation, duplicate sessions and offline ownership/handover. A separate PostgreSQL integration script tests the real route handlers and transactions; emulator-to-host HTTPS transport and two physical devices still need end-to-end testing.

Final checks: 12 unit/boundary/SQLite protocol tests passed; website and mobile TypeScript passed; Vite/Capacitor sync and Gradle debug APK build passed. Real PostgreSQL 16 route-handler integration passed for enrollment, cross-device credential rejection, concurrent session starts, idempotent logging, tampered-retry rejection, online counts, CORS response headers and revocation. An initial presence assertion counted only one of two devices because conflicted uploads did not update lastSeen; the server now records authenticated check-ins before returning a conflict, and the test passes.

The PostgreSQL tests used a fresh localhost-only Docker container with a generated temporary credential, then removed the container and fixture records. Run `pnpm exec tsx scripts/test-device-sync-postgres.ts` to repeat against the explicitly guarded localhost:55439/cue_sync_dev database after applying the additive SQL. The script refuses nonlocal database URLs.

Warnings: Vite reports shared use-client directives and a bundle-size warning; Gradle reports flatDir/SDK XML/toolchain warnings. Android UI hierarchy extraction was intermittent, so direct emulator screenshots were used for final verification. No app crash was observed during the successful SQLite flows. This does not certify physical-device, background-service or production security behavior.

Capacitor bridge logging is disabled to avoid logging SQLite/pairing payloads. The development SQLite files still need encryption and Keystore-backed credential storage before real data. No device pairing token or database credential was printed.

The database/sync implementation was subsequently pushed on cue-v2 as 3017f8242ac5fe37d27e54ed5f2a2c6526a89846. The later WebView fetch fix, regression test and two-emulator test artifacts remain local and have not been pushed.

Reference: [Capacitor Community SQLite](https://github.com/capacitor-community/sqlite).
