// Dev tool: run the real inference harness in headless Google Chrome and print the summary.
// Usage: node scripts/run-harness.mjs <base-url> <file> <exercise> <view> [extra query] [outJson]
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const [base, file, exercise, view, extra = '', outJson] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal'] });
const page = await browser.newPage();
const external = [];
page.on('request', (r) => { const u = new URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol.startsWith('http')) external.push(r.url()); });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error('[console]', m.type(), m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
await page.goto(`${base}/harness.html?file=${encodeURIComponent(file)}&exercise=${exercise}&view=${view}${extra ? '&' + extra : ''}`);
await page.waitForFunction(() => window.__result, null, { timeout: 600000 });
const res = await page.evaluate(() => window.__result);
if (outJson) writeFileSync(outJson, JSON.stringify(res));
const { series, ...rest } = res;
console.log(JSON.stringify({ ...rest, series: series?.map((s) => ({ src: s.src, valid: s.valid })) }, null, 1));
console.log('external requests:', external.length ? external : 'none');
await browser.close();
