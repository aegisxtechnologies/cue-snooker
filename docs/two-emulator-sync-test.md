# Two-emulator synchronization test — 2 December 2026

Subsequent milestone: [persistent backend and native network verification](persistent-development-backend.md). The disposable-service and connectivity limitations recorded below describe the earlier test; the linked guide records their replacements.

## Result

The Android synchronization slice passed the scenarios below using two actual Android WebViews, native SQLite, verified HTTPS requests to the Next.js routes and PostgreSQL 16. This verifies the tested development slice, not every Cue module or production readiness.

Work stayed on cue-v2, based on 3017f8242ac5fe37d27e54ed5f2a2c6526a89846. Existing IDE folders and local app data were preserved. No production credentials/data were used and nothing from this testing task was pushed.

## Environment and method

- A: Pixel_6, emulator-5554, API 36 Google APIs x86_64, 1080 × 2400.
- B: Cue_Sync_B, emulator-5556, separate app storage and device UUID, same installed system image, 720 × 1280. No system-image download.
- Same Cue DEV debug APK, com.aegisx.cue.dev; JDK 21.0.2 build passed before the interruption.
- PostgreSQL: disposable cue-emulator-sync-dev container, loopback port 55439, cue_sync_dev database.
- Next.js: loopback port 3101. HTTPS test proxy: port 3443; Android uses https://10.0.2.2:3443. Test controller is loopback-only on 3444.
- A temporary development CA is trusted only through app/src/debug resources. TLS verification remains enabled; release trust configuration was not changed. The certificate expires on 5 December 2026. Its private key remains outside the repository in the Windows temporary directory.
- Scripts drive rendered React buttons/inputs through Chrome DevTools Protocol. Android airplane mode, Wi-Fi/data, Home, launch and force-stop use serial-specific ADB. SQLite checkpoints are read for assertions; business changes go through the UI and real API. These are programmatic UI tests, not a complete manual touch/accessibility audit.

## Observed results

| Scenario | Actual result |
| --- | --- |
| Initial pairing | Both devices registered to the same club with distinct scoped credentials; A uploaded its three previously saved operations. B received the same table and PKR 100 log. |
| Laptop power loss | Both SQLite copies survived and matched: revision 3, one table, one log, no pending events. The disposable server container did not survive. Its test projection and device credential hashes were restored from matching device copies by the local fixture loader. This is fixture reconstruction, not proof of server backup recovery. |
| Start and countdown | A started a session; B received the same session UUID, game type and start timestamp. B's displayed countdown advanced. |
| Lost upload response | The proxy dropped a response after PostgreSQL committed a log. WebView transparently retried the same event UUID; both requests received server acknowledgements and revenue increased only once by PKR 200. A second run confirmed the assertion with transparent retries allowed. |
| Competing starts | Both devices created different tentative starts from the same revision. A's upload succeeded; B received a conflict and retained its local event/session. B's archive-and-adopt action retained an archive and loaded the single canonical session. |
| Stop | Stopping the accepted session on A left both devices idle without adding revenue. |
| Offline ownership | After airplane mode and disabling Wi-Fi/data, native routing was empty and sync failed. The designated owner could start; the other device was rejected without creating a session/outbox entry. |
| Force-close offline | A's session UUID, original start timestamp and queued operation survived force-stop/reopen. Reconnection uploaded it and B converged. |
| Handover | A handed the idle table to registered B online. Offline A was then rejected, while offline B could start and log a 10 Ball game. Reconnection added PKR 140 once and both SQLite states matched. |
| Background/resume | B's native Home/background/resume preserved the session UUID and original timestamp; elapsed time advanced. Stop then synchronized to A. |
| Admin reporting | Protected admin HTTP reports showed one club and two online devices, table/session data and the same financial logs. |
| Presence expiry | With B force-stopped, a check after 95 seconds counted only A online. |
| Revocation | Revoked B received HTTP 401 on sync; its saved tables/logs remained. Development fixture cleanup re-enabled B, and both devices connected again. This cleanup uses the isolated test database, not a public re-enable API. |
| Crash inspection | Neither device's Logcat crash buffer contained Cue. Activity exit records showed no reason 4/5/6 (crash/native crash/ANR); expected force-stops/package updates were present. |

Final saved fixture: revision 18; one idle table owned by B; four unique log records; six games; PKR 640; zero pending uploads on either device. The PKR 640 includes the successful log from the first investigative response-loss run. All amounts are development test data.

Screenshots: [Emulator A dashboard](test-evidence/2026-12-02-emulator-a.png), [Emulator B dashboard](test-evidence/2026-12-02-emulator-b.png).

## Fix and test findings

The first real pairing attempt failed with “Failed to execute 'fetch' on 'Window': Illegal invocation”. The default transport had stored fetch as a repository method. It now invokes globalThis.fetch through an arrow wrapper, preserving the browser receiver. A regression test exercises the default transport with that receiver requirement. Failed pairing had left the saved local club intact.

The new emulator had a System UI ANR during its initial boot before the laptop interruption. Restarting that system component allowed Cue to run. No Cue crash/ANR was observed in the resumed test run.

WebView's navigator.onLine remained true without an Android network route. The tests therefore verify native routing and wait for a failed/successful sync. Current app connectivity can remain stale until a request fails or the periodic sync runs. Immediate native network detection and the pre-detection window for tentative edits remain further work; offline-owner assertions above were made after failure detection. The start rejection also uses a generic “Error starting session” dialog rather than explaining ownership.

Two harness assumptions were corrected: WebView can transparently retry a dropped POST, and a restored Android route does not immediately guarantee a successful HTTPS connection. Neither correction required discarding saved business data.

## Verification and repeat tools

After resuming: pnpm test passed all 13 tests; pnpm typecheck passed. The corrected mobile TypeScript/Vite build, Capacitor asset sync and JDK 21 debug APK build passed before power loss; the installed corrected APK was used for all resumed scenarios.

The repository contains these development-only helpers:

1. scripts/emulator-sync-dev.cjs starts a fresh disposable PostgreSQL/Next/HTTPS fixture with random credentials kept in memory. It requires Docker, the installed postgres:16 image and the temporary certificate/key. It must not be used as a hosted backend or backup.
2. scripts/test-two-emulators.cjs pair <serial> registers and pairs a fresh device; inspect reads its current UI/checkpoint without printing credentials.
3. scripts/emulator-sync-scenarios.cjs supports restore, core, offline, background, presence and reset-revocation. restore requires both saved states/revisions to match with no pending events; it refuses divergence instead of discarding it. The offline scenario starts with A owning the idle table; hand it back from B through the existing UI before repeating.
4. scripts/capture-emulator-evidence.cjs saves native screenshots and checks crash/exit records.

Run scenario commands one at a time with both apps running. The backend and both emulators were left running at the end; airplane mode is off, B is re-enabled, and both devices have matching data. The service is disposable: stopping it or another host shutdown can remove its database. The temporary debug trust files are local test artifacts; do not publish the certificate setup or treat this APK as a release build.

## Not verified

The Supabase-protected /admin/devices browser page was not exercised because no separate DEV Supabase administrator is configured; reporting was tested through its protected admin API. Physical devices, public hosting, long suspension/background uploads, large datasets, persistent server backups, normalized accounting storage, encrypted credentials/SQLite, staff authentication, billing and the remaining unimplemented business modules are not certified by this run.
