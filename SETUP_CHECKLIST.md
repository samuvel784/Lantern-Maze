# Real values to place in the project

The game itself needs no keys or accounts. Only these are yours to fill in.

## 0. Renaming to Lantern Maze (do once)
1. Cloudflare dashboard > Workers & Pages > click **Change** next to "Your subdomain" and enter `lantern-maze`.
2. Run `npm run deploy`. Your game address becomes `https://play.lantern-maze.workers.dev`.
3. Optional clean-up: delete the old test Worker named `maze-three` (Workers & Pages > maze-three > Settings > Delete).

## 1. Deploy (no value to type)
`npx wrangler login`, then `npm run deploy`. Your site is the address it prints:
`https://play.<your-subdomain>.workers.dev`

## 2. (Optional) Site name  ->  `wrangler.toml`
Line: `name = "play"`. The name becomes the first part of your address. Change it before the first deploy if you want another.
If your final address is not `https://play.lantern-maze.workers.dev`, update `WEBSITE_URL` in
`src/legal/legalContent.ts` and the canonical / `og:url` / `og:image` / JSON-LD URLs in `index.html`.

## 3. Cloudflare Web Analytics (already on)

The analytics beacon is embedded in `index.html` with the project token, so no build-time secret is
needed. To use a different Cloudflare Web Analytics site, replace the `token` value in that
`data-cf-beacon` attribute and run `npm run deploy`. The CSP already allows the Cloudflare
analytics host.

## 4. Android app identity  ->  `public/.well-known/assetlinks.json`
`assetlinks.json` is Digital Asset Links for verified **Android App Links** (used by a Trusted Web
Activity / PWABuilder / Bubblewrap wrapper or the Capacitor app so installed apps can open links in
your Worker without a browser bar). It is **not** required for an ordinary Google Play listing or
for the app to run.

Current values:
- package name: `com.vurka.lanternmaze` (permanent Capacitor application ID)
- SHA-256: the release upload-key certificate fingerprint (`9A:40:C4:...:84:12`)

If Google Play manages signing, add the Play Console > Setup > App signing > app signing key
certificate SHA-256 after the first upload (keep the upload key fingerprint too if you install
locally built upload APKs/AABs). Then run `npm run deploy` and confirm
`https://play.lantern-maze.workers.dev/.well-known/assetlinks.json` shows the values.

The Android Capacitor project, branded launcher icon/splash screens and signed local APK/AAB
(target API 37) are in the repository; physical-device testing and Play upload remain owner steps.

## 4a. Moderation queue secret (Phase 2 reports)
Player reports are stored in the `GameHub` Durable Object's SQLite-backed storage for up to 30 days
(cap 200 reports, oldest dropped first). Moderators read/update them through the Worker:
- `GET /moderation/reports?status=open|reviewed|actioned|dismissed&limit=...`
- `GET /moderation/reports/<reportId>`
- `POST` or `PATCH /moderation/reports/<reportId>` with JSON `{ "status": "...", "moderatorNote": "..." }`
- `DELETE /moderation/reports/<reportId>`

Create a long random secret and set it as a Worker secret (never commit it or put it in `wrangler.toml`):
`npx wrangler secret put REPORT_ADMIN_TOKEN`
Send it as `Authorization: Bearer <token>` on every moderation request. Without the secret configured
the routes return `503`; a wrong/missing bearer token returns `401`. Responses are `Cache-Control:
no-store`. Rotate the token by running `wrangler secret put` again. The free plan still applies: keep
the Durable Object class on `new_sqlite_classes` and keep retention/caps in code.

## 4b. Play Store privacy policy URL
After deploying, use `https://<your-address>/privacy` in the Play Console privacy policy field (Terms: `/terms`). The Data Safety, content-rating and PWABuilder answers are written out in `PLAY_STORE_NOTES.md`.

## 5. (Only if you add a custom domain later)
A custom domain pointed at this same Worker is automatically allowed. Only if another website must connect to your server,
add its address to `EXTRA_ALLOWED_ORIGINS` in `wrangler.toml` (comma-separated), then deploy again.

## 6. Licence choice (pending owner decision)
No `LICENSE` file is added yet. The project owner still needs to choose a licence (for example
proprietary/all-rights-reserved or an open-source licence such as MIT or Apache-2.0) before a public
source release or Play submission. The choice also affects the "Ownership & Credits" wording in
`src/legal/legalContent.ts`; if you change the legal text, bump `TERMS_VERSION` so players are
asked to accept again. Do not invent a licence or copy a copyright holder's terms.

## Quick checks after going live
1. `/health` on your address shows `"status":"ok"`.
2. Open the site on two devices, create a private squad on one, join with the code on the other.
3. Turn on Royale in the lobby, join with 3 or more devices and start: the top banner and the 60-second final countdown appear after the first escape.

## Legal pages (already written into the game)
- Wording lives in `src/legal/legalContent.ts`: terms, privacy, safety, copyright, ownership and contact. Your name and your portfolio link are already set there.
- If you change what the game collects or does (for example you add ads, accounts or analytics), update the Privacy Policy there, and change `TERMS_VERSION` so every player is asked to accept again.
- After adding or updating a library, run `npm run licenses` to refresh the credits and license files.
- Please have the pages reviewed by a lawyer before you publish; I am not a lawyer.
