# Review report

Date: 2026-12-12
Project: Lantern Maze (K:\Open Code\lantern-maze-final)

## How this was checked

- `npm run lint` (app + Worker typecheck): pass
- `npm test` (39 tests): pass
- `npm run build` (Vite + PWA): pass
- `npm run test:worker` against a local `wrangler dev`: pass
- Interactive checks in the in-app browser against `http://127.0.0.1:3000`
- `window.__lanternEngine` used for spectator, gamepad and audio state checks

Not done: the requested viewport matrix (640x360, 740x360, 844x390, 1024x600,
1280x720) because the available browser tooling has no viewport/device-emulation
control; real-phone behaviour; real cross-network voice media; a full manual
playthrough of all 30 levels.

## Checks performed

| Area | Method | Result |
| --- | --- | --- |
| Intro / onboarding / terms gate | Browser: intro shown, onboarding shown, Under-13 is the default age, tick box required, Continue works | Pass |
| Prep sheet modes | Browser: Campaign hides squad slots and create/join code; Squad Room shows slots, Create Code, Join Code | Pass |
| Squad room create/join | Two browser tabs: created FWU3AA, joined → 2/4 | Pass |
| Ready gating | Host “Waiting (1 Unready)” → guest Ready → host can Enter Maze | Pass |
| Match start + 3D load | Browser: briefing → ENTER THE MAZE → gameplay HUD, no console error surfaced | Pass |
| Spectator | Browser + engine state: panel appears only after a finished state; Start → Next → Stop; camera returned to the player; timer source is the frozen `exitTimeMs` | Pass |
| Gamepad | Engine state with a synthetic `navigator.getGamepads`: dead-zone mapping for move/look/sprint; released to zero | Pass |
| Audio scenes / footsteps | Engine state: lobby→match→Royale scene switch; per-character footstep calls incl. Lantern Sprite hover; AudioContext running | Pass |
| Start board | Browser + engine: canvas/texture created; text = maze title + goal; no rules for level 1; unit test checks all 30 mazes × rule sets for coordinates/hints | Pass |
| Map drawer | Browser: 30 worlds, Campaign locks levels 2+ while level 1 is open | Pass |
| Handbook | Browser: lazy modal loads, chapter navigation and quick-ref render | Pass |
| Settings + backup | Browser: Settings opens; backup panel has Download, Copy code, Choose file, Restore; a bad code shows “That backup is not readable JSON.” | Pass |
| Chat safety | Two tabs: report modal opens with contact link; text mute hides the peer message and unmute shows it again | Pass |
| `/privacy`, `/terms` direct URLs | Browser: standalone pages render from the URL with no game canvas | Pass |
| Profanity filter | Unit test: plain, leet (`sh1t`), elided (`f*ck`), clean text untouched; names/chat masked | Pass |
| Backup import | Unit test: round-trip JSON and code; corrupt, wrong-version, oversized and malicious fields rejected/sanitized | Pass |
| Worker multiplayer | `tests/e2eWorker.ts`: connect, squad, chat relay, WebRTC relay, 7-player Royale room, cleanup | Pass |
| Maze catalog | Existing test: 30 unique mazes, valid layouts, BFS reachability, tier rules | Pass |

## Issues found and fixed

- Prep sheet showed squad slots and room code controls in Campaign/Free Play.
- Settings Reset silently set the age group back to 18+.
- Onboarding defaulted to 18+ instead of the most restrictive group.
- Splash/match loading failed when the status endpoint was unreachable (blocked offline solo play).
- Maze spur generator checked swapped x/z neighbours.
- Fullscreen back guard could swallow the next Back press.
- Emote rate limiter was not cleared on disconnect.
- Co-op victory recorded the squad total instead of the local finish time.
- WebAudio spatial chains, expired marker/ping GPU resources and WebRTC metadata leaked.
- Callout hub “Click to send” only closed the wheel.
- “Reconnect Voice” rebuilt healthy peers.
- Cancelled emotes left arms rotated; fox tail was in front; surplus torch lights were not removed.
- Touch look could stick; lobby drag listeners were not cleaned; joystick showed on desktop in Auto mode.
- Briefing countdown restarted on every re-render; callout wheel suppression could stick in solo.
- Reconnect could open a second WebSocket; several UI timers were not cleared.
- Chapter label, sprint speed text, meta description and README/DEPLOYMENT test counts were stale.

## Second pass (owner-requested changes)

| Check | Method | Result |
| --- | --- | --- |
| Starting gate holds players for 3 s, timer at 0, then opens | Live engine measurement: `gateIntroActive` true, `movementFrozen` true, elapsed 0 at 0 s and 1.2 s; after 3 s open amount ~1, frozen false, elapsed starts | Pass |
| Run clock excludes the gate intro | `MatchManager` unit test: `startedAt` is in the future, movement returns null until it passes, then succeeds | Pass |
| Fixed sky/weather per maze | Live engine: `preset` resolves to the same `afternoon` + `light_mist` on repeated calls for maze_013, matching its own weather; catalog test covers determinism | Pass |
| Centred spawn line | Spawn-overlap test for 7 Royale slots still passes | Pass |
| Feature tip appears in lobby on first enable | Browser: enabling Ghost showed the “Ghost Race” tip | Pass |
| Spectate only with more than one player | HUD condition updated; spectator start/next/stop was verified earlier | Pass |
| 10-second pings | Code constant (server and solo); not timed manually | Implemented |
| Victory **Next** button | Browser: after a solo win, “Next: Sandstone Halls” moved the app to the loading screen | Pass |
| Exit beacon stops at the exit | Code: the chime is skipped when exit distance is 0 | Implemented |
| Victory theme | Code: new theme called in solo and on the final multiplayer victory; audio path not listened to in automation | Implemented |
| Daily / Endless first-time tips | Browser: “Endless Mode” and “Daily Challenge” tips appeared in the lobby | Pass |
| Sky/weather controls removed | Browser: no `Time of day` or `Weather` selects remain; rules row still present. Server and settings normalization covered by tests | Pass |
| Speaker first-time tip | Browser: the speaker tip appeared when toggled in a squad room | Pass |
| Shared palace gate | Browser engine check: start gate mirrored at the wall face, door material is the maze wall texture, exit door is `#d4a037` golden, inward swing angles (left +1.477 / right −1.477) | Pass |
| Spawn distance | Script: spawn row is 6 m from the wall face (was 2 m) | Pass |
| “MAZE LOCKED” sign | Browser engine check: depthTest off, renderOrder 9999, scale 6.2×0.78, mounted at y = 8 above the gate | Pass |
| Solo spawn distance | Browser: player at z = −44, wall face −38 → exactly 6 m | Pass |
| Gate countdown | Browser: HUD showed 3 then 2 while the intro ran | Pass |
| Gate seal | Browser: after entering, `startGateSealed` true and the gate target closed; unit test confirms movement back out is blocked | Pass |
| Copy Code button | Browser: created a squad room, clicked Copy Code → button showed “Copied” | Pass |
| Mobile/desktop optimizations | Code-level: canvas `touch-action: none`, passive mouse look, reused per-frame sets, throttled gamepad polling, no redundant bounds/shadow-map work; not profiled on a real device | Implemented |
| Reset Local Progress | Static review found ghost traces were not cleared; `resetGhostTraces()` added and covered by a test | Fixed |
| Button handler scan | Static scan of every `<button>` in `src/**/*.tsx`: no button lacks a handler (flagged ones use pointer handlers by design) | Pass |
| Golden exit door | Material change; not visually inspected in a screenshot | Implemented |

## Third pass (final clean-up)

Re-ran after the fixes above:

| Check | Method | Result |
| --- | --- | --- |
| App + Worker typecheck | `npm run lint` (now with `noUnusedLocals`/`noUnusedParameters`) | Pass |
| Unit/integration suite | `npm test` | 32 passed, 0 failed |
| Production build | `npm run build` | Pass; vendor chunks split (three 561 kB raw / 139 kB gzip, react 210 kB / 66 kB) |
| Worker end-to-end | `wrangler dev` + `tests/e2eWorker.ts` | Pass |
| Copy Code | Browser: created squad room A9V9U5, clicked Copy Code | Button showed “Copied” |
| Backup copy | Browser: Settings → Copy backup code | “Backup code copied.” |
| Performance report copy | Browser: Settings → Copy performance report | “Report copied!” |
| PWA install copy | Browser: Install App → Copy Game Link | Button showed “Link Copied” |
| PWA install dialog focus | Browser: opened dialog | Close button received focus; Tab trap implemented in code (not exercised) |
| Start board / briefing → solo run | Browser: briefing, ENTER THE MAZE | Mode `solo`, gate intro then elapsed clock advances; no console errors |
| Deprecated timer | Browser console after reload | No `THREE.Clock` deprecation warning |
| Legal direct pages | Browser: `/privacy` and `/terms` loaded directly | Pass; Terms shows December 12, 2026 and the device-side age-limit clarification |

Issues found and fixed in this pass:

- Server speed clamp could be defeated by sending more small movement packets; replaced with a refilling travel budget (test updated to move legitimately).
- Distant teammates still ran full body animation and shadow work; added distance LOD while keeping nameplates.
- Copy actions were inconsistent (some lacked a plain-HTTP fallback or error message); unified through one helper.
- PWA copy/download failure text existed but was never rendered.
- Restoring a backup left the old PB ghost trace racing against the restored profile.
- Safari could revoke the backup download URL before the download started.
- The handbook still listed only a subset of maze names with one wrong article.
- Dead imports/fields, a stray `bun.lock`, and an unused `isCurrentVersion` variable.
- Three.js `Clock` deprecation warning and large delta after returning to a hidden tab.

## Fourth pass (player-growth features)

Implemented: invite links/QR/share, result card, rematch, weekly challenge + streak, ghost challenge import/export, trophy cabinet, recap + photo mode, first-win prompt, lobby invite card and Reduce Motion.

| Check | Method | Result |
| --- | --- | --- |
| Invite deep link | Browser: open `/?room=ZXCV12` | Prep sheet opened with the code filled in; URL cleaned |
| Invite sheet + QR | Browser: create room, Invite | QR SVG rendered (395 modules) with the correct room URL |
| Ghost Challenge sheet | Browser: Challenge in prep | Opens, shows “no ghost yet”, import box and file picker |
| Ghost code round-trip | Unit test | Valid code round-trips; garbage/tampered codes rejected |
| Weekly Challenge | Browser: Weekly chip | Selected “Weekly Challenge · 2026-W51” with the first-time tip |
| Weekly streak | Unit test | Same week does not inflate, consecutive week +1, skipped week resets |
| Trophy Cabinet | Unit test | Nothing unlocked at zero; 8 completed + weekly unlocks only the right badges |
| Result card | Browser: finish a run → Share Result | PNG preview generated; Share / Download / Copy Challenge present |
| Recap map | Browser: victory screen | “Your Route” canvas rendered from explored cells only |
| Photo Mode | Browser: Photo Mode | Victory panel hidden; Save Photo / Exit Photo Mode shown |
| Rematch | Server logic reuses `startMatch`; not exercised with 2 browser tabs | Implemented, not end-to-end verified |
| Invite link validation | Unit test | Valid codes normalized; short/HTML/non-string codes rejected |
| `npm run lint` | Typecheck app + Worker | Pass |
| `npm test` | 37 tests | 37 passed, 0 failed |
| `npm run build` | Vite + PWA | Pass (QR loads as a separate 20.6 kB lazy chunk) |

Not implemented in this pass:
- **Host mutators** (no flares / no sprint / heavy fog): these change authoritative movement and marker rules plus the HUD, so they need their own careful server-and-client pass rather than being rushed.
- **Reminders** that fire when the app is closed: that needs push or a service worker; a local-only reminder can only fire while the game is open.

## Fifth pass (post-match room + identity sync)

Implemented: `lobby:returnToRoom` (same room, same code, reset run state, room re-opened to joins), “Back to Squad Room” / “Leave Squad” victory actions, a host Rematch guard while the room is no longer completed, and `lobby:updateIdentity` (rename, colour and character sync to the roster while waiting). Both are quota-neutral: two rare socket events, no storage.

| Check | Method | Result |
| --- | --- | --- |
| Rename/colour/character sync | Unit test | Roster updated for both players; invalid name/colour rejected; mid-run rename rejected |
| Return-to-room reset | Unit test | Status back to `waiting`, same match id/code/maze, ready and exit progress cleared, spawns restored, newcomers can join again, repeated calls safe |
| Socket round-trip | Worker e2e (`tests/e2eWorker.ts`) | Rename broadcast plus return-to-room snapshot reached the other clients through the Worker |
| Two-tab flow | Browser: 2 tabs, completed co-op run | Tab B returned first: tab B and then tab A landed in the same room `TVV55N` (2/4); tab A's Rematch button disappeared once the room reset |
| Rename in room | Browser: tab B profile → `RenamedFox` | Tab A's squad roster showed `RenamedFox` |
| Second run in same room | Browser: B ready, A ENTER MAZE | Both tabs entered a new multiplayer run without reconnecting |
| `npm run lint` | Typecheck app + Worker | Pass |
| `npm test` | 37 tests | 37 passed, 0 failed |
| `npm run build` | Vite + PWA | Pass |

Known limits:
- Renames made during a live run are not pushed to the server; they apply to the next room/run.
- While another player's victory overlay is open, returning to the room updates their roster (and hides Rematch), but they stay on their recap until they press **Back to Squad Room**.
- Rematch itself (the host starting the next run straight from the overlay) was not re-exercised with two tabs in this pass; it shares `startMatch` with the verified second-run flow.

## Sixth pass (project-wide audit)

Re-checked every button, page, redirect, storage module, socket handler and render-loop hot path, then fixed and re-ran the full checks.

| Check | Method | Result |
| --- | --- | --- |
| App + Worker typecheck | `npm run lint` | Pass |
| Unit/integration suite | `npm test` | 39 passed, 0 failed |
| Production build | `npm run build` | Pass (chunk-size warning only) |
| Rematch rollback | Unit test | One connected racer is rejected and the room stays on the victory screen |
| Ping/marker bounds | Unit test | Labels sanitized, out-of-range positions rejected |
| Squad code validation | Unit test | 6-character codes accepted; short, long and HTML codes rejected |

Issues found and fixed in this pass are listed in the `CHANGELOG.md` audit bullet. Not re-run: the browser two-tab flow and the Worker e2e (both passed in the fifth pass; their code paths were not changed except the shared `resetForNextRun`, which the unit test covers).

## Seventh pass (security headers + measured performance)

Added the missing Content-Security-Policy to `public/_headers` (mirrored in `server.ts --prod` for self-hosted builds) and measured the render loop with a repeatable headless benchmark. Full numbers, method and the physical-device checklist are in `PERFORMANCE.md`.

| Check | Method | Result |
| --- | --- | --- |
| App + Worker typecheck | `npm run lint` | Pass |
| Unit/integration suite | `npm test` | 39 passed, 0 failed |
| Production build | `npm run build` | Pass (chunk-size warning only) |
| CSP on Cloudflare assets | `wrangler dev --local`, `HEAD /` | Header present with the expected policy |
| Production page under CSP | `npm run smoke:csp` against `server.ts --prod` | Pass — lobby, WebGL canvas, WebSocket, no violations |
| Render pass under CSP | Development-mode bundle + `smoke:csp` | Pass — 142 draw calls, 17,600 triangles, no violations |
| Render benchmark, 4 viewports × 3 tiers | `npm run perf` | Desktop/laptop 101–119 FPS at scale 1.0; throttled phone profiles 27–73 FPS at 0.55 scale |

Notes:
- Draw calls are nearly identical across Low/Medium/High (124–146), so tier changes mostly buy fill rate, shadow radius and torch lights rather than less CPU submission.
- Heap stayed between 32 MB and 56 MB across all twelve benchmark cells.
- The benchmark uses CPU throttling, not a mobile GPU; no claim is made that the phone rows predict real phone frame rates.

## Eighth pass (abuse hardening + 404 fixes)

Threat-model review of every attacker-reachable entry point (Worker, Durable Object, socket handlers,
validators, client importers, headers, build). Fixed availability/quota abuse first, then platform
hardening. Details and accepted risks are in `SECURITY.md`.

| Check | Method | Result |
| --- | --- | --- |
| App + Worker typecheck | `npm run lint` | Pass |
| Unit/integration suite | `npm test` | 45 passed, 0 failed (5 new security tests + metadata sync) |
| Production build | `npm run build` | Pass (chunk-size warning only) |
| CSP + analytics | `npm run smoke:csp` against `server.ts --prod` | Pass (header present, lobby, WebGL, WebSocket, no violations) |
| `/favicon.ico` + `/robots.txt` | `server.ts --prod` request | 204 and `text/plain` allow-all |
| Per-IP caps, whitelists, gzip cap | New unit tests | Pass |

Not re-run: the full `wrangler dev --local` e2e (worker e2e needs a local Worker run; the Worker path was
type-checked and the shared limits are unit-tested). Real-device and real-NAT voice checks remain in
`PERFORMANCE.md`/Remaining.

## Remaining / not verified

- No viewport-matrix run on physical hardware (tooling limitation above); the emulated matrix in `PERFORMANCE.md` covers rendering, not layout on real screens.
- No real phone test of fullscreen, orientation lock or the Android back button. The physical-device checklist in `PERFORMANCE.md` lists every step still to run.
- Voice media across real NATs cannot be verified here; ICE restart with free STUN is implemented, and TURN is intentionally absent.
- Real mobile GPU cost, thermals and battery drain are unmeasured; `PERFORMANCE.md` records desktop/laptop results and CPU-throttled emulation only.
- The 41×41 and 33×33 mazes were not profiled; the benchmark only loads the default maze geometry.
- The 30 levels are validated automatically and level 1 was launched in the browser, but not each level was played manually.

## Owner questions

- Should the Under-13 age group be the default on first launch, or should the player be forced to pick before continuing? (Currently Under-13 is preselected.)
- For the Play listing, which target age group will you declare?
- Do you want per-room join approval (host accepts each newcomer) added on top of the room code?
