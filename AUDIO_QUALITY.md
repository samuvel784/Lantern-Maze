# Audio quality review (Phase 3)

Decision: **keep both bundled music tracks at 192 kbps stereo 44.1 kHz MP3**. No audio asset was re-encoded or replaced.

## Why this was measured

The Phase 3 plan asked for an audio quality comparison instead of blindly dropping the tracks to 96 kbps to save bytes. Both shipped tracks are already 192 kbps MP3s:

| Track | File | Duration | Source size |
| --- | --- | --- | --- |
| Lobby loop | `public/audio/the-perimeter-breach.mp3` | 178.00 s | 4,279,729 bytes (4.08 MiB) |
| Victory sting | `public/audio/victory.mp3` | 62.77 s | 1,514,302 bytes (1.44 MiB) |

Audio is loaded on demand from `/audio/` and is excluded from the service-worker precache (`vite.config.ts` precaches `js,css,ico,png,svg,woff,woff2` only), so these files do not add to the install payload.

## Method

On 2026-12-18, with local ffmpeg 9.1 (`libmp3lame`), each track was transcoded to temporary copies at 96, 128, 160 and 192 kbps CBR. Each candidate was decoded and subtracted sample-for-sample from the decoded original; the RMS of the residual was compared with the RMS of the original to get residual SNR (higher is better). **The 192 kbps row is a re-encode of the original, not the shipped file**: it is a baseline for one round of codec generation loss.

This is an objective signal comparison, not a listening test (no PEAQ / ITU-R BS.1770 perceptual model or human panel).

## Results

### `the-perimeter-breach.mp3`

| Candidate | Size | Saved vs 192 | Residual SNR (combined) | Delta vs 192 re-encode |
| --- | --- | --- | --- | --- |
| 96 kbps | 2,136,652 bytes (2.04 MiB) | 2.04 MiB (50.1%) | 18.12 dB | -7.33 dB |
| 128 kbps | 2,848,853 bytes (2.72 MiB) | 1.36 MiB (33.4%) | 19.97 dB | -5.48 dB |
| 160 kbps | 3,561,057 bytes (3.40 MiB) | 0.69 MiB (16.8%) | 21.95 dB | -3.50 dB |
| 192 kbps (re-encode baseline) | 4,273,258 bytes (4.08 MiB) | 0 | 25.45 dB | - |

### `victory.mp3`

| Candidate | Size | Saved vs 192 | Residual SNR (combined) | Delta vs 192 re-encode |
| --- | --- | --- | --- | --- |
| 96 kbps | 753,938 bytes (0.72 MiB) | 0.72 MiB (50.2%) | 18.01 dB | -7.52 dB |
| 128 kbps | 1,005,235 bytes (0.96 MiB) | 0.49 MiB (33.6%) | 20.03 dB | -5.50 dB |
| 160 kbps | 1,256,534 bytes (1.20 MiB) | 0.25 MiB (17.0%) | 21.95 dB | -3.58 dB |
| 192 kbps (re-encode baseline) | 1,507,831 bytes (1.44 MiB) | 0 | 25.53 dB | - |

## Reading the numbers

- **96 kbps halves the download but loses about 7.3-7.5 dB of SNR against the single re-encode baseline**, with a much larger error floor than either 128 or 160 kbps. Saving 2.77 MiB across both tracks is not worth shipping the weakest quality tier without a real listening test.
- **128 kbps saves about 1.85 MiB total (33%)** but is still roughly 5.5 dB below the 192 kbps re-encode baseline.
- **160 kbps saves about 0.93 MiB total (17%)** and sits roughly 3.5 dB below the re-encode baseline. It is the most defensible smaller option if mobile data later becomes a priority.
- **Keeping the shipped 192 kbps files costs the most bytes but is the only option with zero additional generation loss.** They are lazy-loaded, not part of the PWA precache, and are cached after the first play.

Revisit only with a blind listening comparison on a real phone and headphones. If a change is then justified, 160 kbps is the first candidate to test; 96 kbps is not recommended on these measurements.
