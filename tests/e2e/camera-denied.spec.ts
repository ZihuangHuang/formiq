import { expect, test } from '@playwright/test';

// Runs without the fake camera and without camera permission.
test('denied or missing camera falls back to importing from the album', async ({ page, context }) => {
  await context.clearPermissions();
  await page.goto('./');
  await page.getByRole('button', { name: '拍摄动作' }).click();
  await expect(page.getByRole('alert')).toContainText(/摄像头/);
  await expect(page.getByRole('button', { name: '从相册选择' })).toBeVisible();
});
