import { expect, test } from '@playwright/test';
import jsQR from 'jsqr';

/**
 * The deployed app reads its public address from app-config.json. Here the file is answered
 * with a placeholder address (example.com, reserved for documentation) only to prove the QR
 * code is generated locally and decodes to exactly the configured URL.
 */
const URL_UNDER_TEST = 'https://example.com/formiq/';

test('share sheet: QR is generated locally and decodes to the configured public URL', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost:4173')) external.push(r.url()); });
  await page.route('**/app-config.json', (route) => route.fulfill({ json: { canonicalUrl: URL_UNDER_TEST } }));
  await page.goto('./');
  await page.getByRole('button', { name: '分享给家人' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText(URL_UNDER_TEST, { exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: '复制链接' })).toBeEnabled();
  await expect(sheet.getByRole('button', { name: '保存二维码' })).toBeEnabled();
  await expect(sheet.getByText(/爸，这是一个帮你回看健身动作的小工具/)).toBeVisible();

  const size = 400;
  const pixels = await page.evaluate(async (size) => {
    const svg = document.querySelector('.qr svg') as SVGSVGElement;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, size, size);
    g.drawImage(img, 0, 0, size, size);
    return Array.from(g.getImageData(0, 0, size, size).data);
  }, size);
  const code = jsQR(Uint8ClampedArray.from(pixels), size, size);
  expect(code?.data).toBe(URL_UNDER_TEST);
  expect(external).toEqual([]);
});

test('share sheet refuses a non-public address in app-config.json', async ({ page }) => {
  await page.route('**/app-config.json', (route) => route.fulfill({ json: { canonicalUrl: 'http://192.168.1.20:4173/' } }));
  await page.goto('./');
  await page.getByRole('button', { name: '分享给家人' }).click();
  await expect(page.getByText('上线后即可分享链接')).toBeVisible();
  await expect(page.locator('.qr svg')).toHaveCount(0);
});
