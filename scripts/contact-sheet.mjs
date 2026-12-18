// Dev tool: render a timestamped contact sheet of a local clip for manual annotation.
import { chromium } from '@playwright/test';
const [base, file, from, to, step, out, cols = '8', w = '240', crop = ''] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } });
await page.goto(`${base}/contact.html?file=${encodeURIComponent(file)}&from=${from}&to=${to}&step=${step}&cols=${cols}&w=${w}&crop=${crop}`);
await page.waitForFunction(() => window.__done, null, { timeout: 300000 });
console.log(JSON.stringify(await page.evaluate(() => window.__done)));
await page.locator('#c').screenshot({ path: out });
await browser.close();
