import { expect, type Page, test } from '@playwright/test';

/** Real components on a quiet Vite page, so event sequences and clocks are reproducible. */
async function notices(page: Page, language = 'en'): Promise<void> {
  await page.route('**/event-preview', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="ready in-game"><button id="return-focus">Map</button></body></html>' }));
  await page.goto('/event-preview');
  await page.evaluate(async (language) => {
    const path = '/e2e/eventPreview.ts';
    const { setup } = await import(path);
    setup(language);
  }, language);
}

test('major dispatches queue singly, contain focus, pause for other windows, and validate offers', async ({ page }) => {
  await notices(page);
  await page.locator('#return-focus').focus();
  await page.evaluate(() => {
    const { ui, v, event } = (window as any).preview;
    ui.update(v, [event('event.warDeclared'), event('event.peace')], []);
  });
  const modal = page.locator('#eventmodal');
  await expect(page.getByRole('dialog', { name: 'War declared' })).toBeVisible();
  await expect(modal.locator('.event-emblem')).toBeVisible();
  await expect(modal.locator('.ui-footer [data-close]').first()).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(modal.locator('.ui-close')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(modal.getByRole('button', { name: 'Continue', exact: true })).toBeFocused();
  await page.screenshot({ path: 'test-results/event-major-desktop.png' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Peace agreed' })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await page.evaluate(() => { const blocker = document.createElement('div'); blocker.className = 'overlay'; blocker.id = 'handoff-test'; document.body.append(blocker); blocker.hidden = false; });
  // Attribute mutations mirror the real hotseat handoff.
  await page.evaluate(() => { document.getElementById('handoff-test')!.hidden = true; document.getElementById('handoff-test')!.hidden = false; });
  await expect(modal).not.toHaveAttribute('open');
  await page.evaluate(() => { document.getElementById('handoff-test')!.hidden = true; });
  await expect(page.getByRole('dialog', { name: 'Peace agreed' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#return-focus')).toBeFocused();
  await page.evaluate(() => {
    const { ui, v } = (window as any).preview;
    v.diplomacy.pending = [{ id: 4, from: 1, kind: 'trade', text: { key: 'diplo.offersPeace' }, deal: { kind: 'deal', give: [{ kind: 'gold', amount: 10 }], get: [] }, ultimatum: false, counter: false, answer: false }];
    ui.update(v, [], []);
  });
  await expect(page.getByRole('dialog', { name: 'An offer for your empire' })).toBeVisible();
  await page.evaluate(() => (window as any).preview.setRespond(false));
  await expect(modal.locator('[data-respond="accept"]')).toBeDisabled();
  await page.evaluate(() => (window as any).preview.setRespond(true));
  await modal.locator('[data-respond="accept"]').click();
  expect(await page.evaluate(() => (window as any).preview.calls)).toEqual([{ id: 4, accept: true }]);
  await page.evaluate(() => { const { ui, v } = (window as any).preview; ui.update(v, [], []); });
  await expect(modal).not.toHaveAttribute('open');
  await page.evaluate(() => {
    const { ui, v } = (window as any).preview;
    v.diplomacy.pending = [{ id: 5, from: 1, kind: 'peace', text: { key: 'diplo.offersPeace' }, deal: { kind: 'deal', give: [], get: [], peace: true }, ultimatum: false, counter: false, answer: false }];
    ui.update(v, [], []);
    v.diplomacy.pending = [];
    ui.update(v, [], []);
  });
  await expect(modal).not.toHaveAttribute('open');
});

test('combat notices update, evict the oldest, navigate and expire with animation preferences', async ({ page }) => {
  await notices(page);
  await page.clock.install();
  await page.evaluate(() => {
    const { ui, v, combat } = (window as any).preview;
    ui.applySettings({ animations: 'off', unitStyle: 'badge' });
    ui.update(v, [], [combat(1), combat(2)]);
  });
  const cards = page.locator('#combatnotices .combat-notice');
  await expect(cards).toHaveCount(2);
  expect(await cards.first().evaluate((el) => el.getAnimations().length)).toBe(0);
  await page.clock.runFor(8_000);
  await page.evaluate(() => { const { ui, v, combat } = (window as any).preview; ui.update(v, [], [combat(1, { attackerDied: true })]); });
  await expect(cards.first()).toContainText('won the battle');
  await page.clock.runFor(4_100);
  await expect(cards).toHaveCount(1);
  await page.evaluate(() => {
    const { ui, v, combat } = (window as any).preview;
    ui.update(v, [], [combat(2), combat(3)]);
  });
  await expect(cards).toHaveCount(2);
  await expect(page.locator('[data-unit="1"]')).toHaveCount(0);
  await page.locator('[data-unit="2"] [data-notice-action="jump"]').click();
  await page.locator('[data-unit="3"] [data-notice-action="jump"]').click();
  expect(await page.evaluate(() => (window as any).preview.calls)).toEqual([{ tile: 5 }, { tile: 5 }]);
  await page.evaluate(() => { const { ui, v, combat } = (window as any).preview; ui.update(v, [], [combat(1)]); });
  await cards.first().hover();
  await page.clock.runFor(15_000);
  await expect(cards).toHaveCount(1);
  await page.mouse.move(0, 0);
  await page.clock.runFor(12_100);
  await expect(cards).toHaveCount(0);
  await page.evaluate(() => {
    const { ui, v, combat } = (window as any).preview;
    ui.applySettings({ animations: 'normal', unitStyle: 'badge' });
    ui.update(v, [], [combat(1)]);
  });
  expect(await cards.first().evaluate((el) => el.getAnimations()[0].effect!.getTiming().duration)).toBe(280);
  await page.evaluate(() => {
    const { ui, v, combat } = (window as any).preview;
    ui.applySettings({ animations: 'fast', unitStyle: 'badge' });
    ui.update(v, [], [combat(2)]);
  });
  expect(await cards.last().evaluate((el) => el.getAnimations()[0].effect!.getTiming().duration)).toBe(140);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { const { ui, v, combat } = (window as any).preview; ui.update(v, [], [combat(3)]); });
  expect(await cards.last().evaluate((el) => el.getAnimations().length)).toBe(0);
});

test('German reports and dispatches fit a 390px screen with larger text and high contrast', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await notices(page, 'de');
  await page.evaluate(() => {
    document.body.classList.add('large-text');
    const { ui, v, combat } = (window as any).preview;
    ui.applySettings({ animations: 'off', unitStyle: 'lowpoly' });
    ui.update(v, [], [combat(1), combat(2)]);
  });
  await page.screenshot({ path: 'test-results/event-combat-phone-de.png' });
  for (const card of await page.locator('.combat-notice').all()) {
    expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(card.locator('[data-notice-action="jump"]')).toBeVisible();
  }
  await page.evaluate(() => {
    const { ui, v } = (window as any).preview;
    v.diplomacy.pending = [{ id: 6, from: 1, kind: 'trade', text: { key: 'diplo.offersPeace' }, deal: { kind: 'deal', give: [{ kind: 'gold', amount: 10 }], get: [] }, ultimatum: false, counter: false, answer: false }];
    ui.update(v, [], []);
  });
  const dialog = page.locator('#eventmodal');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(dialog.locator('[data-respond="accept"]')).toBeVisible();
  await page.screenshot({ path: 'test-results/event-major-phone-de.png' });
  await page.evaluate(() => document.body.classList.add('high-contrast'));
  expect(await dialog.locator('.ui-dialog').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(0, 0, 0)');
  await page.keyboard.press('Escape');
  expect(await page.locator('.combat-notice').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(0, 0, 0)');
});

test('event log records a new game and city founding and survives save/reload', async ({ page }) => {
  await page.goto('/?quickstart');
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  if (await page.locator('#tutorial [data-act="skip"]').isVisible()) await page.locator('#tutorial [data-act="skip"]').click();
  await page.click('#eventlogbtn');
  const log = page.getByRole('dialog', { name: 'Event log', exact: true });
  await expect(log).toContainText('Your empire’s chronicle begins.');
  await page.keyboard.press('Escape');
  await expect(page.locator('#eventlogbtn')).toBeFocused();
  await page.keyboard.press('Escape');
  for (let i = 0; i < 3; i++) {
    if (await page.locator('#unitpanel [data-action=found]').isVisible()) break;
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('b');
  await expect(page.locator('#citypanel')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.click('#eventlogbtn');
  await expect(log).toContainText('You founded');
  await log.getByRole('searchbox').fill('founded');
  await expect(log.locator('.event-log-turn li')).toHaveCount(1);
  await expect(log.locator('[data-history-tile]')).toHaveCount(1);
  await log.getByRole('searchbox').fill('unfindable');
  await expect(log).toContainText('No events match your search.');
  await page.keyboard.press('Escape');
  await page.click('#mainmenubtn');
  await expect(page.locator('#title')).toBeVisible();
  await expect(page.locator('#title [data-act="continue"]')).toBeVisible();
  // Reload the normal entry point; ?quickstart intentionally starts a fresh game on every visit.
  await page.goto('/');
  await page.locator('#title [data-act="continue"]').click();
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  await page.click('#eventlogbtn');
  await expect(log).toContainText('You founded');
  await expect(log).toContainText('Your empire’s chronicle begins.');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await log.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/event-log-phone.png' });
});
