import { expect, test } from '@playwright/test';

test('link-preview crawlers receive game and editor metadata without running JavaScript', async ({ request }) => {
  for (const [path, title, description] of [
    ['/', 'IV4ever — Turn-based 4X strategy', 'Build a civilization'],
    ['/editor.html', 'IV4ever — Map editor', 'Create custom hex maps'],
  ]) {
    const response = await request.get(path);
    expect(response.ok()).toBe(true);
    const html = await response.text();
    expect(html).toContain(`property="og:title" content="${title}"`);
    expect(html).toContain(description);
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
    expect(html).toContain('social-preview.png');
    expect(html).not.toContain('%VITE_SITE_URL%');
  }
  const image = await request.get('/social-preview.png');
  expect(image.ok()).toBe(true);
  expect(image.headers()['content-type']).toContain('image/png');
  const png = await image.body();
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
});

test('German browsers localize titles, descriptions, preview alt text and locales', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('iv4ever.lang', 'de'));
  await page.goto('/');
  await expect(page.locator('#title')).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveTitle('IV4ever — Rundenbasierte 4X-Strategie');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Baue eine Zivilisation/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'IV4ever — Rundenbasierte 4X-Strategie');
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'de_DE');
  await expect(page.locator('meta[property="og:locale:alternate"]')).toHaveAttribute('content', 'en_US');
  await expect(page.locator('meta[name="twitter:image:alt"]')).toHaveAttribute('content', /IV4ever-Schriftzug/);
  await page.goto('/editor.html');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'IV4ever — Karteneditor');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Erstelle eigene Hex-Karten/);
});
