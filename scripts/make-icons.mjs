// Renders the FormIQ mark to PNG app icons with headless Chrome (run once; outputs are committed).
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const mark = (bg, pad, rounded) => `<!doctype html><html><body style="margin:0;background:transparent">
<svg id="s" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="SIZE" height="SIZE">
  <rect width="48" height="48" rx="${rounded ? 11 : 0}" fill="${bg}"/>
  <g transform="translate(24 24) scale(${(48 - 2 * pad) / 48}) translate(-26.2 -23.4)">
    <path d="M30 32 A 12.5 12.5 0 0 0 25.7 22.6" fill="none" stroke="#86F5C2" stroke-width="3" stroke-linecap="round"/>
    <path d="M34 13 L17.5 32 L37 32" fill="none" stroke="#F6F7F2" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="34" cy="13" r="3.4" fill="#F6F7F2"/>
    <circle cx="37" cy="32" r="3.4" fill="#F6F7F2"/>
    <circle cx="17.5" cy="32" r="5.6" fill="#F6F7F2" stroke="${bg}" stroke-width="2.4"/>
  </g>
</svg></body></html>`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const out = [
  ['public/icons/apple-touch-icon.png', 180, 3, false],
  ['public/icons/icon-192.png', 192, 3, true],
  ['public/icons/icon-512.png', 512, 3, true],
  ['public/icons/maskable-512.png', 512, 9, false],
];
for (const [file, size, pad, rounded] of out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(mark('#006449', pad, rounded).replaceAll('SIZE', String(size)));
  const buf = await page.locator('#s').screenshot({ omitBackground: true });
  writeFileSync(file, buf);
  console.log(file, buf.length);
}
// Favicon from the same geometry.
writeFileSync('public/icons/favicon.svg', mark('#006449', 3, true).match(/<svg[\s\S]*<\/svg>/)[0].replace(/ width="SIZE" height="SIZE"/, '').replace(' id="s"', ''));
await browser.close();
