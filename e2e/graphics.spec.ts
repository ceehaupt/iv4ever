import { expect, test } from '@playwright/test';

// The detailed map is an own WebGL shader: a compile error would only show as a black map and a console error.
// Check every quality level (render/quality.ts). With SHOTS=<dir> the test also saves screenshots for a look.
for (const quality of ['low', 'medium', 'high'] as const) {
  test(`detailed map renders without errors (quality ${quality})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error' || /shader|webgl/i.test(m.text())) errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    if (process.env.SHOTS) {
      // Same map for every level: fixed Math.random (only for the screenshots).
      await page.addInitScript(() => {
        let x = 12345;
        Math.random = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
      });
    }
    await page.addInitScript((q) => {
      localStorage.setItem('iv4ever.settings', JSON.stringify({ graphics: 'detailed', graphicsQuality: q, tutorial: false }));
    }, quality);
    await page.goto('/?quickstart');
    await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 30_000 });
    await page.waitForTimeout(800);
    if (process.env.SHOTS) {
      // Whole map without fog (debug key X on the dev server), zoomed out a bit.
      await page.locator('canvas').first().click({ position: { x: 640, y: 200 } });
      await page.keyboard.press('Escape');
      await page.keyboard.press('x');
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${process.env.SHOTS}/detailed-${quality}.png` });
    }
    // Driver performance notes ("GPU stall due to ReadPixels" from the figure baking) are not errors.
    expect(errors.filter((e) => /shader|webgl|glsl|compile/i.test(e) && !/GL Driver Message .*Performance/.test(e))).toEqual([]);
  });
}
