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
Replace both placeholders:
- `REPLACE_WITH_YOUR_ANDROID_PACKAGE_NAME`: the package name you choose in PWABuilder, e.g. `com.yourname.mazethree`
- `REPLACE_WITH_SHA256_FINGERPRINT_FROM_PWABUILDER_OR_PLAY_CONSOLE`: the SHA-256 fingerprint PWABuilder shows for your signing key
  (if Google Play manages signing, copy the app-signing SHA-256 from Play Console > Setup > App signing)
Then run `npm run deploy` and confirm `https://<your-address>/.well-known/assetlinks.json` opens in a browser.

## 4b. Play Store privacy policy URL
After deploying, use `https://<your-address>/privacy` in the Play Console privacy policy field (Terms: `/terms`). The Data Safety, content-rating and PWABuilder answers are written out in `PLAY_STORE_NOTES.md`.

## 5. (Only if you add a custom domain later)
A custom domain pointed at this same Worker is automatically allowed. Only if another website must connect to your server,
add its address to `EXTRA_ALLOWED_ORIGINS` in `wrangler.toml` (comma-separated), then deploy again.

## Quick checks after going live
1. `/health` on your address shows `"status":"ok"`.
2. Open the site on two devices, create a private squad on one, join with the code on the other.
3. Turn on Royale in the lobby, join with 3 or more devices and start: the top banner and the 60-second final countdown appear after the first escape.

## Legal pages (already written into the game)
- Wording lives in `src/legal/legalContent.ts`: terms, privacy, safety, copyright, ownership and contact. Your name and your portfolio link are already set there.
- If you change what the game collects or does (for example you add ads, accounts or analytics), update the Privacy Policy there, and change `TERMS_VERSION` so every player is asked to accept again.
- After adding or updating a library, run `npm run licenses` to refresh the credits and license files.
- Please have the pages reviewed by a lawyer before you publish; I am not a lawyer.
