import { type Browser, expect, type Page, test } from '@playwright/test';

/** Enter online play from the main menu, then choose a player name. */
async function openOnline(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#onlinepanel')).toBeHidden();
  await page.click('#title [data-act="online"]');
  await expect(page.locator('#onlinepanel')).toBeVisible();
  await page.fill('#onlinename', name);
  await page.press('#onlinename', 'Tab');
}

/** Two players: Ada creates, Bo joins via the invite link, Ada starts. */
async function twoPlayers(browser: Browser): Promise<{ host: Page; guest: Page; code: string }> {
  const host = await (await browser.newContext()).newPage();
  await openOnline(host, 'Ada');
  await host.click('[data-act="create"]');
  const header = host.locator('#onlinepanel .room-invite h2');
  await expect(header).toContainText('Lobby', { timeout: 10_000 });
  const code = (await header.textContent())!.replace(/.*·\s*/, '').trim();
  expect(code).toMatch(/^[A-Z2-9]{8}$/);

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/#join=${code}`);
  await expect(guest.locator('#title')).toBeVisible();
  await expect(guest.locator('#onlinepanel')).toBeHidden();
  await guest.click('#title [data-act="online"]');
  await expect(guest.locator('#onlinecode')).toHaveValue(code);
  await guest.fill('#onlinename', 'Bo');
  await guest.press('#onlinename', 'Tab');
  await guest.click('#onlinejoin button');
  await expect(guest.locator('#onlinepanel .room-invite h2')).toContainText('Lobby');
  await expect(host.locator('#onlinepanel ol.seats li')).toHaveCount(2);
  // Diplomacy starts in the lobby and its history follows players into the game.
  await guest.fill('#lobbychatinput', 'Ready to explore!');
  await guest.press('#lobbychatinput', 'Enter');
  await expect(host.locator('#lobbychatlog')).toContainText('Ready to explore!');
  await expect(guest.locator('#onlinesize')).toBeDisabled();
  await host.selectOption('#onlineturn', '300');
  await expect(guest.locator('#onlineturn')).toHaveValue('300');
  await host.locator('.lobby-world .world-advanced summary').click();
  await host.selectOption('#onlineresources', 'high');
  await expect(guest.locator('#onlineresources')).toHaveValue('high');
  await expect(guest.locator('#onlineresources')).toBeDisabled();
  await guest.click('[data-act="civilization"]');
  await guest.click('#onlinepanel [data-people="1"]');
  await expect(guest.locator('#onlinepanel .people-title')).toContainText('Greeks');
  await expect(guest.locator('#onlinepanel .people-info')).toContainText('Unique unit:');
  await expect(guest.locator('#onlinepanel .leader-bio .trait-line')).toHaveCount(2);
  await expect(host.locator('ol.seats')).toContainText('Greeks');
  await guest.click('#onlinepanel [data-ruler="1"]');
  await expect(host.locator('ol.seats')).toContainText('Themistocles');
  await guest.click('#onlinepanel [data-color="5"]');
  await expect(guest.locator('#onlinepanel [data-color="5"]')).toHaveAttribute('aria-checked', 'true');
  await host.click('[data-act="civilization"]');
  await expect(host.locator('#onlinepanel [data-people="1"]')).toBeDisabled();
  await expect(host.locator('#onlinepanel [data-color="5"]')).toBeDisabled();
  // Keyboard selection skips a civilization already claimed by another player.
  await host.locator('#onlinepanel [data-people="-1"]').press('ArrowDown');
  await expect(host.locator('#onlinepanel [data-people="0"]')).toHaveAttribute('aria-checked', 'true');
  await host.locator('#onlinepanel [data-people="0"]').press('ArrowDown');
  await expect(host.locator('#onlinepanel [data-people="2"]')).toHaveAttribute('aria-checked', 'true');
  await expect(host.locator('#onlinepanel [data-people="2"]')).toBeFocused();
  await host.keyboard.press('Escape');
  await expect(host.locator('[data-act="civilization"]')).toBeFocused();
  await guest.getByRole('button', { name: 'Select civilization', exact: true }).click();
  await expect(guest.locator('.civilization-summary')).toContainText('Themistocles');
  await host.click('[data-act="start"]');
  for (const p of [host, guest]) {
    await expect(p.locator('#onlinepanel')).toBeHidden({ timeout: 20_000 });
    await expect(p.locator('#turn')).toHaveText('Turn 1', { timeout: 20_000 });
  }
  return { host, guest, code };
}

/** Turn button; without a research goal it first leads to the technology tree – then choose a goal. */
async function clickEndTurn(p: Page): Promise<void> {
  if ((await p.locator('#endturn').textContent())?.includes('Choose research')) {
    await p.click('#endturn');
    await p.locator('#techpanel [data-tech]:not(.known)').first().click();
    await expect(p.locator('#techpanel')).toBeHidden();
    await expect(p.locator('#endturn')).toContainText('End turn');
  }
  await p.click('#endturn');
}

async function endRound(host: Page, guest: Page, expected: number): Promise<void> {
  await clickEndTurn(host);
  await expect(host.locator('#endturn')).toContainText('Take back', { timeout: 10_000 });
  await clickEndTurn(guest);
  for (const p of [host, guest]) await expect(p.locator('#turn')).toHaveText(`Turn ${expected}`, { timeout: 20_000 });
}

for (const language of ['en', 'de'] as const) {
  test(`online: lobby expiry countdown preserves drafts and focus (${language})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((lang) => {
      localStorage.setItem('iv4ever.lang', lang);
      localStorage.setItem('iv4ever.settings', JSON.stringify({ largeText: true, highContrast: true }));
    }, language);
    await page.clock.install();
    await openOnline(page, 'Ada');
    await page.click('[data-act="create"]');
    const countdown = page.locator('.room-heading [data-lobby-expires]');
    await expect(countdown).toContainText(language === 'en' ? 'Expires in' : 'Läuft in');
    const expiresAt = Number(await countdown.getAttribute('data-lobby-expires'));
    expect(expiresAt - Date.now()).toBeGreaterThan(23 * 3600_000);
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(24 * 3600_000);
    await page.fill('#lobbychatinput', 'Still choosing our world');
    await page.locator('#lobbychatinput').focus();
    await page.clock.pauseAt(new Date(expiresAt - 3000));
    await page.clock.runFor(1000);
    await expect(countdown).toContainText('0:00:02');
    await expect(page.locator('#lobbychatinput')).toHaveValue('Still choosing our world');
    await expect(page.locator('#lobbychatinput')).toBeFocused();
    await page.click('[data-act="leave"]');
    const entry = page.locator('.online-games li', { has: page.locator('[data-lobby-expires]') });
    await expect(entry.locator('[data-lobby-expires]')).toContainText('0:00:02');
    await page.locator('#onlinename').focus();
    await page.clock.runFor(1000);
    await expect(entry.locator('[data-lobby-expires]')).toContainText('0:00:01');
    await expect(page.locator('#onlinename')).toBeFocused();
    await page.clock.runFor(1000);
    await expect(entry.locator('[data-lobby-expires]')).toHaveText(language === 'en' ? 'Lobby expired' : 'Lobby abgelaufen');
    await expect(entry.locator('[data-act="open"]')).toBeDisabled();
    expect(await page.locator('#onlinepanel').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: `test-results/lobby-expiry-${language}.png`, fullPage: true });
  });
}

test('online: lobby via invite link, chat, turn with taking back', async ({ browser }) => {
  test.setTimeout(90_000);
  const { host, guest } = await twoPlayers(browser);
  await expect(host.locator('#chat')).toBeVisible();
  await expect(host.locator('#chatlog')).toContainText('Ready to explore!');
  await host.click('#onlineplayersbtn');
  await expect(host.locator('#onlinepanel')).toContainText('Your fellow civilizations.');
  await expect(host.locator('#onlinepanel ol.seats li')).toHaveCount(2);
  await host.keyboard.press('Escape');
  await expect(host.locator('#onlinepanel')).toBeHidden();
  await expect(host.locator('#save')).toBeHidden();
  await expect(host.locator('#load')).toBeHidden();
  await guest.fill('#chatinput', 'Hello!');
  await guest.press('#chatinput', 'Enter');
  await expect(host.locator('#chatlog')).toContainText('Bo: Hello!');

  await clickEndTurn(host);
  await expect(host.locator('#toast')).toContainText('waiting for', { timeout: 10_000 });
  // Take back the end of turn, then end it again.
  await host.click('#endturn');
  await expect(host.locator('#endturn')).toContainText('End turn', { timeout: 10_000 });
  await endRound(host, guest, 2);
});

test('online: continue via "My games" after reloading', async ({ browser }) => {
  test.setTimeout(90_000);
  const { host, guest, code } = await twoPlayers(browser);
  await endRound(host, guest, 2);

  await guest.reload();
  await guest.click('#title [data-act="online"]');
  const entry = guest.locator('#onlinepanel ul.games li', { hasText: code });
  await expect(entry).toContainText('Turn 2', { timeout: 10_000 });
  await entry.locator('[data-act="open"]').click();
  await expect(guest.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  await expect(host.locator('#toast')).toContainText('is back', { timeout: 10_000 });
  await endRound(host, guest, 3);
});

test('online: rejoining centers on the capital, including while waiting with no units', async ({ browser }) => {
  test.setTimeout(90_000);
  const { guest, code } = await twoPlayers(browser);
  // Observe the real camera target without exposing game state in the application.
  const observeCamera = () => guest.evaluate(async () => {
    // Vite may add a cache-busting query; use the module the game actually loaded.
    const modulePath = performance.getEntriesByType('resource')
      .find((entry) => new URL(entry.name).pathname === '/src/render/renderer.ts')!.name;
    const { GameRenderer } = await import(modulePath);
    const state = globalThis as unknown as { centeredTile: number | null };
    state.centeredTile = null;
    const center = GameRenderer.prototype.centerOnTile;
    GameRenderer.prototype.centerOnTile = function (tile: number) {
      state.centeredTile = tile;
      center.call(this, tile);
    };
  });
  const centeredTile = () => guest.evaluate(() => (globalThis as unknown as { centeredTile: number | null }).centeredTile);
  await observeCamera();
  await guest.keyboard.press('Escape');
  await guest.keyboard.press('Tab');
  await guest.keyboard.press('b');
  await expect(guest.locator('#citypanel')).toBeVisible();
  const capital = await centeredTile();
  expect(capital).not.toBeNull();
  await guest.keyboard.press('Escape');
  // A city-only empire must still have a useful initial camera position.
  for (let i = 0; i < 2; i++) {
    await guest.keyboard.press('Tab');
    const disband = guest.locator('#unitpanel [data-action="disband"]');
    await expect(disband).toBeVisible();
    const id = await disband.getAttribute('data-unit-id');
    await disband.click();
    await guest.getByRole('button', { name: 'Disband unit', exact: true }).click();
    await expect(guest.locator(`#unitpanel:visible [data-unit-id="${id}"]`)).toHaveCount(0);
  }
  await expect(guest.locator('#unitpanel')).toBeHidden();

  for (const waiting of [false, true]) {
    if (waiting) {
      await clickEndTurn(guest);
      await expect(guest.locator('#endturn')).toContainText('Take back');
    }
    await guest.reload();
    await guest.click('#title [data-act="online"]');
    const entry = guest.locator('#onlinepanel ul.games li', { hasText: code });
    await expect(entry).toContainText('Turn 1');
    await observeCamera();
    await entry.locator('[data-act="open"]').click();
    await expect(guest.locator('#turn')).toHaveText('Turn 1');
    await expect.poll(centeredTile).toBe(capital);
    if (waiting) await expect(guest.locator('#endturn')).toContainText('Take back');
  }
});

test('online: lobby re-entry preserves chat; mobile starts in the main menu', async ({ browser }) => {
  const host = await (await browser.newContext()).newPage();
  await openOnline(host, 'Ada');
  await host.click('[data-act="create"]');
  const code = await host.locator('.room-invite b').textContent();
  await host.fill('#lobbychatinput', 'Welcome to the lobby');
  await host.press('#lobbychatinput', 'Enter');
  await expect(host.locator('#lobbychatlog')).toContainText('Welcome to the lobby');
  await host.click('[data-act="leave"]');
  const entry = host.locator('ul.games li', { hasText: code! });
  await entry.locator('[data-act="open"]').click();
  await expect(host.locator('#lobbychatlog')).toContainText('Welcome to the lobby');
  // A refresh while writing must preserve the draft and keyboard focus.
  await host.fill('#lobbychatinput', 'Still planning');
  await host.selectOption('#onlineturn', '600');
  await expect(host.locator('#lobbychatinput')).toHaveValue('Still planning');

  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await guest.goto(`/#join=${code}`);
  await expect(guest.locator('#title')).toBeVisible();
  await expect(guest.locator('#onlinepanel')).toBeHidden();
  await expect(guest.locator('#title [data-act="online"]')).toContainText(code!);
  await guest.reload();
  await expect(guest.locator('#title [data-act="online"]')).toContainText(code!);
  await expect(guest.locator('#onlinepanel')).toBeHidden();
  await guest.click('#title [data-act="online"]');
  await guest.fill('#onlinename', 'Bo');
  await guest.fill('#onlinecode', code!);
  await guest.click('#onlinejoin button');
  await expect(guest.locator('#lobbychatlog')).toContainText('Welcome to the lobby');
  await expect(host.locator('ol.seats li')).toHaveCount(2);
  expect(await guest.locator('#onlinepanel').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await guest.screenshot({ path: 'test-results/lobby-mobile.png', fullPage: true });
  await host.screenshot({ path: 'test-results/lobby-desktop.png', fullPage: true });
  await guest.click('[data-act="civilization"]');
  await guest.click('#onlinepanel [data-people="2"]');
  await expect(guest.locator('#onlinepanel .leader-title')).toContainText('Hatshepsut');
  await guest.click('#onlinepanel [data-ruler="1"]');
  await expect(guest.locator('#onlinepanel .leader-title')).toContainText('Thutmose III');
  expect(await guest.locator('#onlinepanel .ui-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await guest.getByRole('button', { name: 'Select civilization', exact: true }).click();
  await expect(guest.locator('.civilization-summary')).toContainText('Thutmose III');
  await host.click('#onlinepanel .online-header [data-act="menu"]');
  await expect(host.locator('#title')).toBeVisible();
  await expect(host.locator('#onlinepanel')).toBeHidden();
});

test('online: a private seat link starts at the main menu before resuming', async ({ browser }) => {
  const host = await (await browser.newContext()).newPage();
  await openOnline(host, 'Ada');
  await host.click('[data-act="create"]');
  await expect(host.locator('.room-invite')).toBeVisible();
  const seat = await host.evaluate(() => JSON.parse(localStorage.getItem('iv4ever-games')!).games[0]);
  const otherDevice = await (await browser.newContext()).newPage();
  await otherDevice.goto(`/#seat=${seat.gameId}:${seat.seat}:${seat.token}`);
  await expect(otherDevice.locator('#title')).toBeVisible();
  await expect(otherDevice.locator('#onlinepanel')).toBeHidden();
  await expect(otherDevice.locator('#title [data-act="online"]')).toContainText('Resume online game');
  await otherDevice.click('#title [data-act="online"]');
  await expect(otherDevice.locator('.room-invite b')).toHaveText(seat.gameId);
  await expect(otherDevice.locator('ol.seats')).toContainText('Ada');
});

test('online: game over days – whoever leaves can move later', async ({ browser }) => {
  test.setTimeout(90_000);
  const { host, guest, code } = await twoPlayers(browser);
  // Ada ends the turn and closes the window (the game continues on the server).
  await clickEndTurn(host);
  await expect(host.locator('#endturn')).toContainText('Take back', { timeout: 10_000 });
  const hostCtx = host.context();
  await host.close();
  await expect(guest.locator('#toast')).toContainText('has left', { timeout: 10_000 });
  await clickEndTurn(guest);
  await expect(guest.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });

  // Later: Ada opens the page again – it is Ada's turn.
  const back = await hostCtx.newPage();
  await back.goto('/');
  await back.click('#title [data-act="online"]');
  const entry = back.locator('#onlinepanel ul.games li', { hasText: code });
  await expect(entry).toContainText('Your turn', { timeout: 10_000 });
  await entry.locator('[data-act="open"]').click();
  await expect(back.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  await endRound(back, guest, 3);
});
