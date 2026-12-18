import { expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const clip = (name: string) => fileURLToPath(new URL(`../../test-footage/${name}`, import.meta.url));
export const SQUAT = 'DOD_104808637-1024x576-1769k.mp4';
export const DB_SQUAT = 'DOD_104816910-1024x576-1769k.mp4';
export const CURL = 'DOD_106194302-1024x576-1769k.mp4';
export const hasClip = (name: string) => existsSync(clip(name));

/** Records every request that leaves the app's origin. */
export function watchExternal(page: Page): string[] {
  const out: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if ((u.protocol === 'http:' || u.protocol === 'https:') && u.host !== 'localhost:4173') out.push(r.url());
  });
  return out;
}

export async function importClip(page: Page, name: string) {
  await page.locator('input[type=file]').first().setInputFiles(clip(name));
}

export async function waitForResult(page: Page, timeout = 220_000) {
  await expect(page.locator('.stage-headline')).toBeVisible({ timeout });
}

export async function noHorizontalOverflow(page: Page) {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(o.sw, `scrollWidth ${o.sw} > clientWidth ${o.cw}`).toBeLessThanOrEqual(o.cw + 1);
}
