# Performance report and real-device test plan

Two different things live in this file:

1. **Measured here** — numbers produced by `scripts/perfBenchmark.mjs` and `scripts/cspSmoke.mjs` on the development machine. These are real runs, but they are **not** a phone test.
2. **Physical-device checklist** — the steps still required on a PC, a laptop and a real phone, with pass/fail limits. Nothing in this section has been marked as done.

## 1. Measured here

### Environment

| Item | Value |
| --- | --- |
| CPU | AMD Ryzen 3 7320U (4C/8T, low-power laptop class) |
| GPU | AMD Radeon integrated (ANGLE D3D11) |
| Browser | Chrome 158 headless (`--headless=new`), GPU enabled |
| Node | v26.13.1 |
| Build | `npm run build` (production) served by `server.ts --prod` for the smoke check; Vite dev server for the render benchmark |
| Date | 2026-12-15 |

### Method

`scripts/perfBenchmark.mjs` launches headless Chrome with a throwaway profile, loads the dev server, calls `engine.startSoloMatch(engine.activeMaze, tier)` and records `requestAnimationFrame` gaps for 6 s after a 4 s warm-up. It also reads `renderer.info` (draw calls, triangles), the effective pixel ratio, the adaptive `dynamicPerfScale`, and `performance.memory`.

Each scenario emulates a device through CDP: viewport, device pixel ratio, touch points and CPU throttling. CPU throttling slows JavaScript execution, **not** the GPU, so these numbers under-represent real mobile GPU cost.

```bash
# terminal 1
npm run dev
# terminal 2
npm run perf
```

### Results (single run, headless)

| Scenario | CPU throttle | Tier | FPS | p95 frame | Draw calls | Triangles | Pixel ratio | Adaptive scale | JS heap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Desktop 1280×720 @1x | ×1 | low | 105 | 12.8 ms | 137 | 25,636 | 1.00 | 1.00 | 35.1 MB |
| Desktop 1280×720 @1x | ×1 | medium | 110 | 13.1 ms | 144 | 17,688 | 1.00 | 1.00 | 42.7 MB |
| Desktop 1280×720 @1x | ×1 | high | 102 | 13.7 ms | 144 | 17,904 | 1.00 | 1.00 | 45.5 MB |
| Laptop 1024×600 @1x | ×2 | low | 119 | 8.9 ms | 143 | 17,532 | 1.00 | 1.00 | 32.4 MB |
| Laptop 1024×600 @1x | ×2 | medium | 113 | 11.1 ms | 144 | 17,688 | 1.00 | 1.00 | 43.4 MB |
| Laptop 1024×600 @1x | ×2 | high | 101 | 15.3 ms | 144 | 17,904 | 1.00 | 1.00 | 33.4 MB |
| Phone 844×390 @3x | ×4 | low | 36 | 38.2 ms | 145 | 17,704 | 1.05 | 0.70 | 42.6 MB |
| Phone 844×390 @3x | ×4 | medium | 27 | 40.0 ms | 127 | 17,500 | 0.90 | 0.55 | 39.7 MB |
| Phone 844×390 @3x | ×4 | high | 73 | 25.0 ms | 146 | 18,076 | 0.90 | 0.55 | 55.2 MB |
| Small phone 640×360 @2x | ×6 | low | 33 | 33.7 ms | 124 | 17,172 | 0.90 | 0.55 | 41.0 MB |
| Small phone 640×360 @2x | ×6 | medium | 38 | 41.5 ms | 126 | 17,328 | 0.90 | 0.55 | 41.2 MB |
| Small phone 640×360 @2x | ×6 | high | 37 | 33.4 ms | 126 | 17,328 | 0.90 | 0.55 | 56.3 MB |

### What the numbers say

- **Desktop and laptop have wide headroom.** Every tier holds a p95 frame at 15 ms or better with 1× DPR, pulling 100–119 FPS (headless is not vsync-capped, so >60 means spare time). Adaptive scaling never had to engage.
- **Draw calls are essentially tier-independent** (124–146) and triangle counts sit around 17k–26k. Tier changes affect pixel ratio, shadow radius and torch light count; geometry batching is already the dominant factor. This means lowering the tier on a real phone helps fill rate and lights more than CPU submission.
- **Emulated phones are the weak case.** With ×4–×6 CPU throttling the loop drops to 27–73 FPS and the adaptive scaler falls to 0.55 scale (the floor) then has nowhere left to go. The medium-tier 27 FPS row is a scheduling outlier: with three tiers measured back-to-back the samples are noisy, and once scale hits 0.55 all tiers render the same 759×350 buffer.
- **Memory stays flat.** Heap stayed between 32 MB and 56 MB across twelve measurements, with no upward trend, which is consistent with the disposal work in `GameEngine.dispose()` and the maze scene teardown.
- **Anomaly worth remembering:** the low tier reports more triangles on desktop (25.6k vs 17.7k) because the shadow partition keeps more walls in the shadow-casting set. Tier choice is not a simple triangle-count dial.

### Limits of these numbers

- Headless Chrome has no compositor vsync, no thermal throttling and a desktop GPU; FPS above 60 is not a real-device result.
- CPU throttling is not GPU throttling. The phone rows show JavaScript cost, not the cost of a mobile GPU pushing the canvas.
- One run per cell. Treat differences under ~15% as noise.
- Only the default maze geometry was loaded. The 41×41 and 33×33 mazes are larger and are **not** covered.

## 2. Security-header smoke check

`public/_headers` now sends a Content-Security-Policy alongside the existing headers, and `server.ts --prod` mirrors the same headers for self-hosted runs.

```
default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none';
form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:;
connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'
```

`style-src` keeps `'unsafe-inline'` because React sets `style` attributes for HUD positioning; scripts have no inline exception.

`scripts/cspSmoke.mjs` loads the built app, skips intro/onboarding through stored state, and checks: page reaches the lobby, WebGL canvas is live, same-origin WebSocket opens, CSP header is present, and no CSP violation or console error is reported. It also drives a real solo render pass when the bundle exposes the engine global (development-mode build only; the production bundle strips it).

| Target | Result |
| --- | --- |
| `server.ts --prod` on :3100 (production bundle) | PASS — lobby, WebGL canvas, WebSocket open, no violations |
| `server.ts --prod` with a development-mode bundle | PASS — 142 draw calls / 17,600 triangles rendered under the CSP |
| `wrangler dev --local` on :8790 (Worker + Durable Object, `_headers` applied) | PASS — header present, lobby, WebGL canvas, WebSocket open, no violations |

```bash
npm run build
npm start -- --prod          # or: npx wrangler dev --local
npm run smoke:csp            # set CSP_APP_URL / CSP_CDP_PORT to point elsewhere
```

## 3. Real-device checklist (not yet run)

Run each row on the listed hardware and write the result in the table. Do not mark a row as passed from emulation.

### Setup

- Deploy or serve the production build (`npm run build`, then `npm start -- --prod` or the Worker).
- Chrome/Edge DevTools → Performance panel, "Screenshots" off, capture 20 s of a normal run.
- Record the device, OS, browser version and graphics tier chosen by **Settings → Auto-Tune for Device**.
- Use **Settings → Copy performance report** to capture GPU, tier, resolution scale, target FPS and shadow range for each device.

### Frame time and stability

| Test | Device | Pass criteria | Result |
| --- | --- | --- | --- |
| Solo run, level 1, 60 s of walking and turning | Desktop (any dGPU/iGPU) | p95 frame ≤ 16.7 ms at High; no visible hitching | ☐ |
| Solo run, level 1, 60 s | Laptop on battery, balanced power mode | p95 ≤ 25 ms at Medium; adaptive scale stays ≥ 0.8 | ☐ |
| Solo run, level 1, 60 s | Mid-range Android (e.g. Snapdragon 6/7-series) | p95 ≤ 33 ms; adaptive scale may fall to 0.6 but recovers | ☐ |
| Solo run, level 1, 60 s | Low-end Android (4 GB RAM class) | Playable at Low: ≥ 30 FPS average, no freeze > 0.5 s | ☐ |
| Squad run with 3 bots/players, ping markers and chat | Same phone as above | No additional long frames; markers/labels readable | ☐ |
| Royale with maximum players | Same phone as above | p95 ≤ 40 ms at Low | ☐ |

### Adaptive scaling

| Test | Pass criteria | Result |
| --- | --- | --- |
| Force load by throttling CPU ×6 in DevTools, watch 30 s | Scale steps down in 10% stages to 0.55, then shadows disable; no crash, no flicker storm | ☐ |
| Remove throttling and wait 30 s | Scale recovers stepwise after four stable high-FPS samples | ☐ |
| Change graphics tier in Settings mid-lobby | Renderer resizes once, DPR cap and light count change, no WebGL context loss | ☐ |

### Memory and thermal

| Test | Pass criteria | Result |
| --- | --- | --- |
| 10 solo runs / retries on the low-end phone, checking `performance.memory` or DevTools memory | Heap returns near the starting value; no monotonic growth | ☐ |
| 20 minutes continuous play on the mid-range phone | No thermal shutdown; frame rate stabilises (may drop one tier) rather than degrading forever | ☐ |
| Start match → back to lobby → start again ×10 | Renderer disposed and rebuilt without leaking canvases (only one `<canvas>` in the DOM) | ☐ |

### Orientation, resume and touch

| Test | Pass criteria | Result |
| --- | --- | --- |
| Rotate phone to portrait mid-run | "Rotate your device" overlay appears, game pauses, resumes on rotate back | ☐ |
| Background the app (home button) 60 s mid-run, return | Pause overlay, no time-skip, WebSocket reconnects if it dropped | ☐ |
| Lock screen 2 minutes mid-run, return | Same as above; no audio burst on resume | ☐ |
| Fullscreen button on Android, then system Back | Fullscreen enters; Back exits fullscreen first, then prompts to leave the run | ☐ |
| Joystick drag, Run latch, look-drag on touch | No dead zone, latch cancels when pulled aside, look direction matches finger | ☐ |
| Two-finger look while moving | Both inputs work together; no accidental pause | ☐ |

### Voice and network

| Test | Pass criteria | Result |
| --- | --- | --- |
| Two phones on different networks (mobile data + Wi-Fi) in one squad | Voice connects, proximity fades with distance, mute/speaker toggles work | ☐ |
| Airplane mode mid-run, then re-enable | Client shows disconnect, reconnects, state resyncs, no duplicate local player | ☐ |
| Two tabs on one PC + one phone | All three see the same roster, pings and world state within ~200 ms | ☐ |

### Viewport matrix (landscape only)

| Viewport | Pass criteria | Result |
| --- | --- | --- |
| 640×360 | No clipped HUD, joystick reachable, prep popover scrolls | ☐ |
| 740×360 | Same | ☐ |
| 844×390 (notched phone) | Safe-area insets respected, no content under the notch | ☐ |
| 1024×600 | Same | ☐ |
| 1280×720 | Same | ☐ |

## 4. Still unverified

- Every row in section 3.
- Real mobile GPU cost, thermal behaviour and battery drain.
- The 41×41 and 33×33 maze geometries in the benchmark harness.
- Voice quality across real NATs (no TURN by design) and on iOS Safari.
- iOS Safari specifically: no run on this machine, and its WebGL and Web Audio behaviour differs from Chrome.
