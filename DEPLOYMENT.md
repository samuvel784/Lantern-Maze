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
```

## Security headers
Cloudflare Pages/Workers serves `public/_headers` with `dist/`, which sets `X-Content-Type-Options`,
`Referrer-Policy`, HSTS, COOP/CORP, `X-Frame-Options`, `Permissions-Policy` and a
`Content-Security-Policy`. The CSP allows same-origin scripts plus the Cloudflare Web Analytics
beacon, same-origin WebSocket connections, and self/data/blob images and media; styles allow inline
because React positions HUD elements with style attributes. The lobby/victory music track lives at
`public/audio/the-perimeter-breach.mp3` and is served same-origin under the existing `media-src 'self' blob:`
rule, so keep that file in `public/audio/` when rebuilding. If you self-host with `server.ts --prod`,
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
1. Open https://www.pwabuilder.com, enter your Worker address, choose Package for Android.
2. Keep orientation landscape (already set in the web manifest) and download the signed package and key.
3. Put the package name and SHA-256 fingerprint into `public/.well-known/assetlinks.json`, run `npm run deploy`, then upload the AAB in Play Console.
Keep the signing key safe: you cannot update the app without it.
