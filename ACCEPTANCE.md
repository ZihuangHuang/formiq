# Acceptance matrix

Status: **PASS**, **FAIL**, **BLOCKED** or **UNTESTED**.

Environment for local checks: Apple M2 Mac, Google Chrome via Playwright 1.66, phone-sized viewports (390×844 at DPR 2, touch on). Emulated viewports are **not** real-device tests. Real devices are listed separately below, and none have been tested yet.

Evidence files are in [docs/evidence/](docs/evidence/):
- `unit.json`: Vitest
- `e2e.json`: Playwright
- `real-video-eval.json`: real clips
- `deploy-verification.json`: live site

## Build and tooling

| Check | Status | Evidence |
|---|---|---|
| Clean install (`npm ci`), typecheck, lint, unit tests, production build | PASS | GitHub Actions run on push to `main` (build job), and locally |
| Unit tests | PASS | 61/61 (`unit.json`) |
| Browser tests against the production build | PASS | 20/20 (`e2e.json`) |
| Production output: model, WASM, worker, manifest, icons and service worker are served | PASS | `deploy-verification.json` (live site); offline e2e test |
| Dev-only pages and test footage are kept out of `dist/` | PASS | CI step "Check the build contains no test footage" |

## Motion analysis: unit tests on synthetic traces

These are generated pose traces, not real video. They test the logic only.

| Case | Status |
|---|---|
| 0°, 90° and 180° angles; zero-length and non-finite limbs; non-square frames (pixel space) | PASS |
| Three complete reps for each exercise, with ordered timestamps | PASS |
| Partial start, unfinished end, shallow cycles (sent to review, not counted) | PASS |
| Threshold jitter (hysteresis), long pause at the bottom, pauses at the top | PASS |
| Dropped frames; a long gap at the bottom breaks the rep; occlusion withholds values | PASS |
| Variable frame timing; 12 vs 30 Hz sampling gives the same counts and similar ranges | PASS |
| Never counts across a cut or a change of person; flags a competing person | PASS |
| Alternating curls counted per arm; a bilateral curl is never double-counted | PASS |
| Mirrored footage swaps anatomical labels only | PASS |
| Symmetry withheld for side view; front-view shoulder-drop differences | PASS |
| Observation only with enough comparable reps (median/MAD) | PASS |
| Labelled example measured by the real engine; never stored | PASS |
| Sampler coverage: any skipped stretch is refilled; cuts are marked in time order | PASS |

## Real inference path: real video through MediaPipe and the engine

The clips are four public-domain U.S. Marine Corps demonstration videos from DVIDS (see `test-footage/README.md`). They are annotated by hand from timestamped contact sheets. Clips are **not** in the repository or the deployment.

| Clip | View | Expected | Counted | False positives | Notes | Status |
|---|---|---|---|---|---|---|
| Bodyweight squat (32 s) | side | 5 | 5 | 0 | max turnaround error 0.11 s outside the annotated window | PASS |
| Dumbbell squat (40 s) | side | 4 | 4, plus 1 optional | 0 | the optional rep is the dumbbell pick-up squat, annotated as allowed | PASS |
| Sandbag curl, split screen (25 s) | front | 3 | 3, all bilateral | 0 | "competing person" raised for the split screen, as expected | PASS |
| Push-up public-service ad, edited (2:11) | side | 11 | 11 | 0 | 11 scene cuts, none counted across; one hand-lift sent to review | PASS |
| Unusable clip: the fake camera's test pattern, no person | — | 0 | 0 | — | shows "画面不够清楚" (not clear enough) / no reps; nothing invented | PASS |
| Wrong exercise: curl clip analysed as push-up | side | 0 | 0 | — | | PASS |
| Same squat clip on the **live site** | side | 5 | 5 | 0 | 36 s on the M2 | PASS |

**Scale of this evidence:** 23 annotated reps from young adults in good light. It is **not** an accuracy estimate for an older adult filming at home, and no accuracy percentage is claimed.

## App flows (Chrome, phone viewport, production build)

| Flow | Status | Notes |
|---|---|---|
| zh-CN by default on an English browser; 中文/EN toggle and 大字模式 (large text) persist | PASS | |
| Camera denied or missing leads to "从相册选择" (pick from album) | PASS | |
| Camera recording with a fake camera: video only (`audio: false`), tabs hidden, tracks released, then analysis | PASS | real camera on a phone: UNTESTED |
| Import → result → 0.5× loop of a rep → 0.25× → frame step → keyboard scrub → details plot and table | PASS | |
| Summary image saved as PNG, generated locally | PASS | |
| Save with video → save data only → reload → history → reopen with video → compare (side with data only) → delete → clear all | PASS | |
| Labelled example: badge shown, never saved, kept out of history | PASS | |
| Front-view example shows left/right; side view withholds it with the spec message | PASS | |
| Unsupported or undecodable file gives a clear Chinese message | PASS | |
| Interrupted model download: message, then 重试 (retry) succeeds | PASS | |
| Storage unavailable (private-browsing style): clear message, result kept | PASS | |
| Offline after first use: shell and model come from cache; analysis works offline | PASS | |
| Main-thread fallback (`?engine=main`) analyses real video | PASS | |
| Throttled playback during analysis: skipped frames refilled | PASS (partial) | refill logic unit-tested. In a throttled embedded browser with no worker (main-thread fallback), the squat clip gave 5/5 after the fix (0/5 before). Switching apps mid-analysis on a phone: UNTESTED |
| Video with rotation metadata (portrait phone recording) | UNTESTED | no rotated clip available; the browser applies rotation. Phone checklist item 4 |
| Layout at 320, 390, 430, 768 and 1440 px and in phone landscape: no horizontal overflow; screenshots inspected | PASS | fixes made for the fold on 390×844, the desktop rail and landscape |

## Privacy and network

| Check | Status | Evidence |
|---|---|---|
| No request leaves the app origin during load, import, analysis, replay, save, compare, summary export or recording | PASS | `watchExternal` in e2e; `externalRequests: 0` in `real-video-eval.json` |
| MediaPipe usage logger (`odml.pa.googleapis.com`) blocked | PASS | network guard (unit test) and CSP `connect-src 'self'` |
| Fresh browser profile sees no other user's history | PASS | live check in a second clean profile |
| No personal media in the service-worker cache | PASS | the service worker caches only the listed shell and model files; `blob:` URLs never reach it |

## Sharing and deployment

| Check | Status | Evidence |
|---|---|---|
| Before deployment the share sheet is disabled and shows "上线后即可分享链接"; non-public addresses are refused | PASS | e2e |
| Public HTTPS URL loads without sign-in: **https://zihuanghuang.github.io/formiq/** | PASS | `deploy-verification.json` |
| The saved QR image (`release/FormIQ-QR.png`) decodes to exactly that URL, which opens in a clean profile | PASS | `deploy-verification.json` |
| Reachable from mainland China | UNTESTED | Not verified from a mainland network. Tried: itdog.cn (bot check; not bypassed), chinaz.com (refused this connection), check-host.net (Hong Kong only), ping.pe (no mainland nodes). `*.github.io` is often reachable there but sometimes slow or DNS-blocked |
| First download size on this host | PASS | GitHub Pages gzips the runtime: about 9.5 MB transferred (WASM 4.2 MB, model 5.0 MB, app 0.2 MB); 21 MB once unpacked |
| Slow or unstable link: a stalled download (no bytes for 25 s) or a cut-off download is retried automatically, twice | PASS | e2e "slow cross-border link"; a copy of the wrong size is never cached |

## Real devices

| Device or browser | Status |
|---|---|
| iPhone, Safari | UNTESTED |
| Android, Chrome | UNTESTED |
| WeChat in-app browser (iOS and Android) | UNTESTED |
| Phone analysis speed | UNTESTED (M2 desktop: about 67 ms per frame; phones will be slower) |
| Mandarin voice on the phone | UNTESTED (needs an on-device zh-CN voice) |

### Second-phone checklist

Do this once on the phone your father will use, before telling him it's ready.

1. Open https://zihuanghuang.github.io/formiq/ by scanning `release/FormIQ-QR.png`. It should show "今天练什么？" in Chinese.
2. Tap 先看示例 (see example): the badge reads "示例 · 非本人数据" and the video plays. Try 0.5× and tapping a rep card.
3. On Wi-Fi, tap 拍摄动作 (record), allow the camera, and film about 5 side-view squats. Expect a result within about 3 minutes with the right count. Note how long it takes.
4. Film the same in **portrait**, then pick it with 从相册选择 (album). Check that the skeleton sits on the body, not rotated.
5. Save with "同时保存视频" (also save video), reopen it from 记录 (history), and compare it with a second session.
6. In WeChat, open the link from a chat. If the camera fails, check that the "在浏览器中打开" (open in browser) hint shows and the album import works.
7. Turn on airplane mode, reopen the app, and analyse a clip. It should still work.
8. 设置 → 试听 (Settings → test voice): a Mandarin voice reads the countdown. If it is silent, the phone has no Chinese voice installed.
9. Add to the home screen (iPhone: Share → 添加到主屏幕) and open it from there.
10. **On your dad's mainland network:** open the link on Wi-Fi and on mobile data and note whether it loads and how long the first analysis download takes. Then open it from the home screen in airplane mode.

Record each result, including model and OS version, in the table above.

## Known limitations

- Real-video accuracy rests on 23 reps from 4 clips. Your father's own footage is the real test (checklist item 3).
- Rotation metadata, phone cameras, WeChat and on-device speed are unverified until checklist items are done.
- First use downloads about 9.5 MB on GitHub Pages (21 MB unpacked). After one analysis the app works offline, which also covers days when `github.io` is unreachable from China.
- Mainland China: no free host is guaranteed reachable there without ICP filing. If `github.io` proves unreliable on your dad's network, the static `dist/` can be moved to a mainland or Hong Kong host (most require a filed domain and a paid account) by updating `app-config.json`.
- On iPhone, Safari may clear site data for sites not opened for a while. Adding to the home screen reduces this.
- GitHub Pages reachability from mainland China is not guaranteed. The build is static and path-independent, so it can be re-hosted on any HTTPS host by updating `app-config.json`.
