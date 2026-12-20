# Play Store release notes

Prepared for the owner (Samuvel K). Nothing here is deployed automatically.

## Store listing copy (ready to paste)

| Field | Value |
| --- | --- |
| App name | **Lantern Maze** (11 / 30 characters) |
| Version | **1.1.0** |
| Release date | **December 15, 2026** |
| First release | **December 10, 2026** (v1.0.0) |
| Category | **Games → Adventure** (secondary: Puzzle) |
| Tags | maze, escape room, 3D, first-person, co-op, multiplayer, puzzle, free |
| Price | Free — no ads, no in-app purchases |
| Website | `https://play.lantern-maze.workers.dev` |
| Privacy policy | `https://play.lantern-maze.workers.dev/privacy` |
| Terms | `https://play.lantern-maze.workers.dev/terms` |
| Support contact | Contact page at `https://play.lantern-maze.workers.dev` (owner: Samuvel K) |
| Feature graphic | `public/og-image.png` (1200 × 630) |

**Short description (63 / 80 characters):**
> Explore 30 first-person 3D mazes solo or with a 4-player squad.

**Full description:**
> Lantern Maze is a free first-person 3D maze game. Light your lantern, learn the corridors and find the great castle gate — nobody tells you where the exit is.
>
> PLAY YOUR WAY
> • 30 handcrafted campaign mazes across five chapters, plus a separate Tamil Heritage collection of three original temple-inspired mazes.
> • Solo, Endless and Daily runs.
> • Relic Hunt: find the hidden marble before you leave.
> • Ghost races: race your own best run or a friend's shared ghost.
> • Maze Royale: up to 4 runners, first to escape wins.
>
> SQUAD CO-OP
> Create a private room, share the six-character code or invite link, and explore with up to four friends. Text chat, quick callouts, map pings and optional peer-to-peer voice keep the team together.
>
> FAIR AND FREE
> No ads, no purchases, no accounts and no paywalls. Progress stays on your device. Online play is optional; solo modes work offline.
>
> Built for landscape phones, tablets and desktop. Respectful play is required — see the Safety Rules in Settings.

**Screenshot checklist (upload at least 4 phone screenshots, 16:9 landscape):**
1. Title/lobby with the 3D maze diorama.
2. Campaign map selection/atlas showing the star ratings and the Heritage tab (the 30-level campaign progress stays /30).
3. In-maze gameplay with lantern light and HUD.
4. Squad room with room code and ready states.
5. Victory/result screen with medal, time and 2-3 stars (2 max without active relics, 3 with them).
6. Accessibility/language settings (English and Tamil), the pause menu in Tamil, or the Tamil Heritage handbook chapter.
7. Optional tablet screenshots and a short 30-second gameplay video.

Real headless desktop captures of the lobby, atlas stars, Heritage tab, gameplay, Tamil Heritage chapter, Settings accessibility section (English/Tamil) and Tamil pause menu (`npm run smoke:phase4`) are in `docs/screenshots/`; use them for documentation previews, and capture the actual Play Store phone screenshots on a physical device in landscape 16:9.

Version and dates are also defined in `src/legal/legalContent.ts`; keep that file in sync with the store listing.

**Release history:**

| Version | Date | Notes |
| --- | --- | --- |
| 1.1.0 | December 15, 2026 | Security hardening, Cloudflare Web Analytics, favicon/robots 404 fixes, CI and public game details. |
| 1.0.0 | December 10, 2026 | First public release: 30 story mazes, solo/Endless/Daily, Relic Hunt, ghost racing, Maze Royale, 4-player co-op, voice chat. |

## What the app collects and sends

| Data | Where it goes | Why |
| --- | --- | --- |
| Explorer display name, colour, character | Multiplayer server (in memory) | Shown to players in your room |
| Room code and match state | Multiplayer server (in memory) | Private squad rooms and match sync |
| Position, yaw, pitch (10 per second) | Multiplayer server, then room peers | Teammates see you move |
| Text chat, quick callouts, pings, markers | Multiplayer server, then room peers | Team communication |
| Microphone audio | Peer-to-peer (WebRTC) only | Voice chat, only after pressing the mic button |
| WebRTC offers/answers/ICE candidates | Multiplayer server (relayed, not stored) | Establishing the peer connection |
| Age group, settings, progress, best times, star ratings, equipped lantern tint, language and haptics/wake-lock preferences, ghost runs | Device storage only | Remembering your setup and progress |
| Random local player ID (`EXP-...`) | Multiplayer server while in a room; attached to sender/target of a report | Lets blocking follow a player and lets a moderator match reports |
| Player reports (room code, match id, names, local IDs, time, optional text) | Multiplayer server Durable Object storage (Cloudflare), deleted after 30 days or when evicted | Reviewing safety/rule-breaking reports; sent only when the player presses Send report |
| Blocked players list (names and/or local player IDs) | Device storage only (not included in the progress backup) | Hiding blocked players' chat, callouts, emotes and voice across rooms |

- No accounts, email, phone, location, contacts, payment data or advertising ID.
- No ads and no in-app purchases.
- Cloudflare Web Analytics is embedded in `index.html` (cookieless, aggregate page views only).
- Live match state (chat, callouts, positions, voice signalling) stays in memory only and is not written to a database or saved as history. The one durable exception is player reports: stored in SQLite-backed Durable Object storage for up to 30 days with a 200-report cap (oldest removed first), and never automatically including chat history, voice or IP addresses.
- Local block lists, settings and progress stay on the device. Reports do not include IP addresses, socket IDs, chat history or voice audio.

## Permissions

- **Microphone** (`getUserMedia`): requested only when the player turns voice on. If denied, the game continues with text chat and callouts.
- **Vibration** (Vibration API): optional haptic feedback, on by default with a Settings toggle and test button; silently ignored on unsupported browsers. No permission prompt in the browser; an Android WebView wrapper must declare `VIBRATE`.
- **Screen Wake Lock** (Screen Wake Lock API): requested only while a run is active and unpaused with "Keep Screen Awake During Runs" enabled, so the screen does not dim. No permission prompt; unsupported browsers continue normally.
- Fullscreen / screen-orientation lock are used through the browser APIs for landscape play (no other device permissions).
- No camera, location, contacts, storage-wide, advertising ID or notification permission is requested. A TWA/Capacitor wrapper needs only the permissions listed above plus `INTERNET`.

## Data Safety form (suggested answers)

- Does the app collect or share data? The game has no accounts, and live match data is transient and not stored. Star ratings, language and haptic/wake-lock preferences stay in device storage only. If Play treats transient transmission as collection, declare: *Name* and *Other user-generated content* (chat/voice), used for app functionality, not shared with third parties, not retained. If using the new in-game report button, also declare *Other user-generated content* (reports) as collected for **App functionality** and **Safety/abuse prevention**, not shared with third parties, stored for up to 30 days and deletable on request through the Contact page. *Device or other IDs*: the app generates a random local player ID (not an advertising ID and not tied to a real person); declare it only if your Play questionnaire treats it as an identifier, and state it is not shared and is reset by clearing app data.
- Data encrypted in transit: **Yes** (HTTPS/WSS; voice is DTLS-SRTP).
- Data deletion request: the player can clear browser/app storage; no account exists. Reports are deleted automatically after 30 days and can be removed earlier by contacting the developer with the report reference shown after sending.
- Ads: **No**. Purchases: **No**.
- Children: the app has an Under-13 mode that disables all online features (including chat, voice and reporting); choose the target audience carefully.

## Content rating answers (suggested)

- User-generated text chat: **Yes** (moderated with local mute/block, an in-game report flow stored up to 30 days for review, and a basic abuse filter).
- User-to-user voice chat: **Yes** (push-to-enable, can be muted).
- Violence, blood, drugs, gambling, horror imagery, purchases: **No**.
- The game is a first-person maze with fantasy lantern lighting.

## Packaging (Android AAB)

All three free options wrap the same deployed PWA. **This repository now contains a prepared Capacitor Android project in `android/`; see `ANDROID_STUDIO_SETUP.md` for setup, synchronization, APK/AAB generation and signing.** A TWA via Bubblewrap CLI (or the hosted PWABuilder equivalent) remains a valid alternative. A TWA packages the installed web app in Chrome's Trusted Web Activity container with no browser address bar, keeps the existing service worker, manifest (`orientation: landscape`, `display: fullscreen`) and Web APIs, and needs no extra runtime dependencies in the game. Capacitor is the fallback only if a TWA limitation becomes a blocker.

| Option | How it works | Pros | Costs / caveats |
| --- | --- | --- | --- |
| **Bubblewrap CLI** (TWA, recommended) | `@bubblewrap/cli` generates an Android project from the deployed `manifest.webmanifest` and builds an AAB/APK with the Android SDK. | Free, open source, Google's TWA tooling; reuses the PWA, service worker, icons and landscape manifest; small app; Chrome handles WebView lifecycle, the microphone prompt, Wake Lock and Vibration. | Needs Node, a JDK (17+) and the Android SDK on the build machine; Bubblewrap CLI is not installed on this laptop yet; Chrome must be on the device; verified App Links depend on `assetlinks.json`. |
| **PWABuilder** (hosted TWA) | Same TWA output generated in the cloud at https://www.pwabuilder.com, downloaded with an Android project and signing key. | No local Android SDK/JDK needed; quickest route to a signed AAB. | Free cloud service receives the URL; review the generated project and keep the downloaded signing key safe; same TWA caveats as above. |
| **Capacitor** (WebView wrapper) | Native Android shell that loads the built `dist/` (or the live URL) in a WebView with Capacitor plugins. | Full native control if custom native code or bundled offline assets are needed; independent of Chrome. | Adds `@capacitor/core`, `@capacitor/cli`, `@capacitor/android` and an `android/` project to maintain; WebView differs from Chrome (microphone needs `RECORD_AUDIO` plus a runtime grant; Vibration needs `VIBRATE`; Wake Lock support varies by WebView); engine/audio need lifecycle pause/release handling; re-test performance on low-end devices. |

### Toolchain checked on this laptop (Phase 4)

- Android SDK: `C:\Users\samuv\AppData\Local\Android\Sdk`
  - build-tools: `36.0.0`, `37.0.0`
  - platforms: `android-36.1`, `android-37.0`
- JDK: Android Studio's bundled JBR at `C:\Program Files\Android\Android Studio\jbr` (`bin\java.exe`, `bin\keytool.exe`). There is no system `java` on `PATH`; set `JAVA_HOME` to the JBR folder for a build shell.
- The Android project and Capacitor 9 packages are installed and verified locally; signed debug/release APKs and a release AAB targeting API 37 have been built. `com.vurka.lanternmaze` is the permanent application ID. The launcher icon and splash screens are branded Lantern Maze assets. `public/.well-known/assetlinks.json` contains that package name and the current release upload-key SHA-256; add/replace the Play app-signing SHA-256 from Play Console after the first upload if Play App Signing is used. `bundletool` is optional for local AAB inspection.

### Play requirements and target API (as of August 31, 2026)

- New apps and app updates submitted to Google Play must target **Android 16 (API level 36) or higher**. The Capacitor project is set to `compileSdkVersion = 37` and `targetSdkVersion = 37` in `android/variables.gradle` (keep `minSdkVersion = 26`). Keep the Android Gradle Plugin and AndroidX dependencies current enough for the target API.
- Upload an **Android App Bundle (`.aab`)**, not an APK, to Play Console. Keep a signed APK/AAB for local device smoke tests.
- Bump `versionCode` for every Play upload; keep `versionName` in sync with the game version in `src/legal/legalContent.ts`.

### Signing

1. Create an upload keystore once and never commit it or its passwords:
   `"C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore upload-keystore.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
2. Build with Bubblewrap (`bubblewrap build`, which prompts for the keystore/alias/passwords and produces `app-release-bundle.aab`) or PWABuilder's generated project (`gradlew bundleRelease`). Use Play App Signing so Google holds the app signing key.
3. After the first upload, copy the **app signing key SHA-256** (Play Console > Setup > App signing) into `public/.well-known/assetlinks.json` (keeping the upload key fingerprint too if you install locally built upload builds), then redeploy. Back up the upload keystore offline; losing it (without a Play App Signing reset) blocks updates.

### Lifecycle, permissions and native notes

- **Orientation/display**: the web manifest already declares `orientation: landscape` and fullscreen; keep the Android activity locked to landscape (`sensorLandscape` or `landscape` in the TWA/Capacitor manifest) so the in-game rotate overlay and layout behave the same. The web app pauses gameplay and releases the wake lock when the document becomes hidden or portrait; verify the Android activity forwards pause/resume/configuration changes without reloading the WebView (Capacitor: `android:configChanges="orientation|screenSize|keyboardHidden|screenLayout|smallestScreenSize"`).
- **Back button**: in a TWA the system back gesture follows Chrome/Android app rules; in Capacitor override the back callback so back opens the pause/confirm flow instead of closing mid-run.
- **Microphone**: only requested when the player enables voice. In a TWA, Chrome shows the permission prompt; for Capacitor add `RECORD_AUDIO` to `AndroidManifest.xml` and grant it through the WebView permission handler only when the page asks.
- **Haptics**: the game calls `navigator.vibrate` only when the user has the toggle on and silently no-ops elsewhere. TWA inherits Chrome's support; for Capacitor declare `android.permission.VIBRATE`.
- **Screen Wake Lock**: requested only while a run is active, unpaused, visible and the Setting is on; unsupported browsers show a note in Settings and gameplay continues. Test on the target device/WebView; if a WebView lacks the API, the game still runs.
- **Offline**: the PWA service worker precaches the app shell, handbook pages and shell assets. A TWA loads the installed PWA (works offline after first install); a Capacitor build must bundle `dist/` as web assets rather than depend on a live URL to keep offline play.
- **Permissions summary**: no camera, location, contacts, storage-wide, advertising ID or notification permission. Declare only microphone (voice), internet (multiplayer), vibration and wake-lock capability as needed by the wrapper. No ads and no in-app purchases.
- **Physical-device checks still required**: install the signed AAB/APK on landscape phones/tablets and check startup, orientation, background/foreground, back button, touch controls, audio and music, microphone prompt, vibration, screen wake lock, Tamil fonts, offline launch and multiplayer against the deployed Worker. Headless desktop Chrome smoke tests are not a substitute.

### Packaging steps (Bubblewrap, recommended)

1. Deploy the game first (`npm run deploy`) and confirm `https://<your-address>/manifest.webmanifest` and `/sw.js` load.
2. In a build shell, set `JAVA_HOME=C:\Program Files\Android\Android Studio\jbr` and `ANDROID_HOME=C:\Users\samuv\AppData\Local\Android\Sdk`, install the CLI (`npm i -g @bubblewrap/cli`), then run `bubblewrap init --manifest https://<your-address>/manifest.webmanifest`.
3. Pick the final package/application ID (pending owner choice), keep orientation `landscape`, set target SDK 36+, and let Bubblewrap create the keystore (or point it at `upload-keystore.jks`). Commands and flags vary slightly by Bubblewrap version; check `bubblewrap --help`.
4. Run `bubblewrap build`; keep the generated `.aab` and keystore backed up. Install a debug/signed APK on a test device with `adb install` if available.
5. Upload the AAB in Play Console, complete Data Safety and content rating with the answers above, then add the Play app-signing SHA-256 to `assetlinks.json` and redeploy if Play App Signing is enabled.
6. Before enabling the moderation queue in production, set the Worker secret: `npx wrangler secret put REPORT_ADMIN_TOKEN` (see `SETUP_CHECKLIST.md` section 4a).

### PWABuilder alternative

1. Open https://www.pwabuilder.com and enter the deployed Worker URL.
2. Choose **Package for Android**, keep the manifest orientation (`landscape`), and download the signed package and signing key; back up the key.
3. Verify the generated `targetSdk` is 36+ before uploading the AAB.
4. Confirm the Play app-signing certificate SHA-256 is present in `public/.well-known/assetlinks.json` (add it alongside the current upload key if Play App Signing re-signs the app), run `npm run deploy`, then upload the AAB in Play Console and fill the forms above.

`assetlinks.json` is for verified App Links / TWA link handling; it does not publish anything to Play by itself.

## Manifest / PWA checklist

- `orientation: landscape`, `display: fullscreen` (with standalone fallback).
- Icons: 192, 512 and maskable 512 exist in `public/`.
- The service worker is generated by `vite-plugin-pwa` (`autoUpdate`); a new deploy replaces the cached build on the next launch/reload.
