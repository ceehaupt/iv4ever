import { expect, test } from '@playwright/test';

test('compact game HUD keeps commands apart and opens every management window', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?quickstart');
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  if (await page.locator('#tutorial [data-act="skip"]').isVisible()) await page.locator('#tutorial [data-act="skip"]').click();
  await expect(page.locator('#unitpanel')).toBeVisible();
  await expect.poll(async () => page.evaluate(() => {
    const unit = document.getElementById('unitpanel')!.getBoundingClientRect();
    const turn = document.getElementById('turnpanel')!.getBoundingClientRect();
    return turn.top - unit.bottom;
  })).toBeGreaterThanOrEqual(10);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.click('#hudmenutoggle');
  await page.locator('#hudtools').getByRole('button', { name: 'Doctrines and religion', exact: true }).click();
  await expect(page.locator('#doctrinepanel')).toBeVisible();
  await expect(page.locator('#doctrinepanel [aria-pressed="true"]')).toHaveCount(3);
  expect(await page.locator('#doctrinepanel .ui-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.locator('#doctrinepanel .ui-close').click();
  await page.click('#research');
  await expect(page.locator('#techpanel')).toBeVisible();
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  await expect(page.locator('#techpanel [data-tech].current')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#techpanel')).toBeHidden();
  await page.click('#diplobtn');
  await expect(page.locator('#diplopanel .victory-goals article')).toHaveCount(4);
  await page.locator('#diplopanel .ui-close').click();
  await expect(page.locator('#diplobtn')).toBeFocused();
  expect(errors).toEqual([]);
});

test('hotseat handoff uses the game window and keeps the previous map private', async ({ page }) => {
  await page.goto('/');
  await page.click('#title [data-act="new"]');
  await page.selectOption('#mode', 'hotseat2');
  await page.selectOption('#size', 'duel');
  await page.click('#newmap');
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  await expect(page.locator('#handoff')).toBeVisible();
  await expect(page.locator('#game')).toBeHidden();
  await page.locator('#handoff').getByRole('button', { name: 'Continue', exact: true }).click();
  if (await page.locator('#tutorial [data-act="skip"]').isVisible()) await page.locator('#tutorial [data-act="skip"]').click();
  await page.click('#research');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  await expect(page.locator('#techpanel [data-tech].current')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.click('#endturn');
  await expect(page.locator('#handoff')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#game')).toBeHidden();
  await expect(page.locator('#handoff .ui-dialog')).toBeVisible();
  await page.locator('#handoff').getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('#handoff')).toBeHidden();
  await expect(page.locator('#game')).toBeVisible();
});
