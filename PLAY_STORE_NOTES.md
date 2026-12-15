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
> • 30 handcrafted campaign mazes across five chapters.
> • Solo, Endless and Daily runs.
> • Relic Hunt: find the hidden marble before you leave.
> • Ghost races: race your own best run or a friend's shared ghost.
> • Maze Royale: up to 7 runners, first to escape wins.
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
2. Campaign map selection showing the 30 levels.
3. In-maze gameplay with lantern light and HUD.
4. Squad room with room code and ready states.
5. Victory/result screen with medal and time.
6. Optional tablet screenshots and a short 30-second gameplay video.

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
| Age group, settings, progress, best times, ghost runs | Device storage only | Remembering your setup and progress |
| Player reports | **Nowhere** — copied to the clipboard by the player | Sent to the developer only if the player chooses |

- No accounts, email, phone, location, contacts, payment data or advertising ID.
- No ads and no in-app purchases.
- Cloudflare Web Analytics is embedded in `index.html` (cookieless, aggregate page views only).
- Matches live in memory only; nothing is written to a database.
- Reports and local chat mutes are never uploaded.

## Permissions

- **Microphone** (`getUserMedia`): requested only when the player turns voice on. If denied, the game continues with text chat and callouts.
- Fullscreen / screen-orientation lock are used through the browser APIs for landscape play (no other device permissions).
- No camera, location, storage-wide or notification permission is requested.

## Data Safety form (suggested answers)

- Does the app collect or share data? **No data is collected by the developer**; live multiplayer data is transient and in memory. If Play treats transient transmission as collection, declare: *Name* and *Other user-generated content* (chat/voice), used for app functionality, not shared with third parties, not retained.
- Data encrypted in transit: **Yes** (HTTPS/WSS; voice is DTLS-SRTP).
- Data deletion request: the player can clear browser/app storage; no account exists.
- Ads: **No**. Purchases: **No**.
- Children: choose the target audience carefully; the app has an Under-13 mode that disables all online features.

## Content rating answers (suggested)

- User-generated text chat: **Yes** (moderated with a local mute, report flow and a basic abuse filter).
- User-to-user voice chat: **Yes** (push-to-enable, can be muted).
- Violence, blood, drugs, gambling, horror imagery, purchases: **No**.
- The game is a first-person maze with fantasy lantern lighting.

## Packaging (PWABuilder)

1. Open https://www.pwabuilder.com and enter the deployed Worker URL.
2. Choose **Package for Android**. Keep the manifest orientation (`landscape`).
3. Download the signed package and keep the signing key safe.
4. Put the package name and SHA-256 fingerprint into `public/.well-known/assetlinks.json`, then redeploy.
5. Upload the AAB in Play Console and fill the forms above.

## Privacy policy URL

Use the public `/privacy` route of the deployed site, e.g. `https://<your-site>/privacy`.
The Terms are at `/terms`. Both render standalone from a URL.

## Manifest / PWA checklist

- `orientation: landscape`, `display: fullscreen` (with standalone fallback).
- Icons: 192, 512 and maskable 512 exist in `public/`.
- The service worker is generated by `vite-plugin-pwa` (`autoUpdate`); a new deploy replaces the cached build on the next launch/reload.
