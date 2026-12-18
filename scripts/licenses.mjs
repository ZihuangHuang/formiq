// Generates public/LICENSES.txt from the licence files of everything shipped in the build.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const nm = (p) => new URL(`../node_modules/${p}`, import.meta.url);
const read = (p) => readFileSync(nm(p), 'utf8').trim();
const licFile = (pkg) => ['LICENSE', 'LICENSE.md', 'license', 'LICENSE.txt'].map((f) => `${pkg}/${f}`).find((f) => existsSync(nm(f)));
const ver = (pkg) => JSON.parse(read(`${pkg}/package.json`)).version;
const parts = [];
parts.push(`FormIQ · 动作回看 — third-party software and model notices
Generated ${new Date().toISOString().slice(0, 10)}. FormIQ runs entirely in the browser; the components below are
bundled with the app and served from the same origin. Nothing is loaded from Google or any CDN at runtime.

================================================================================
Pose model: MediaPipe Pose Landmarker (lite, float16, version 1)
================================================================================
File:    models/pose_landmarker_lite_f16_v1.task (5,777,746 bytes)
SHA-256: 59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a
Source:  https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task
Docs:    https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker
Licence: Apache License 2.0 (see the MediaPipe licence text below). The model card describes
         intended use, limitations and fairness evaluation; FormIQ uses it only to estimate body
         landmarks for exercise review on the user's own device.

Note on telemetry: the @mediapipe/tasks-vision 1.x runtime contains a usage logger that tries to
POST to odml.pa.googleapis.com. FormIQ blocks every cross-origin request from the analysis runtime
(fetch/XMLHttpRequest/sendBeacon guard in the worker and a Content-Security-Policy with
connect-src 'self'), so no usage data is sent.
`);
const pkgs = ['@mediapipe/tasks-vision', 'react', 'react-dom', 'scheduler', 'qrcode', 'dijkstrajs'];
for (const p of pkgs) {
  const f = licFile(p);
  parts.push(`================================================================================\n${p} ${ver(p)}\n================================================================================\n${f ? read(f) : '(licence: ' + JSON.parse(read(`${p}/package.json`)).license + ')'}`);
  if (p === '@mediapipe/tasks-vision' && existsSync(nm(`${p}/NOTICE`))) parts.push(`--- NOTICE ---\n${read(`${p}/NOTICE`)}`);
}
writeFileSync(new URL('../public/LICENSES.txt', import.meta.url), parts.join('\n\n') + '\n');
console.log('wrote public/LICENSES.txt');
