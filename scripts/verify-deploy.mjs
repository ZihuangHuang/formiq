#!/usr/bin/env node
// Verify a deployed FormIQ in a clean browser profile:
//  1. the public URL loads without sign-in and shows the Chinese home screen;
//  2. app-config.json names exactly this URL;
//  3. model, WASM, worker, manifest and icons are served;
//  4. "分享给家人 → 保存二维码" downloads a PNG whose decoded QR is exactly this URL;
//  5. the decoded URL opens in a second clean profile;
//  6. no request leaves the site's origin.
// Usage: node scripts/verify-deploy.mjs https://example.github.io/formiq/ [out.png] [clip.mp4 expectedCount]
import { chromium } from '@playwright/test';
import jsQR from 'jsqr';
import { readFile, writeFile } from 'node:fs/promises';

const url = process.argv[2];
const outPng = process.argv[3];
if (!url || !/^https:\/\//.test(url)) { console.error('usage: verify-deploy.mjs https://host/path/'); process.exit(2); }
const origin = new URL(url).origin;
const report = { url, checks: {}, external: [] };
const ok = (name, pass, detail) => { report.checks[name] = { pass, ...(detail === undefined ? {} : { detail }) }; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? `  ${JSON.stringify(detail)}` : ''}`); };

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'en-US', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('request', (r) => { const u = new URL(r.url()); if ((u.protocol === 'http:' || u.protocol === 'https:') && u.origin !== origin) report.external.push(r.url()); });
  const res = await page.goto(url, { waitUntil: 'load' });
  ok('page loads over HTTPS without sign-in', res?.status() === 200 && page.url().startsWith(url), { status: res?.status(), finalUrl: page.url() });
  await page.getByRole('heading', { name: '今天练什么？' }).waitFor({ timeout: 20000 });
  ok('Chinese home screen on an English browser', (await page.locator('html').getAttribute('lang')) === 'zh-CN');

  const cfg = await (await page.request.get(new URL('app-config.json', url).href)).json();
  ok('app-config canonicalUrl matches', cfg.canonicalUrl === url, cfg);

  const assets = ['models/pose_landmarker_lite_f16_v1.task', 'vendor/mediapipe/1.4.0/vision_wasm_internal.wasm', 'vendor/mediapipe/1.4.0/vision_wasm_internal.js',
    'manifest.webmanifest', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'LICENSES.txt'];
  const sizes = {};
  // Fetched inside the page, as a phone would (byte counts are after gzip decoding).
  for (const a of assets) {
    sizes[a] = await page.evaluate(async (u) => {
      const r = await fetch(u, { cache: 'no-store' });
      return r.ok ? (await r.arrayBuffer()).byteLength : r.status;
    }, new URL(a, url).href);
  }
  ok('model, WASM, worker files, manifest and icons are served', Object.values(sizes).every((v) => typeof v === 'number' && v > 100), sizes);
  const worker = await page.evaluate(() => [...document.scripts].map((s) => s.src));
  ok('no third-party scripts', worker.every((s) => !s || s.startsWith(origin)), worker);

  await page.getByRole('button', { name: '分享给家人' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(url, { exact: true }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: '保存二维码' }).click()]);
  const pngPath = outPng ?? await download.path();
  if (outPng) await download.saveAs(outPng);
  const b64 = (await readFile(pngPath)).toString('base64');
  const { w, h, data } = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    return { w: c.width, h: c.height, data: Array.from(g.getImageData(0, 0, c.width, c.height).data) };
  }, b64);
  const code = jsQR(Uint8ClampedArray.from(data), w, h);
  ok('saved QR image decodes to the public URL', code?.data === url, { decoded: code?.data ?? null, image: `${w}x${h}`, file: download.suggestedFilename() });

  const clean = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await clean.newPage();
  const r2 = await p2.goto(code?.data ?? url);
  await p2.getByRole('heading', { name: '今天练什么？' }).waitFor({ timeout: 20000 });
  const historyEmpty = await (async () => { await p2.getByRole('button', { name: '记录' }).click(); return p2.getByText('还没有保存的记录').waitFor({ timeout: 15000 }).then(() => true, () => false); })();
  ok('decoded URL opens in a second clean profile with empty history', r2?.status() === 200 && historyEmpty);
  // Optional: analyse a real clip on the live site (args: <clip.mp4> <expected count>).
  const clip = process.argv[4], expected = process.argv[5];
  if (clip) {
    const p3 = await ctx.newPage();
    p3.on('request', (r) => { const u = new URL(r.url()); if ((u.protocol === 'http:' || u.protocol === 'https:') && u.origin !== origin) report.external.push(r.url()); });
    await p3.goto(url);
    const t0 = Date.now();
    await p3.locator('input[type=file]').first().setInputFiles(clip);
    await p3.locator('.stage-headline').waitFor({ timeout: 300000 });
    const headline = (await p3.locator('.stage-headline').innerText()).replace(/\s+/g, ' ');
    ok('real clip analysed on the live site', new RegExp(`识别到 ?${expected} ?次`).test(headline), { headline, seconds: Math.round((Date.now() - t0) / 1000) });
  }
  ok('no request left the site origin', report.external.length === 0, report.external);
} finally {
  await browser.close();
}
await writeFile(new URL('../docs/evidence/deploy-verification.latest.json', import.meta.url), JSON.stringify({ ...report, at: new Date().toISOString() }, null, 2));
process.exit(Object.values(report.checks).every((c) => c.pass) ? 0 : 1);
