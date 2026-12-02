import { type Browser, expect, type Page, test } from '@playwright/test';

/** Startseite → „Online-Spiele“, Name eintragen. */
async function openOnline(page: Page, name: string): Promise<void> {
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  await page.click('#title [data-act="online"]');
  await expect(page.locator('#onlinepanel')).toBeVisible();
  await page.fill('#onlinename', name);
  await page.press('#onlinename', 'Tab');
}

/** Zwei Spieler: Ada erstellt, Bo tritt über den Einladungslink bei, Ada startet. */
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
    await expect(p.locator('#turn')).toHaveText('Runde 1', { timeout: 20_000 });
  }
  return { host, guest, code };
}

/** Rundenknopf; ohne Forschungsziel führt er erst zum Technologiebaum – dann ein Ziel wählen. */
async function clickEndTurn(p: Page): Promise<void> {
  if ((await p.locator('#endturn').textContent())?.includes('Forschung wählen')) {
    await p.click('#endturn');
    await p.locator('#techpanel [data-tech]:not(.known)').first().click();
    await p.keyboard.press('Escape');
    await expect(p.locator('#endturn')).toContainText('Runde beenden');
  }
  await p.click('#endturn');
}

async function endRound(host: Page, guest: Page, expected: number): Promise<void> {
  await clickEndTurn(host);
  await expect(host.locator('#endturn')).toContainText('zurücknehmen', { timeout: 10_000 });
  await clickEndTurn(guest);
  for (const p of [host, guest]) await expect(p.locator('#turn')).toHaveText(`Runde ${expected}`, { timeout: 20_000 });
}

test('Online: Lobby per Einladungslink, Chat, Runde mit Zurücknehmen', async ({ browser }) => {
  test.setTimeout(90_000);
  const { host, guest } = await twoPlayers(browser);
  await expect(host.locator('#chat')).toBeVisible();
  await guest.fill('#chatinput', 'Hallo!');
  await guest.press('#chatinput', 'Enter');
  await expect(host.locator('#chatlog')).toContainText('Bo: Hallo!');

  await clickEndTurn(host);
  await expect(host.locator('#toast')).toContainText('warte auf', { timeout: 10_000 });
  // Beenden zurücknehmen, dann erneut beenden.
  await host.click('#endturn');
  await expect(host.locator('#endturn')).toContainText('Runde beenden', { timeout: 10_000 });
  await endRound(host, guest, 2);
});

test('Online: nach dem Neuladen über „Meine Spiele“ weiterspielen', async ({ browser }) => {
  test.setTimeout(90_000);
  const { host, guest, code } = await twoPlayers(browser);
  await endRound(host, guest, 2);

  await guest.reload();
  await guest.click('#title [data-act="online"]');
  const entry = guest.locator('#onlinepanel ul.games li', { hasText: code });
  await expect(entry).toContainText('Runde 2', { timeout: 10_000 });
  await entry.locator('[data-act="open"]').click();
  await expect(guest.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
  await expect(host.locator('#toast')).toContainText('wieder da', { timeout: 10_000 });
  await endRound(host, guest, 3);
});

test('Online: Spiel über Tage – wer geht, kann später weiterziehen', async ({ browser }) => {
  test.setTimeout(90_000);
  const { host, guest, code } = await twoPlayers(browser);
  // Ada beendet die Runde und schließt das Fenster (das Spiel läuft auf dem Server weiter).
  await clickEndTurn(host);
  await expect(host.locator('#endturn')).toContainText('zurücknehmen', { timeout: 10_000 });
  const hostCtx = host.context();
  await host.close();
  await expect(guest.locator('#toast')).toContainText('verlassen', { timeout: 10_000 });
  await clickEndTurn(guest);
  await expect(guest.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });

  // Später: Ada öffnet die Seite wieder – sie ist am Zug.
  const back = await hostCtx.newPage();
  back.on('dialog', (d) => void d.accept());
  await back.goto('/');
  await back.click('#title [data-act="online"]');
  const entry = back.locator('#onlinepanel ul.games li', { hasText: code });
  await expect(entry).toContainText('Du bist am Zug', { timeout: 10_000 });
  await entry.locator('[data-act="open"]').click();
  await expect(back.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
  await endRound(back, guest, 3);
});
