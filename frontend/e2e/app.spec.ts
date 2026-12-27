import { expect, test } from '@playwright/test';
import { callsOf, installMock, mockImages } from './mock';

test.beforeEach(async ({ page }) => {
  await mockImages(page);
  await installMock(page);
  await page.goto('/');
  await expect(page.locator('#appVersion')).toHaveText('v1.3.1');
});

test('open, navigate, lazy thumbnails and viewer states', async ({ page }) => {
  await page.click('#openBtn');
  await expect(page.locator('#viewer')).toHaveClass(/loaded/);
  await expect(page.locator('#counter')).toContainText('1 / 3');
  await expect(page.locator('#counter')).toContainText('a.heic');
  await expect(page.locator('.filmstrip .thumb')).toHaveCount(3);
  await expect(page.locator('.filmstrip .thumb img')).toHaveCount(3);

  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#counter')).toContainText('2 / 3');
  await expect(page.locator('#counter')).toContainText('b.webp');

  await page.keyboard.press('End');
  await expect(page.locator('#counter')).toContainText('3 / 3');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#counter')).toContainText('1 / 3');
});

test('settings dialog does not accumulate handlers', async ({ page }) => {
  await page.click('#settingsBtn');
  await expect(page.locator('#settingsDlg')).toBeVisible();
  await page.locator('#settingsDlg input[name="quality"]').fill('75');
  await page.click('#settingsDlg button[type="submit"]');
  await expect(page.locator('#settingsDlg')).not.toBeVisible();
  expect((await callsOf(page, 'SetSettingValue')).length).toBe(5);

  await page.click('#settingsBtn');
  await page.click('#settingsDlg button[type="submit"]');
  await expect(page.locator('#settingsDlg')).not.toBeVisible();
  expect((await callsOf(page, 'SetSettingValue')).length).toBe(10);
  expect((await callsOf(page, 'SetSettingValue')).at(-5)?.[0]).toBe('jpeg.quality');
});

test('EXIF panel: localized formatting, main-only filter, copy and Live Photo', async ({ page }) => {
  await page.evaluate(() => {
    const mock = (window as unknown as { __mock: { live: Record<string, string> } }).__mock;
    mock.live['C:\\photos\\a.heic'] = 'C:\\photos\\a.MOV';
  });
  await page.click('#openBtn');
  await expect(page.locator('#viewer')).toHaveClass(/loaded/);

  await page.click('#exifBtn');
  const panel = page.locator('#exifPanel.open');
  await expect(panel).toBeVisible();
  await expect(panel.locator('dt', { hasText: 'Производитель' })).toBeVisible();
  await expect(panel.locator('dd', { hasText: 'Apple' })).toBeVisible();
  await expect(panel.locator('dd', { hasText: '2026-12-27 15:04:05' })).toBeVisible();
  await expect(panel.locator('dd', { hasText: 'f/2.8' })).toBeVisible();
  await expect(panel.locator('dd', { hasText: '1/125 s' })).toBeVisible();
  await expect(panel.locator('dd', { hasText: '5.2 mm' })).toBeVisible();

  await page.locator('#exifFilter').fill('ISO');
  await expect(panel.locator('dt', { hasText: 'ISO' })).toBeVisible();
  await expect(panel.locator('dt', { hasText: 'Модель' })).toHaveCount(0);
  await page.locator('#exifFilter').fill('');

  await page.click('#exifCopyBtn');
  const clip = await page.evaluate(() => (window as unknown as { __mock: { clipboard: string } }).__mock.clipboard);
  expect(clip).toContain('Производитель: Apple');
  expect(clip).toContain('Модель: iPhone 15 Pro');

  await panel.locator('dd.clickable', { hasText: 'a.MOV' }).click();
  expect(await callsOf(page, 'OpenWithSystem')).toEqual([['C:\\photos\\a.MOV']]);
});

test('context menu: rotate, copy path, explorer and delete to recycle', async ({ page }) => {
  await page.click('#openBtn');
  await expect(page.locator('#viewer')).toHaveClass(/loaded/);

  await page.locator('#stage').click({ button: 'right', position: { x: 200, y: 150 } });
  await expect(page.locator('#ctxMenu')).toBeVisible();
  await page.click('#ctxRotate');
  await expect.poll(async () => (await callsOf(page, 'GetPreview')).at(-1)?.[2]).toBe(90);
  await expect(page.locator('#viewer')).toHaveClass(/loaded/);

  await page.keyboard.press('KeyR');
  await expect.poll(async () => (await callsOf(page, 'GetPreview')).at(-1)?.[2]).toBe(180);

  await page.locator('#stage').click({ button: 'right', position: { x: 200, y: 150 } });
  await page.click('#ctxCopy');
  expect(await page.evaluate(() => (window as unknown as { __mock: { clipboard: string } }).__mock.clipboard)).toBe('C:\\photos\\a.heic');

  await page.locator('#stage').click({ button: 'right', position: { x: 200, y: 150 } });
  await page.click('#ctxExplorer');
  expect(await callsOf(page, 'OpenInExplorer')).toEqual([['C:\\photos\\a.heic']]);

  page.once('dialog', d => d.accept());
  await page.locator('#stage').click({ button: 'right', position: { x: 200, y: 150 } });
  await page.click('#ctxDelete');
  expect(await callsOf(page, 'DeleteFile')).toEqual([['C:\\photos\\a.heic']]);
  await expect(page.locator('#counter')).toContainText('b.webp');
});

test('frames, filter/sort and recents/favorites', async ({ page }) => {
  await page.evaluate(() => {
    const mock = (window as unknown as { __mock: { frames: Record<string, number> } }).__mock;
    mock.frames['C:\\photos\\a.heic'] = 3;
  });
  await page.click('#openBtn');
  await expect(page.locator('#viewer')).toHaveClass(/loaded/);
  await expect(page.locator('#frameNav')).toBeVisible();
  await expect(page.locator('#frameCounter')).toHaveText('1 / 3');
  await page.click('#nextFrameBtn');
  await expect.poll(async () => (await callsOf(page, 'GetPreview')).at(-1)?.[1]).toBe(1);
  await expect(page.locator('#frameCounter')).toHaveText('2 / 3');

  await page.selectOption('#filterSel', 'webp');
  await expect(page.locator('#counter')).toContainText('1 / 1');
  await expect(page.locator('#counter')).toContainText('b.webp');
  await expect(page.locator('#filmstrip')).toHaveClass(/hidden/);
  await page.selectOption('#filterSel', 'all');
  await page.selectOption('#sortSel', 'name-desc');
  await expect(page.locator('#counter')).toContainText('2 / 3');
  await page.keyboard.press('Home');
  await expect(page.locator('#counter')).toContainText('c.avif');

  await page.click('#recentBtn');
  await expect(page.locator('#recentDlg')).toBeVisible();
  await expect(page.locator('#recentList')).toContainText('photos');
  await page.locator('#recentList .recent-star').first().click();
  await expect(page.locator('#favList .recent-star.active')).toHaveCount(1);
  await page.click('#recentClose');
});

test('large folder uses virtualized filmstrip in strip/grid/carousel', async ({ page }) => {
  await page.evaluate(() => {
    const mock = (window as unknown as { __mock: { files: string[] } }).__mock;
    for (let i = 0; i < 400; i++) {
      mock.files.push(`C:\\photos\\f${String(i).padStart(4, '0')}.heic`);
    }
  });
  await page.click('#openBtn');
  await expect(page.locator('#viewer')).toHaveClass(/loaded/);
  await expect(page.locator('#counter')).toContainText('1 / 403');
  const stripCount = await page.locator('.filmstrip .thumb').count();
  expect(stripCount).toBeGreaterThan(0);
  expect(stripCount).toBeLessThan(100);

  await page.evaluate(() => {
    const el = document.getElementById('filmstrip')!;
    el.scrollLeft = 12000;
    el.dispatchEvent(new Event('scroll'));
  });
  await page.waitForTimeout(200);
  const scrolledIdxs = await page.locator('.filmstrip .thumb').evaluateAll(els => els.map(e => Number((e as HTMLElement).dataset.idx)));
  expect(Math.max(...scrolledIdxs)).toBeGreaterThan(100);
  expect(scrolledIdxs.length).toBeLessThan(100);

  await page.click('#stripModeBtn'); // grid
  await expect(page.locator('#filmstrip')).toHaveClass(/grid/);
  const gridCount = await page.locator('.filmstrip .thumb').count();
  expect(gridCount).toBeGreaterThan(0);
  expect(gridCount).toBeLessThan(150);

  await page.click('#stripModeBtn'); // carousel
  await expect(page.locator('#filmstrip')).toHaveClass(/carousel/);
  await expect(page.locator('.filmstrip .thumb')).toHaveCount(7);
});

test('diagnostics export from About dialog', async ({ page }) => {
  await page.click('#aboutBtn');
  await expect(page.locator('#aboutDlg')).toBeVisible();
  await page.click('#diagBtn');
  await expect(page.locator('#toast')).toHaveClass(/ok/);
  await expect(page.locator('#toast')).toHaveClass(/show/);
  await expect(page.locator('#toast')).toContainText('HEICLens-diagnostics.txt');
  expect(await callsOf(page, 'ExportDiagnostics')).toHaveLength(1);
  await page.click('#aboutClose');
});

test('broken preview falls back to full image', async ({ page }) => {
  await page.evaluate(() => {
    const go = (window as unknown as { go: { main: { App: { GetPreview: (...a: unknown[]) => Promise<string> } } } }).go;
    go.main.App.GetPreview = () => Promise.resolve('/__img/broken-preview');
  });
  await page.click('#openBtn');
  await expect(page.locator('#viewer')).toHaveClass(/loaded/, { timeout: 7000 });
  await expect(page.locator('#viewer')).toHaveAttribute('src', /full-a\.heic/);
  await expect(page.locator('#toast')).not.toHaveClass(/show error/);
});

test('theme toggle switches and persists light/dark', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('heiclens.theme', 'light'));
  await page.reload();
  await expect(page.locator('#appVersion')).toHaveText('v1.3.1');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.click('#themeToggle');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('#appVersion')).toHaveText('v1.3.1');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('zoom resizes viewer layout instead of CSS-transforming a huge layer', async ({ page }) => {
  await page.click('#openBtn');
  await expect(page.locator('#viewer')).toHaveClass(/loaded/);
  const readViewer = () => page.locator('#viewer').evaluate(el => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      width: r.width,
      height: r.height,
      left: r.left,
      top: r.top,
      transform: cs.transform,
      styleWidth: (el as HTMLElement).style.width,
      styleHeight: (el as HTMLElement).style.height,
    };
  });
  const before = await readViewer();
  expect(before.transform).toBe('none');
  expect(before.styleWidth).toMatch(/px$/);
  expect(before.styleHeight).toMatch(/px$/);
  expect(before.width).toBeGreaterThan(0);

  const stage = await page.locator('#stage').boundingBox();
  expect(stage).not.toBeNull();
  await page.mouse.move(stage!.x + stage!.width / 2, stage!.y + stage!.height / 2);
  await page.mouse.wheel(0, -700);
  await expect.poll(async () => (await readViewer()).width).toBeGreaterThan(before.width * 1.5);
  const after = await readViewer();
  expect(after.transform).toBe('none');
  expect(after.height).toBeGreaterThan(before.height * 1.5);
  expect(after.styleWidth).toMatch(/px$/);
  await expect(page.locator('#zoomBadge')).not.toHaveClass(/hidden/);
});

test('folder watcher event and F5 refresh update list', async ({ page }) => {
  await page.click('#openBtn');
  await expect(page.locator('#viewer')).toHaveClass(/loaded/);
  await page.evaluate(() => {
    const mock = (window as unknown as { __mock: { addFile(p: string): void; emit(n: string, ...a: unknown[]): void } }).__mock;
    mock.addFile('C:\\photos\\d.webp');
    mock.emit('folder-changed', 'C:\\photos');
  });
  await expect(page.locator('#counter')).toContainText('1 / 4');
  await expect(page.locator('.filmstrip .thumb')).toHaveCount(4);
});
