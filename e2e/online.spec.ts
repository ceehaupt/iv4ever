import { type Browser, expect, type Page, test } from '@playwright/test';

const RELAY = `ws://localhost:${process.env.RELAY_PORT ?? 8790}`;

async function openLobby(page: Page, name: string): Promise<void> {
  page.on('dialog', (d) => void d.accept());
  await page.goto('/?quickstart');
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 20_000 });
  await page.click('#mainmenubtn');
  await page.click('#title [data-act="new"]');
  await page.selectOption('#mode', 'online');
  await page.click('#newmap');
  await page.fill('#onlineurl', RELAY);
  await page.fill('#onlinename', name);
}

/** Two browsers in the same online room; started. `beforeStart` e.g. for choosing a save game. */
async function twoPlayers(browser: Browser, beforeStart?: (host: Page) => Promise<void>): Promise<{ host: Page; guest: Page }> {
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  await openLobby(host, 'Ada');
  await host.click('[data-act="create"]');
  const code = (await host.locator('#onlinepanel .hint b').textContent())!.trim();
  expect(code).toMatch(/^[A-Z0-9]{5}$/);
  await openLobby(guest, 'Bo');
  await guest.fill('#onlineroom', code);
  await guest.click('[data-act="join"]');
  await expect(host.locator('#onlinepanel ol li')).toHaveCount(2);
  if (beforeStart) await beforeStart(host);
  await host.click('[data-act="start"]');
  for (const p of [host, guest]) await expect(p.locator('#onlinepanel')).toBeHidden({ timeout: 20_000 });
  return { host, guest };
}

/** Turn button; without a research goal it first leads to the technology tree – then choose a goal. */
async function clickEndTurn(p: Page): Promise<void> {
  if ((await p.locator('#endturn').textContent())?.includes('Choose research')) {
    await p.click('#endturn');
    await p.locator('#techpanel [data-tech]:not(.known)').first().click();
    await p.keyboard.press('Escape');
    await expect(p.locator('#endturn')).toContainText('End turn');
  }
  await p.click('#endturn');
}

async function endRound(host: Page, guest: Page, expected: number): Promise<void> {
  await clickEndTurn(host);
  await clickEndTurn(guest);
  for (const p of [host, guest]) await expect(p.locator('#turn')).toHaveText(`Turn ${expected}`, { timeout: 20_000 });
}

test('online: turn with two humans, chat, then a player leaves', async ({ browser }) => {
  test.setTimeout(90_000);
  const { host, guest } = await twoPlayers(browser);
  for (const p of [host, guest]) await expect(p.locator('#turn')).toHaveText('Turn 1', { timeout: 20_000 });
  await expect(host.locator('#chat')).toBeVisible();

  await guest.fill('#chatinput', 'Hello!');
  await guest.press('#chatinput', 'Enter');
  await expect(host.locator('#chatlog')).toContainText('Bo: Hello!');

  await clickEndTurn(host);
  await expect(host.locator('#toast')).toContainText('Waiting for', { timeout: 10_000 });
  await clickEndTurn(guest);
  for (const p of [host, guest]) await expect(p.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });

  // The guest leaves; after the grace period the AI takes over and the host keeps playing alone.
  await guest.context().close();
  await expect(host.locator('#toast')).toContainText('lost the connection', { timeout: 10_000 });
  await clickEndTurn(host);
  await expect(host.locator('#turn')).toHaveText('Turn 3', { timeout: 20_000 });
});

test('online: rejoining after reloading the page', async ({ browser }) => {
  test.setTimeout(90_000);
  const { host, guest } = await twoPlayers(browser);
  await endRound(host, guest, 2);

  await guest.reload();
  await expect(guest.locator('#turn')).toHaveText('Turn 1', { timeout: 20_000 }); // fresh single-player game after loading
  await guest.click('#mainmenubtn');
  await guest.click('#title [data-act="new"]');
  await guest.selectOption('#mode', 'online');
  await guest.click('#newmap');
  await guest.click('[data-act="rejoin"]');
  await expect(guest.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  // The host learns of the return: "… is back" or – if the AI had already taken over – "… is back and playing again".
  await expect(host.locator('#toast')).toContainText('is back', { timeout: 10_000 });
  await endRound(host, guest, 3);
});

test('online: the host saves, later the game continues in a new room', async ({ browser }) => {
  test.setTimeout(120_000);
  const first = await twoPlayers(browser);
  await endRound(first.host, first.guest, 2);
  await endRound(first.host, first.guest, 3);
  await first.host.keyboard.press('Control+s');
  await expect(first.host.locator('#toast')).toContainText('Saved', { timeout: 10_000 });
  await first.guest.context().close();
  // The host in the same browser (same IndexedDB) opens a new room and chooses the save game.
  const host = await first.host.context().newPage();
  await first.host.close();
  host.on('dialog', (d) => void d.accept());
  await host.goto('/?quickstart');
  await expect(host.locator('#turn')).toHaveText('Turn 1', { timeout: 20_000 });
  await host.click('#mainmenubtn');
  await host.click('#title [data-act="new"]');
  await host.selectOption('#mode', 'online');
  await host.click('#newmap');
  await host.fill('#onlineurl', RELAY);
  await host.click('[data-act="create"]');
  const code = (await host.locator('#onlinepanel .hint b').textContent())!.trim();
  const guest = await (await browser.newContext()).newPage();
  await openLobby(guest, 'Bo');
  await guest.fill('#onlineroom', code);
  await guest.click('[data-act="join"]');
  await expect(host.locator('#onlinepanel ol li')).toHaveCount(2);
  const option = host.locator('#onlinesave option', { hasText: 'Turn 3' }).first();
  await host.selectOption('#onlinesave', (await option.getAttribute('value'))!);
  await host.click('[data-act="start"]');
  for (const p of [host, guest]) await expect(p.locator('#turn')).toHaveText('Turn 3', { timeout: 20_000 });
  await endRound(host, guest, 4);
});
