import { expect, test } from '@playwright/test';
import { watchExternal } from './helpers';

test('records with the (fake) camera, video only, and analyses the recording', async ({ page }) => {
  const ext = watchExternal(page);
  await page.addInitScript(() => {
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    (window as unknown as { __gum: MediaStreamConstraints[] }).__gum = [];
    navigator.mediaDevices.getUserMedia = (c?: MediaStreamConstraints) => { (window as unknown as { __gum: unknown[] }).__gum.push(c); return orig(c); };
  });
  await page.goto('./');
  // No camera request before the deliberate tap.
  expect(await page.evaluate(() => (window as unknown as { __gum: unknown[] }).__gum.length)).toBe(0);
  await page.getByRole('button', { name: '拍摄动作' }).click();
  await expect(page.getByRole('navigation', { name: '主导航' })).toHaveCount(0);
  const gum = await page.evaluate(() => (window as unknown as { __gum: MediaStreamConstraints[] }).__gum[0]);
  expect(gum?.audio).toBe(false);
  await page.getByRole('radio', { name: '不倒计时' }).click();
  await page.getByRole('button', { name: '开始录制' }).click();
  await expect(page.getByText('正在录制')).toBeVisible();
  await page.waitForTimeout(3200);
  await page.getByRole('button', { name: '停止录制' }).click();
  // Camera tracks are released once recording stops.
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('video.capture-video').length)).toBe(0);
  await expect(page.locator('.stage-headline')).toBeVisible({ timeout: 120_000 });
  // The fake camera shows a test pattern, not a person: the app must say so, never invent reps.
  await expect(page.locator('.stage-headline')).toHaveText(/画面不够清楚|没有识别到完整动作/);
  expect(ext).toEqual([]);
});
