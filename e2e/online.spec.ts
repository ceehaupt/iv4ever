import { type Browser, expect, type Page, test } from '@playwright/test';

/** Start page → "Online games", enter the name. */
async function openOnline(page: Page, name: string): Promise<void> {
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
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
  const header = host.locator('#onlinepanel h2');
  await expect(header).toContainText('Lobby', { timeout: 10_000 });
  const code = (await header.textContent())!.replace(/.*·\s*/, '').trim();
  expect(code).toMatch(/^[A-Z2-9]{8}$/);

  const guest = await (await browser.newContext()).newPage();
  guest.on('dialog', (d) => void d.accept());
  await guest.goto(`/#join=${code}`);
  await expect(guest.locator('#onlinecode')).toHaveValue(code);
  await guest.fill('#onlinename', 'Bo');
  await guest.press('#onlinename', 'Tab');
  await guest.click('[data-act="join"]');
  await expect(guest.locator('#onlinepanel h2')).toContainText('Lobby');
  await expect(host.locator('#onlinepanel ol.seats li')).toHaveCount(2);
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
    await p.keyboard.press('Escape');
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

test('online: lobby via invite link, chat, turn with taking back', async ({ browser }) => {
  test.setTimeout(90_000);
  const { host, guest } = await twoPlayers(browser);
  await expect(host.locator('#chat')).toBeVisible();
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
  back.on('dialog', (d) => void d.accept());
  await back.goto('/');
  await back.click('#title [data-act="online"]');
  const entry = back.locator('#onlinepanel ul.games li', { hasText: code });
  await expect(entry).toContainText('Your turn', { timeout: 10_000 });
  await entry.locator('[data-act="open"]').click();
  await expect(back.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  await endRound(back, guest, 3);
});
