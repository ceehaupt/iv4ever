import { expect, type Page, test } from '@playwright/test';
import { TECHS } from '../src/sim/rules/techs';
import { UNIT_TYPES, UnitTypeId } from '../src/sim/rules/units';

const TECH_COUNT = TECHS.length;

/** Namen einer Standardeinheit samt Spezialeinheiten, die sie ersetzen (das Volk im Schnellstart ist zufällig). */
function namesOf(type: number): string[] {
  return UNIT_TYPES.filter((t, id) => id === type || t.replaces === type).map((t) => t.name);
}
const SCOUT = new RegExp(namesOf(UnitTypeId.Scout).join('|'));
const SCOUT_OR_WARRIOR = new RegExp([...namesOf(UnitTypeId.Scout), ...namesOf(UnitTypeId.Warrior)].join('|'));

/**
 * Einzelspiel starten: das beim Laden erzeugte Spiel nutzen und warten, bis seine Einheiten da sind.
 * (Früher wurde hier per Seed eine zweite Karte erzeugt – auf langsamen CI-Rechnern lief der nächste
 * Testschritt dann noch gegen das alte Spiel, und die neue Karte überschrieb den Rundenwechsel.)
 */
async function newGame(page: Page, { research = true } = {}): Promise<void> {
  page.on('dialog', (d) => void d.accept());
  await page.goto('/?quickstart');
  await expect(page.locator('#turn')).toHaveText('Runde 1', { timeout: 30_000 });
  await expect(page.locator('#ready')).toContainText('Einheit', { timeout: 30_000 });
  // Ohne Forschungsziel führen Rundenknopf und Enter zum Technologiebaum – daher gleich eines wählen.
  if (research) await chooseResearch(page);
}

async function chooseResearch(page: Page): Promise<void> {
  await page.keyboard.press('t');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  await page.keyboard.press('t');
  await expect(page.locator('#techpanel')).toBeHidden();
  await expect(page.locator('#endturn')).toContainText('Runde beenden');
}

test('Stadt gründen und Runde beenden', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab'); // erste Einheit = Siedler
  await expect(page.locator('#unitpanel')).toBeVisible();
  await expect(page.locator('#unitpanel')).toContainText('Siedler');
  await page.keyboard.press('b');
  await expect(page.locator('#citypanel')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
});

test('Rundenknopf und Enter ohne Forschungsziel öffnen den Technologiebaum', async ({ page }) => {
  await newGame(page, { research: false });
  await page.keyboard.press('Escape');
  await expect(page.locator('#endturn')).toContainText('Forschung wählen');
  await page.click('#endturn');
  await expect(page.locator('#techpanel')).toBeVisible();
  await page.click('#techpanel [data-close]');
  await page.keyboard.press('Enter');
  await expect(page.locator('#techpanel')).toBeVisible();
  await expect(page.locator('#turn')).toHaveText('Runde 1');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  await page.click('#techpanel [data-close]');
  await expect(page.locator('#endturn')).toContainText('Runde beenden');
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
});

test('Erneuter Klick auf die Stadt wählt die Einheiten darin aus', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab'); // erste Einheit = Siedler
  await page.keyboard.press('h'); // Siedler (und damit die Stadt) in die Bildmitte
  await page.keyboard.press('b');
  await expect(page.locator('#citypanel')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  const box = (await page.locator('#game').boundingBox())!;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.click(center.x, center.y);
  await expect(page.locator('#citypanel')).toBeVisible();
  await page.mouse.click(center.x, center.y);
  await expect(page.locator('#citypanel')).toBeHidden();
  await expect(page.locator('#unitpanel')).toBeVisible();
  await expect(page.locator('#unitpanel')).toContainText(SCOUT_OR_WARRIOR);
});

test('Späher erkundet automatisch', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Escape');
  for (let k = 0; k < 3; k++) {
    await page.keyboard.press('Tab');
    if (SCOUT.test((await page.locator('#unitpanel').textContent()) ?? '')) break;
  }
  await expect(page.locator('#unitpanel')).toContainText(SCOUT);
  await page.locator('#unitpanel button[data-action="explore"]').click();
  await expect(page.locator('#unitpanel')).toContainText('erkundet');
  await page.screenshot({ path: 'test-results/explore.png' });
});

test('Klick auf ein erreichbares Feld bewegt die ausgewählte Einheit', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Escape');
  for (let k = 0; k < 3; k++) {
    await page.keyboard.press('Tab');
    if (SCOUT.test((await page.locator('#unitpanel').textContent()) ?? '')) break;
  }
  await expect(page.locator('#unitpanel')).toContainText('2/2');
  await page.keyboard.press('h'); // Einheit in die Bildmitte
  // Nach dem Zug ist der Späher fertig: eine Einheit weniger wartet (Auswahl springt zur nächsten).
  const waiting = await page.locator('#ready').textContent();
  const box = (await page.locator('#game').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  // Ein paar Felder rund um den Späher probieren (eines davon ist Land und erreichbar).
  const offsets = [[110, 0], [-110, 0], [55, 60], [-55, 60], [55, -60], [-55, -60], [165, 60], [-165, -60]];
  let moved = false;
  for (const [dx, dy] of offsets) {
    await page.mouse.click(cx + dx, cy + dy);
    await page.waitForTimeout(300);
    if ((await page.locator('#ready').textContent()) !== waiting) {
      moved = true;
      break;
    }
    // Daneben geklickt (Wasser, Einheit, Stadt): Späher wieder auswählen.
    await page.keyboard.press('Escape');
    for (let k = 0; k < 3 && !SCOUT.test((await page.locator('#unitpanel').textContent()) ?? ''); k++) await page.keyboard.press('Tab');
    await page.keyboard.press('h');
  }
  expect(moved).toBe(true);
});

test('Schnellspeichern und Laden', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
  await page.keyboard.press('Control+s');
  await expect(page.locator('#toast')).toContainText('Gespeichert', { timeout: 10_000 });
  await page.reload();
  await expect(page.locator('#turn')).toHaveText('Runde 1', { timeout: 20_000 });
  await page.click('#load');
  await page.locator('#saves').getByText('Schnellspeicherung').first().click();
  await expect(page.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
});

test('Handbuch öffnet mit F1 und zeigt die Technologien', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('F1');
  await expect(page.locator('#handbook')).toBeVisible();
  await page.click('#handbook [data-tab="techs"]');
  await expect(page.locator('#handbook tbody tr')).toHaveCount(TECH_COUNT);
});

test('Spielstand als Datei exportieren und wieder importieren', async ({ page }) => {
  // Diagnose für die CI: Meldungen des Spiels und Fehler aus Seite/Worker mitschreiben.
  const log: string[] = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && log.push(`console.${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  page.on('worker', (w) => w.on('console', (m) => log.push(`worker: ${m.text()}`)));
  await newGame(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
  await page.click('#load');
  await expect(page.locator('#saves')).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-file="export"]')]);
  const file = await download.path();
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Runde 3', { timeout: 20_000 });
  await page.click('#load');
  // Die Liste kommt asynchron vom Worker und ersetzt das (versteckte) alte Eingabefeld – erst danach die Datei setzen.
  await expect(page.locator('#saves')).toBeVisible();
  await page.setInputFiles('[data-file="import"]', file);
  try {
    await expect(page.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
  } catch (e) {
    const toast = await page.locator('#toast').textContent();
    const size = (await import('node:fs')).statSync(file).size;
    throw new Error(`${(e as Error).message}\nToast: ${toast}\nDateigröße: ${size}\n${log.join('\n')}`);
  }
});

test('Kartencursor beschreibt Felder für Screenreader', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('c');
  await expect(page.locator('#announcer')).toContainText('Feld', { timeout: 5_000 });
  const first = await page.locator('#announcer').textContent();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#announcer')).not.toHaveText(first!, { timeout: 5_000 });
  await expect(page.locator('#announcer')).toContainText('Feld');
  await page.keyboard.press('Escape');
  await expect(page.locator('#announcer')).toHaveText('Kartencursor aus');
});

test('Automatisches Rundenende, wenn keine Einheit mehr wartet', async ({ page }) => {
  await newGame(page);
  await page.click('#settingsbtn');
  await page.click('#settingspanel [data-tab="game"]');
  await page.check('#settingspanel input[name="autoEndTurn"]');
  await page.click('#settingspanel [data-close]');
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  await page.keyboard.press('Escape');
  // Alle wartenden Einheiten überspringen – danach endet die Runde von selbst.
  for (let k = 0; k < 5 && (await page.locator('#turn').textContent()) === 'Runde 1'; k++) {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
  }
  await expect(page.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
});

test('Automatisches Rundenende auch zu Rundenbeginn, wenn nichts zu tun ist', async ({ page }) => {
  await newGame(page);
  await page.click('#settingsbtn');
  await page.click('#settingspanel [data-tab="game"]');
  await page.check('#settingspanel input[name="autoEndTurn"]');
  await page.click('#settingspanel [data-close]');
  await page.keyboard.press('Escape');
  // Forschungsziel wählen, sonst hält das automatische Rundenende an.
  await page.keyboard.press('t');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  await page.keyboard.press('Escape');
  // Alle Einheiten dauerhaft beschäftigen: befestigen (Siedler ebenfalls, ohne Stadt gibt es keine Bauaufträge).
  for (let k = 0; k < 5 && (await page.locator('#turn').textContent()) === 'Runde 1'; k++) {
    await page.keyboard.press('Tab');
    await page.keyboard.press('f');
    await page.waitForTimeout(300);
  }
  await expect(page.locator('#turn')).toHaveText('Runde 3', { timeout: 20_000 });
});

test('Tasten lassen sich umbelegen', async ({ page }) => {
  await newGame(page);
  await page.click('#settingsbtn');
  await page.click('#settingspanel [data-tab="keys"]');
  await page.click('[data-bind="endTurn"]');
  await page.keyboard.press('e');
  await expect(page.locator('#keynote')).toContainText('Runde beenden: E');
  await page.click('#settingspanel [data-close]');
  await page.keyboard.press('e');
  await expect(page.locator('#turn')).toHaveText('Runde 2', { timeout: 20_000 });
  await expect(page.locator('#help')).toContainText('E: Runde beenden');
});

test('Startbildschirm: Volk, Namen und Farbe wählen und Spiel starten', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#title')).toBeVisible();
  await expect(page.locator('#turn')).toHaveText('Runde –'); // es läuft noch kein Spiel
  await page.click('#title [data-act="new"]');
  await expect(page.locator('#newgame')).toBeVisible();
  await page.click('#peoplegrid [data-people="2"]');
  await expect(page.locator('#leadername')).toHaveAttribute('placeholder', /\S/);
  await page.fill('#leadername', 'Königin Ada');
  await page.fill('#peoplename', 'Adarier');
  await page.click('#colorpick [data-color="5"]');
  await page.click('#newmap');
  await expect(page.locator('#title')).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('#turn')).toHaveText('Runde 1', { timeout: 30_000 });
  await expect(page.locator('#civname')).toHaveText(/Königin Ada · Adarier/);
});
