import { expect, type Page, test } from '@playwright/test';
import { TECHS } from '../src/sim/rules/techs';
import { UNIT_TYPES, UnitTypeId } from '../src/sim/rules/units';

const TECH_COUNT = TECHS.length;

/** Names of a standard unit plus the unique units replacing it (the civilization in quickstart is random). */
function namesOf(type: number): string[] {
  return UNIT_TYPES.filter((t, id) => id === type || t.replaces === type).map((t) => t.name);
}
const SCOUT = new RegExp(namesOf(UnitTypeId.Scout).join('|'));
const SCOUT_OR_WARRIOR = new RegExp([...namesOf(UnitTypeId.Scout), ...namesOf(UnitTypeId.Warrior)].join('|'));

/**
 * Start a single-player game: use the game created on load and wait until its units are there.
 * (Previously a second map was generated here via seed – on slow CI machines the next test step then
 * still ran against the old game, and the new map overwrote the turn change.)
 */
async function newGame(page: Page, { research = true } = {}): Promise<void> {
  await page.goto('/?quickstart');
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 30_000 });
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  // Without a research goal the turn button and Enter offer research choices – choose a goal right away.
  if (research) await chooseResearch(page);
}

async function chooseResearch(page: Page): Promise<void> {
  await page.keyboard.press('t');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  // Without research, T / the research button open the compact choice, which closes once a technology is picked.
  await expect(page.locator('#techpanel')).toBeHidden();
  await expect(page.locator('#endturn')).toContainText('End turn');
}

test('found a city and end the turn', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab'); // first unit = settler
  await expect(page.locator('#unitpanel')).toBeVisible();
  await expect(page.locator('#unitpanel')).toContainText('Settler');
  await page.keyboard.press('b');
  await expect(page.locator('#citypanel')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
});

test('turn button and Enter offer research choices, with access to the full technology tree', async ({ page }) => {
  await newGame(page, { research: false });
  await page.keyboard.press('Escape');
  await expect(page.locator('#endturn')).toContainText('Choose research');
  await page.click('#endturn');
  const panel = page.locator('#techpanel');
  await expect(panel.locator('.tech-choice')).toBeVisible();
  const choices = await panel.locator('[data-tech]').count();
  expect(choices).toBeGreaterThan(0);
  expect(choices).toBeLessThan(TECH_COUNT);
  await panel.locator('[data-full-tree]').click();
  await expect(panel.locator('.tiers')).toBeVisible();
  await expect(panel.locator('[data-tech]')).toHaveCount(TECH_COUNT);
  await panel.locator('.ui-close').click();
  await page.keyboard.press('Enter');
  await expect(panel.locator('.tech-choice')).toBeVisible();
  await expect(page.locator('#turn')).toHaveText('Turn 1');
  // The choice window closes by itself once a technology is picked.
  await panel.locator('[data-tech]:not(.known)').first().click();
  await expect(panel).toBeHidden();
  await expect(page.locator('#endturn')).toContainText('End turn');
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
});

test('clicking the city again selects the units in it', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab'); // first unit = settler
  await page.keyboard.press('h'); // settler (and thus the city) to the center of the screen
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

test('scout explores automatically', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Escape');
  for (let k = 0; k < 3; k++) {
    await page.keyboard.press('Tab');
    if (SCOUT.test((await page.locator('#unitpanel').textContent()) ?? '')) break;
  }
  await expect(page.locator('#unitpanel')).toContainText(SCOUT);
  await page.locator('#unitpanel button[data-action="explore"]').click();
  await expect(page.locator('#unitpanel')).toContainText('exploring');
  await page.screenshot({ path: 'test-results/explore.png' });
});

test('left click only selects, right click moves the selected unit', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Escape');
  for (let k = 0; k < 3; k++) {
    await page.keyboard.press('Tab');
    if (SCOUT.test((await page.locator('#unitpanel').textContent()) ?? '')) break;
  }
  await expect(page.locator('#unitpanel')).toContainText('2/2');
  await page.keyboard.press('h'); // unit to the center of the screen
  // After the move the scout is done: one unit fewer is waiting (selection jumps to the next).
  const waiting = await page.locator('#ready').textContent();
  const box = (await page.locator('#game').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  // Try a few tiles around the scout (one of them is land and reachable).
  const offsets = [[110, 0], [-110, 0], [55, 60], [-55, 60], [55, -60], [-55, -60], [165, 60], [-165, -60]];
  // A left click never moves the unit.
  for (const [dx, dy] of offsets.slice(0, 2)) {
    await page.mouse.click(cx + dx, cy + dy);
    await page.waitForTimeout(200);
    await expect(page.locator('#ready')).toHaveText(waiting!);
  }
  // The left click deselected the scout (the hidden panel keeps its old text) – select it again.
  for (let k = 0; k < 4; k++) {
    await page.keyboard.press('Tab');
    if (await page.locator('#unitpanel').isVisible() && SCOUT.test((await page.locator('#unitpanel').textContent()) ?? '')) break;
  }
  await page.keyboard.press('h');
  let moved = false;
  for (const [dx, dy] of offsets) {
    await page.mouse.click(cx + dx, cy + dy, { button: 'right' });
    await page.waitForTimeout(300);
    if ((await page.locator('#ready').textContent()) !== waiting) {
      moved = true;
      break;
    }
    // Missed (water, unit, city): select the scout again.
    await page.keyboard.press('Escape');
    for (let k = 0; k < 4; k++) {
      await page.keyboard.press('Tab');
      if (await page.locator('#unitpanel').isVisible() && SCOUT.test((await page.locator('#unitpanel').textContent()) ?? '')) break;
    }
    await page.keyboard.press('h');
  }
  expect(moved).toBe(true);
});

test('quicksave and load', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  await page.keyboard.press('Control+s');
  await expect(page.locator('#toast')).toContainText('Saved', { timeout: 10_000 });
  await page.reload();
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 20_000 });
  await page.click('#load');
  await page.locator('#saves').getByText('Quicksave').first().click();
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
});

test('delete a save game (asks first)', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Control+s');
  await expect(page.locator('#toast')).toContainText('Saved', { timeout: 10_000 });
  await page.click('#load');
  const quicksave = page.locator('#saves .save-row').filter({ hasText: 'Quicksave' });
  await expect(quicksave).toHaveCount(1);
  // Cancel keeps it, confirming removes it.
  await quicksave.locator('[data-delete]').click();
  await page.getByRole('button', { name: 'Keep save game' }).click();
  await expect(quicksave).toHaveCount(1);
  await quicksave.locator('[data-delete]').click();
  await page.getByRole('button', { name: 'Delete save game' }).click();
  await expect(quicksave).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 20_000 });
  await page.click('#load');
  await expect(page.locator('#saves')).toBeVisible();
  await expect(page.locator('#saves .save-row').filter({ hasText: 'Quicksave' })).toHaveCount(0);
});

test('main-menu save actions keep delete separate from keyboard loading', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  await page.click('#save');
  await expect(page.locator('#toast')).toContainText('Saved');
  await page.click('#mainmenubtn');
  await page.click('#title [data-act="load"]');
  const quicksave = page.locator('#title .save-row').filter({ hasText: 'Quicksave' });
  const remove = quicksave.getByRole('button', { name: 'Delete Quicksave (turn 2)', exact: true });
  await remove.press('Enter');
  await expect(page.getByRole('alertdialog', { name: 'Delete this save game?' })).toBeVisible();
  await expect(page.locator('#title')).toBeVisible();
  await page.getByRole('button', { name: 'Keep save game', exact: true }).click();
  await expect(remove).toBeFocused();
  await expect(quicksave).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await quicksave.getByRole('button', { name: 'Load Quicksave (turn 2)', exact: true }).press('Enter');
  await expect(page.locator('#title')).toBeHidden();
  await expect(page.locator('#turn')).toHaveText('Turn 2');
});

test('handbook opens with F1 and shows the technologies', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('F1');
  await expect(page.locator('#handbook')).toBeVisible();
  await page.click('#handbook [data-tab="techs"]');
  await expect(page.locator('#handbook tbody tr')).toHaveCount(TECH_COUNT);
  await page.fill('#hb-search', 'Settler');
  await expect(page.locator('.hb-search-results')).toBeVisible();
  await page.locator('.hb-search-results [data-result-tab="units"]').first().click();
  await expect(page.locator('#hb-chapter-title')).toHaveText('Units');
  await expect(page.locator(`#handbook tr[data-unit="${UnitTypeId.Settler}"]`)).toBeFocused();
  await page.fill('#hb-search', 'nothing-matches-this-rule');
  await expect(page.locator('.hb-no-results')).toContainText('No matching entries');
  await page.locator('.hb-no-results [data-clear-search]').click();
  await expect(page.locator('#handbook tbody tr')).toHaveCount(UNIT_TYPES.length);
  await page.click('#handbook [data-tab="peoples"]');
  await page.locator('#handbook [data-goto-unit]').first().click();
  await expect(page.locator('#hb-chapter-title')).toHaveText('Units');
  await expect(page.locator('#handbook tr.flash')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#handbook')).toBeHidden();
});

test('export a save game as a file and import it again', async ({ page }) => {
  // Diagnostics for CI: record the game's messages and errors from page/worker.
  const log: string[] = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && log.push(`console.${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => log.push(`pageerror: ${e.message}`));
  page.on('worker', (w) => w.on('console', (m) => log.push(`worker: ${m.text()}`)));
  await newGame(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  await page.click('#load');
  await expect(page.locator('#saves')).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-file="export"]')]);
  const file = await download.path();
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Turn 3', { timeout: 20_000 });
  await page.click('#load');
  // The list comes asynchronously from the worker and replaces the (hidden) old input – set the file only afterwards.
  await expect(page.locator('#saves')).toBeVisible();
  await page.setInputFiles('[data-file="import"]', file);
  await expect(page.getByRole('alertdialog', { name: 'Replace your current game?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep playing', exact: true }).click();
  await expect(page.locator('#turn')).toHaveText('Turn 3');
  await page.click('#load');
  await expect(page.locator('#saves')).toBeVisible();
  await page.setInputFiles('[data-file="import"]', file);
  await page.getByRole('button', { name: 'Replace game', exact: true }).click();
  try {
    await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  } catch (e) {
    const toast = await page.locator('#toast').textContent();
    const size = (await import('node:fs')).statSync(file).size;
    throw new Error(`${(e as Error).message}\nToast: ${toast}\nFile size: ${size}\n${log.join('\n')}`);
  }
});

test('map cursor describes tiles for screen readers', async ({ page }) => {
  await newGame(page);
  await page.keyboard.press('c');
  await expect(page.locator('#announcer')).toContainText('Tile', { timeout: 5_000 });
  const first = await page.locator('#announcer').textContent();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#announcer')).not.toHaveText(first!, { timeout: 5_000 });
  await expect(page.locator('#announcer')).toContainText('Tile');
  await page.keyboard.press('Escape');
  await expect(page.locator('#announcer')).toHaveText('Map cursor off');
});

test('automatic end of turn when no unit is waiting any more', async ({ page }) => {
  await newGame(page);
  await page.click('#settingsbtn');
  await page.click('#settingspanel [data-tab="game"]');
  await page.check('#settingspanel input[name="autoEndTurn"]');
  await page.getByRole('button', { name: 'Close settings', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  // Research is already chosen (newGame): T opens the whole tree, which stays open after picking a goal.
  await page.keyboard.press('Escape');
  // Skip all waiting units – afterwards the turn ends by itself.
  for (let k = 0; k < 5 && (await page.locator('#turn').textContent()) === 'Turn 1'; k++) {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
  }
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
});

test('automatic end of turn also at the start of a turn when there is nothing to do', async ({ page }) => {
  await newGame(page);
  await page.click('#settingsbtn');
  await page.click('#settingspanel [data-tab="game"]');
  await page.check('#settingspanel input[name="autoEndTurn"]');
  await page.getByRole('button', { name: 'Close settings', exact: true }).click();
  await page.keyboard.press('Escape');
  // Choose a research goal, otherwise the automatic end of turn stops.
  await page.keyboard.press('t');
  await page.locator('#techpanel [data-tech]:not(.known)').first().click();
  // Research is already chosen (newGame): T opens the whole tree, which stays open after picking a goal.
  await page.keyboard.press('Escape');
  // Keep all units permanently busy: fortify (the settler too; without a city there is nothing to build).
  for (let k = 0; k < 5 && (await page.locator('#turn').textContent()) === 'Turn 1'; k++) {
    await page.keyboard.press('Tab');
    await page.keyboard.press('f');
    await page.waitForTimeout(300);
  }
  await expect(page.locator('#turn')).toHaveText('Turn 3', { timeout: 20_000 });
});

test('keys can be rebound', async ({ page }) => {
  await newGame(page);
  await page.click('#settingsbtn');
  await page.click('#settingspanel [data-tab="keys"]');
  await page.click('[data-bind="endTurn"]');
  await page.keyboard.press('e');
  await expect(page.locator('#keynote')).toContainText('End turn: E');
  await page.getByRole('button', { name: 'Close settings', exact: true }).click();
  await page.keyboard.press('e');
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 20_000 });
  await expect(page.locator('#help')).toContainText('E: end turn');
});

test('title screen: choose civilization, names and color and start the game', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#title')).toBeVisible();
  await expect(page.locator('#turn')).toHaveText('Turn –'); // no game is running yet
  await page.click('#title [data-act="new"]');
  await expect(page.locator('#newgame')).toBeVisible();
  await page.click('#peoplegrid [data-people="2"]');
  await page.click('#leaderpick [data-ruler="1"]');
  await expect(page.locator('#leaderbio')).toContainText('Thutmose III');
  await expect(page.locator('#leadername')).toHaveAttribute('placeholder', /\S/);
  await page.fill('#leadername', 'Queen Ada');
  await page.fill('#peoplename', 'Adarians');
  await page.click('#colorpick [data-color="5"]');
  await page.fill('#seed', '12345');
  await page.selectOption('#resources', 'low');
  await expect(page.locator('#newgame-summary')).toContainText('Adarians');
  await page.click('#newmap');
  await expect(page.locator('#title')).toBeHidden({ timeout: 30_000 });
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 30_000 });
  await expect(page.locator('#civname')).toHaveText(/Queen Ada · Adarians/);
  await expect(page.locator('#seed')).toHaveValue('12345');
  await expect(page.locator('#resources')).toHaveValue('low');
});

test('new game with city-states: switch them on, choose how many and play a turn', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.click('#title [data-act="new"]');
  await expect(page.locator('#citystatecount')).toBeDisabled();
  await page.check('#citystates');
  await expect(page.locator('#citystatecount')).toBeEnabled();
  await page.selectOption('#citystatecount', '4');
  await page.fill('#seed', '4242');
  await page.click('#newmap');
  await expect(page.locator('#turn')).toHaveText('Turn 1', { timeout: 30_000 });
  await expect(page.locator('#ready')).toContainText('unit', { timeout: 30_000 });
  await page.keyboard.press('k');
  await expect(page.locator('#diplopanel')).toBeVisible();
  await page.keyboard.press('Escape');
  await chooseResearch(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page.locator('#turn')).toHaveText('Turn 2', { timeout: 30_000 });
  expect(errors).toEqual([]);
});
