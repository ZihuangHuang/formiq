#!/usr/bin/env node
// Reproducible setup for the on-device pose model and MediaPipe WASM runtime.
// - Copies the WASM loader + binary from the pinned npm package (see package-lock.json).
// - Downloads the versioned Pose Landmarker Lite model once (build time only).
// - Verifies SHA-256 checksums of everything it installs and fails loudly on mismatch.
// Usage: node scripts/setup-assets.mjs          (install + verify)
//        node scripts/setup-assets.mjs --check  (verify only; exits 1 with a clear message if missing)
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MP_VERSION = '1.4.0';
const assets = [
  {
    name: 'MediaPipe Tasks Vision WASM loader',
    dest: `public/vendor/mediapipe/${MP_VERSION}/vision_wasm_internal.js`,
    from: 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js',
    sha256: '6923fb81cd329cc178bf6431810b075a5318ed82d4727ed0c14b99b4657159bb',
  },
  {
    name: 'MediaPipe Tasks Vision WASM binary',
    dest: `public/vendor/mediapipe/${MP_VERSION}/vision_wasm_internal.wasm`,
    from: 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm',
    sha256: 'f576c8eb51efd419e700b13c5802cfb9df1d150e1ada442a73eb1194bb2683e3',
  },
  {
    name: 'Pose Landmarker Lite (float16, model version 1)',
    dest: 'public/models/pose_landmarker_lite_f16_v1.task',
    url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  },
];

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const exists = async (p) => stat(p).then(() => true, () => false);
const checkOnly = process.argv.includes('--check');
let failed = false;

for (const a of assets) {
  const dest = join(root, a.dest);
  if (await exists(dest)) {
    const got = sha(await readFile(dest));
    if (got === a.sha256) { console.log(`ok    ${a.dest}`); continue; }
    if (checkOnly) { console.error(`BAD   ${a.dest}: checksum ${got} != ${a.sha256}`); failed = true; continue; }
    console.warn(`stale ${a.dest}: reinstalling`);
  } else if (checkOnly) {
    console.error(`MISSING ${a.dest} (${a.name}). Run: npm run setup:assets`);
    failed = true;
    continue;
  }
  await mkdir(dirname(dest), { recursive: true });
  let buf;
  if (a.from) {
    const src = join(root, a.from);
    if (!(await exists(src))) { console.error(`MISSING source ${a.from}. Run: npm ci`); failed = true; continue; }
    buf = await readFile(src);
  } else {
    console.log(`fetch ${a.url}`);
    const res = await fetch(a.url);
    if (!res.ok) { console.error(`Download failed (${res.status}) for ${a.url}`); failed = true; continue; }
    buf = Buffer.from(await res.arrayBuffer());
  }
  const got = sha(buf);
  if (got !== a.sha256) {
    console.error(`Checksum mismatch for ${a.name}: got ${got}, expected ${a.sha256}. Refusing to install.`);
    failed = true;
    continue;
  }
  if (a.from) await copyFile(join(root, a.from), dest); else await writeFile(dest, buf);
  console.log(`inst  ${a.dest}`);
}

if (failed) {
  console.error('\nModel/WASM assets are missing or invalid. The app cannot analyse video without them.');
  process.exit(1);
}
