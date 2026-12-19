import { expect, test } from '@playwright/test';
import { CURL, DB_SQUAT, SQUAT, hasClip, importClip, noHorizontalOverflow, waitForResult, watchExternal } from './helpers';

test('defaults to Simplified Chinese on an English-language browser; language and large text persist', async ({ page }) => {
  const ext = watchExternal(page);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.getByRole('heading', { name: '今天练什么？' })).toBeVisible();
  await expect(page.getByText('视频只在这台设备上分析，不会上传。')).toBeVisible();
  for (const label of ['拍摄动作', '从相册选择', '先看示例', '分享给家人']) await expect(page.getByRole('button', { name: label })).toBeVisible();
  // Default exercise is squat and the choice is remembered.
  await expect(page.getByRole('radio', { name: '深蹲' })).toBeChecked();
  await page.getByText('哑铃弯举').click();
  await page.getByRole('button', { name: /切换语言/ }).click();
  await expect(page.getByRole('heading', { name: 'What are you training today?' })).toBeVisible();
  await page.getByRole('button', { name: 'Large text' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('data-large', 'true');
  await expect(page.getByRole('radio', { name: 'Dumbbell curl' })).toBeChecked();
  const fs = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
  expect(fs).toBeGreaterThanOrEqual(21);
  expect(ext).toEqual([]);
});

test('labelled example: clearly marked, never stored', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: '先看示例' }).click();
  await expect(page.locator('.demo-badge')).toHaveText(/示例 · 非本人数据/);
  await expect(page.locator('.stage-headline')).toContainText('6');
  await expect(page.getByRole('button', { name: '保存本次记录' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '分享本次摘要' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /第 4 次下蹲幅度比前几次小/ })).toBeVisible();
  await page.getByRole('button', { name: '记录' }).click();
  await expect(page.getByText('还没有保存的记录')).toBeVisible();
});

test('front-view example shows left/right comparison; side view withholds it', async ({ page }) => {
  await page.goto('./');
  await page.getByText('看左右是否同步').click();
  await page.getByRole('button', { name: '先看示例' }).click();
  await expect(page.getByRole('heading', { name: '左右对比' })).toBeVisible();
  await expect(page.getByText(/测量内容：每次最低点时/)).toBeVisible();
  await page.goBack();
  await page.getByText('数次数和看角度').click();
  await page.getByRole('button', { name: '先看示例' }).click();
  await expect(page.getByText('侧面视频看不清左右差异。想比较两侧，请从正面拍摄。')).toBeVisible();
});

test('share sheet stays disabled until a verified public URL is configured', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: '分享给家人' }).click();
  await expect(page.getByText('上线后即可分享链接')).toBeVisible();
  await expect(page.getByRole('button', { name: '复制链接' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '保存二维码' })).toBeDisabled();
});

test('rejects a file that is not a decodable video with a clear Chinese message', async ({ page }) => {
  await page.goto('./');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('this is not a video') });
  await expect(page.getByText(/这段视频(暂时打不开|好像不完整)/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: '换一段视频' })).toBeVisible();
});

for (const w of [320, 390, 430, 768, 1440]) {
  test(`layout has no horizontal overflow at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: w >= 768 ? 1000 : 780 });
    await page.goto('./');
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `test-artifacts/shots/home-${w}.png`, fullPage: true });
    await page.getByRole('button', { name: '先看示例' }).click();
    await expect(page.locator('.demo-badge')).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `test-artifacts/shots/result-demo-${w}.png`, fullPage: false });
  });
}

test('landscape phone layout', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('./');
  await page.getByRole('button', { name: '先看示例' }).click();
  await expect(page.locator('.demo-badge')).toBeVisible();
  await noHorizontalOverflow(page);
  // Video and controls share the screen; the bottom tabs step aside.
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeHidden();
  const stage = await page.locator('.stage-frame').boundingBox();
  const play = await page.getByRole('button', { name: '播放' }).boundingBox();
  expect(stage!.height).toBeGreaterThan(250);
  expect(play!.y + play!.height).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-artifacts/shots/result-demo-landscape.png' });
});

test.describe('real video analysis', () => {
  test.skip(!hasClip(SQUAT) || !hasClip(DB_SQUAT), 'test clips not downloaded (see test-footage/README.md)');

  test('import → real pose analysis → slow-motion replay → save → reopen → compare → delete', async ({ page }) => {
    const ext = watchExternal(page);
    await page.goto('./');
    await importClip(page, SQUAT);
    await expect(page.getByText('正在分析')).toBeVisible();
    await waitForResult(page);
    // Real engine result on the public-domain bodyweight-squat clip (5 squats, annotated by hand).
    await expect(page.locator('.stage-headline')).toHaveText(/识别到\s*5\s*次完整动作/);
    await expect(page.getByText('结果为视频估算，仅供训练回看。').first()).toBeVisible();

    // Rep selection plays the rep in slow motion and loops it.
    await page.getByRole('button', { name: /选择第 2 次动作/ }).click();
    await expect(page.getByRole('radio', { name: '0.5×' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('button', { name: /循环本次/ })).toHaveAttribute('aria-pressed', 'true');
    const v = page.locator('video.stage-video');
    await expect.poll(() => v.evaluate((el: HTMLVideoElement) => el.playbackRate)).toBe(0.5);
    await expect.poll(() => v.evaluate((el: HTMLVideoElement) => el.muted)).toBe(true);
    await page.getByRole('radio', { name: '0.25×' }).click();
    await expect.poll(() => v.evaluate((el: HTMLVideoElement) => el.playbackRate)).toBe(0.25);
    await page.getByRole('button', { name: '暂停' }).click();
    // Frame stepping lands on measured frames.
    const t0 = await v.evaluate((el: HTMLVideoElement) => el.currentTime);
    await page.getByRole('button', { name: '下一帧' }).click();
    await expect.poll(() => v.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(t0);
    const t1 = await v.evaluate((el: HTMLVideoElement) => el.currentTime);
    expect(t1 - t0).toBeLessThan(0.2);
    // Keyboard scrubbing.
    await page.getByRole('slider', { name: '播放进度' }).focus();
    await page.keyboard.press('PageUp');
    await expect.poll(() => v.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(t1 + 0.8);
    // Detailed data with the plot and table.
    await page.getByRole('button', { name: '查看详细数据' }).click();
    await expect(page.getByRole('img', { name: /膝关节/ })).toBeVisible();
    await expect(page.locator('.rep-table tbody tr')).toHaveCount(5);
    await page.screenshot({ path: 'test-artifacts/shots/result-real-squat.png', fullPage: true });

    // Summary image: generated locally, no video frames; saving downloads a PNG.
    await page.getByRole('button', { name: '分享本次摘要' }).click();
    await expect(page.getByRole('img', { name: '本次训练摘要图片预览' })).toBeVisible();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '保存图片' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/\.png$/);
    const head = (await import('node:fs')).readFileSync(await dl.path()).subarray(0, 8);
    expect([...head]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();

    // Save with video.
    await page.getByRole('button', { name: '保存本次记录' }).click();
    await expect(page.getByRole('radio', { name: /仅保存数据/ })).toBeChecked();
    await page.getByRole('radio', { name: /同时保存视频/ }).check();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByText('已保存到「记录」。')).toBeVisible();

    // Second session: the dumbbell squat clip, saved as data only.
    await page.getByRole('button', { name: '分析' }).click();
    await importClip(page, DB_SQUAT);
    await waitForResult(page);
    await expect(page.locator('.stage-headline')).toHaveText(/识别到\s*[45]\s*次完整动作/);
    await page.getByRole('button', { name: '保存本次记录' }).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByText('已保存到「记录」。')).toBeVisible();

    // History lists both, persists across reload, and reopens with video.
    await page.reload();
    await page.getByRole('button', { name: '记录' }).click();
    await expect(page.locator('.history-item')).toHaveCount(2);
    await expect(page.locator('.history-item').filter({ hasText: '含视频' })).toHaveCount(1);
    await page.locator('.history-item').filter({ hasText: '含视频' }).locator('.history-open').click();
    await expect(page.locator('video.stage-video')).toHaveCount(1);
    await expect(page.locator('.stage-headline')).toHaveText(/5/);
    await page.goBack();

    // Compare the two (one has no video: data-only side).
    await page.getByRole('button', { name: '两次对比' }).click();
    await page.locator('.history-open').nth(0).click();
    await page.locator('.history-open').nth(1).click();
    await page.getByRole('button', { name: '对比选中的两条' }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByText(/差值（B − A）/)).toBeVisible();
    await page.getByRole('radio', { name: '实际时间' }).click();
    await page.getByRole('radio', { name: '按最低点' }).click();
    await page.screenshot({ path: 'test-artifacts/shots/compare.png', fullPage: true });
    await page.goBack();

    // Delete one, then clear all.
    await page.locator('.history-item').first().getByRole('button', { name: /删除/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: '删除' }).click();
    await expect(page.locator('.history-item')).toHaveCount(1);
    await page.getByRole('button', { name: '清除全部记录' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '删除' }).click();
    await expect(page.getByText('还没有保存的记录')).toBeVisible();

    expect(ext, 'no request may leave the app origin').toEqual([]);
  });

  test('offline after first use: app shell and model come from the local cache', async ({ page, context }) => {
    test.skip(!hasClip(CURL), 'clip missing');
    await page.goto('./');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await importClip(page, CURL);
    await waitForResult(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: '今天练什么？' })).toBeVisible();
    await expect(page.getByText('现在没有网络。已经打开过的功能仍可使用。')).toBeVisible();
    await page.getByText('哑铃弯举').click();
    await page.getByText('看左右是否同步').click();
    await importClip(page, CURL);
    await waitForResult(page);
    await expect(page.locator('.stage-headline')).toHaveText(/识别到\s*3\s*次弯举/);
    await context.setOffline(false);
  });

  test('main-thread fallback analyses real video too', async ({ page }) => {
    test.skip(!hasClip(CURL), 'clip missing');
    await page.goto('./?engine=main');
    await page.getByText('哑铃弯举').click();
    await page.getByText('看左右是否同步').click();
    await importClip(page, CURL);
    await waitForResult(page);
    await expect(page.locator('.stage-headline')).toHaveText(/识别到\s*3\s*次弯举/);
    await expect(page.getByText('双臂同时 3 次')).toBeVisible();
  });
});

test.describe('failure handling on real video', () => {
  test.skip(!hasClip(CURL), 'clip missing');
  // The offline cache would otherwise answer the model request before the test can cut it.
  test.use({ serviceWorkers: 'block' });

  test('interrupted model download → clear message → retry succeeds; storage unavailable keeps the result', async ({ page }) => {
    // Private-browsing style: IndexedDB cannot be opened.
    await page.addInitScript(() => {
      const idb = window.indexedDB;
      Object.defineProperty(idb, 'open', { value: () => { throw new DOMException('blocked', 'InvalidStateError'); } });
    });
    let block = true;
    await page.route('**/models/*.task', (route) => (block ? route.abort('connectionreset') : route.continue()));
    await page.goto('./?engine=main');
    await page.getByText('哑铃弯举').click();
    await page.getByText('看左右是否同步').click();
    await importClip(page, CURL);
    await expect(page.getByText(/分析工具没有下载完整，可能是网络不稳定。/)).toBeVisible({ timeout: 60_000 });
    block = false;
    await page.getByRole('button', { name: '重试' }).click();
    await waitForResult(page);
    await expect(page.locator('.stage-headline')).toHaveText(/识别到\s*3\s*次弯举/);
    await page.getByRole('button', { name: '保存本次记录' }).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.getByText('这个浏览器现在不能保存记录（可能是无痕模式）。当前结果仍可查看。')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.stage-headline')).toHaveText(/识别到\s*3\s*次弯举/);
  });

  test('slow cross-border link: a stalled then cut-off model download recovers by itself', async ({ page }) => {
    let calls = 0;
    await page.route('**/models/*.task', async (route) => {
      calls++;
      if (calls === 1) return; // never answers: the app must give up after its stall timeout
      if (calls === 2) {
        const res = await route.fetch();
        const body = await res.body();
        return route.fulfill({ response: res, body: body.subarray(0, Math.floor(body.length / 3)) });
      }
      return route.continue();
    });
    await page.goto('./?engine=main');
    await page.getByText('哑铃弯举').click();
    await page.getByText('看左右是否同步').click();
    await importClip(page, CURL);
    await waitForResult(page);
    await expect(page.locator('.stage-headline')).toHaveText(/识别到\s*3\s*次弯举/);
    expect(calls).toBe(3);
  });

  test('a real clip analysed as the wrong exercise is not counted as that exercise', async ({ page }) => {
    await page.goto('./');
    await page.getByText('俯卧撑').click();
    await page.getByText('数次数和看角度').click();
    await importClip(page, CURL);
    await waitForResult(page);
    await expect(page.locator('.stage-headline')).not.toHaveText(/识别到\s*[1-9]/);
  });
});
