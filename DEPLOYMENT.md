# Deployment: everything on one free Cloudflare Worker

One address serves both the game files and the multiplayer server. No Vercel, no separate settings.

## First time
1. Create a free Cloudflare account: https://dash.cloudflare.com/sign-up (if it asks for a card, stop and check the plan).
2. In this project folder:
   ```bash
   npm install
   npx wrangler login      # opens your browser once
   npm run deploy          # builds the game and uploads it
   ```
3. It prints your address, like `https://play.<your-subdomain>.workers.dev`. Open it: the game loads.
4. Check the server: `https://play.<your-subdomain>.workers.dev/health` shows `"status":"ok"`.

To update the game later, run `npm run deploy` again.

## Free limits (Cloudflare free plan)
- Game files: static file requests are free and unlimited (up to 20,000 files, 25 MiB each).
- Multiplayer: 100,000 Worker/Durable Object requests per day; incoming game messages count 20 to 1, so about 2 million messages a day.
  Positions are sent 10 times per second. Hitting a limit makes new operations fail until 00:00 UTC (5:30 AM IST); you are not billed.
- `MAX_CONNECTIONS` (default 80 in `wrangler.toml`) caps total sockets. `MAX_CONNECTIONS_PER_IP`
  (default 8) and `MAX_UPGRADES_PER_MINUTE` (default 30) stop one address exhausting the relay, and a
  global circuit breaker sheds floods before the quota is burned.

## Local development
```bash
npm run dev          # game + local multiplayer on http://localhost:3000
npm test             # full test suite including a live multiplayer match, Royale room, jump/lobby/ambient checks and abuse limits
npm run lint         # type check app and Worker
npm run cf:dev       # optional: run the real Cloudflare Worker locally on :8787
npm run test:worker  # optional: end-to-end test against the local Worker
npm run perf         # optional: headless render benchmark (needs `npm run dev`)
npm run smoke:csp    # optional: verify CSP headers, WebGL canvas and WebSocket on a built app
npm run smoke:phase4 # optional (after `npm run build`): verify Phase 4 settings/handbook/atlas/Heritage/Tamil pause and refresh docs/screenshots
```

## Security headers
Cloudflare Pages/Workers serves `public/_headers` with `dist/`, which sets `X-Content-Type-Options`,
`Referrer-Policy`, HSTS, COOP/CORP, `X-Frame-Options`, `Permissions-Policy` and a
`Content-Security-Policy`. The CSP allows same-origin scripts plus the Cloudflare Web Analytics
beacon, same-origin WebSocket connections, and self/data/blob images and media; styles allow inline
because React positions HUD elements with style attributes. The lobby/victory music track lives at
`public/audio/the-perimeter-breach.mp3` and is served same-origin under the existing `media-src 'self' blob:`
rule, so keep that file in `public/audio/` when rebuilding. The production HTML also embeds the
same policy as a meta tag (`APP_CSP` in `vite.config.ts`) because the Capacitor Android asset
server does not apply `_headers`; keep both lists in sync. If you self-host with `server.ts --prod`,
the same headers are applied there. After a deploy, confirm with `npm run smoke:csp` (or `curl -I
https://your-domain/` and look for `content-security-policy`). `/favicon.ico` and `/robots.txt` are
answered directly by the Worker so browsers and crawlers never fall through to the SPA shell.
Performance numbers and the physical-device checklist are in `PERFORMANCE.md`, and the threat model
is in `SECURITY.md`.

## CI and repository security
`.github/workflows/ci.yml` runs type-check, tests, build and a production-dependency audit on every
push. `.github/workflows/codeql.yml` and `.github/dependabot.yml` are ready too. In GitHub, enable
Dependabot alerts/security updates, secret scanning with push protection, CodeQL and branch
protection on `main` (these toggles live in repository settings, not in code).

## Voice chat (free)
Voice is peer-to-peer using free STUN servers (Cloudflare and Google). On very strict networks a voice link may fail;
the game then shows a notice and text chat plus quick callouts keep working. No paid relay (TURN) is used.

## Store listing pages
- Privacy policy URL: `https://<your-address>/privacy`
- Terms URL: `https://<your-address>/terms`
Both render directly from the URL (and the Worker's SPA fallback serves them). Details for the Play Console forms are in `PLAY_STORE_NOTES.md`.

## Android app (free)
The repository contains a Capacitor 9 Android wrapper in `android/`: the same shared source and
the same packaged `dist/` assets, with no development server URL. Setup, synchronization,
Android Studio import, APK/AAB generation and signing are documented in
`ANDROID_STUDIO_SETUP.md`. The Android release build reads signing credentials from the
gitignored `android/keystore.properties`; never commit the keystore or passwords. A TWA/Bubblewrap
build remains a valid alternative; the comparison table and Play Console answers stay in
`PLAY_STORE_NOTES.md`.

The Android app connects to the deployed Worker from the `https://localhost` origin, so keep
`EXTRA_ALLOWED_ORIGINS = "https://localhost"` in `wrangler.toml` when deploying. The app is also
still an installable PWA (landscape, fullscreen, service worker).

The browser game serves the signed release APK at
`/downloads/lantern-maze-<version>.apk` (from `public/downloads/`, copied into `dist/` by
`npm run build`) so **Settings → Install App → Download this game (APK)** downloads it directly.
After rebuilding the Android release, run `npm run android:publish-apk` and redeploy. The APK
is intentionally excluded from the Android WebView assets by `npm run android:sync`.

`public/.well-known/assetlinks.json` now contains the permanent package name
`com.vurka.lanternmaze` and the current release upload-key SHA-256 (only needed for Android App
Links, not for the app to run). If Play App Signing re-signs the app, update it with the Play
app-signing certificate SHA-256 from Play Console and redeploy. Back up the signing key offline:
you cannot update the app without it (or a Play App Signing reset).
