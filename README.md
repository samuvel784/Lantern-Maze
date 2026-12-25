# Lantern Maze

First-person 3D maze game (landscape only) built with React, Three.js and TypeScript.
30 campaign mazes, a separate 3-maze temple-inspired Tamil Heritage collection, Endless and Daily modes, Relic Hunt, ghost racing, medals, Maze Royale, and squad co-op with proximity voice.

Current release: **v1.1.0** (December 15, 2026) · first release **v1.0.0** (December 10, 2026).

## Screenshots

Captured from the built app in headless Chrome at 1280 x 720 (`docs/screenshots/`):

| Lobby | Campaign atlas with star ratings |
| --- | --- |
| ![Lobby](docs/screenshots/01-lobby.png) | ![Campaign atlas with star ratings](docs/screenshots/05-atlas-stars.png) |

| Lantern gameplay (wide beam) | Tamil Heritage handbook chapter |
| --- | --- |
| ![Lantern gameplay](docs/screenshots/06-gameplay.png) | ![Tamil Heritage handbook chapter](docs/screenshots/04-handbook-tamil-heritage.png) |

| Accessibility, haptics, wake lock & language (English) | Settings in Tamil |
| --- | --- |
| ![Settings accessibility section in English](docs/screenshots/02-settings-accessibility.png) | ![Settings accessibility section in Tamil](docs/screenshots/03-settings-tamil.png) |

| Pause menu in Tamil | Atlas filtered to the Tamil Heritage collection |
| --- | --- |
| ![Paused in Tamil](docs/screenshots/07-pause-tamil.png) | ![Atlas filtered to the Tamil Heritage collection](docs/screenshots/08-atlas-heritage.png) |

These are desktop headless captures (`npm run smoke:phase4`) for documentation, not phone store listings. Play Store phone screenshots still need to be captured on a physical Android device (landscape, 16:9).

## Run locally
```bash
npm install        # .npmrc already sets legacy-peer-deps
npm run dev        # http://localhost:3000 (local WebSocket dev server)
npm test           # automated test suite
npm run lint       # TypeScript check
npm run build      # production build into dist/
npm run perf       # headless render benchmark (start `npm run dev` first)
npm run smoke:csp  # checks the CSP header, WebGL canvas and WebSocket on a built app
npm run smoke:phase4  # headless production check (run `npm run build` first): settings, heritage handbook, atlas/stars, Heritage tab, solo run and Tamil pause; rewrites docs/screenshots
npm run deploy     # build + publish to Cloudflare (see DEPLOYMENT.md)
```

## Status
- Phase 1 (done): cleanup, landscape enforcement, lazy-loaded screens.
- Phase 2 (done): free realtime multiplayer on Cloudflare Workers + Durable Objects, served together with the game files from one Worker (see DEPLOYMENT.md).
- Phase A (done): R toggles run, joystick run-lock cancels when pulled aside, correct mobile drag direction, joystick moved up/right, always-visible teammate names, red skull for players who leave, Public Co-op and Quick Join removed.
- Story (done): 30 levels in 5 chapters. Levels 1-8 are plain mazes, 9-16 add a ghost race, 17-24 add hidden marbles, 25-30 add rival runners. Six maze styles (winding, branching, looping, circular, halls, caverns) and three goals (end to end, start in the middle, find the marble then get out). All maps are free in squad rooms. A castle double-door gate marks the exit; its location is never shown. Regenerate the new mazes with `npm run mazes`.
- Characters (done): six original characters plus the classic explorer, tinted by profile colour, with idle flourishes and emotes (wave, cheer, dance).
- Controls (done): drag, resize, remove and add back each control; the joystick and Run stay (locked).
- Phase D (done): terms gate (scrolls to the tick box if not ticked), Legal & Safety center (Terms, Privacy, Safety, Copyright, Ownership & Credits, Contact), reachable from onboarding and Settings, developer credit.
- Phase B (done): auto fullscreen with Esc / double-Back exit, GPU-aware device tiers, cheaper Low tier, no MSAA on touch devices, faster adaptive resolution, isolated stopwatch (no 10x/sec app re-render), performance report button, short-screen layout fixes.
- Phase 3 (done): Maze Royale mode (up to 4 players, finishing order, 60-second final countdown, no shrinking zone), Royale HUD banner and animated results, data/handbook accuracy fixes.
- Phase 4 (done): star ratings per maze — 1★ for escaping, 1★ for finishing at or under the maze's gold par time, and 1★ for collecting every active relic (maximum 2★ on levels without active relics, 3★ on levels with them; best rating kept, shown on the Victory screen and in the atlas, reset with progress and included in backups), three badge-earned lantern tints (Mossfire, Amethyst, Starlight) gated in the app and handbook, optional haptic vibration on start/victory/new best/errors with a Settings toggle and test button (Vibration API only, ignored where unsupported), Screen Wake Lock while exploring with automatic re-acquire and a Settings toggle, an English/Tamil language switch (Intro, Pause, Rotate overlay, Settings accessibility section, handbook tab and the bilingual Tamil Heritage chapter) backed by a typed string list with English fallback, three playable temple-inspired mazes in a separate Tamil Heritage atlas tab (`tamil_001`–`tamil_003`, outside the 30-level campaign and always unlocked; they are original temple-inspired layouts, not historical reconstructions), weekly-challenge streak and best included in backups as an optional v1 field, a UTF-8/BOM/control-character guard test, and Android packaging guidance (TWA/Bubblewrap vs PWABuilder vs Capacitor, AAB/signing, target API 36) in `PLAY_STORE_NOTES.md` and `DEPLOYMENT.md`. Tamil localization is partial: the 67-string dictionary covers only the screens listed above; lobby, HUD, handbook prose outside the Tamil Heritage tab, Victory screen and chat/callouts remain English. Physical-device checks for vibration, wake lock, Tamil fonts and Android packaging are still required.
- Android (prepared): Capacitor 9 wrapper in `android/` generated from the same Vite build (no second app), landscape/fullscreen WebView, optional voice/haptics permissions, hardware back handling and a production CSP meta tag. Debug/release APKs and a signed release AAB are built locally targeting API 37; installing on a physical device, device testing and Play upload remain to be done: see `ANDROID_STUDIO_SETUP.md`. The browser build also publishes the signed release APK at `/downloads/lantern-maze-1.1.0.apk`; Settings → Install App → **Download & Install Game** keeps Share/Copy Game Link and adds **Download this game (APK)** for direct Android installation. Refresh it after a release with `npm run android:publish-apk` then `npm run build`.

- Recently added: **Space / touch / gamepad jump** (local cosmetic hop with animation and sound in the lobby and maze; remote avatars stay grounded and walls, gates, relics and timers still apply), **free movement during the 10-second countdown** while the gate stays closed and the run clock stays untimed, a **large free-roam lobby plaza** in front of the start gate plus a matching **large free-roam exit plaza** outside the exit gate (low perimeter walls, lamp posts, open gate side, full walkable collision), deterministic animated **ambient scenery** around every maze (theme props, drifting lights and soft mist, reduced on Low graphics and slowed by Reduce Motion), the looped lobby track **The Perimeter Breach** (`/audio/the-perimeter-breach.mp3`) and a dedicated **victory track** (`/audio/victory.mp3`) that starts with a **quiet 3-second fireworks sound show** and silent continuing visual fireworks the moment the last player escapes, with the full 60-second celebration auto-returning solo players to the lobby and squad rooms to the same waiting room together (all controlled by Music/SFX Volume and mute; maze runs keep the generated score), a **new-player guided tutorial** (Next / Back / Skip, with a Settings **Tutorial & Coach Hints** switch and Replay tutorial), device-aware **control hints** (`F` Fullscreen ON/OFF, `P` Mouse Look, `Esc` Exit Fullscreen, double-click mouse look), a lantern that **starts OFF** and toggles ON/OFF with `G` while using the Wide/Spot beam chosen in Settings, optional post-finish **Spectator**, **gamepad** support, separate lobby/match/Royale/victory music, per-character footsteps, local **text-chat mute + report** flow, **progress backup/restore** in Settings, and direct `/privacy` and `/terms` pages for store listings. See `CHANGELOG.md`, `REVIEW_REPORT.md` and `PLAY_STORE_NOTES.md`.
- Security hardening: CSP plus HSTS/COOP/CORP headers, per-IP connection and upgrade caps, tighter frame/rate limits, procedural-maze whitelist and budgets, WebRTC payload validation, invisible-character stripping for names/chat, a gzip bomb cap on ghost codes, and `/favicon.ico` + `/robots.txt` routes. See `SECURITY.md`. Cloudflare Web Analytics is embedded in `index.html`. Measured performance and the physical-device test checklist are in `PERFORMANCE.md`.

After deploying, follow `SETUP_CHECKLIST.md` to place your real values.

Licence: not yet chosen by the project owner; no `LICENSE` file is included until that choice is made (see `SETUP_CHECKLIST.md`).

Orientation: touch devices in portrait see a "rotate your device" overlay and the game pauses until rotated back.
