# Persistent development backend and recovery

Staff accounts now use this same local service: [setup, permissions and validation](staff-access.md). Backups also fingerprint staff accounts, password hashes, session hashes/revocation and login throttling when those tables exist.

This is a local Cue development service, not public hosting or production deployment. It uses the existing Next.js device-sync routes, React/Capacitor app and PostgreSQL 16. It does not change the website's production configuration.

## Start after restarting the laptop

From the repository root, after Docker Desktop is running:

```powershell
node scripts/emulator-sync-dev.cjs --persistent
```

The server retains its PostgreSQL data and development credentials between runs. Do not run the old disposable command without --persistent, and do not start compose.sync-dev.yml simultaneously: that historical alternative uses the obsolete 55439 port and a different volume.

The active container is cue-sync-persistent-dev, with named volume cue_sync_persistent_dev_data, database cue_sync_dev, and port 127.0.0.1:35439. On 6 December Windows reserved 55436–55535, so the former 55439 binding became unavailable after restart. The DEV harness now uses 35439; the original named volume and credentials are retained. It uses restart=unless-stopped. Docker Desktop must itself be running. Stopping the Node server does not stop or remove this PostgreSQL container. Never run docker volume rm or down -v on the data volume.

Next listens on 127.0.0.1:3101. The development HTTPS proxy listens on 127.0.0.1:3443; emulators connect through https://10.0.2.2:3443. The existing pairing/device IDs continue to work after migration. The test controller on 127.0.0.1:3444 is strictly a local development harness, not a public admin service.

Development-only database/admin credentials and HTTPS files are stored under %LOCALAPPDATA%/CueSyncDevelopment, outside Git. On Windows the directory ACL grants this user and SYSTEM access. Do not print, commit, delete or manually regenerate credentials.json: an existing PostgreSQL volume retains its original password. These are protected local development files, not a production secret-management system.

The emulator CA was renewed on 6 December 2026 and now expires on 13 December 2026 at 10:14 UTC. Renew the local certificate and rebuild the debug trust resources when needed; do not disable TLS verification. No production URL or credential is embedded.

## Windows port recovery (6 December)

If Docker reports that 127.0.0.1:55439 is forbidden, check Windows excluded TCP ranges. This laptop now excludes 55436–55535. The active development scripts use 35439 instead. During recovery, container/engine/network restarts were insufficient. A new protected backup was scratch-restored and verified before replacing the stopped container's binding while keeping its named volume.

The guarded command is `node scripts/sync-dev-storage.cjs rebind-port <verified-backup-file>`. It accepts only a stopped known DEV container and a protected backup with a valid manifest, does not delete/restore the volume, and compares all data to that backup afterward. Do not run it against a running club or use it to reset data. It was actually run successfully; Android pairing URL/device credentials did not change.

## Backups

The persistent server attempts a backup at startup and once every hour while the Node service runs. Previous archives are retained if an attempt fails; the failure is reported. Backups do not run while the laptop/service is off. No automatic retention deletion is configured.

Create and immediately restore-test a backup:

```powershell
node scripts/sync-dev-storage.cjs backup
```

Backups live in %LOCALAPPDATA%/CueSyncDevelopment/backups. A custom-format PostgreSQL .dump archive has a companion .json manifest containing its SHA-256 checksum and a fingerprint of club state, device credential hashes/revocation flags and event receipts. Heartbeat lastSeen values are included in the dump but excluded from the comparison fingerprint because they can advance during backup.

The backup command uses pg_dump's consistent snapshot, flushes the archive before publishing it, and rejects a backup attempt if club data changed across the snapshot. Retry while devices are idle in that case.

A successful backup command restores the archive into a uniquely named scratch database, compares fingerprints, then drops only that scratch database. It does not overwrite the active club database. To check an older archive:

```powershell
node scripts/sync-dev-storage.cjs verify '<absolute path to a DEV .dump file>'
```

The utility only accepts archives within the protected development backup directory, verifies the archive header/checksum/scope, and only addresses the fixed loopback Cue development containers/database. A checksum detects accidental corruption; it is not encryption.

These local backups protect against database/container loss, not laptop theft or disk failure. An encrypted off-device backup policy and a separately hosted backend remain required before real club use.

## Recovery and persistence tests

```powershell
node scripts/sync-dev-storage.cjs restart-test
node scripts/sync-dev-storage.cjs recreate-test
```

restart-test restarts PostgreSQL and compares the saved data fingerprint. recreate-test first makes and restores a verified backup, replaces only the labelled development container, reattaches the same named volume and checks the fingerprint again. It never removes the volume.

The original disposable database was backed up and restored into a scratch database before migration. migrate-backup records that verified archive as the bootstrap source. On first initialization, an empty persistent database imports that verified snapshot. An initialized database that unexpectedly becomes empty is refused; it is not silently rolled back to the original migration snapshot. An existing nonempty database is never reset or automatically overwritten. A restore failure stops startup and retains the backup; investigate instead of deleting local or server data.

Keep the credentials directory, backup archives and volume together when recovering this development environment. For a catastrophic volume-loss recovery, first investigate the failure and verify a selected archive; the current bootstrap file is the migration snapshot and must not be assumed to contain later operations. There is deliberately no one-command destructive restore over the live database.

## Native connectivity

Android now uses @capacitor/network 8.0.1. Native networkStatusChange notifications immediately clear the cached server connection on loss. Every local mutation rechecks Network.getStatus, so a delayed notification cannot authorize a non-owner from stale connectivity. Resume and native reconnect trigger synchronization.

Connection state is guarded by a generation counter: an HTTP response that completes after a native network loss cannot incorrectly mark the device Connected. Unknown/native status failures are treated conservatively as offline; offline owner operations remain in SQLite.

API reference: [Capacitor Network](https://capacitorjs.com/docs/apis/network).

A network link does not prove that the backend is reachable. HTTPS/authentication failures still use the existing durable queue and conservative conflict handling. No Android background service or guaranteed upload while suspended is added.

## Verification — 2 December 2026

| Check | Observed result |
| --- | --- |
| Migration | The original development archive was restored and fingerprint-checked in a scratch database before the disposable container was stopped. The persistent database imported it with existing device hashes and receipts intact. |
| Backup/restore | Manual backup passed SHA-256 validation, restored into a separate scratch database and matched its recorded fingerprint. The live database was not overwritten. |
| Container replacement | recreate-test made another verified backup, stopped/removed only the labelled DEV container, reattached the named volume and matched the pre-replacement fingerprint. |
| Backend restart | Stopping/restarting the Node/Next/HTTPS service retained the database, credentials and device authentication. Startup client generation and a new startup backup succeeded. |
| Native loss | On the final emulator run, native Offline appeared within 580 ms including ADB commands. No Sync now was pressed before the check. A, the non-owner, could not start and created no pending operation. |
| Offline recovery | B, the owner, retained its offline session/outbox across force-stop. Stopping the session offline queued the second operation. Native reconnect uploaded the operations and both devices converged automatically, without Sync now, in about 13.2 seconds. |
| Data retained | Both devices authenticated after container/service replacement and matched at revision 22: one idle table, four unique logs, six games, PKR 640 and zero pending uploads. These are development test records. |
| Automated/build checks | All 15 tests passed, including native pre-mutation checks and a late-response/network-loss race. Website/mobile TypeScript, Vite, Capacitor sync and JDK 21 debug APK build passed. |
| Crash inspection | Neither emulator's Logcat crash buffer contained Cue; recorded exits had no crash/native-crash/ANR reason codes. Expected force-stops were present. |

The test runner was also corrected to wait for the WebView debug socket and for document.body after process restart; early attachment failures did not require resetting any saved app data.

Run the native test with both apps open and B owning the idle table:

```powershell
node scripts/test-native-network.cjs
node scripts/test-native-network.cjs verify-online
```

The native scenario changes only test sessions and stops them without adding revenue. It can finish an interrupted test session through the UI on retry. The verify-online mode only synchronizes and compares the saved states.

Hourly backup scheduling is configured but a full one-hour interval was not waited out; startup/manual backup and real restore were exercised. An abrupt laptop power-loss test was not forced. The named-volume/container replacement test verifies persistence without risking the user's machine.

Both emulators, PostgreSQL and the persistent backend were left running. Changes remain local on cue-v2; nothing was pushed. Existing Next.js architecture and production settings remain intact. Staff authentication, billing, public hosting, off-device encrypted backups and the other unimplemented modules remain outside this milestone.
