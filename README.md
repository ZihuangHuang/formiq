# FormIQ · 动作回看

A mobile-first web app (PWA) in Simplified Chinese, with English available, that analyses short exercise videos **on the device**: squat (深蹲), push-up (俯卧撑) and dumbbell curl (哑铃弯举).

It counts reps with timestamps and measures joint angles, range of motion, timing and angular speed. Front-view clips get a left/right comparison. Each rep can be replayed in slow motion with an overlay, and two saved sessions can be compared side by side.

It needs no account or install. Video, pose data and history never leave the phone.

Quick start for the person using it: [爸爸使用指南.md](爸爸使用指南.md). Test evidence: [ACCEPTANCE.md](ACCEPTANCE.md).

## Run it

Requires Node 22.22+ or 24.15+.

```bash
npm ci
npm run setup:assets   # copies the pinned MediaPipe WASM, downloads the pose model once, verifies SHA-256
npm run dev            # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run typecheck` | `tsc -b` |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit tests (engine, geometry, storage, privacy guard, i18n, compare maps, sampling coverage) |
| `npm run build` | Checks the assets, type-checks, writes the production build to `dist/` and generates `dist/sw.js` |
| `npm run preview` | Serves `dist/` at http://localhost:4173 |
| `npm run test:e2e` | Playwright tests against the production build in Chrome. They use the real test clips when present. |
| `node scripts/eval-real.mjs` | Real-video accuracy check against `test-footage/annotations.json`; needs the dev server running |

The real-video tests need the four public-domain clips; see [test-footage/README.md](test-footage/README.md). Clips are git-ignored and never deployed.

## Deploy

`dist/` is a fully static site that works from any sub-path (`base: './'`). Any HTTPS static host works.

**Live:** https://zihuanghuang.github.io/formiq/ (QR code: [release/FormIQ-QR.png](release/FormIQ-QR.png); check it with `node scripts/verify-deploy.mjs https://zihuanghuang.github.io/formiq/`).

This repository deploys to **GitHub Pages** through [.github/workflows/deploy.yml](.github/workflows/deploy.yml) on every push to `main`. The workflow:

1. runs `npm ci`, `setup:assets`, typecheck, lint, unit tests and the build;
2. writes the real Pages address into `dist/app-config.json` as `canonicalUrl`;
3. checks that no video files are in the build;
4. publishes.

### Mainland China

- `*.github.io` is usually reachable from mainland China but can be slow or blocked; this deployment has **not** been verified from there.
- The runtime is gzipped by GitHub Pages: about 9.5 MB on first use. Stalled or cut-off downloads are retried automatically.
- After one analysis the app is cached and works offline, so the home-screen app keeps working even when the site is unreachable.
- A mainland host (for example object storage behind a domain with ICP filing) needs a paid account and a filed domain. The build works there unchanged: upload `dist/` and set `canonicalUrl`.

### Share link and QR code

The in-app "分享给家人" sheet only shows a link and QR code when `app-config.json` holds a public `https://` address. It refuses localhost, LAN/IP addresses, `.local` and `.test` hosts, credentials, query strings and fragments. Until then it shows "上线后即可分享链接".

To host somewhere else:

1. Build with `npm run build`.
2. Put the final address in `dist/app-config.json` as `{"canonicalUrl": "https://your.host/path/"}`.
3. Upload `dist/`.
4. Open the site, then 分享给家人 → 保存二维码. Scan the saved image and confirm it opens that address.

## How it works

- **Pose detection:** MediaPipe Pose Landmarker Lite (float16, `@mediapipe/tasks-vision` 1.4.0).
  - The model and WASM are self-hosted, pinned and checksum-verified, under `public/models` and `public/vendor`.
  - It runs in a Web Worker on the GPU, falling back to the CPU, then to the main thread.
  - The library has a built-in usage logger; it is blocked by a same-origin network guard and by the CSP `connect-src 'self'`.
- **Sampling** (`src/pose/sampler.ts`):
  - Decodes frames in media-time order at 12–20 samples/s, using `requestVideoFrameCallback` media times.
  - Pauses while the page is hidden.
  - Refills any stretch that playback skipped by seeking.
  - Scene cuts are detected afterwards from 32×18 grayscale thumbnails.
- **Engine** (`src/engine/`, pure and deterministic):
  - Tracking that never counts across cuts, gaps or changes of person.
  - Joint angles in pixel space: `atan2(|cross|, dot)`.
  - Median smoothing, then a hysteresis state machine with these thresholds:
    - squat 150→110→150°
    - push-up 150→105→150°
    - curl 145→70→145°
  - Plausibility checks: hip drop, hands planted, wrist above elbow.
  - Per-arm curl counting with bilateral merging.
  - Front-view symmetry.
  - Observations only from evidence: median/MAD, at least 4 reps.
- **App:** React 19 + TypeScript, Vite.
  - IndexedDB stores history; saving the video is optional.
  - A generated service worker caches the versioned app shell and model, and never caches user media.
  - Mandarin voice prompts use on-device `speechSynthesis` voices only.

## Privacy

- No analytics, remote fonts, CDNs or uploads.
- The only network requests are the app's own static files on its host. As with any website, the host sees ordinary page requests.
- Personal media is never put in the service-worker cache.
- Records live in the current browser profile; clearing browser data removes them.

## Licences

The app source is Apache-2.0. Third-party notices are generated by `scripts/licenses.mjs` into `public/LICENSES.txt`, which is linked from Settings. They cover:

- MediaPipe Tasks Vision (Apache-2.0, with its NOTICE);
- the Pose Landmarker model, which is published by Google under Apache-2.0 (see its model card);
- React, react-dom and scheduler (MIT);
- qrcode and dijkstrajs (MIT).

The test clips are U.S. government works in the public domain, from DVIDS.
