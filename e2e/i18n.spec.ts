import { expect, type Page, test } from '@playwright/test';

/** Quick start (single player) and choose a research goal, so the turn button ends the turn. */
async function quickstart(page: Page, turn: string, endTurn: string): Promise<void> {
  await page.goto('/?quickstart');
  await expect(page.locator('#turn')).toHaveText(turn, { timeout: 30_000 });
  await expect(page.locator('#ready')).not.toBeEmpty({ timeout: 30_000 });
  await page.keyboard.press('t');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  // Without research, T / the research button open the compact choice, which closes once a technology is picked.
  await expect(page.locator('#techpanel')).toBeHidden();
  await expect(page.locator('#endturn')).toContainText(endTurn);
}

test.describe('German browser', () => {
  test.use({ locale: 'de-DE' });

  test('the game starts in German: menu, HUD, messages', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.locator('#title [data-act="online"]')).toContainText('Online-Lobby');
    await quickstart(page, 'Runde 1', 'Runde beenden');
    await page.keyboard.press('Control+s');
    await expect(page.locator('#toast')).toContainText('Gespeichert', { timeout: 10_000 });
    // Handbook: rule names come from the German rule texts.
    await page.keyboard.press('F1');
    await page.click('#handbook [data-tab="units"]');
    await expect(page.locator('#handbook tbody')).toContainText('Siedler');
  });
});

test('switching the language reloads the page and continues the running game', async ({ page }) => {
  await quickstart(page, 'Turn 1', 'End turn');
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  await page.click('#settingsbtn');
  await page.click('#settingspanel [data-tab="display"]');
  await page.selectOption('#settings-language', 'de');
  await page.getByRole('button', { name: 'Change language' }).click();
  // After the reload: German, and the game is back in turn 2.
  await expect(page.locator('#turn')).toHaveText('Runde 2', { timeout: 30_000 });
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.reload();
  await expect(page.locator('#title [data-act="continue"]')).toContainText('Lokales Spiel fortsetzen');
});

test('online: each player reads the game in their own language', async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await (await browser.newContext({ locale: 'de-DE' })).newPage();
  await host.goto('/');
  await host.click('#title [data-act="online"]');
  await host.fill('#onlinename', 'Ada');
  await host.press('#onlinename', 'Tab');
  await host.click('[data-act="create"]');
  const header = host.locator('#onlinepanel .room-invite h2');
  await expect(header).toContainText('Lobby', { timeout: 10_000 });
  const code = (await header.textContent())!.replace(/.*·\s*/, '').trim();

  const guest = await (await browser.newContext({ locale: 'en-US' })).newPage();
  await guest.goto(`/#join=${code}`);
  await guest.click('#title [data-act="online"]');
  await guest.fill('#onlinename', 'Bo');
  await guest.press('#onlinename', 'Tab');
  await guest.click('#onlinejoin button');
  await expect(host.locator('#onlinepanel ol.seats li')).toHaveCount(2);
  await host.click('[data-act="start"]');
  await expect(host.locator('#turn')).toHaveText('Runde 1', { timeout: 20_000 });
  await expect(guest.locator('#turn')).toHaveText('Turn 1', { timeout: 20_000 });

  // Server message rendered per reader: the host waits for Bo (German), names composed in each language.
  if ((await host.locator('#endturn').textContent())?.includes('Forschung wählen')) {
    await host.click('#endturn');
    await host.locator('#techpanel [data-tech]:not(.known)').first().click();
    await expect(host.locator('#techpanel')).toBeHidden();
  }
  await host.click('#endturn');
  await expect(host.locator('#toast')).toContainText('warte auf Bo', { timeout: 10_000 });
  await expect(guest.locator('#endturn')).toContainText(/End turn|Choose research/);
});
