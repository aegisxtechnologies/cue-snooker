# Mobile development and validation

## Current Android UI

Current feature milestone: [cash/session accounting, conflict recovery, reports/CSV and account security](club-operations.md). Android retains the existing React/Capacitor UI and local SQLite; hosting remains deferred.

New feature: [local staff sign-in and Owner/Manager/Staff roles](staff-access.md), tested with the local development backend. Managers also edit table/rate settings. This is separate from website authentication; hosting remains deferred.

The timer-only preview has been replaced by the existing CueCloud club UI, adapted for phones. See [Android club UI, dependency map and validation](mobile-club-ui.md).
Android now uses persistent SQLite for tables/settings, sessions, logs and a synchronization outbox. The browser preview remains an in-memory demo. Device enrollment, conflict-aware sync APIs and central reports are implemented for development; they require a configured development backend and paired devices. See [local database and device sync setup](device-sync-development.md). Authentication, billing and production rollout are not certified.

JDK 21.0.2 and API 36 are installed. Debug APK builds now pass; the Java 25 failure recorded below is historical. The full Capacitor Android project is open in Android Studio with JDK 21.0.2 selected. The remaining sections preserve the original foundation-stage validation record.


## Run the temporary preview

From the repository root, using Node 24 and pnpm 12.30.1:

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm typecheck
pnpm mobile:build
pnpm mobile:dev
```

`mobile:dev` serves on loopback only. This milestone has no cloud configuration.
The browser preview requires its local server; it is not an installable offline
PWA. The Android package embeds the static assets. The in-memory timer resets on
reload/process death. No SQLite, billing, authentication, cloud sync, Elo or CRP is
implemented by this preview.

The root `dev`, `build`, `start` and `lint` scripts still refer to the Next.js site.
The mobile workspace has its own TypeScript, Vite and PostCSS configuration.
Native SDK calls stay in the frontend/adapter; shared code is in `src/core`.

## Android project

The generated Capacitor 8.6.3 project is committed under `apps/mobile/android`.
Use `com.aegisx.cue.dev` for this development preview, separate from a future
production application ID. Never point `server.url` at the production website.

```powershell
pnpm mobile:sync
pnpm --filter @cue/mobile exec cap open android
```

`mobile:sync` builds the static frontend then copies it into Android. Run it after
web changes and before building the native app; copied assets and local SDK paths
are ignored by Git. Do not run `cap add android` again on this checkout.

## Tooling observed on 1 December 2026

| Tool | Observed |
| --- | --- |
| Git | 2.55.0.windows.5 |
| Node | 24.19.0 |
| npm | 11.17.0 |
| pnpm | 12.30.1 |
| ADB | package 37.0.1; executable under the local Android SDK, absent from PATH |
| Android platform | API 37.0 and API 36 installed; API 36 source.properties and android.jar confirmed after the user's download |
| Build Tools | 36.0.0 |
| Java | Android Studio bundled JBR 25.0.3, absent from PATH/JAVA_HOME |
| Generated project | minimum SDK 24, compile/target SDK 36, Gradle wrapper 8.14.3 |

Having API 37 does not satisfy a project requesting `platforms;android-36`.
The user completed API 36 installation during this task; both its metadata and
`platforms/android-36/android.jar` were confirmed. The development task did not
start another API 36 download.

Use **JDK 21** for this project's Gradle JVM. The installed JBR 25 is outside
Gradle 8.14.3's documented runtime compatibility. Do not upgrade the generated
Gradle/Android plugin versions blindly to work around a Java mismatch.

After API 36 and JDK 21 are ready, from the repository root:

```powershell
# Replace this with the actual installed JDK 21 directory.
$env:JAVA_HOME = 'C:\path\to\jdk-21'
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
pnpm mobile:sync
& .\apps\mobile\android\gradlew.bat -p apps/mobile/android assembleDebug --console=plain --no-daemon
```

For Android Studio, select JDK 21 under the project's Gradle settings and the
local SDK under SDK Manager. Do not commit `local.properties` or a signing key.
The expected debug APK path after a successful build is
`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`.

## Validation results

| Check | Result |
| --- | --- |
| Frozen lockfile install | Passed with network access; offline metadata check could not run in the restricted runner |
| Shared unit and import-boundary tests | 6 passed |
| Root TypeScript | Passed independently of Next's skipped build validation |
| Mobile TypeScript and Vite build | Passed |
| Capacitor Android add/sync | Passed; project generated and static assets copied |
| Next.js production build | Passed with fake unreachable settings and network access for Google fonts; no real database connection |
| Prisma schema | Validated with fake development URLs; no migration or seed executed |
| New core/tests/mobile source lint | Passed |
| Repository-wide lint | Failed on existing explicit-any, unused variables, JSX apostrophes and hook-dependency issues; baseline TableCard issues reproduced from main |
| Browser checks | Start, countdown, stop, selection, reload reset; desktop and 360px layouts inspected; no console warnings/errors |
| Native APK build | Failed after Gradle 8.14.3 downloaded: `Unsupported class file major version 69` during build-script semantic analysis under JBR 25.0.3. No APK produced. Switch Gradle JVM to JDK 21 and retry. |
| Production dependency audit | 33 advisories reported; no claim of confirmed exploitation or remediation |
| Historical secret scan | Found tracked environment configuration and a credential-bearing database URL; values never printed |
| Mobile bundle comparison | No historical environment values of 12+ characters found in static output |

The first restricted website build could not fetch Google fonts and hit a file
permission error; the network-enabled retry passed. Early mobile checks caught
an import path error and a test's ES5 function-declaration issue; both were fixed
before the final checks. API authentication, data isolation, offline restart,
airplane mode, Android background behavior and physical-device accessibility
remain unverified.

## Next acceptance gate

Resolve the security issues in [the audit](cue-v2-audit.md), finish the API 36/JDK
setup (API 36 is now confirmed; JDK 21 remains needed) and obtain a debug APK. Then implement a SQLite vertical slice with schema
migrations, transactional start/stop, recovery after process death and a durable
outbox. Run it on a physical device in airplane mode before using real club data.
Create a separate Supabase DEV project only for dummy accounts and server-side
verification tests. Competitive ratings must remain server-authoritative.

## Reference

- [Gradle Java compatibility](https://docs.gradle.org/current/userguide/compatibility.html)
- [Capacitor 8 Android requirements](https://capacitorjs.com/docs/v8/getting-started/environment-setup)
