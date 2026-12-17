# Changelog

## Unreleased

### Added
- **Separate Voice Chat Volume**: Settings now has a Voice Chat Volume slider (default 85%) that controls teammates' peer-to-peer voice on top of proximity attenuation, independent of music, ambience and game sound effects. Older saves migrate to the default.
- **Four-player cap in every mode**: Maze Royale rooms now hold at most 4 players like co-op rooms, matching the game's four-player maximum. Fifth joins are rejected as `ROOM_FULL`; spawns, lobby slots, handbook/legal copy, Worker tests and room-config switching were updated. With 4 players a room can switch freely between co-op and Royale.
- **CI checks**: the GitHub workflow now also runs `npm audit --omit=dev` and the local Worker end-to-end suite (`tests/e2eWorker.ts` against `wrangler dev`).
- **Automatic updates without force-refresh**: deployed builds now advertise a unique build ID in `/version.json`, and the app checks it on launch, resume, focus, reconnect and every minute. Hashed assets stay cached, while the HTML shell, service worker and version manifest are always revalidated. In the lobby or results the new build applies automatically; mid-match a small **New update ready — Refresh** banner appears and the update waits until it is safe (or the player taps Refresh), so a background deploy never interrupts a live run. A one-time `Updated to v…` toast confirms the new build. Mobile and installed PWA players no longer need to clear cache or hard-refresh.
- **Movement during the countdown**: the 10-second starting-gate intro no longer freezes you. Walk, run and jump freely around the whole starting plaza in solo and multiplayer while the gate stays closed and the run clock stays untimed. The plaza collision matches the visual plaza up to the low perimeter walls; only the gate line blocks until it opens.
- **New-player guided tour**: a device-aware spotlight tour explains the map collection, rules, lantern, movement, look/fullscreen, tools, chat and settings with **Next / Back / Skip**. Settings now has a **Tutorial & Coach Hints** switch (ON by default) and a **Replay tutorial** button. Turning it OFF hides every tutorial step and coach hint, including feature tips.
- **Control hints before and after the match**: concise, non-blocking hints cover `F Fullscreen ON/OFF`, `P Mouse Look`, `Esc Exit Fullscreen` and double-click mouse look in the lobby, during the gate countdown and in-game, with desktop and touch wording.
- **Double-click mouse look**: double-clicking the viewport toggles mouse look in addition to `P` and the existing click lock.

- **Jump**: press **Space** (or the new touch **Jump** button beside the mobile joystick, or gamepad **RB / L3**) for a local cosmetic hop in the lobby and maze, with a head-bob-suspended jump animation, take-off/landing sounds and an airborne lobby avatar pose. Jumping is cosmetic vertical motion only: it never changes horizontal collision, is not sent to other players and cannot bypass walls, gates, pressure plates, relics or timers. Input is ignored while typing in chat or focused on UI buttons.
- **Free-roam lobby plaza**: the lobby courtyard is now a large paved plaza in front of the starting gate with a low decorative perimeter wall, stone caps and corner lamp posts. You can walk, run and jump freely across it while the maze entrance gate stays locked; solo/multiplayer spawns, collisions, the 10-second gate intro and run timing are unchanged.
- **Animated ambient scenery**: every maze now has a deterministic, seeded ring of theme-matched scenery outside its walls and plaza (swaying foliage, banners or ice crystals, drifting fireflies/embers/dust motes and optional soft mist). Placement uses only stable maze id, dimensions, theme and atmosphere - never layout, relic or gate data - so hidden locations are never hinted. It uses at most four extra draw calls, casts no shadows, scales down on Low graphics and slows under Reduce Motion.
- **Lobby & victory music**: *The Perimeter Breach* (`public/audio/the-perimeter-breach.mp3`) loops in the lobby, while **Victory** (`public/audio/victory.mp3`) plays on victory. Victory music, lobby-style fireworks around the exit plaza and a one-shot **3-second fireworks sound show** all begin the moment the last player escapes (or a Royale finish deadline completes); the continuous visual fireworks stay silent afterward. Both tracks are controlled by the existing Music Volume slider and mute setting; maze runs and Royale keep the generated procedural score.
- **Victory exit plaza**: the exit is now a large free-roam paved plaza matching the lobby plaza (same width/depth envelope, low perimeter walls, corner lamp posts, open on the maze side) instead of a narrow alcove. Its collision works both before and after the start gate seals, without opening bypasses through maze walls, and the exit trigger itself is unchanged. The results board and celebration fireworks are positioned across the new plaza.

### Changed
- **Lobby welcome board**: before a match starts, the in-world board beside the squad shows a welcome message and friendly note about voice chat and upcoming mazes; once a run starts it switches back to the maze title, goal and active rules.
- **Run timing**: the starting gate intro now lasts **10 seconds**. The solo stopwatch starts when you step from the courtyard into the maze and stops at the exit (the walk-in is no longer counted). Co-op squads share one timer that starts when the first connected teammate enters, keeps running after individual exits, stops when the last connected teammate exits, and gives every member the same final squad time while placement still follows exit order. Maze Royale stays an individual race: the shared clock starts on first entry and each racer's own time freezes at their exit.
- **Coach hints & tutorial visibility**: the common coach hint now appears briefly at the top-centre (below the HUD/header) and auto-hides, on every breakpoint and input mode. The guided tour measures its card and places it beside the spotlight (below/above/left/right), clamped inside the viewport with internal scrolling on short landscape screens; missing or hidden spotlight targets fall back to a visible centred card. Intro and onboarding scroll areas keep their buttons reachable on short screens.
- **Solid welcome / results boards**: the lobby welcome board, the start-courtyard board and the exit results board now block player movement with their rendered poses and footprints.
- **Camera collision**: lobby orbit, spectator and gameplay cameras are clamped in front of maze walls, plaza boundaries and boards instead of clipping through them.
- **Celebration auto-return**: visual fireworks keep running for the full 60-second celebration timeout. Pressing **Continue** early still opens the detailed results screen. At timeout solo runs return to the lobby and squad rooms auto-return to the same waiting squad room together (same room code) via the server-authoritative timer. Fireworks audio stays a quiet 3-second layer behind *Victory.mp3*.
- **Post-win flow**: the celebration banner now lasts 60 seconds with the gameplay HUD hidden and a bottom-right Continue button. Squad runs wait until every connected runner escapes, then show the full roster with placement, time, medal/status, and each player's own explored route map. Result layouts are scrollbar-free and fit landscape and compact portrait screens.
- **Map Collection**: the atlas now has Daily and Weekly collection tabs alongside All and difficulty tabs. Daily/Weekly tabs show only those challenge maps; All and difficulty tabs keep story worlds first and append matching Daily/Weekly maps at the bottom, keeping new maps below the existing collection. Daily/Weekly controls remain in Solo Preparation.
- **Settings**: Device Mode (Mobile / PC-Laptop) replaces touch-control Auto/On/Off. Mobile is the default and shows all on-screen controllers; PC-Laptop hides them. Edit Layout now sits at the top of Settings.
- **Lantern & lighting**: every run now starts with the lantern **OFF**. `G` (or gamepad **B / D-pad Up**, or the HUD light button) cleanly toggles it ON and OFF, using the **Wide** or **Focused Spot** beam chosen in Settings. Duplicate `F`/toggle controls are removed. Fixed light fixtures in a run are gone - wall torches, gate braziers, the exit-board light and wall self-illumination - while each maze keeps its own sky-, time-of-day- and weather-driven light, so sunny mazes stay bright and night, fog and storm mazes stay dark. The player's lantern adds local light on top.
- **Lobby start board**: the 3D briefing board now stands to the right of the squad in the lobby and turns its readable face toward the players, then returns to its normal courtyard pose when a run starts.
- **Profile labels**: character names and suit tie/accent colour names wrap instead of being truncated, across the profile, identity and onboarding screens.
- **Map collection numbering**: Daily/Weekly and Endless maps no longer show the placeholder `#99`; they are labelled `Daily`, `Weekly` or `Endless` in the atlas, lobby, HUD, victory screen and best-time history, and the atlas header now separates story worlds from challenges.
- **Relic Hunt & Ghost rules**: collectible relics, sealed-exit gates, ghost traces, ghost avatars, HUD entries, and prompts appear only when those rules are enabled before the match; every maze, including Daily/Weekly, has relics and a sealed exit when Relic Hunt is on, and no improper ghost trace is loaded when Ghost is off.
- **Controls**: `P` toggles mouse look, double-clicking the viewport does the same, `F` toggles **Fullscreen ON/OFF**, `Space` jumps, `G` toggles the lantern ON/OFF, `E` pulls switch levers, and `Esc` exits fullscreen at the browser level. Normal text selection, copy, and paste work across menus while the gameplay HUD stays non-selectable.
- **Squad notifications**: remaining teammates see neutral notices when a player is kicked (`HostName kicked PlayerName`) or leaves (`PlayerName left the room`).
- **Responsive polish**: lobby promo card removed, chip rows wrap without horizontal scroll, and screens are tuned for mobile portrait/landscape, tablet, laptop, and desktop.

### Fixed
- **New-player hints show only once**: the guided lobby tour and the one-time lobby/start-plaza coach hints are now persisted per explorer. Returning players (including anyone who already completed intro + onboarding before this update) no longer see them on every visit; the tour stays available from **Settings > Replay tutorial**. Settings > Tutorial & Coach Hints can still disable hints entirely.
- **Reconnect and refresh keep your squad seat**: multiplayer now matches players by a per-tab session id instead of the socket id. A dropped connection, mobile tab switch or page refresh reclaims the same seat (including a live run or the victory screen) instead of being locked out with "Match in progress"; intentional **Leave Squad** still leaves cleanly.
- **Kick and winner integrity**: host kicks are limited to the waiting squad room, and bans are tied to the client session so reconnecting with a fresh socket id cannot bypass them. A removed or disconnected player can no longer leave a dangling winner.
- **Per-client rate limits**: chat/callout/lobby/move limits are keyed by client address and survive reconnects, and room creation has a per-client budget instead of one global counter that a single client could exhaust.
- **Co-op personal bests**: the shared squad timer still powers the squad result and medals, but it no longer overwrites a carried player's personal or campaign best time. Completions and campaign unlocks still count.
- **Rule changes reset positions**: toggling Relic Hunt / Royale / Ghost in the squad room returns everyone to the spawn line, so nobody is left inside a newly closed gate.
- **Long solo ghosts**: ghost recording now halves its sample resolution instead of silently stopping at 12 minutes, so very long runs keep a complete ghost.
- **Movement anti-cheat edge cases**: the server only accepts movement during a live run and rejects oversized `seq` jumps as well as stale ones.
- **Gamepad responsiveness**: once a controller is connected, buttons and sticks are polled every frame instead of at 10 Hz, so quick taps are no longer dropped.
- **Mid-run update refresh**: tapping **Refresh** during a live run now asks for confirmation, and auto-updates never reload a squad room, matchmaking search, active voice session or multiplayer victory screen.
- **First offline visit**: a brand-new visitor with no connection now sees a friendly offline page instead of the browser error screen.
- **Squad Play Again cleanup**: the multiplayer **Play Again** button now runs the full lobby cleanup (voice, fireworks, celebration timer, notices, errors) like **Leave Squad**.
- **Rematch race**: clicking **Rematch** just as the 60-second auto-return fires now starts the next run instead of showing "Wait for the match to finish."
- **Development console errors**: the Cloudflare analytics beacon is now only injected into production builds (it rejects localhost origins with CORS errors), and development no longer registers the production service worker. A dev-only `/sw.js` kill switch clears any stale production cache/worker left on the dev origin so old bundles and asset warnings stop appearing.

### Removed
- Photo Mode, near-exit proximity cues, and the sealed-exit relic proximity hint.

### Security
- Pinned the build-time `glob` dependency to a patched release (overrides in `package.json`), clearing the reported `glob`/`minimatch` advisories; `npm audit` now reports zero vulnerabilities.
- Removed the Dependabot config and CodeQL workflow from the repository; CI now only type-checks, tests and builds.

## 1.1.0 — December 15, 2026

### Added
- **Game details & store listing**: public version and release date in Settings, Open Graph/Twitter metadata, a 1200×630 social share image, VideoGame JSON-LD, and ready-to-paste Play Store copy (title, short/full description, category, tags, screenshots) in `PLAY_STORE_NOTES.md`.
- **Invite links & QR**: `?room=CODE` deep links open the prep sheet with the code filled in; the squad room has an Invite sheet with a client-side QR code, native share and copy.
- **Shareable result card**: the victory screen can draw a PNG result card (maze, time, medal, squad, room) with Share, Download and Copy Challenge. Only post-finish result data is included.
- **Rematch**: the host can send the whole squad straight into another run in the same room from the victory screen.
- **Back to Squad Room**: after a finished squad run, any member can return the whole party to the same room and code (instead of silently disbanding it). Run progress, ready flags and world state reset; the room accepts newcomers again. “Leave Squad” is now a separate, explicit action.
- **Live name/colour/character sync**: renaming or restyling in the squad room now broadcasts to every teammate, chat, relic/marker labels and the 3D nameplates. Mid-run renames are intentionally deferred to the next room.
- **Weekly Challenge**: one deterministic maze per ISO week, with a local consecutive-week streak.
- **Ghost Challenge**: export a PB ghost as a compact code/file and import a friend's ghost to race it. It stays on the device and replaces the PB ghost until cleared.
- **Trophy Cabinet**: earnable badges/titles from campaign progress, Gold times, weekly streaks and total runs. No purchases or loot boxes.
- **Recap & Photo Mode**: a post-finish map of only the cells you explored, plus a HUD-free photo capture of the final scene.
- **First-win invite prompt**, a “2 friends = 2× fun” lobby card, and a **Reduce Motion** accessibility setting.
- Massive double **starting gate** at the entrance: it stays closed for 3 seconds, opens with a gate sound, and every player's run timer starts only when it is fully open (server-authoritative; movement is ignored until then). Gate open/close sounds added.
- Players now stand in one **centred horizontal line** facing the starting gate.
- Lobby-only **first-time feature explainers** for Ghost, Relics and Royale (remembered per feature). No briefing popup appears after a match starts.
- The **exit castle door is golden**, so it reads clearly without adding a light.
- Optional post-finish **Spectator** is shown only when more than one player is in the maze.

- Optional **Spectator** after finishing a multiplayer run: follow remaining runners, switch with ‹ ›, stop to return to your own position. The finish time stays frozen; in co-op you can still walk back in to help.
- **Gamepad support**: left/right sticks, RT/LT sprint, A interact, B torch, X flare, Y ping, D-pad up lantern mode, Start pause (lobby and matches).
- **3D start board** in the courtyard / centre chamber with the maze title, goal and active rules from `buildMazeBriefing()` (never reveals hidden locations).
- **Chat safety**: local per-player text mute, a copy-only Report flow with the developer contact page, and an English abuse filter for chat and display names.
- **Progress backup** in Settings: download a JSON backup, copy a backup code, restore from file or code, with full sanitization.
- Separate **lobby / match / Royale / victory music moods** and **per-character footsteps** (Lantern Sprite hovers instead).
- Direct legal URLs: `/privacy` and `/terms`.
- ICE-restart retry for peer voice connections (free public STUN only).

### Fixed
- **Security hardening**: per-IP connection/upgrade budgets and a global circuit breaker (Worker + Node adapter), lower per-socket frame cap (80/s) and frame size (32 KB), procedural-maze whitelist/cache/budgets and room caps, WebRTC offer/answer/ICE validation plus a voice-state rate limit, invisible/bidi character stripping for names/chat/pings, a 2 MB decompression cap for gzip ghost codes, and HSTS/COOP/CORP/X-Frame-Options headers.
- **Cloudflare Web Analytics** embedded in `index.html`; the CSP now allows the Cloudflare analytics beacon.
- `/favicon.ico` (204) and `/robots.txt` are answered by the Worker and the self-hosted server, so browsers/crawlers no longer fall through to the SPA shell.
- **CI and repository security files** added: GitHub Actions CI (lint, tests, build, production audit), CodeQL, Dependabot and `SECURITY.md`.
- **Content-Security-Policy added** to `public/_headers` (and mirrored by `server.ts --prod` for self-hosted builds), locking scripts to same-origin, blocking framing and objects, and allowing only self/data/blob sources where the game needs them. Verified against both the Node prod server and `wrangler dev --local` with `npm run smoke:csp`: lobby, WebGL canvas, same-origin WebSocket, and a 142-draw-call solo render pass all run with zero violations.
- **Repeatable performance benchmark** (`npm run perf`, `scripts/perfBenchmark.mjs`): headless Chrome drives the real render loop across four viewports, three graphics tiers and CPU throttling, and reports FPS, p95 frame time, draw calls, triangles, pixel ratio, adaptive scale and heap. Results and the still-required physical-device checklist are in `PERFORMANCE.md`.
- **Full audit pass**: fixed squad code length mismatch (the join box/`?room=` link accepted 4–8 characters while the server only issues 6-character codes), stale Ghost Challenge state after import/clear, stale PWA install copy/error state when the sheet is reopened, a Royale minimum that counted disconnected players, failed rematches leaving the room in `playing`, ping labels/positions and trail markers accepting out-of-range or unsanitized values, an oversized ghost file being read before validation, an oversized ghost-modal paste, unguarded `localStorage` reads/writes on the intro/onboarding path, and per-frame allocations in the solo plate/gate/ping loop.
- **Reset Local Progress** now also clears stored PB ghost traces, so an old ghost cannot keep racing after a reset (test added).
- Gamepad polling is throttled to 10 Hz instead of running every frame (mobile/desktop CPU saving).
- README/DEPLOYMENT test counts refreshed to 45.
- **Copy Code** in the squad room now falls back to the legacy copy method on plain-http LAN origins, shows “Copied” on success and “Select code” on failure (the code is selectable for manual copying).
- Removed dead pointer-lock state, unused loading-screen props, redundant bounding-sphere work and the removed `PCFSoftShadowMap` usage (three r187 deprecation).
- PWA install dialog now traps focus, starts on the close button and restores focus when closed.
- Mobile/laptop/PC polish: `touch-action: none` on the 3D canvas, passive mouse-look listener, and reused per-frame gate/entrance sets to avoid allocations in the render loop.
- Solo spawns now use the same 5–7 m courtyard lineup as multiplayer (they previously fell back to the old ~2 m spawn cell).
- The starting gate is shown with a **3 · 2 · 1** countdown, then opens.
- After every connected player is inside, the starting gate **closes and seals**: the entrance becomes solid, so nobody can leave the maze through it. Server-authoritative, with a snapshot field for the clients; the run timer is unaffected.
- The start board now ends with **“Enjoy your Journey”**.
- The starting and exit gates now share the same massive king's-palace design. The starting gate uses the maze's own materials and swings **inward**; the exit stays **golden** in every maze.
- Removed the leftover inner archway outline at the entrance.
- Players line up one courtyard row farther back (about 6 m from the gate).
- The “MAZE LOCKED · START GAME TO ENTER” sign is now high-resolution, mounted above the gate and always readable.
- Gate door height now adapts to short walls instead of exceeding them.
- The Sky and Weather dropdowns are **removed completely** (lobby and Endless generator). Every maze now always uses its own fixed sky and weather; the server ignores any client-sent override and old saved preferences are normalized back to the default.
- Procedural mazes derive their weather from the seed, so one seed always looks the same.
- First time the **mic** or **speaker** is used, a short tip explains that voice chat is how you talk to your teammates and how to mute.
- Starting gate is now placed on the **outer wall face** of the entrance instead of half a cell inside, and its doors swing outward into the courtyard.
- The prep sheet previews **7 squad slots as soon as Royale is enabled** (and labels the sheet “Squad Preparation · Royale”) instead of always showing 4 before a room exists.
- **Sky and weather are fixed per maze** now: the "Random" option is gone and the defaults are "Map Default" (a stable per-maze sky plus the maze's own weather).
- **Pings (V) last 10 seconds** (was 9 s online / 9.5 s solo).
- The **“Race Ghost / Replay”** and **“Next level”** buttons on the victory screen now restart immediately instead of silently doing nothing.
- The **exit beacon no longer keeps chiming** ("blip blip") after you finish; it stops at the exit.
- A full **victory theme** replaces the short fanfare. The dedicated `/audio/victory.mp3` track now starts the moment the last player escapes (or the Royale window ends), replacing the earlier synthesized victory sting so it never overlaps the victory music.
- First-time feature tips now also cover **Daily** and **Endless**, and the handbook entries for Daily (UTC reset), Endless (shareable seed + weather) and Ghost (sampling rate, non-blocking) were clarified.

- Prep sheet no longer shows squad slots or create/join-code controls in Campaign or Free Play.
- Settings **Reset** no longer silently lifts Under-13 restrictions.
- Onboarding defaults to the most restrictive age group.
- Offline/solo loading no longer fails when the status endpoint is unreachable.
- Maze generator spur carving axis bug (and regenerated the 18 generated levels).
- Fullscreen back-guard could swallow the next Back press.
- Emote rate-limiter leak on disconnect.
- Co-op victory recorded the squad total instead of the local finish time.
- WebAudio spatial node chains, expired marker/ping GPU resources and WebRTC audio metadata leaked.
- Callout hub “Click to send” now sends; “Reconnect Voice” no longer rebuilds healthy peers.
- Cancelled emotes left arms stuck; fox tail was in front; torch lights were not removed at lower quality.
- Touch look could get stuck after the surface disappeared; lobby drag listeners were not cleaned up; joystick showed on desktop in Auto mode.
- Briefing countdown restarted on re-render; callout wheel state could stay suppressed in solo.
- Duplicate WebSocket on reconnect; backup/report/chat timers are now cleaned up.
- **Server speed enforcement** now uses a per-player travel-distance budget that refills at sprint speed × 1.25, so packet flooding cannot multiply movement speed while normal sprinting stays smooth.
- **Distant-avatar LOD**: beyond ~60 m only the nameplate renders, and shadow casting stops beyond ~34 m (ghosts keep their existing shadow rules). The per-frame avatar result object is reused instead of allocated.
- **One copy helper** (`src/utils/clipboard.ts`) now backs Copy Code, backup code, performance report, player report and the PWA link, with the legacy `execCommand('copy')` fallback and honest failure messages.
- The PWA install dialog now **shows clipboard/copy failures** instead of silently doing nothing.
- **Restoring a backup** now clears PB ghost traces, matching Reset Local Progress.
- Safari no longer loses the backup download because `revokeObjectURL` runs on the next task.
- **Legal clarification**: the Terms now state that age limits are enforced on the player's device because the game has no accounts, so the Developer cannot independently verify age.
- The handbook's campaign list now uses the real 30-maze names and correct leading article.
- **Three.js `Clock` replaced with `Timer`** (removes the r187 deprecation warning and avoids huge time steps after a hidden tab). Timer is disconnected on engine disposal.
- Unused imports/fields removed and `noUnusedLocals`/`noUnusedParameters` enabled for the app and Worker type checks.
- Build output now splits Three.js, React, icon and motion vendor code into long-lived chunks.
- Removed the stray `bun.lock`; npm is the documented package manager and `package-lock.json` is authoritative.
- Many smaller UI, storage and config fixes (see `REVIEW_REPORT.md`).

## 1.0.0 — December 10, 2026

First public release.

- 30 handcrafted story mazes across five chapters, plus Endless, Daily and procedural free play.
- Solo campaign, Relic Hunt, ghost racing with medals, Maze Royale and 4-player squad co-op.
- Private rooms with six-character codes, invite links, text chat, quick callouts, map pings and
  optional peer-to-peer voice chat.
- Local progress, settings, control layout, legal pages, PWA install and offline-capable build.
