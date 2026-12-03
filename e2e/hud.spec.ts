import { expect, test } from '@playwright/test';

test('turn summary defaults off for existing settings, applies immediately and persists', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('iv4ever.settings')) localStorage.setItem('iv4ever.settings', JSON.stringify({ tutorial: false }));
  });
  await page.goto('/?quickstart');
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  await page.keyboard.press('Escape');
  for (let i = 0; i < 3; i++) {
    if (await page.locator('#unitpanel [data-action="found"]').isVisible()) break;
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('b');
  await expect(page.locator('#citypanel')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.click('#research');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  // Without research, T / the research button open the compact choice, which closes once a technology is picked.
  await expect(page.locator('#techpanel')).toBeHidden();
  await page.click('#endturn');
  await expect(page.locator('#turn')).toHaveText('Turn 2');
  await expect(page.locator('#log')).toBeHidden();
  await page.click('#settingsbtn');
  await page.click('#settingspanel [data-tab="game"]');
  const setting = page.locator('#settings-showTurnEvents');
  await expect(setting).not.toBeChecked();
  await setting.check();
  await page.locator('#settingspanel .ui-close').click();
  await expect(page.locator('#log')).toBeVisible();
  await expect(page.locator('#log')).toContainText('This turn');
  await page.click('#settingsbtn');
  await setting.uncheck();
  await page.locator('#settingspanel .ui-close').click();
  await expect(page.locator('#log')).toBeHidden();
  await page.click('#eventlogbtn');
  await expect(page.locator('#eventlog')).toContainText('You founded');
  await page.keyboard.press('Escape');
  await page.click('#settingsbtn');
  await setting.check();
  await page.goto('/?quickstart');
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  await page.click('#settingsbtn');
  await page.click('#settingspanel [data-tab="game"]');
  await expect(setting).toBeChecked();
});

test('event log has its own icon and HUD menu labels and tooltips stay inside their controls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?quickstart');
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  if (await page.locator('#tutorial [data-act="skip"]').isVisible()) await page.locator('#tutorial [data-act="skip"]').click();
  const log = page.locator('#eventlogbtn');
  const handbookIcon = await page.locator('#handbookbtn svg').innerHTML();
  expect(await log.locator('svg').innerHTML()).not.toBe(handbookIcon);
  await expect(log.locator('.hud-tool-label')).toBeHidden();
  expect(await log.evaluate((el) => getComputedStyle(el, '::after').content)).toBe('none');
  await page.locator('#unitpanel [data-tip]').first().hover();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await log.hover();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await log.click();
  await expect(page.locator('#eventlog')).toBeVisible();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#hudmenutoggle');
  await expect(log.locator('.hud-tool-label')).toBeVisible();
  await expect(log.locator('.hud-tool-label')).toHaveText('Event log');
  expect(await log.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await log.evaluate((el) => getComputedStyle(el, '::after').content)).toBe('none');
  await log.click();
  await expect(page.locator('#eventlog')).toBeVisible();
});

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
  // Without research, T / the research button open the compact choice, which closes once a technology is picked.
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
  // Without research, T / the research button open the compact choice, which closes once a technology is picked.
  await expect(page.locator('#techpanel')).toBeHidden();
  await page.click('#endturn');
  await expect(page.locator('#handoff')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#game')).toBeHidden();
  await expect(page.locator('#handoff .ui-dialog')).toBeVisible();
  await page.locator('#handoff').getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('#handoff')).toBeHidden();
  await expect(page.locator('#game')).toBeVisible();
});
