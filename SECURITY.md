# Security policy

Lantern Maze is a free, client-side 3D game with a lightweight multiplayer relay. There are no
accounts, no database and no payments, so there is no customer data or money to steal. The most
realistic abuse is **availability**: flooding the multiplayer relay or burning the free Cloudflare
quota. This document lists what is protected, what is intentionally accepted, and how to report a
problem.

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
- **Abuse handling is per-instance memory.** Limits reset when the Durable Object restarts and there
  is no persistent ban list. Cloudflare's own edge filtering and account controls are the outer layer.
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
- Run `npm run lint`, `npm test`, `npm run build` and `npm audit --omit=dev` before a release.

## Supported versions

Only the current `main` branch is supported. There are no maintained older release lines.
