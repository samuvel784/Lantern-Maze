# Security policy

Lantern Maze is a free, client-side 3D game with a lightweight multiplayer relay. There are no
accounts and no payments; the only durable server-side data is the capped, 30-day player report queue
described below, so there is no customer data or money to steal. The most realistic abuse is
**availability**: flooding the multiplayer relay or burning the free Cloudflare quota. This document
lists what is protected, what is intentionally accepted, and how to report a problem.

## Reporting a vulnerability

- Open a private report through GitHub Security Advisories on this repository (Security →
  Advisories → Report a vulnerability), or
- use the contact link shown on the in-game Legal page.

Please include steps to reproduce and the browser/device you used. Do not publish a working exploit
before it has been reviewed. This is a hobby project maintained by one person; expect a best-effort
reply rather than a paid bounty.

## What the server enforces

- **No client authority.** Player identity is the server-assigned socket id. Movement is validated
  against maze collision, a speed clamp and a travel budget, so a modified client cannot teleport or
  finish without walking the maze.
- **Lobby rules.** Only the host can start, change settings or kick; config changes are ignored once
  a run starts. Team names/colours/characters are validated and cannot change mid-run.
- **Input whitelists.** Display names, chat, ping labels, room codes, procedural maze parameters and
  WebRTC signalling payloads are sanitized or type/size checked before use.
- **Rate limits and caps.** Per-socket limits cover chat, calls, movement, lobby actions and voice
  state. A per-IP concurrent connection cap and upgrade budget stop one address from exhausting the
  server, and a global circuit breaker sheds traffic before the free quota is burned. Frame size and
  per-socket frame rate are capped.
- **Room and generation budgets.** Active rooms, room creation and procedural maze generation are
  capped; generated mazes are cached and seeds/sizes/difficulties/themes are whitelisted.
- **Player reports and moderation.** `moderation:reportPlayer` is rate-limited (4 per minute per
  client), only accepts a same-room target, strips control/invisible/HTML characters, and stores a
  structured report in the `GameHub` Durable Object (SQLite backend). Reports contain no IP address,
  socket id, chat history or voice audio; they expire after 30 days and are capped at 200 (oldest
  dropped first). The local profile id (`EXP-[A-Z0-9]{4,16}`) is a random, non-authenticating label,
  never trusted as identity for kicks/bans. Moderation HTTP routes require a constant-time bearer
  check against the `REPORT_ADMIN_TOKEN` Worker secret, fail closed with `503` when unset, and send
  `Cache-Control: no-store` / `nosniff`. Blocked players are remembered only on the player's device
  (and in their own backup); blocking tears down voice/WebRTC signalling to that peer.
- **Transport/headers.** WebSocket origins are allowlisted, responses carry `nosniff`,
  `Referrer-Policy`, HSTS, COOP/CORP, `X-Frame-Options`, a restrictive `Permissions-Policy` and a
  CSP that only permits same-origin code plus the Cloudflare Web Analytics beacon.
- **Local data stays local.** Progress, ghosts, settings and result cards live in `localStorage`;
  imports are parsed as untrusted data, sanitized, size-capped, and gzip codes are decompression-capped.

## Accepted risks (by design)

- **No authentication or anti-bot.** Anyone with a room code can join. In the waiting room the host can
  kick a player; the ban is tied to the client session (and socket) for the lifetime of the running
  Durable Object, so a reconnect with the same tab session cannot rejoin. Because there are no accounts,
  a different browser/tab gets a new identity and can try the code again. Do not treat a squad room as private.
- **Modified clients can read the maze.** The maze geometry is generated in the browser, so a
  determined player can reveal the exit locally. The server still enforces movement and exit checks;
  nothing competitive or paid depends on hiding it.
- **Local progress can be edited.** There is no ranking, currency or reward server-side.
- **Peer-to-peer voice reveals your IP to squad mates.** This is inherent to free STUN-only WebRTC
  and is described in the Privacy page. TURN relaying would require a paid service and is not used.
- **Abuse handling is per-instance memory for live rooms.** Kick/ban and rate limits reset when the
  Durable Object restarts and there is no global ban list. Player reports are the only persistent
  moderation data (30-day retention, 200-report cap) and are visible only with the admin secret.
  Cloudflare's own edge filtering and account controls are the outer layer.
- **Blocking is client-side.** A block hides a player's chat, callouts, emotes and voice on the device
  that applied it and tears down direct voice signalling; it cannot stop a determined blocked player
  from joining a room with a new session, and the other player is not notified. Use host kick for
  room-level removal.
- **Analytics is aggregate.** Cloudflare Web Analytics is cookieless and does not identify players.
- **Build-tool advisories do not ship.** `npm audit --omit=dev` reports 0 vulnerabilities. `npm audit`
  currently lists moderate advisories in `vite-plugin-pwa`'s build chain (`workbox-build` → `glob` →
  `minimatch`); those packages never reach players, and Dependabot tracks updates. Forcing the only
  offered fix would downgrade `vite-plugin-pwa` to a breaking major for no runtime benefit.

## Deploying safely

- Serve over HTTPS only (Cloudflare "Always Use HTTPS") so HSTS and WebSockets work as intended.
- Protect the Cloudflare account with 2FA. Use a scoped API token for `wrangler deploy`, never a
  global key, and never commit tokens or `.env` files.
- Keep `MAX_CONNECTIONS`, `MAX_CONNECTIONS_PER_IP` and `MAX_UPGRADES_PER_MINUTE` in `wrangler.toml`
  at values you can afford on the free plan.
- Enable GitHub Dependabot alerts, security updates, secret scanning with push protection, CodeQL and
  branch protection on `main` (the workflow files in `.github/` are ready).
- Set `REPORT_ADMIN_TOKEN` with `npx wrangler secret put REPORT_ADMIN_TOKEN` using a long random value,
  never commit it, and rotate it if a device is lost. Without it the moderation routes stay disabled.
- Run `npm run lint`, `npm test`, `npm run build` and `npm audit --omit=dev` before a release.

## Supported versions

Only the current `main` branch is supported. There are no maintained older release lines.
